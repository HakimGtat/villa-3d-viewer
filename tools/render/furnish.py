"""Puts the furniture of the villa's room pictures into the rooms of any house.

outside.py --room calls `furnish`. Each piece in the house's data file that is listed in PIECES is built
here in full detail where the page has its simpler one; anything else stays as the page shows it.
Needs the cloth that room_soft.py makes, once."""
import math
from types import SimpleNamespace

import bpy  # first: outside Blender itself, it is what makes the other modules known

import room_kit as k
import room_things as t
from room_kit import box, group, lathe, rod
from room_shell import Shell
from rooms import Look

HUNG = k.CEILING - 0.03  # how long room_soft.py made the curtains
TOP = 0.94  # kitchen worktops
PIECES = {}


def piece(*types):
    def keep(build):
        PIECES.update({name: build for name in types})
        return build
    return keep


def id_of(item):
    return f"{item['type']}@{item['x']:g},{item['y']:g}"


class Kit:
    """What the pieces are made of, and the height of the rooms they stand in."""

    def __init__(self, ceiling, style):
        self.ceiling, self.style = ceiling, style
        self.look = Look()
        self.black = k.solid("Black powder coat", "#232221", 0.48, grain=0.25, grain_size=1400, spec=0.45)
        self.front = k.solid("Painted fronts", "#E2DED4", 0.42, drift=0.015, spec=0.4)
        self.kitchen = k.solid("Kitchen fronts", "#5F7686", 0.42, drift=0.015, spec=0.4)
        self.inside = k.solid("Unit inside", "#24211f", 0.8)
        self.gloss = k.solid("Oven glass", "#191817", 0.06, spec=0.6, drift=0.0, smudge=0.04)
        self.steel = k.solid("Brushed steel", "#a9a7a2", 0.3, 1.0)
        self.accent = k.scan("Blue linen", "rough_linen", 0.27, "#6F8796", contrast=1.5, relief=1.1, sheen=0.15, spec=0.2)
        self.washed = k.scan("Washed linen", "rough_linen", 0.27, "#E0DACE", contrast=1.7, relief=1.3, sheen=0.15, spec=0.2, crumple=0.9)
        self.pillow = k.scan("Pillow linen", "rough_linen", 0.27, "#D3CCBE", contrast=1.7, relief=1.3, sheen=0.15, spec=0.2, crumple=0.8)
        self.cloth = k.scan("Sofa linen", "curly_teddy_natural", 0.35, style["sofa"], contrast=1.5, relief=1.6, sheen=0.25, spec=0.1, drift=0.05)


def furnish(items, ceiling, wood=(), unseen=(), walls=(), style=None, hung=()):
    """Builds what it can and returns the ids of those pieces, so that the page's own are left out.
    `wood`: the rectangles that get a floor of single boards.
    `style`: the colours, wall art and rug of the scene (scenes.py).
    `hung`: ids of all the wall art in the house, so that each room gets another picture.
    `unseen`: ids of pieces that stand in the way of the camera. They still cast light and shadow."""
    kit, made = Kit(ceiling, style), set()
    kit.walls, kit.hung = walls, hung
    for r in wood:
        Shell.boards(None, *r, "x", color="#B3926B").location.z += 0.012  # just over the page's floor
    for item in items:
        build = PIECES.get(item["type"])
        if not build:
            continue
        built = group(build(kit, item), (item["x"], item["y"], 0), item["rot"])
        for o in built if id_of(item) in unseen else []:
            o.visible_camera = False
        made.add(id_of(item))
    return made


# Each of these builds one piece about the origin, its front towards -y, and returns its objects.

@piece("sofa")
def sofa(kit, item):
    l, arm, count = kit.look, 0.17, 3 if item.get("w", 2.2) > 1.9 else 2
    wide = (item.get("w", 2.2) - 2 * arm) / (0.8 * count)
    half, seat = 0.4 * wide * count, 0.405
    out = t.sofa(kit.cloth, l.black_oak, wide, count)
    out += t.cushion("cushion60a", l.nubby, (-half + 0.27, -0.02, seat), 7, 21) + t.cushion("cushion50b", kit.accent, (-half + 0.58, -0.13, seat), -9, 25, 3)
    out += t.cushion("cushion60b", l.nubby, (half - 0.29, -0.02, seat), -8, 20)
    return out + group(t.soft("sofathrow", l.charcoal), (half + arm / 2, 0.05, 0), 180)


@piece("coffeeTable", "roundCoffeeTable", "blackTable")
def coffee_table(kit, item):
    return group(t.round_table(kit.look.oak, kit.look.oak, 0.47, 0.378), (0, 0, 0.012))


@piece("rug", "rugBerber", "rugClassic", "rugKilim")
def rug(kit, item):
    w, d = item.get("w", 2), item.get("d", 3)
    turned = item["rot"] % 180 == 90
    a, b = (d / 2, w / 2) if turned else (w / 2, d / 2)
    x, y = item["x"], item["y"]
    plain = item["type"] == "rug"
    pattern = None if plain else t.bands(0.56, 0.2, offset=y - b + 0.3) if kit.style["rug"] == "bands" else t.diamonds(0.62, 0.016, middle=x) if item["type"] == "rugBerber" else t.lines(0.95, 0.95, 0.013, offset=(x - a + 0.3, y - b + 0.48))
    # The pattern is drawn in the room, so the rug is laid there and turned back for `furnish`.
    made = t.rug(x - a, x + a, y - b, y + b, "#E4DDCF", line=kit.style["line"], pattern=pattern, density=70000, seed=int(x * 10))
    return group(group(made, (-x, -y, 0.01)), (0, 0, 0), -item["rot"])


@piece("diningTable")
def dining_table(kit, item):
    return t.rect_table(kit.look.oak, item.get("d", 2.2), item.get("w", 1.0), legs=kit.look.round_oak)


@piece("chair")
def chair(kit, item):
    if not hasattr(kit, "chair"):
        kit.chair = t.dining_chair(kit.look.black_oak, k.solid("Paper cord", "#CBBFA6", 0.75, grain=0.4, grain_size=500, drift=0.08))
        for o in kit.chair:
            o.hide_render = True
    new = k.copy(kit.chair)
    for o in new:
        o.hide_render = False
    return group(new, (0, 0, 0), (hash((item["x"], item["y"])) % 9) - 4)


@piece("linearLight")
def linear_light(kit, item):
    return t.linear_lamp(kit.black, k.glow("Lamp strip", "#ffe2bd", 2.0), min(1.55, item.get("d", 1.6)), 1.58, kit.ceiling)


@piece("floorLamp")
def floor_lamp(kit, item):
    return t.floor_lamp(kit.black)


@piece("tableLamp")
def table_lamp(kit, item):
    return group(t.table_lamp(kit.look.clay, kit.look.brass, 0.42, r=0.13), (0, 0, 0.5))


@piece("bed", "singleBed")
def bed(kit, item):
    l = kit.look
    w = item.get("w", 1.8 if item["type"] == "bed" else 0.95)
    part = w / 1.8  # the cloth was made for a bed of 1.8 m
    y, long = -0.03, 0.965
    out = []
    for i, n in ((i, max(2, round(w / 0.5))) for i in range(max(2, round(w / 0.5)))):
        a, b = -w / 2 - 0.06 + (w + 0.12) * i / n, -w / 2 - 0.06 + (w + 0.12) * (i + 1) / n
        out.append(box("Headboard", a + 0.001, b - 0.001, 0.985, 1.02, 0.07, 1.0, l.oak, 0.003))
    out += t.padded("Headboard pad", -w / 2, w / 2, 0.925, 0.985, 0.2, 0.9, l.nubby, 0.028, 0.005, seed=5)
    out += [box("Bed base", -w / 2 - 0.05, w / 2 + 0.05, -1.03, 0.93, 0.10, 0.27, l.nubby, 0.012), box("Bed foot", -w / 2 + 0.08, w / 2 - 0.08, -0.92, 0.85, 0, 0.1, kit.black, 0)]
    out += t.padded("Mattress", -w / 2, w / 2, -1.0, 0.93, 0.25, 0.50, kit.washed, 0.05, 0.004)
    for name, cloth, z in (("duvet", kit.washed, 0), ("fold", kit.pillow, -0.012), ("bedthrow", kit.accent, 0.012)):
        out += t.soft(name, cloth, (0, y, z), scale=(part, long, 1))
    spots = (-0.46, 0.46) if w > 1.3 else (0,)
    for i, x in enumerate(spots):
        x *= min(1, part * 1.05)
        small = min(1, w / (0.8 * len(spots)))
        out += t.soft(f"sleep{1 + i}", kit.pillow, (x, 0.72, 0.76), 2 - 5 * i, (small, 1, 1), tilt=68 - 2 * i)
        out += t.soft(f"sleep{3 + i}", kit.washed, (x + 0.02, 0.53, 0.735), -4 + 9 * i, (small, 1, 1), tilt=52, roll=2)
    return out


@piece("nightstand")
def nightstand(kit, item):
    oak = kit.look.oak
    out = [box("Nightstand", -0.23, 0.23, -0.19, 0.2, 0.2, 0.5, oak, 0.004)]
    for z in (0.215, 0.358):
        out += [box("Drawer", -0.215, 0.215, -0.206, -0.19, z, z + 0.128, oak, 0.003), lathe("Knob", [(0, 0), (0.008, 0), (0.008, 0.012), (0.013, 0.016), (0.012, 0.022), (0, 0.023)], (0, 0, 0), kit.look.brass, 32)]
        out[-1].matrix_world = k.Matrix.Translation((0, -0.206, z + 0.064)) @ k.Matrix.Rotation(math.pi / 2, 4, "X")
    return out + [t.taper_leg("Nightstand leg", [(sx * 0.205, sy * 0.165, 0), (sx * 0.19, sy * 0.15, 0.2)], [0.011, 0.016], kit.look.round_oak) for sx in (-1, 1) for sy in (-1, 1)]


@piece("wallArt", "wallArtWide")
def wall_art(kit, item):
    kinds = kit.style["art"]
    kind = kinds[kit.hung.index(id_of(item)) % len(kinds)]  # not the same picture in every room
    wide = item["type"] == "wallArtWide"
    w, h = (1.05, 0.75) if wide else (0.6, 0.8)
    print_ = t.painting(f"{kind}-{'wide' if wide else 'tall'}", high=1000 if wide else 1600, wide=1400 if wide else 1200, seed=17, kind=kind)
    return Shell.canvas(SimpleNamespace(black=kit.black), "Picture", 0, 0.014, 1.6, w, h, "y-", print_, kit.look.oak, mat=0.07)


@piece("curtain")
def curtain(kit, item):
    l, w = kit.look, item.get("w", 3.0)
    tall = (kit.ceiling - 0.03) / HUNG
    out = [box("Curtain track", -w / 2, w / 2, -0.012, 0.006, kit.ceiling - 0.018, kit.ceiling - 0.002, kit.black, 0.001)]
    for i, side in enumerate((-1, 1)):
        out += t.soft(f"sheer{1 + i}", l.day_sheer, (side * (w / 2 - 0.38), 0.03, 0), 180, (0.5, 0.45, tall))
        out += t.soft(f"drape{1 + i}", l.drape, (side * (w / 2 - 0.2), -0.045, 0), 180, (0.8, 0.7, tall))
    return out


# Kitchens and cupboards, with framed doors

def door(kit, a, b, z0, z1, y, pull=None, rail=0.065, paint=None):
    """A framed door or drawer whose face is at `y`. `pull` is where its handle sits: left, right or top."""
    a, b, z0, z1 = a + 0.0015, b - 0.0015, z0 + 0.0015, z1 - 0.0015
    m = paint or kit.front
    out = [box("Door panel", a + 0.01, b - 0.01, y + 0.009, y + 0.02, z0 + 0.01, z1 - 0.01, m, 0)]
    for r in ((a, a + rail, z0, z1), (b - rail, b, z0, z1), (a + rail, b - rail, z0, z0 + rail), (a + rail, b - rail, z1 - rail, z1)):
        out.append(box("Door frame", r[0], r[1], y, y + 0.02, r[2], r[3], m, 0.0015))
    if pull:
        x, z = {"left": (a + rail / 2, z1 - 0.13 if z1 < 1 else 1.05), "right": (b - rail / 2, z1 - 0.13 if z1 < 1 else 1.05), "top": ((a + b) / 2, z1 - rail / 2)}[pull]
        ends = ((x - 0.06, z), (x + 0.06, z)) if pull == "top" else ((x, z - 0.06), (x, z + 0.06))
        out.append(rod("Pull", (ends[0][0], y - 0.026, ends[0][1]), (ends[1][0], y - 0.026, ends[1][1]), 0.0055, kit.look.brass))
        out += [rod("Pull foot", (px, y - 0.026, pz), (px, y + 0.002, pz), 0.004, kit.look.brass) for px, pz in ((ends[0][0] * 0.8 + ends[1][0] * 0.2, ends[0][1] * 0.8 + ends[1][1] * 0.2), (ends[0][0] * 0.2 + ends[1][0] * 0.8, ends[0][1] * 0.2 + ends[1][1] * 0.8))]
    return out


def base_units(kit, w):
    n = max(1, round(w / 0.5))
    out = [box("Unit", -w / 2 + 0.01, w / 2 - 0.01, -0.278, 0.298, 0.102, 0.896, kit.inside, 0), box("Unit foot", -w / 2 + 0.02, w / 2 - 0.02, -0.23, 0.3, 0, 0.1, kit.kitchen, 0)]
    for s in (-1, 1):
        a, b = sorted((s * w / 2, s * (w / 2 - 0.016)))
        out.append(box("Unit side", a, b, -0.279, 0.3, 0.1, 0.898, kit.kitchen, 0.001))
    for i in range(n):
        a, b = -w / 2 + w * i / n, -w / 2 + w * (i + 1) / n
        if i % 3 == 2 or n == 1:
            edges = (0.1, 0.38, 0.66, 0.895)
            for z0, z1 in zip(edges, edges[1:]):
                out += door(kit, a, b, z0, z1, -0.3, "top", 0.05, kit.kitchen)
        else:
            out += door(kit, a, b, 0.1, 0.895, -0.3, "left" if i % 3 else "right", paint=kit.kitchen)
    return out


def bare_wall(kit, item, w):
    """The longest stretch of wall above a counter without a window, along the counter."""
    turn = math.radians(item["rot"])
    along = (round(math.cos(turn)), round(math.sin(turn)))
    taken = []
    for wall in kit.walls:
        x0, x1, y0, y1 = wall["r"]
        runs_x = x1 - x0 > y1 - y0
        if runs_x != bool(along[0]) or min(abs(v - item["y" if runs_x else "x"]) for v in ((y0, y1) if runs_x else (x0, x1))) > 0.45:
            continue
        for hole in wall.get("open", []):
            taken.append(sorted((hole[end] - item["x" if runs_x else "y"]) * (along[0] + along[1]) for end in ("from", "to")))
    best, start = (0, 0), -w / 2
    for a, b in [*sorted(taken), (w / 2, w / 2)]:
        best = max(best, (start, min(a, w / 2)), key=lambda r: r[1] - r[0])
        start = max(start, b)
    return best


def above_counter(kit, item, w):
    """Oak shelves with crockery on the bare wall, boards below them, and a vase at the other end."""
    a, b = bare_wall(kit, item, w)
    if b - a < 0.6:
        return still_life(kit, -w / 2 + 0.38) + [bowl(kit, w / 2 - 0.5, 0.02)]
    oak, clay, middle = kit.look.oak, kit.look.clay, (a + b) / 2
    wide = min(0.95, b - a - 0.16)
    out = []
    for z in (1.42, 1.78):
        out.append(box("Shelf", middle - wide / 2, middle + wide / 2, 0.06, 0.299, z, z + 0.03, oak, 0.003))
        out += [box("Bracket", x - 0.008, x + 0.008, 0.09, 0.299, z - 0.014, z, kit.look.brass, 0.002) for x in (middle - wide * 0.36, middle + wide * 0.36)]
    left, low, high = middle - wide / 2, 1.45, 1.81
    plate = [(0, 0), (0.07, 0), (0.075, 0.003), (0.125, 0.014), (0.124, 0.017), (0.072, 0.007), (0, 0.005)]
    out += [lathe("Plate", plate, (left + 0.17, 0.17, low + 0.011 * i), clay, 96) for i in range(6)]
    cup = [(0, 0), (0.026, 0), (0.03, 0.004), (0.041, 0.05), (0.042, 0.075), (0.039, 0.075), (0.037, 0.05), (0.027, 0.008), (0, 0.007)]
    blue = k.solid("Blue glaze", "#54707f", 0.25, spec=0.6, drift=0.06)
    out += [lathe("Cup", cup, (left + x, y, low), blue if i % 2 else clay, 64) for i, (x, y) in enumerate(((0.40, 0.15), (0.50, 0.20), (0.60, 0.15)))]
    jar = [(0, 0), (0.05, 0), (0.055, 0.005), (0.055, 0.12), (0.05, 0.13), (0.052, 0.135), (0.052, 0.155), (0.012, 0.16), (0.014, 0.18), (0, 0.184)]
    out += [lathe("Jar", jar, (left + 0.15, 0.17, high), clay, 96), lathe("Jar", [(r * 0.85, z * 0.8) for r, z in jar], (left + 0.29, 0.18, high), blue, 96)]
    pile = [(0, 0), (0.04, 0), (0.045, 0.004), (0.078, 0.05), (0.075, 0.051), (0.042, 0.01), (0, 0.008)]
    out += [lathe("Small bowl", pile, (left + 0.56, 0.17, high + 0.02 * i), blue if i == 1 else clay, 96) for i in range(4)]
    for i, (x, tall, broad) in enumerate(((-0.14, 0.36, 0.25), (0.0, 0.28, 0.2))):
        board = box("Board", -broad / 2, broad / 2, -0.009, 0.009, 0, tall, oak, 0.005)
        out += group([board], (middle + x, 0.232 - 0.03 * i, TOP), 0)
        board.matrix_world = board.matrix_world @ k.Matrix.Rotation(math.radians(-7), 4, "X")
    way = 1 if middle < 0 else -1
    things = still_life(kit, 0)
    return out + group(things, (way * (w / 2 - 0.36) - (0.3 if way > 0 else 0), 0, 0)) + [bowl(kit, middle + 0.28, 0.0)]


@piece("counter")
def counter(kit, item):
    """Base units with a stone top, a deep sink and a tap. Counters stand under windows, so nothing tall."""
    w, stone = item.get("w", 3.0), kit.look.white_stone
    out = base_units(kit, w)
    x0, x1, y0, y1 = -0.36, 0.36, -0.2, 0.16
    for r in ((-w / 2 - 0.01, x0, -0.32, 0.3), (x1, w / 2 + 0.01, -0.32, 0.3), (x0, x1, -0.32, y0), (x0, x1, y1, 0.3)):
        out.append(box("Worktop", *r, TOP - 0.034, TOP, stone, 0.002))
    out.append(box("Upstand", -w / 2 - 0.01, w / 2 + 0.01, 0.285, 0.3, TOP, TOP + 0.055, stone, 0.001))
    basin = k.solid("White sink", "#e6e3db", 0.15, spec=0.6)
    out.append(box("Sink floor", x0, x1, y0, y1, 0.70, 0.71, basin, 0))
    for r in ((x0 - 0.01, x0 + 0.001, y0, y1), (x1 - 0.001, x1 + 0.01, y0, y1), (x0, x1, y0 - 0.01, y0 + 0.001), (x0, x1, y1 - 0.001, y1 + 0.01)):
        out.append(box("Sink wall", *r, 0.70, TOP - 0.034, basin, 0))
    brass = kit.look.brass
    out.append(lathe("Tap foot", [(0, 0), (0.024, 0), (0.024, 0.008), (0.015, 0.01), (0.015, 0.05), (0, 0.05)], (0, 0.22, TOP), brass, 48, subdivide=0))
    out.append(k.tube("Tap", k.bent([(0, 0.22, TOP), (0, 0.22, TOP + 0.32), (0, 0.02, TOP + 0.32), (0, 0.02, TOP + 0.22)], 0.09, 10), 0.0105, brass, smooth=False))
    out.append(rod("Tap lever", (0.012, 0.22, TOP + 0.04), (0.075, 0.22, TOP + 0.05), 0.0045, brass))
    mat = dict(item, type="rug", w=min(2.0, w - 0.6), d=0.7)  # a runner to stand on
    return out + above_counter(kit, item, w) + group(rug(kit, mat), (0, -0.78, 0))


def bowl(kit, x, y):
    return lathe("Bowl", [(0, 0), (0.05, 0), (0.055, 0.006), (0.10, 0.045), (0.135, 0.085), (0.131, 0.086), (0.095, 0.05), (0.05, 0.014), (0, 0.012)], (x, y, TOP), kit.look.clay, 96)


def still_life(kit, x):
    """A tall vase with dried grass, a bottle and a small pot."""
    vase = [(0, 0), (0.05, 0), (0.07, 0.02), (0.085, 0.09), (0.07, 0.17), (0.035, 0.22), (0.03, 0.25), (0.036, 0.262), (0.031, 0.262), (0.025, 0.25), (0.028, 0.21), (0, 0.2)]
    out = [lathe("Vase", vase, (x, 0.12, TOP), kit.look.clay, 96)] + t.dry_grass((x, 0.12, TOP + 0.2), 0.42, 7, seed=21, spread=0.25)
    out.append(lathe("Oil", [(0, 0), (0.03, 0), (0.033, 0.004), (0.033, 0.15), (0.028, 0.175), (0.012, 0.2), (0.0105, 0.245), (0.013, 0.247), (0.013, 0.258), (0, 0.258)], (x + 0.2, 0.16, TOP), k.solid("Dark bottle", "#1f2119", 0.08, spec=0.6, smudge=0.05), 64))
    return out + [lathe("Salt", [(0, 0), (0.036, 0), (0.04, 0.004), (0.041, 0.055), (0.036, 0.062), (0.033, 0.056), (0.032, 0.012), (0, 0.012)], (x + 0.29, 0.13, TOP), kit.look.clay, 64)]


@piece("kitchenUnits")
def kitchen_units(kit, item):
    w, stone = item.get("w", 1.8), kit.look.white_stone
    out = base_units(kit, w) + [box("Worktop", -w / 2 - 0.004, w / 2 + 0.004, -0.32, 0.3, TOP - 0.034, TOP, stone, 0.002), box("Splashback", -w / 2, w / 2, 0.286, 0.3, TOP, 1.5, stone, 0.001)]
    oak = kit.look.oak
    for i, (x, high, wide) in enumerate(((-w / 2 + 0.22, 0.36, 0.25), (-w / 2 + 0.36, 0.28, 0.21))):
        board = box("Board", -wide / 2, wide / 2, -0.009, 0.009, 0, high, oak, 0.005)
        out += group([board], (x, 0.235 - 0.03 * i, TOP), 0)
        board.matrix_world = board.matrix_world @ k.Matrix.Rotation(math.radians(-7), 4, "X")
    return out + ([bowl(kit, w / 2 - 0.22, -0.02)] if w > 0.7 else [])


@piece("oven")
def cooker(kit, item):
    """A freestanding cooker under a boarded hood."""
    g, steel, c = kit.gloss, kit.steel, kit.ceiling
    out = [box("Cooker", -0.297, 0.297, -0.29, 0.3, 0.09, TOP - 0.012, steel, 0.003), box("Cooker foot", -0.27, 0.27, -0.24, 0.29, 0, 0.09, kit.black, 0),
           box("Hob", -0.297, 0.297, -0.31, 0.29, TOP - 0.012, TOP + 0.002, g, 0.003), box("Oven door", -0.28, 0.28, -0.312, -0.29, 0.25, 0.76, g, 0.004),
           box("Oven drawer", -0.28, 0.28, -0.308, -0.29, 0.1, 0.24, steel, 0.003), box("Splashback", -0.3, 0.3, 0.286, 0.3, TOP, 1.6, kit.look.white_stone, 0.001)]
    out.append(rod("Oven bar", (-0.24, -0.35, 0.72), (0.24, -0.35, 0.72), 0.009, steel))
    out += [rod("Oven bar foot", (x, -0.35, 0.72), (x, -0.31, 0.72), 0.006, steel) for x in (-0.2, 0.2)]
    for x in (-0.22, -0.11, 0, 0.11, 0.22):
        knob = lathe("Knob", [(0, 0), (0.019, 0), (0.019, 0.02), (0.016, 0.024), (0, 0.024)], (0, 0, 0), kit.black, 48, subdivide=0)
        knob.matrix_world = k.Matrix.Translation((x, -0.29, 0.845)) @ k.Matrix.Rotation(math.pi / 2, 4, "X")
        out.append(knob)
    for i in range(3):
        out.append(box("Hood board", -0.3 + 0.2 * i + 0.0008, -0.1 + 0.2 * i - 0.0008, -0.1, 0.3, 1.62, c, kit.look.oak, 0.0015))
    out.append(box("Hood lip", -0.302, 0.302, -0.102, 0.3, 1.605, 1.618, kit.black, 0.001))
    pot = [(0, 0), (0.10, 0), (0.105, 0.005), (0.105, 0.12), (0.108, 0.124), (0.10, 0.13), (0.03, 0.142), (0.012, 0.145), (0.012, 0.16), (0.018, 0.168), (0, 0.172)]
    return out + [lathe("Pot", pot, (0.13, 0.12, TOP + 0.002), k.solid("Cream enamel", "#d9d2c2", 0.2, spec=0.6), 96)]


def cupboard(kit, w, d, h, doors, splits=(), paint=None):
    paint = paint or kit.front
    out = [box("Cupboard", -w / 2, w / 2, -d / 2 + 0.02, d / 2, 0.08, h - 0.02, paint, 0.001), box("Cupboard foot", -w / 2 + 0.01, w / 2 - 0.01, -d / 2 + 0.05, d / 2, 0, 0.08, paint, 0),
           box("Cupboard top", -w / 2 - 0.012, w / 2 + 0.012, -d / 2 - 0.012, d / 2, h - 0.03, h, paint, 0.003)]
    edges = (0.085, *splits, h - 0.034)
    for i in range(doors):
        a, b = -w / 2 + w * i / doors, -w / 2 + w * (i + 1) / doors
        for z0, z1 in zip(edges, edges[1:]):
            out += door(kit, a, b, z0, z1, -d / 2, ("right", "left")[i % 2], paint=paint)
    return out


@piece("wardrobe")
def wardrobe(kit, item):
    w = item.get("w", 2.0)
    return cupboard(kit, w, item.get("d", 0.6), 2.2, max(2, round(w / 0.5)))


@piece("fridge")
def fridge(kit, item):
    """A fridge behind the same framed doors as the kitchen."""
    return cupboard(kit, 0.85, 0.64, 2.12, 2, (0.74,), kit.kitchen)
