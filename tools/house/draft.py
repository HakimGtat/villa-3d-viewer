"""Drafts a traced plan from a PDF or a picture of a floor plan.

    pip install numpy scipy pillow pdfplumber      (and poppler, for pdftoppm)
    python tools/house/draft.py plan.pdf --id cottage --page 2

It writes tools/house/plans/<id>.json, in the format of docs/new-house.md, the picture of
the plan that goes with it, and a picture to check it by: <id>-check.png in .blender/.
It lists what it was not sure of. Look at every one of those before building the house.

How it reads: the drawing becomes a picture with one pixel for each centimetre. Walls are
what is solid in it, and everything else is looked for in the gaps between them: a quarter
circle is a door, lines along the wall are a window, and nothing at all is an archway. Only
the scale and the names of the rooms are read from the text of the PDF.
"""
import argparse
import json
import math
import re
import subprocess
import tempfile
import unicodedata
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[2]
PX = 100                    # pixels in a metre
THIN, THICK = 0.07, 0.45    # walls are between these, in metres
STUB = 0.35                 # a shorter piece of wall only counts beside an opening
WIDEST = 3.2                # an opening
NARROWEST = 0.5

# What a room is used for, by a word in its name. The first that fits counts.
USES = [
    ('bath', ['bath', 'w.c', 'wc', 'toilet', 'shower', 'ensuite', 'lavatory', 'powder', 'حمام', 'مرحاض']),
    ('bedroom', ['bed', 'nursery', 'guest room', 'نوم']),
    ('kitchen', ['kitchen', 'مطبخ']),
    ('dining', ['dining', 'eating', 'طعام', 'سفرة', 'اكل']),
    ('utility', ['laundry', 'utility', 'wash', 'غسيل']),
    ('store', ['store', 'storage', 'pantry', 'closet', 'garage', 'مخزن']),
    ('hall', ['hall', 'corridor', 'entr', 'foyer', 'lobby', 'passage', 'landing', 'ممر', 'مدخل']),
    ('living', ['living', 'lounge', 'family', 'sitting', 'salon', 'majlis', 'reception', 'معيشة', 'استقبال', 'صالون', 'مجلس']),
]


def use_of(text):
    return next((use for use, words in USES if any(w in text.lower() for w in words)), None)


def number(text):
    """The metres a dimension says, and whether its unit is still to be found out."""
    feet = re.fullmatch(r"(\d+)\s*['’′]\s*-?\s*(?:(\d+(?:\.\d+)?)\s*(?:[\"”″]|'')?)?", text)
    if feet:
        return int(feet[1]) * 0.3048 + float(feet[2] or 0) * 0.0254, False
    plain = re.fullmatch(r'(\d{1,5}(?:[.,]\d{1,3})?)\s*(m|cm|mm)?', text)
    if not plain or float(plain[1].replace(',', '.')) == 0:
        return None
    value = float(plain[1].replace(',', '.'))
    return (value * {'m': 1, 'cm': 0.01, 'mm': 0.001}[plain[2]], False) if plain[2] else (value, True)


class Page:
    """One page of a PDF: its straight lines, its text, and a picture of it."""

    def __init__(self, path, page):
        import pdfplumber
        self.path, self.number = path, page
        self.dimensions = set()  # the lines that are dimensions, so no walls
        with pdfplumber.open(path) as pdf:
            p = pdf.pages[page - 1]
            self.size = (float(p.width), float(p.height))
            self.lines = [((l['x0'], l['top']), (l['x1'], l['bottom'])) if (l['pts'][0][0] - l['pts'][-1][0]) * (l['pts'][0][1] - l['pts'][-1][1]) >= 0
                          else ((l['x0'], l['bottom']), (l['x1'], l['top'])) for l in p.lines]
            for shape in p.rects + p.curves:
                pts = list(shape['pts'])
                if shape in p.rects or shape.get('path', [('',)])[-1][0] == 'h':
                    pts.append(pts[0])
                if shape['stroke'] and len(pts) <= 12:
                    self.lines += list(zip(pts, pts[1:]))
            self.chars = [c for c in p.chars if c['text'].strip() and not c['text'].startswith('(cid')]

    def straight(self):
        """Level and upright lines as (upright, at, from, to)."""
        out = set()
        for (x0, y0), (x1, y1) in self.lines:
            if abs(x0 - x1) < 0.15 and abs(y0 - y1) > 0.5:
                out.add((True, round((x0 + x1) / 2, 1), round(min(y0, y1), 1), round(max(y0, y1), 1)))
            elif abs(y0 - y1) < 0.15 and abs(x0 - x1) > 0.5:
                out.add((False, round((y0 + y1) / 2, 1), round(min(x0, x1), 1), round(max(x0, x1), 1)))
        return list(out)

    def texts(self):
        """Runs of text: what they say, their middle, their height and which way they read."""
        runs = {}
        for c in self.chars:
            a, b = c['matrix'][0], c['matrix'][1]
            way = (round(a / (math.hypot(a, b) or 1)), -round(b / (math.hypot(a, b) or 1)))
            if abs(way[0]) + abs(way[1]) != 1:
                continue
            x, y = (c['x0'] + c['x1']) / 2, (c['top'] + c['bottom']) / 2
            wide = c['x1'] - c['x0'] if way[0] else c['bottom'] - c['top']
            tall = c['bottom'] - c['top'] if way[0] else c['x1'] - c['x0']
            along, across = x * way[0] + y * way[1], -x * way[1] + y * way[0]
            runs.setdefault((way, round(across)), []).append((along - wide / 2, along + wide / 2, c['text'], tall, x, y))
        out = []
        for (way, _), chars in runs.items():
            chars.sort()
            words = [[chars[0]]]
            for c in chars[1:]:
                last = words[-1][-1]
                words[-1].append(c) if c[0] - last[1] < 1.1 * c[3] else words.append([c])
            for w in words:
                text = w[0][2]
                for a, b in zip(w, w[1:]):
                    text += (' ' if b[0] - a[1] > 0.12 * b[3] else '') + b[2]
                text = unicodedata.normalize('NFKC', text).replace('ـ', '').strip()
                if re.search(r'[\u0600-\u06ff]', text):
                    text = text[::-1]  # CAD programs store Arabic the way it looks
                out.append({'text': text, 'x': (w[0][4] + w[-1][4]) / 2, 'y': (w[0][5] + w[-1][5]) / 2, 'tall': w[0][3], 'way': way})
        return out

    def scale(self, texts):
        """Points in a metre, from the dimensions: the length that most of them agree on."""
        straight = self.straight()
        votes, said = [], []
        for t in texts:
            value = number(t['text'])
            if not value:
                continue
            upright = t['way'][0] == 0
            at, along = (t['x'], t['y']) if upright else (t['y'], t['x'])
            near = [l for l in straight if l[0] == upright and abs(l[1] - at) < 1.6 * t['tall'] and l[3] - l[2] > 2]
            reach = len(t['text']) * t['tall']
            for l in near:
                if l[2] < along < l[3]:
                    votes.append((l[3] - l[2], *value))
                    said.append((l, *value))
                elif 0 <= along - l[3] < reach:  # a line with a gap for the text
                    votes += [(m[3] - l[2], *value) for m in near if abs(m[1] - l[1]) < 0.3 and 0 <= m[2] - along < reach]
        # Some programs stop the line a little short of what it measures, always by the same
        # amount, so look for a scale and a shortfall together.
        votes = list(dict.fromkeys(votes))
        best = (0, None, None)
        for n, (long1, v1, unit1) in enumerate(votes):
            for long2, v2, unit2 in votes[n + 1:]:
                if unit1 != unit2 or abs(v1 - v2) < 0.3 * max(v1, v2):
                    continue
                scale = (long1 - long2) / (v1 - v2)
                short = scale * v1 - long1
                if scale <= 0 or not -0.5 <= short <= 8:
                    continue
                good = len({v for l, v, _ in votes if abs(scale * v - short - l) < 0.35})
                best = max(best, (good, scale, unit1), key=lambda b: b[0])
        good, scale, loose = best
        if good < 3:
            return None
        self.dimensions = {l for l, v, _ in said if abs(scale * v - (l[3] - l[2])) < 8.5}
        if loose:  # metres, centimetres or millimetres: whichever makes the drawing the size of a house
            longest = max(l[3] - l[2] for l in straight) / scale
            scale *= 1 if longest < 200 else 100 if longest < 9000 else 1000
        return scale, good, len({v for _, v, _ in votes})

    def picture(self, scale):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / 'page'
            subprocess.run(['pdftoppm', '-r', f'{72 * PX / scale:.3f}', '-f', str(self.number), '-l', str(self.number), '-singlefile', '-png', str(self.path), str(out)], check=True)
            return Image.open(f'{out}.png').convert('L').copy()

    def hatched(self, shape, k):
        """Where many short lines slant the same way."""
        img = Image.new('L', shape[::-1])
        pen = ImageDraw.Draw(img)
        def angle(a, b): return round(math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) % 180 / 3)
        slant = [(a, b) for a, b in self.lines if 5 <= angle(a, b) % 30 <= 25 and math.dist(a, b) * k < 2.2 * THICK * PX]
        common = Counter(angle(a, b) for a, b in slant).most_common(1)
        for a, b in slant:
            if abs(angle(a, b) - common[0][0]) <= 1:
                pen.line([a[0] * k, a[1] * k, b[0] * k, b[1] * k], fill=255, width=2)
        solid = nd.binary_closing(np.pad(np.array(img) > 0, 20), np.ones((15, 15)))[20:-20, 20:-20]
        return nd.binary_erosion(solid, np.ones((3, 3)))  # as wide as the lines, not as the pen

    def between(self, shape, k):
        """Between two lines with nothing else between them."""
        mask, short = np.zeros(shape, bool), [np.zeros(shape, bool), np.zeros(shape, bool)]
        for upright in (True, False):
            lines = sorted((l[1] * k, l[2] * k, l[3] * k) for l in self.straight() if l[0] == upright and l not in self.dimensions and (l[3] - l[2]) * k > 4)
            for n, (at, a0, a1) in enumerate(lines):
                for bt, b0, b1 in lines[n + 1:]:
                    if bt - at > 0.42 * PX:
                        break
                    lo, hi = max(a0, b0), min(a1, b1)
                    if bt - at < THIN * PX or hi - lo < 4:
                        continue
                    if any(at + 2 < c < bt - 2 and min(hi, c1) - max(lo, c0) > 0.3 * (hi - lo) for c, c0, c1 in lines):
                        continue  # lines in between: a window or a step
                    if any((2 < at - c < 0.3 * PX or 2 < c - bt < 0.3 * PX) and abs(c0 - lo) < 4 and abs(c1 - hi) < 4 for c, c0, c1 in lines):
                        continue  # one of three or more lines side by side: a window too
                    cut = (slice(int(lo), int(hi) + 1), slice(int(at), int(bt) + 1))
                    (mask if hi - lo >= STUB * PX else short[upright])[cut if upright else cut[::-1]] = True
        return mask | (short[0] & short[1])  # a pillar is closed on all four sides


def house(mask):
    """The group of walls that is the house, without the title block and the frame; None if there is none."""
    found = strips(mask)
    near = np.zeros(mask.shape, bool)
    for upright, at, half, a, b in found:
        cut = (slice(max(0, int(at - half) - 60), int(at + half) + 60), slice(max(0, a - 220), b + 220))
        near[cut[::-1] if upright else cut] = True
    labels, n = nd.label(near)
    long = np.zeros(n + 1)
    for upright, at, half, a, b in found:
        long[labels[(a, int(at)) if upright else (int(at), a)]] += (b - a) / PX
    if long.max() <= 15:
        return None
    box = nd.find_objects((labels == long.argmax()).astype(int))[0]
    kept = np.zeros(mask.shape, bool)
    kept[box] = mask[box]
    return kept


def strips(mask):
    """The solid parts as rectangles: (upright, at, half, from, to) in pixels."""
    out = []
    for upright in (False, True):
        m = mask.T if upright else mask
        run = nd.binary_opening(m, np.ones((1, int(STUB * PX))))
        labels, _ = nd.label(run)
        for n, (ys, xs) in enumerate(nd.find_objects(labels), 1):
            part = labels[ys, xs] == n
            rows = np.where(part.sum(1) > 0.4 * part.shape[1])[0]
            if not len(rows):
                continue
            thick = rows[-1] - rows[0] + 1
            if THIN * PX <= thick <= THICK * PX:
                out.append([upright, ys.start + (rows[0] + rows[-1] + 1) / 2, thick / 2, xs.start, xs.stop])
    return out


class Reader:
    def __init__(self, ink, mask):
        self.ink, self.mask = nd.binary_dilation(ink, np.ones((3, 3))), mask
        self.pieces = strips(mask)

    def solid_at(self, upright, at, half, a, b):
        cut = (slice(max(0, int(at - half)), int(at + half) + 1), slice(max(0, int(a)), max(0, int(b))))
        part = self.mask[cut[::-1] if upright else cut]
        return part.mean() if part.size else 0

    def walls(self):
        """Pieces in one line become one wall with openings in it."""
        lines = []
        for p in sorted(self.pieces, key=lambda p: (p[0], p[1], p[3])):
            line = next((l for l in lines if l['upright'] == p[0] and abs(l['at'] - p[1]) < 6), None)
            if line:
                line['parts'].append(p[3:])
                line['halves'].append((p[4] - p[3], p[2]))
            else:
                lines.append({'upright': p[0], 'at': p[1], 'half': p[2], 'parts': [p[3:]], 'halves': [(p[4] - p[3], p[2])]})
        out = []
        for l in lines:
            l['parts'].sort()
            l['half'] = max(l['halves'])[1]
            spots = [[a, b] for a, b in l['parts']]
            row = self.mask[:, max(0, int(l['at'] - l['half'] * 0.6)):int(l['at'] + l['half'] * 0.6) + 1].mean(1) if l['upright'] else self.mask[max(0, int(l['at'] - l['half'] * 0.6)):int(l['at'] + l['half'] * 0.6) + 1].mean(0)
            runs, _ = nd.label(row > 0.9)
            for (run,) in nd.find_objects(runs):
                if run.stop - run.start >= 5 and not any(a < run.stop and b > run.start for a, b in spots):
                    l['parts'].append([run.start, run.stop])
            l['parts'].sort()
        for l in lines:
            crossing = [(c['at'], c['half']) for c in lines if c['upright'] != l['upright'] and any(a - 12 <= l['at'] <= b + 12 for a, b in c['parts'])]
            stops = [[a, b, True] for a, b in l['parts']] + [[at - h, at + h, False] for at, h in crossing]
            stops.sort()
            merged = []
            for a, b, own in stops:
                if merged and a <= merged[-1][1] + 6:
                    merged[-1][1] = max(b, merged[-1][1])
                    merged[-1][2] |= own
                else:
                    merged.append([a, b, own])
            wall = None
            for a, b, own in merged:
                gap = None
                if wall and (own or wall['own']):
                    gap = self.opening(l, wall['to'], a)
                    # Without anything drawn in it, a gap is an archway only where a wall
                    # really ends, not where it has run into another one.
                    ends = [v for part in l['parts'] for v in part if not any(abs(v - at) <= h + 12 for at, h in crossing)]
                    if gap and gap['type'] == 'arch' and not self.ends_freely(wall['to'], a, ends):
                        gap = None
                if gap:
                    wall['to'], wall['own'] = b, own
                    wall['open'].append(gap)
                else:
                    wall = {'upright': l['upright'], 'at': l['at'], 'half': l['half'], 'from': a, 'to': b, 'own': own, 'open': []}
                    out.append(wall)
        # A crossing wall alone is not a wall of this line.
        return [w for w in out if w['open'] or any(l['upright'] == w['upright'] and l['at'] == w['at'] and any(a < w['to'] and b > w['from'] for a, b in l['parts']) for l in lines)]

    def ends_freely(self, a, b, ends):
        free = sum(any(abs(v - e) < 8 for e in ends) for v in (a, b))
        return free == 2 or (free == 1 and b - a < 1.9 * PX)

    def drop_islands(self):
        """Walls that touch no others are something else, such as a patch of colour."""
        walls = self.walls()
        group = list(range(len(walls)))
        def spans(w): return [w['from'], w['to'], w['at'], w['at']] if not w['upright'] else [w['at'], w['at'], w['from'], w['to']]
        boxes = [spans(w) for w in walls]
        for i, a in enumerate(boxes):
            for j, b in enumerate(boxes[:i]):
                if a[0] - 30 < b[1] and b[0] - 30 < a[1] and a[2] - 30 < b[3] and b[2] - 30 < a[3]:
                    group = [group[j] if g == group[i] else g for g in group]
        size = Counter()
        for g, w in zip(group, walls):
            size[g] += w['to'] - w['from']
        main = size.most_common(1)[0][0]
        lost = [w for g, w in zip(group, walls) if g != main and size[g] < 8 * PX]
        self.pieces = [p for p in self.pieces if not any(p[0] == w['upright'] and abs(p[1] - w['at']) < 7 and p[3] < w['to'] and p[4] > w['from'] for w in lost)]
        return len(lost)

    def dark_at(self, points):
        h, w = self.ink.shape
        ok = [(int(y), int(x)) for x, y in points if 0 <= x < w and 0 <= y < h]
        return sum(self.ink[p] for p in ok) / max(1, len(points))

    def opening(self, line, a, b):
        wide = (b - a) / PX
        if not NARROWEST <= wide <= WIDEST:
            return None
        # Lines along the wall that run through most of the gap.
        reach = line['half'] + 4
        cut = (slice(int(line['at'] - reach), int(line['at'] + reach) + 1), slice(int(a) + 4, int(b) - 4))
        band = self.ink[cut[::-1]].T if line['upright'] else self.ink[cut]
        rows = band.mean(1) > 0.8
        window = nd.label(rows)[1] >= 2 or rows.sum() >= 6
        sure, door = self.door(line, a, b)
        if door and sure > (0.95 if window else 0.75):
            return {'from': a, 'to': b, **door}
        if window:
            return {'from': a, 'to': b, 'type': 'window'}
        return {'from': a, 'to': b, 'type': 'arch'}

    def door(self, line, a, b):
        best = (0, None)
        spin = np.linspace(0.12, math.pi / 2 - 0.12, 40)
        def arc(hinge, toward, side, radius, face):
            pts = [(hinge + toward * radius * math.cos(t), face + side * radius * math.sin(t)) for t in spin]
            return self.dark_at([(y, x) for x, y in pts] if line['upright'] else pts)
        for side in (1, -1):
            for face in (line['at'], line['at'] + line['half'], line['at'] - line['half']):
                for radius in np.arange(b - a - 12, b - a + 7, 2):
                    for hinge, name in ((a, 'from'), (b, 'to')):
                        for shift in (-3, 0, 3):
                            hit = arc(hinge + shift, 1 if name == 'from' else -1, side, radius, face)
                            best = max(best, (hit, ('door', name, side)), key=lambda v: v[0])
                if b - a > 1.1 * PX:
                    for part in (0.5, 0.33, 0.375, 0.42, 0.58, 0.625, 0.67):
                        one, two = (b - a) * part, (b - a) * (1 - part)
                        hit = max(min(arc(a + s, 1, side, one + r, face), arc(b - s, -1, side, two + r, face)) for s in (-2, 2) for r in (-6, -2, 2))
                        best = max(best, (hit, ('double', None, side)), key=lambda v: v[0])
        sure, found = best
        if not found:
            return 0, None
        kind, hinge, side = found
        return sure, {'type': kind, 'side': side, **({'hinge': hinge} if hinge else {})}


def draft(args):
    doubts = []
    path = Path(args.plan)
    texts, page = [], None
    if path.suffix.lower() == '.pdf':
        page = Page(path, args.page)
        texts = page.texts()
        found = page.scale(texts)
        scale = args.scale or (found and found[0])
        if not scale:
            raise SystemExit('No scale: fewer than three dimensions agree. Give --scale, in points of the PDF to a metre, or --wide for a picture.')
        if not args.scale:
            print(f'Scale: {scale:.2f} points to a metre; {found[1]} of {found[2]} different dimensions agree')
        image = page.picture(scale)
    else:
        image = Image.open(path).convert('L')
        scale = 1
    grey = np.array(image)
    k = PX / scale
    if page:
        ways = {'solid': lambda: nd.binary_opening(grey < 110, np.ones((7, 7))), 'hatched': lambda: page.hatched(grey.shape, k), 'two lines': lambda: page.between(grey.shape, k)}
        for kind, find in ways.items():
            solid = house(find())
            if solid is not None:
                break
        else:
            raise SystemExit('No walls found. If the page is a scan, save it as a picture and give --wide.')
    if not page:
        if not args.wide:
            raise SystemExit('A picture has no scale: give --wide, the metres from the outside of its leftmost wall to the outside of its rightmost one.')
        # Walls are the thick dark strokes. Arrows and frames are thick too, so the scale is
        # measured again on what turned out to be the house.
        kind, k, original = 'solid', PX * args.wide / image.width, image
        for _ in range(4):
            image = original.resize((round(original.width * k), round(original.height * k)), Image.LANCZOS)
            grey = np.array(image)
            solid = house(nd.binary_opening(grey < 128, np.ones((max(5, int(args.stroke * k)),) * 2)))
            if solid is None:
                raise SystemExit('No walls found. Is --stroke right, and is the picture straight?')
            xs = [v for p in strips(solid) for v in ((p[1] - p[2], p[1] + p[2]) if p[0] else p[3:])]
            change = args.wide * PX / (max(xs) - min(xs))
            k *= change
            if abs(change - 1) < 0.003:
                break

    # The way the text reads is up, unless told otherwise.
    turn = args.turn
    if turn is None:
        ways = Counter(t['way'] for t in texts if use_of(t['text']))
        turn = {(1, 0): 0, (0, 1): 90, (-1, 0): 180, (0, -1): 270}[ways.most_common(1)[0][0]] if ways else 0
    times = turn // 90
    h, w = grey.shape
    def turned(x, y):
        for n in range(times):
            x, y = y, (w if n % 2 == 0 else h) - x
        return x, y
    grey, solid = np.rot90(grey, times), np.rot90(solid, times)
    print(f'Walls: {kind}. Turned {turn} degrees to the left; the street should now be at the bottom')

    reader = Reader(grey < 190, solid)
    if not reader.pieces:
        raise SystemExit('No walls found.')
    lost = reader.drop_islands()
    if lost:
        doubts.append(f'{lost} solid shapes that touch no wall were left out: check that none was a wall')
    walls = reader.walls()
    walls = join(walls)

    rooms, dividers, walls = find_rooms(walls, texts, turned, k, grey.shape, doubts)
    write(args, walls, rooms, dividers, grey, doubts)


def join(walls):
    """Ends meet the middle line of the wall they run into, and near-equal lines become equal."""
    for w in walls:
        for end in ('from', 'to'):
            near = [o for o in walls if o['upright'] != w['upright'] and abs(o['at'] - w[end]) <= o['half'] + 8 and o['from'] - 12 <= w['at'] <= o['to'] + 12]
            if near:
                w[end] = min(near, key=lambda o: abs(o['at'] - w[end]))['at']
    return [w for w in walls if w['to'] - w['from'] > STUB * PX]


def paint(walls, shape, leave=()):
    grid = np.zeros(shape, bool)
    for w in walls:
        spans = [[w['from'] - (0 if w['open'] else 0), w['to']]]
        for o in w['open']:
            if id(o) in leave:
                spans = [s for a, b in spans for s in ([a, o['from']], [o['to'], b]) if s[1] > s[0]]
        for a, b in spans:
            cut = (slice(int(w['at'] - w['half']), int(w['at'] + w['half']) + 1), slice(int(a - w['half']), int(b + w['half']) + 1))
            grid[cut[::-1] if w['upright'] else cut] = True
    return grid


def find_rooms(walls, texts, turned, k, shape, doubts):
    def regions(ws):
        labels, n = nd.label(~paint(ws, shape))
        return labels, labels[0, 0], n
    def sides(w, labels, o=None):
        mid = ((o['from'] + o['to']) if o else (w['from'] + w['to'])) / 2
        out = []
        for s in (-1, 1):
            a = int(w['at'] + s * (w['half'] + 5))
            out.append(labels[int(mid), a] if w['upright'] else labels[a, int(mid)])
        return out
    labels, outside, _ = regions(walls)
    # An archway between the garden and the garden is no opening: the wall ends there.
    split = []
    for w in walls:
        parts, start = [], w['from']
        keep = []
        for o in w['open']:
            if o['type'] == 'arch' and sides(w, labels, o) == [outside, outside]:
                parts.append({**w, 'from': start, 'to': o['from'], 'open': keep})
                start, keep = o['to'], []
            else:
                keep.append(o)
        parts.append({**w, 'from': start, 'to': w['to'], 'open': keep})
        split += [p for p in parts if p['to'] - p['from'] > STUB * PX]
    walls = join(split)
    labels, outside, count = regions(walls)

    names = {}
    for t in texts:
        use = use_of(t['text'])
        x, y = turned(t['x'] * k, t['y'] * k)
        if use and 0 <= x < shape[1] and 0 <= y < shape[0] and labels[int(y), int(x)] not in (0, outside):
            names.setdefault(labels[int(y), int(x)], []).append({'text': t['text'], 'use': use, 'x': x, 'y': y})
    rooms, dividers = [], []
    sizes = np.bincount(labels.ravel(), minlength=count + 1) / PX ** 2
    for n in range(1, count + 1):
        if n == outside or sizes[n] < 0.6:
            continue
        found = []
        for t in names.get(n, []):  # one name in two languages is one name; prefer the Latin one
            twin = next((f for f in found if f['use'] == t['use'] and math.hypot(f['x'] - t['x'], f['y'] - t['y']) < 1.2 * PX), None)
            if not twin:
                found.append(t)
            elif re.search('[A-Za-z]', t['text']) and not re.search('[A-Za-z]', twin['text']):
                twin['text'] = t['text']
        region = labels == n
        if not found:
            deep = nd.distance_transform_edt(region)
            y, x = np.unravel_index(deep.argmax(), deep.shape)
            doubts.append(f'A room of {sizes[n]:.1f} m2 has no name in the drawing: say what it is')
            found = [{'text': f'Room {len(rooms) + 1}', 'use': 'hall', 'x': x, 'y': y}]
        kept = []
        for t in found:  # a line halfway between two names in one space
            clash = [f for f in kept if nd.label(region)[0][int(f['y']), int(f['x'])] == nd.label(region)[0][int(t['y']), int(t['x'])]]
            for f in clash:
                across = abs(f['x'] - t['x']) > abs(f['y'] - t['y'])
                at = int((f['x'] + t['x']) / 2 if across else (f['y'] + t['y']) / 2)
                line = region[:, at] if across else region[at]
                runs, _ = nd.label(line)
                mark = runs[int((f['y'] + t['y']) / 2 if across else (f['x'] + t['x']) / 2)]
                if mark:
                    run = np.where(runs == mark)[0]
                    dividers.append({'upright': across, 'at': at, 'from': run[0] - 12, 'to': run[-1] + 13})
                    region = region.copy()
                    region[(run, at) if across else (at, run)] = False
                doubts.append(f'"{f["text"]}" and "{t["text"]}" share one open space: check the divider between them')
            parts = nd.label(region)[0]
            if any(parts[int(f['y']), int(f['x'])] == parts[int(t['y']), int(t['x'])] for f in kept):
                doubts.append(f'"{t["text"]}" was left out: no divider parts it from the rest of its space')
                continue
            kept.append(t)
        rooms += kept
    for w in walls:
        both = sides(w, labels)
        spots = [labels[(int(m), a) if w['upright'] else (a, int(m))] for m in np.linspace(w['from'] + 15, w['to'] - 15, 9) for a in (int(w['at'] - w['half'] - 5), int(w['at'] + w['half'] + 5))]
        w['outer'] = outside in spots
        for o in w['open']:
            o['sides'] = sides(w, labels, o)
            o['out'] = outside in o['sides']
    return rooms, dividers, walls


def write(args, walls, rooms, dividers, grey, doubts):
    left = min([w['at'] for w in walls if w['upright']])
    right = max([w['at'] for w in walls if w['upright']])
    low = max([w['at'] for w in walls if not w['upright']])
    high = min([w['at'] for w in walls if not w['upright']])
    X = lambda v: round((v - left) / PX, 2)
    Y = lambda v: round((low - v) / PX, 2)
    fronts = [(o['type'] not in ('door', 'double'), -(w['at'] if not w['upright'] else (o['from'] + o['to']) / 2), id(o)) for w in walls for o in w['open'] if o['out'] and o['type'] != 'window']
    front = min(fronts)[2] if fronts else None
    if not fronts:
        doubts.append('No front door was found: mark one door with "front": true')
    out = []
    for w in sorted(walls, key=lambda w: (not w['outer'], w['upright'], w['at'])):
        up = w['upright']
        along = Y if up else X
        ends = sorted([along(w['from']), along(w['to'])])
        item = {('x' if up else 'y'): (X if up else Y)(w['at']), 'from': ends[0], 'to': ends[1]}
        if w['outer']:
            item['outer'] = True
        thick = round(w['half'] * 2 / PX, 2)
        if abs(thick - (0.2 if w['outer'] else 0.1)) > 0.02:
            item['thick'] = thick
        opens = []
        for o in w['open']:
            a, b = sorted([along(o['from']), along(o['to'])])
            entry = {'type': o['type'], 'from': a, 'to': b}
            where = f'{"x" if up else "y"} {item["x" if up else "y"]}, {a} to {b}'
            if o['type'] in ('door', 'double'):
                if 'hinge' in o:  # y counts up in the plan and down in the picture
                    entry['hinge'] = {'from': 'to', 'to': 'from'}[o['hinge']] if up else o['hinge']
                entry['swing'] = o['side'] if up else -o['side']
            if o['type'] == 'arch' and o['out']:
                entry.update(type='door', hinge='from', swing=1)
                doubts.append(f'An opening to the outside with no door drawn in it ({where}): made a door')
            elif o['type'] == 'arch':
                doubts.append(f'An opening with nothing drawn in it ({where}): made an archway')
            if o['type'] == 'window' and not o['out']:
                entry['type'] = 'arch'
                doubts.append(f'Lines like a window between two rooms ({where}): taken for a sliding door and made an archway')
            if id(o) == front:
                entry['front'] = True
                doubts.append(f'The front door is taken to be the one at {where}')
            opens.append(entry)
        if opens:
            item['open'] = sorted(opens, key=lambda e: e['from'])
        out.append(item)
    labels = Counter(r['text'] for r in rooms)
    seen = Counter()
    listed = []
    for r in sorted(rooms, key=lambda r: -r['y']):
        entry = {'label': r['text']}
        if labels[r['text']] > 1:
            seen[r['text']] += 1
            entry['name'] = f'{r["text"]} {seen[r["text"]]}'
        listed.append({**entry, 'use': r['use'], 'at': [X(r['x']), Y(r['y'])]})
    margin = 0.5
    wide, deep = (right - left) / PX, (low - high) / PX
    plan = {
        'source': 'TODO: who drew it, and the licence', 'name': args.id.replace('-', ' ').capitalize(), 'about': 'TODO: a line of welcome', 'style': 'warm',
        'unit': 1, 'origin': [5, 7], 'site': {'width': round(wide + 10, 1), 'depth': round(deep + 13, 1)}, 'ground': -0.3,
        'defaults': {'ceiling': 2.8, 'doorHead': 2.1, 'windowSill': 0.9, 'windowHead': 2.2, 'smallSill': 1.5},
        'drawing': {'image': f'plans/{args.id}.png', 'area': [-margin, round(wide + margin, 2), -margin, round(deep + margin, 2)]},
        'walls': out,
        'dividers': [{('x' if d['upright'] else 'y'): (X if d['upright'] else Y)(d['at']), 'from': min((Y if d['upright'] else X)(v) for v in (d['from'], d['to'])), 'to': max((Y if d['upright'] else X)(v) for v in (d['from'], d['to']))} for d in dividers],
        'rooms': listed, 'porches': [],
    }
    folder = Path(args.out) if args.out else ROOT
    target = folder / 'tools/house/plans' / f'{args.id}.json'
    if target.exists() and not args.force:
        raise SystemExit(f'{target} exists: give --force to draft it again')
    for f in (target, folder / 'plans/x', folder / '.blender/x'):
        f.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(as_text(plan), encoding='utf-8')
    m = int(margin * PX)
    box = (int(left) - m, int(high) - m, int(right) + m, int(low) + m)
    picture = Image.fromarray(grey).crop(box)
    picture.save(folder / 'plans' / f'{args.id}.png', optimize=True)
    check = folder / '.blender' / f'{args.id}-check.png'
    sketch(picture, walls, rooms, dividers, box).save(check)
    print(f'{len(out)} walls, {sum(len(w["open"]) for w in walls)} openings, {len(rooms)} rooms, {wide:.2f} by {deep:.2f} m\nWrote {target}\nCompare {check}')
    print('Not sure of:' if doubts else 'Nothing in doubt.')
    for d in doubts:
        print(f'  - {d}')
    print('The style is set to "warm" and the roof is flat: pick a style, a roof and a look that suit the house. See docs/new-house.md.')
    print('The site is public: nothing with a name, an address or a phone number may stay in the picture of the plan.')


def sketch(picture, walls, rooms, dividers, box):
    """What was understood, in colour over the drawing."""
    image = picture.convert('RGB')
    pen = ImageDraw.Draw(image, 'RGBA')
    def area(w, a, b, half, colour):
        r = [w['at'] - half, a, w['at'] + half, b] if w['upright'] else [a, w['at'] - half, b, w['at'] + half]
        pen.rectangle([r[0] - box[0], r[1] - box[1], r[2] - box[0], r[3] - box[1]], fill=colour)
    colours = {'door': (0, 160, 60, 170), 'double': (0, 160, 60, 170), 'window': (30, 110, 255, 170), 'arch': (255, 150, 0, 170)}
    for w in walls:
        area(w, w['from'], w['to'], w['half'], (220, 30, 30, 110))
        for o in w['open']:
            area(w, o['from'], o['to'], w['half'] + 4, colours[o['type']])
    for d in dividers:
        area(d, d['from'], d['to'], 2, (200, 0, 200, 220))
    for r in rooms:
        pen.text((r['x'] - box[0] - 40, r['y'] - box[1] + 12), f'{r["text"]} ({r["use"]})'.encode('ascii', 'replace').decode(), fill=(160, 0, 160, 255), font_size=20)
    return image


def as_text(plan):
    """One wall and one room to a line, as the plans traced by hand."""
    parts = []
    for key, value in plan.items():
        if isinstance(value, list) and value and isinstance(value[0], dict):
            parts.append(f'  "{key}": [\n' + ',\n'.join('    ' + json.dumps(v, ensure_ascii=False) for v in value) + '\n  ]')
        else:
            parts.append(f'  "{key}": {json.dumps(value, ensure_ascii=False)}')
    return '{\n' + ',\n'.join(parts) + '\n}\n'


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('plan', help='the PDF, or a picture (.png, .jpg)')
    p.add_argument('--id', required=True, help='the short name of the house')
    p.add_argument('--page', type=int, default=1)
    p.add_argument('--turn', type=int, choices=[0, 90, 180, 270], help='degrees to the left that put the street at the bottom')
    p.add_argument('--scale', type=float, help='points of the PDF to a metre, if its dimensions cannot be read')
    p.add_argument('--wide', type=float, help='for a picture: metres from the outside of the leftmost wall to the outside of the rightmost one')
    p.add_argument('--stroke', type=int, default=6, help='for a picture: pixels across the thinnest wall')
    p.add_argument('--out', help='another folder to write to')
    p.add_argument('--force', action='store_true')
    draft(p.parse_args())
