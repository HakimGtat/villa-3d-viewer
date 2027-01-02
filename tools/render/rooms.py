"""Makes the realistic interior pictures of the villa with Blender: simple, modern, black and white.

  .blender/blender-5.3.1-windows-x64/blender.exe -b --factory-startup \
      --python tools/render/rooms.py -- --room living --samples 1024 --out renders/living-day.jpg

Walls, windows, doors, heights and room sizes come from data/house.json.
The furniture and finishes are for the pictures only: the villa on the web page has its own.
Needs, once: python tools/render/room_fetch.py, then room_soft.py (see that file).
  room_shell.py  walls, windows, floors, daylight      room_things.py  furniture
  room_soft.py   cushions, bedding, curtains           room_kit.py     materials and tools"""
import argparse
import math
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import room_kit as k  # noqa: E402
import room_things as t  # noqa: E402
from room_kit import ROOT, WORK, box, group  # noqa: E402
from room_shell import Shell  # noqa: E402


class Look:
    """The materials that the rooms share."""

    def __init__(self):
        self.linen = k.scan("Oat linen", "rough_linen", 0.27, "#DDD6C9", contrast=1.5, relief=1.1, sheen=0.15, spec=0.25, crumple=.25)
        self.boucle = k.scan("Cream boucle", "curly_teddy_natural", 0.30, "#DFD9CD", contrast=1.2, relief=1.6, sheen=0.3, spec=0.2)
        self.nubby = k.scan("Nubby wool", "Fabric045", 0.35, "#D9D3C6", contrast=1.3, relief=1.4, sheen=0.2, spec=0.2)
        self.weave = k.scan("Heavy sofa weave", "Fabric030", 0.42, "#D8D1C3", contrast=2.2, relief=1.6, sheen=0.15, spec=0.15, drift=0.06)
        self.black_nubby = k.scan("Black nubby wool", "Fabric045", 0.35, "#2b2927", contrast=2.0, relief=1.8, sheen=0.3, spec=0.2)
        self.black_wool = k.scan("Black wool", "poly_wool_herringbone", 0.27, "#2C2A28", contrast=1.0, relief=1.2, sheen=0.35, spec=0.2)
        self.dark_weave = k.scan("Charcoal weave", "Fabric030", 0.42, "#45423F", contrast=2.4, relief=1.8, sheen=0.2, spec=0.15, drift=0.08)
        self.charcoal = k.scan("Charcoal wool", "caban", 0.27, "#4A4744", contrast=1.2, relief=1.3, sheen=0.35, spec=0.2)
        self.sheer = k.sheer(dim=0.0)
        self.day_sheer = k.sheer("Sheer, bright window", dim=0.55)
        self.salon_sheer = k.sheer("Sheer, salon", dim=0.35)
        self.drape = k.scan("Curtain linen", "rough_linen", 0.27, "#D6CFC1", contrast=1.4, relief=1.0, spec=0.2)
        self.oak = k.scan("Oiled oak", "white_oak_veneer", 1.2, "#B08D66", contrast=1.0, keep=0.6, rough=(0.25, 0.45), relief=0.5)
        # Round legs are measured along (0 to 1) and around (0 to 1): this makes the grain run along them.
        self.round_oak = k.scan("Oiled oak, round", "white_oak_veneer", 1.2, "#B08D66", contrast=1.0, keep=0.6, rough=(0.25, 0.45), relief=0.0)
        fit = next(n for n in self.round_oak.node_tree.nodes if n.type == "MAPPING")
        fit.inputs["Scale"].default_value, fit.inputs["Rotation"].default_value = (0.6, 0.16, 1), (0, 0, math.pi / 2)
        self.black_oak = k.scan("Black oak", "black_oak_veneer", 1.0, "#2a2724", contrast=1.3, rough=(0.2, 0.55), relief=0.9, turn=90)
        self.white_stone = k.scan("White marble", "Marble012", 1.6, "#E2DED6", contrast=0.8, rough=(0.22, 0.5), relief=0.0, spec=0.5)
        self.brass = k.solid("Aged brass", "#8F7446", 0.36, 1.0, smudge=0.12, drift=0.08)
        self.clay = k.solid("Rough white clay", "#d8d1c4", 0.85, grain=0.7, grain_size=260, drift=0.05)
        self.black_clay = k.solid("Black clay", "#2a2826", 0.7, grain=0.6, grain_size=300, drift=0.08)
        self.soil = k.solid("Soil", "#3a2e24", 0.95, grain=1.0, grain_size=120, drift=0.2)


def living(s, l):
    s.boards(6.6, 16.0, 13.18, 17.6, "x")
    s.tiles(7.0, 13.6, 8.8, 13.18)
    X, Y = 7.42, 15.4
    group(t.sofa(l.weave, l.black_oak), (X, Y, 0), 90)
    seat = 0.405
    group(t.cushion("cushion60a", l.nubby, (-0.80, -0.02, seat), 7, 21) + t.cushion("cushion50b", l.black_nubby, (-0.45, -0.13, seat), -9, 25, 3)
          + t.cushion("cushion60b", l.nubby, (0.78, -0.02, seat), -8, 20), (X, Y, 0), 90)
    group(group(t.soft("sofathrow", l.charcoal), (1.19, 0.05, 0), 180), (X, Y, 0), 90)
    t.rug(7.55, 10.55, 13.55, 17.25, pattern=t.lines(1.5, 0.925, 0.014, offset=(7.55 + .75, 13.55 + .46)))
    group(t.round_table(l.black_oak, l.black_oak, 0.46, 0.33), (8.82, 15.35, 0.012))
    top = 0.342
    t.books(["hardcover_01_cover55", "hardcover_01_cover44"], (8.74, 15.16, top), 12, lie=True, seed=2)
    k.put("ceramic_vase_02", (8.90, 15.60, top), 40, 0.75)
    t.bare_twigs((8.90, 15.60, top + 0.16), 0.46, 4, seed=4, spread=0.34)
    bowl = k.put("wooden_bowl_02", (9.06, 15.24, top), 70, 1.15)
    k.recolor(bowl, saturation=0.2, value=0.35)
    chair = lambda x, y, turn: k.recolor(k.put("modern_arm_chair_01", (x, y, 0.012), turn, 0.92), ["legs"], hue=0.515, saturation=0.72, value=1.2)
    chair(8.55, 13.92, 196)
    chair(8.60, 16.74, -10)
    t.pot_plant((7.02, 17.18, 0), l.black_clay, l.soil, 1.0, "d", 40)
    group(t.floor_lamp(s.black), (7.0, 13.62, 0))
    group(t.curtains(-1.75, 1.75, 0, 1, l.day_sheer, [("sheer1", -1.02, 0.75), ("sheer2", 1.02, 0.75)], track=s.black), (6.70, 15.4, 0), 90)
    group(t.curtains(0, 0, 0, 1, l.drape, [("drape1", -1.42, 0.95), ("drape2", 1.42, 0.95)]), (6.77, 15.4, 0), 90)
    s.plate(11.0, 17.6, 0.28, "y-")
    s.plate(6.6, 13.36, 0.28, "x+")
    s.ceiling([(x, y) for x in (7.7, 9.0, 10.3) for y in (14.2, 16.6)])
    s.window_light(8, power=215, tilt=14)
    s.window_light(25, power=130, tilt=8)
    s.sky(way=180, part=0.27, seen=1.7)
    return {"at": (12.6, 15.4, 1.15), "face": "x-", "lens": 28, "shift": 0.0, "exposure": 1.55, "focus": 4.0}


def eating(s, l):
    s.boards(6.6, 16.0, 13.18, 17.62, "x")
    s.tiles(11.5, 15.0, 17.6, 21.2)
    s.tiles(7.0, 13.6, 8.8, 13.18)
    X, Y = 14.25, 15.15
    group(t.rect_table(l.oak, 2.2, 0.98, legs=l.round_oak), (X, Y, 0))
    cord = k.solid("Paper cord", "#CBBFA6", 0.75, grain=0.4, grain_size=500, drift=0.08)
    chair = t.dining_chair(l.black_oak, cord)
    for x, y, turn in ((-.70, -.70, 92), (-.80, 0.03, 84), (-.69, .72, 89), (.70, -.72, -91), (.69, 0.0, -88), (.82, .70, -97)):
        k.copy(chair, (X + x, Y + y, 0), turn)
    for o in chair:
        bpy.data.objects.remove(o)
    warm = k.glow("Lamp strip", "#ffe2bd", 2.0)
    group(t.linear_lamp(s.black, warm, 1.55, 1.61), (X, Y, 0))
    top = 0.751
    t.soft("runner", l.linen, (X, Y, top - .004))
    k.recolor(k.put("wooden_bowl_01", (X + .05, Y - .46, top + .004), 30, 1.0), saturation=0.35, value=0.5)
    k.put("ceramic_vase_04", (X, Y + .30, top + .004), 110, 0.95)
    t.branches((X, Y + .30, top + 0.29), 0.50, 3, seed=9, spread=0.55)
    k.put("ceramic_vase_02", (X - .08, Y + .06, top + .004), 10, 0.42)
    group(t.curtains(-1.75, 1.75, 0, 1, l.day_sheer, [("sheer3", -1.42, 0.85), ("sheer4", 1.42, 0.85)], track=s.black), (15.90, 15.1, 0), -90)
    group(t.curtains(0, 0, 0, 1, l.drape, [("drape3", -1.63, 0.62), ("drape4", 1.63, 0.62)]), (15.83, 15.1, 0), -90)
    s.plate(15.55, 13.2, 1.05, "y+", "switch")
    s.plate(16.0, 13.42, 0.28, "x-")
    s.ceiling([(x, y) for x in (12.2, 13.4) for y in (14.2, 16.4)])
    s.window_light(25, power=300, tilt=14)
    s.window_light(8, power=110, tilt=8)
    s.sky(way=0, part=0.31, seen=1.7)
    s.backdrop(18, -25, 0.412, seen=2.2)
    return {"at": (9.0, 15.1, 1.15), "face": "x+", "lens": 32, "shift": 0.0, "exposure": 1.5, "focus": 5.0}


def units(s, l, fronts, a, b, face, seams, along="x", out=1, z0=0.10, z1=0.845, split=(0.47,)):
    """A run of cupboards from a to b. `face` is where their fronts are; `out` the way they look."""
    back = face - out * 0.58
    def at(p, q, c, d, z, zz, m, bevel=0.0012, turn=False):
        c, d = sorted((c, d))
        return box("Unit", *((p, q, c, d) if along == "x" else (c, d, p, q)), z, zz, m, bevel, turn=turn)
    at(a, b, back, face - out * 0.022, z0, 0.868, l.dark_inside, 0)
    at(a, b, back, face - out * 0.07, 0.0, z0, s.black, 0)
    edges = [a, *seams, b]
    for p, q in zip(edges, edges[1:]):
        rows = [z0, *split, z1]
        for z, zz in zip(rows, rows[1:]):
            top = zz - (0.022 if zz != z1 else 0)  # a shadow gap to put the fingers in
            at(p + .0015, q - .0015, face - out * .020, face, z + .0015, top - .0015, fronts)


def kitchen(s, l):
    s.tiles(13.7, 17.7, 8.8, 13.2, (1.0, 1.0), "#BDB8AF", start=(13.7, 8.6))
    s.boards(11.0, 16.0, 13.2, 17.6, "x")
    front = k.solid("Lacquered fronts", "#DAD5CA", 0.38, drift=0.015, spec=0.45)
    l.dark_inside = k.solid("Unit inside", "#24211f", 0.8)
    stone, black = l.white_stone, s.black
    Y, W = 9.42, 17.08  # the faces of the two runs
    # Tall units: panelled fridge, then the oven.
    for a, b in ((13.70, 14.32), (14.32, 14.94)):
        box("Tall unit", a, b, 8.8, Y - .022, 0.1, s.top, l.dark_inside, 0)
        box("Tall foot", a, b, 8.8, Y - .07, 0, 0.1, black, 0)
        rows = ((0.1, 0.78), (0.78, 2.36)) if a < 14 else ((0.1, 0.72), (1.32, 2.36))
        rows += ((2.36, s.top - .04),)  # one more row of cupboards, up to the ceiling
        for z0, z1 in rows:
            box("Tall front", a + .0018, b - .0018, Y - .02, Y, z0 + .0015, z1 - .0015, front, .0012)
        box("Filler", a, b, Y - .03, Y - .012, s.top - .04, s.top, front, 0)
    box("Tall side", 14.94, 14.956, 8.8, Y, 0, s.top, front, .0012)
    for x, z in ((14.27, 1.18), (14.27, .60)):
        box("Pull", x - .006, x + .006, Y + .022, Y + .032, z - .16 * (1 if z > 1 else .55), z + .16 * (1 if z > 1 else .55), black, .003)
        for d in (-.12, .12):
            d *= 1 if z > 1 else .5
            box("Pull foot", x - .005, x + .005, Y, Y + .024, z + d - .005, z + d + .005, black, .001)
    box("Pull", 14.48, 14.78, Y + .022, Y + .032, .655, .667, black, .003)
    for x in (14.52, 14.74):
        box("Pull foot", x - .005, x + .005, Y, Y + .024, .656, .666, black, .001)
    # The oven: black glass door, a bar to open it, a thin line of controls.
    gloss = k.solid("Oven glass", "#191817", 0.06, spec=0.6, drift=0.0, smudge=0.04)
    box("Oven", 14.325, 14.935, Y - .02, Y + .002, .724, 1.205, gloss, .003)
    box("Oven panel", 14.325, 14.935, Y - .02, Y + .002, 1.209, 1.316, gloss, .003)
    box("Oven bar", 14.38, 14.88, Y + .034, Y + .046, 1.135, 1.147, black, .004)
    for x in (14.41, 14.85):
        box("Oven bar", x - .006, x + .006, Y, Y + .036, 1.136, 1.146, black, .001)
    for x in (14.52, 14.74):
        k.group([k.lathe("Knob", [(0, 0), (.017, 0), (.018, .002), (.018, .016), (.016, .018), (0, .018)], (0, 0, 0), black, 48, subdivide=0)], (0, 0, 0))[0].matrix_world = (
            k.Matrix.Translation((x, Y + .002, 1.262)) @ k.Matrix.Rotation(-math.pi / 2, 4, "X"))
    units(s, l, front, 14.94, W, Y, (15.66, 16.38))
    units(s, l, front, Y, 12.96, W, (10.30, 11.19, 12.08), along="y", out=-1, split=())
    box("End panel", W, 17.7, 12.96, 12.98, 0, .868, front, .0012)
    # The worktop, cut out for a deep sink under the window.
    z0, z1 = .868, .898
    sx, sy = (17.20, 17.58), (10.66, 11.36)
    box("Worktop", 14.94, W - .02, 8.8, Y + .018, z0, z1, stone, .002)
    box("Worktop", W - .02, 17.7, 8.8, sy[0], z0, z1, stone, .002, turn=True)
    box("Worktop", W - .02, 17.7, sy[1], 12.985, z0, z1, stone, .002, turn=True)
    box("Worktop", W - .02, sx[0], *sy, z0, z1, stone, .002)
    box("Worktop", sx[1], 17.7, *sy, z0, z1, stone, .002)
    basin = k.solid("Black sink", "#2a2928", .55, grain=.3, grain_size=900)
    box("Sink floor", *sx, *sy, .66, .67, basin, 0)
    for r in ((sx[0] - .01, sx[0] + .001, *sy), (sx[1] - .001, sx[1] + .01, *sy), (*sx, sy[0] - .01, sy[0] + .001), (*sx, sy[1] - .001, sy[1] + .01)):
        box("Sink wall", *r, .66, z0, basin, 0)
    tap = (17.64, 11.0)
    k.lathe("Tap foot", [(0, 0), (.024, 0), (.024, .008), (.015, .010), (.015, .05), (0, .05)], (*tap, z1), black, 48, subdivide=0)
    k.tube("Tap", k.bent([(*tap, z1), (*tap, z1 + .34), (tap[0] - .21, tap[1], z1 + .34), (tap[0] - .21, tap[1], z1 + .23)], .10, 10), .0105, black, smooth=False)
    k.rod("Tap lever", (tap[0], tap[1] + .012, z1 + .04), (tap[0], tap[1] + .075, z1 + .05), .0045, black)
    # Stone up the wall, with a narrow ledge.
    box("Splashback", 14.94, 17.7, 8.8, 8.818, z1, 1.42, stone, .001)
    box("Ledge", 14.94, 17.7, 8.8, 8.93, 1.42, 1.445, stone, .002)
    # A plastered hood over the hob.
    hx = 16.02
    for i in range(4):
        box("Hood board", hx - .42 + .21 * i + .0008, hx - .21 + .21 * i - .0008, 8.8, 9.20, 1.60, s.top, l.oak, .0015)
    box("Hood lip", hx - .422, hx + .422, 8.8, 9.202, 1.585, 1.597, black, .001)
    box("Hood filter", hx - .30, hx + .30, 8.9, 9.14, 1.580, 1.587, black, .001)
    box("Hob", hx - .38, hx + .38, 8.92, 9.36, z1, z1 + .006, gloss, .002)
    # The island.
    ix0, ix1, iy0, iy1 = 14.75, 16.45, 10.72, 11.62
    n = 4
    for i in range(n):
        a, b = ix0 + .04 + (ix1 - ix0 - .08) * i / n, ix0 + .04 + (ix1 - ix0 - .08) * (i + 1) / n
        box("Island panel", a + .0012, b - .0012, iy1 - .31, iy1 - .29, .08, .858, l.black_oak, .0015)
    box("Island", ix0 + .042, ix1 - .042, iy0 + .04, iy1 - .308, .08, .858, l.black_oak, .002)
    box("Island foot", ix0 + .09, ix1 - .09, iy0 + .09, iy1 - .36, 0, .08, black, 0)
    box("Island top", ix0, ix1, iy0, iy1, .858, .898, stone, .003)
    stool = t.bar_stool(l.black_oak, l.black_oak)
    k.copy(stool, (15.60, 11.72, 0), 4)
    k.copy(stool, (16.14, 11.76, 0), -9)
    group(stool, (15.06, 11.73, 0), -3)
    pend = t.dome_pendant(black, k.solid("Pendant white", "#d9d5cb", .6), 1.70, .15)
    k.copy(pend, (16.06, 11.15, 0))
    group(pend, (15.14, 11.15, 0))
    # Three small groups of things.
    k.recolor(k.put("wooden_cutting_board", (15.22, 8.875, z1 + .225), 90, .95, tilt=(0, 82), center=False), saturation=.75, value=1.05)
    k.box("Board", 15.33, 15.56, 8.835, 8.853, z1, z1 + .34, l.oak, .005).rotation_euler = (math.radians(6), 0, 0)
    k.put("ceramic_vase_02", (15.10, 9.02, z1), 60, .55)
    spoons = k.put("wooden_bowl_02", (15.32, 9.10, z1), 20, .8)
    k.recolor(spoons, saturation=.3, value=.5)
    k.recolor(k.put("wooden_bowl_01", (15.42, 11.10, .898), 65, .95), saturation=.25, value=.38)
    rng = random.Random(3)
    for i, (x, y, z) in enumerate(((-.05, .0, .035), (.045, .035, .035), (.02, -.055, .036), (0.0, .01, .088))):
        lemon = k.put("lemon", (15.42 + x, 11.10 + y, .912 + z), rng.uniform(0, 360), .82, tilt=(80 + rng.uniform(-10, 10), rng.uniform(-20, 20)))
        k.recolor(lemon, saturation=1.15, value=1.5)
    k.lathe("Tray", [(0, 0), (.125, 0), (.13, .003), (.13, .016), (.127, .016), (.126, .005), (0, .005)], (16.62, 9.06, z1), black, 96, subdivide=0)
    k.lathe("Oil", [(0, 0), (.030, 0), (.033, .004), (.033, .15), (.028, .175), (.012, .20), (.0105, .245), (.013, .247), (.013, .258), (0, .258)], (16.58, 9.04, z1 + .005), k.solid("Dark bottle", "#1f2119", .08, spec=.6, smudge=.05), 64)
    k.lathe("Salt", [(0, 0), (.036, 0), (.04, .004), (.041, .055), (.036, .062), (.033, .056), (.032, .012), (0, .012)], (16.68, 9.09, z1 + .005), l.clay, 64)
    k.put("ceramic_vase_01", (16.98, 8.866, 1.445), 0, .48)
    t.books(["hardcover_01_cover54", "hardcover_01_cover80", "softcover_01_cover61"], (15.12, 8.868, 1.445), 0, seed=8, value=.8)
    k.put("ceramic_vase_04", (17.52, 9.95, z1), 45, .8)
    t.branches((17.52, 9.95, z1 + .25), .42, 3, seed=12, spread=.4)
    s.ceiling([(x, y) for x in (14.6, 15.6, 16.6) for y in (10.1, 12.3)])
    s.window_light(18, power=300, tilt=16)
    fill = s.window_light(25, power=35, tilt=6)
    fill.location, fill.rotation_euler = (14.4, 15.6, 1.7), (math.radians(82), 0, math.radians(180))
    s.sky(way=0, part=0.25, seen=4.5)
    return {"at": (15.6, 15.4, 1.30), "face": "y-", "lens": 31, "shift": 0.0, "exposure": 0.85, "focus": 5.2, "hide": (17, 25)}


def salon(s, l):
    s.boards(4.8, 8.8, 2.6, 8.6, "y")
    s.tiles(4.6, 13.0, 8.6, 13.0)
    stripe = k.scan("Ivory and black weave", "Fabric061", 0.62, "#8d877c", contrast=2.6, relief=1.3, spec=.2)
    black = k.scan("Black boucle", "curly_teddy_natural", 0.3, "#2c2a28", contrast=1.6, relief=1.6, sheen=.3, spec=.2)
    back = t.bench(4.0, l.black_oak, l.boucle, l.boucle, 4, 5, seed=2, start=.24)
    group(back, (6.8, 2.6, 0), 180)
    side = t.bench(3.15, l.black_oak, l.boucle, l.boucle, 3, 4, seed=3)
    group(side, (4.8, 3.44 + 1.575, 0), 90)
    other = t.bench(3.15, l.black_oak, l.boucle, l.boucle, 3, 4, seed=4)
    group(other, (8.8, 3.44 + 1.575, 0), -90)
    seat = .425
    for name, m, x, y, turn, size in (("cushion50a", stripe, 5.62, 3.06, 172, .95), ("lumbar", black, 7.92, 3.12, 186, .95), ("cushion50b", l.black_nubby, 7.62, 3.00, 170, .9)):
        t.cushion(name, m, (x, y, seat), turn, 20, scale=size)
    for name, m, x, y, turn, size in (("cushion50b", l.black_nubby, 5.27, 5.95, 95, .95), ("lumbar", stripe, 5.36, 5.45, 84, .95),
                                      ("cushion50a", l.nubby, 8.33, 4.35, -85, .95), ("cushion50b", stripe, 8.27, 5.95, -96, .95)):
        t.cushion(name, m, (x, y, seat), turn, 20, scale=size)
    t.rug(5.65, 7.95, 3.55, 7.05, "#E4DDCF", pattern=t.diamonds(.62, .016, middle=6.8), pile=.018, seed=3)
    # Tea is ready.
    top = .43
    group(t.round_table(l.black_oak, l.black_oak, .40, top - .012, .035, .032), (6.72, 4.72, .014))
    k.lathe("Brass tray", [(0, 0), (.27, 0), (.285, .004), (.30, .020), (.303, .021), (.302, .024), (.297, .022), (.282, .007), (0, .003)], (6.70, 4.74, top + .003), l.brass, 128)
    silver = k.solid("Silver", "#c9c6bf", .16, 1.0, smudge=.10)
    pot = k.put("tea_set_01", (6.64, 4.70, top + .007), 205, 1.0, ["teapot_01"])
    k.dress(pot, silver)
    clear, tea = k.clear_glass(), k.clear_glass("Mint tea", "#c99a4e")
    for x, y, full in ((6.80, 4.60, tea), (6.83, 4.72, tea), (6.77, 4.84, None), (6.66, 4.90, None)):
        t.tumbler((x, y, top + .007), clear, tea=full)
    group(t.side_table(l.white_stone, s.black, .22, .47), (7.62, 4.45, .014))
    k.put("ceramic_vase_01", (7.64, 4.46, .485), 0, .62)
    t.dry_grass((7.64, 4.46, .485 + .10), .56, 9, seed=21, spread=.30)
    group(t.pouf(l.nubby), (6.02, 5.75, .014))
    group(t.lantern(l.brass, k.glow("Candle bulb", "#ffc98a", 6), 1.95), (6.8, 4.85, 0))
    # The one patterned thing in the room: carved plaster, as in an old Moroccan house.
    group(t.star_panel("Carved plaster", 2.88, .96, s.wall, deep=.028), (8.796, 4.55, 1.12), -90)
    group(t.curtains(-1.75, 1.75, 0, 1, l.salon_sheer, [("sheer1", -.88, .98), ("sheer2", .02, .95), ("sheer3", .90, .95)], track=s.black), (6.80, 2.665, 0), 180)
    group(t.curtains(-1.6, 1.6, 0, 1, l.salon_sheer, [("sheer4", -.80, .95), ("sheer1", .02, .85), ("sheer2", .82, .9)], track=s.black), (4.865, 5.6, 0), 90)
    s.ceiling([(x, y) for x in (5.7, 7.9) for y in (3.4, 5.4, 7.4)])
    s.window_light(1, power=90, tilt=14)
    s.window_light(0, power=300, tilt=14)
    fill = s.window_light(1, power=20, tilt=5)
    fill.location, fill.rotation_euler = (7.9, 9.4, 1.6), (math.radians(82), 0, math.radians(180))
    s.sky(way=-90, part=0.30, seen=3.0)
    return {"at": (6.8, 9.35, 1.15), "face": "y-", "lens": 31, "shift": 0.0, "exposure": 1.0, "focus": 4.6, "white": 5750, "hide": (3, 4, 5)}


def gents(s, l):
    s.boards(13.2, 17.7, 3.6, 8.6, "x")
    X, Y = 17.14, 6.0  # one long sofa under the picture, lit from the window on the right
    group(t.sofa(l.dark_weave, l.black_oak, 0.92, 3, piped=False, seed=3, seats=("seat80c", "seat80a", "seat80b"), backs=("back80b", "back80a", "back80c")), (X, Y, 0), -90)
    seat = .405
    group(t.cushion("cushion60b", l.nubby, (-.82, -.02, seat), 7, 21) + t.cushion("lumbar", l.black_wool, (-.52, -.16, seat), -6, 26)
          + t.cushion("cushion50b", l.nubby, (.80, -.04, seat), -9, 22), (X, Y, 0), -90)
    for x, y, turn in ((15.02, 7.62, 8), (16.02, 7.70, -5)):
        group(t.sofa(l.boucle, l.black_oak, .76, 1, .84, False, ("seat80c",) if x < 15.5 else ("seat80a",), ("back80a",) if x < 15.5 else ("back80c",), .12, seed=int(x * 7)), (x, y, .012), turn, .96)
    t.rug(14.15, 16.95, 4.35, 7.85, "#E4DDCF", pattern=t.lines(0.95, 0, .014, offset=(14.62, 0)), seed=6)
    top = .345
    table = [box("Low table", -.34, .34, -.66, .66, top - .038, top, l.black_oak, .003), box("Low shelf", -.30, .30, -.62, .62, .09, .112, l.black_oak, .002)]
    for x in (-.31, .31):
        for y in (-.63, .63):
            table.append(box("Low leg", x - .022, x + .022, y - .022, y + .022, 0, top - .038, l.black_oak, .002))
    group(table, (15.62, 5.75, .013))
    t.books(["hardcover_01_cover60", "hardcover_01_cover55"], (15.66, 6.08, top + .013), 100, lie=True, seed=12)
    k.recolor(k.put("wooden_bowl_01", (15.58, 5.42, top + .013), 15, .85), saturation=.25, value=.4)
    k.put("ceramic_vase_02", (15.78, 5.78, top + .013), 200, .62)
    for y in (4.36, 7.62):
        group(t.side_table(l.black_oak, s.black, .22, .50), (17.36, y, 0))
        group(t.table_lamp(l.black_clay, l.brass), (17.36, y, .50))
    s.canvas("Picture", 17.698, Y, 1.70, 2.10, 1.36, "x-", landscape(), s.black, mat=.09)
    group(t.curtains(-1.75, 1.75, 0, 1, l.sheer, [("sheer2", -1.02, .75), ("sheer4", 1.02, .75)], track=s.black), (15.45, 3.70, 0), 180)
    group(t.curtains(0, 0, 0, 1, l.drape, [("drape2", -1.42, .9), ("drape1", 1.42, .9)]), (15.45, 3.77, 0), 180)
    s.plate(17.7, 8.35, 0.28, "x-")
    s.ceiling([(x, y) for x in (14.3, 15.45, 16.6) for y in (4.8, 7.2)])
    s.window_light(20, power=310, tilt=12)
    fill = s.window_light(20, power=8, tilt=5)
    fill.location, fill.rotation_euler = (12.4, 6.6, 1.8), (math.radians(80), 0, math.radians(-90))
    s.sky(way=-90, part=0.24, seen=3.0)
    return {"at": (11.0, 5.75, 1.15), "face": "x+", "lens": 32, "shift": 0.0, "slide": -0.03, "exposure": 0.8, "focus": 5.6, "hide": (19, 21, 22, 23, 24)}


def landscape():
    """A black and white photograph: a lake cut out of a CC0 panorama."""
    path = WORK / "art-lake.png"
    if not path.exists():
        import OpenImageIO as oiio
        b = oiio.ImageBuf(str(k.ASSETS / "shudu_lake" / "shudu_lake.jpg"))
        w, h = b.spec().width, b.spec().height
        a = b.get_pixels(oiio.FLOAT, oiio.ROI(int(w * .36), int(w * .60), int(h * .30), int(h * .60)))[..., :3]
        g = a @ np.array([.45, .40, .15])
        lo, hi = np.percentile(g, (1, 99.5))
        g = np.clip((g - lo) / (hi - lo), 0, 1)
        g = .04 + .84 * (g * g * (3 - 2 * g) * .6 + g * .4)
        out = oiio.ImageBuf(np.ascontiguousarray(np.repeat(g[..., None], 3, 2).astype(np.float32)))
        out.write(str(path), "uint8")
    return t.print_of(path, "Lake")


def bedroom(s, l):
    s.boards(5.1, 11.3, 17.8, 22.8, "y")
    X, Y = 7.1, 21.66
    washed = k.scan("Washed linen", "rough_linen", 0.27, "#DDD7CB", contrast=1.7, relief=1.3, sheen=.15, spec=.2, crumple=.9)
    throw = k.scan("Grey throw", "Fabric030", .42, "#5E5A55", contrast=2.4, relief=2.2, sheen=.3, spec=.15, drift=.08, crumple=.5)
    under = k.scan("Pillow linen", "rough_linen", 0.27, "#CEC7B9", contrast=1.7, relief=1.3, sheen=.15, spec=.2, crumple=.8)
    # An oak panel behind the whole bed, with a low padded headboard in front of it.
    quiet = k.scan("Quiet oak", "white_oak_veneer", 1.2, "#A6907A", contrast=.7, rough=(.3, .45), relief=.4)
    n = 6
    x0, x1 = 5.42, 8.78
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        box("Oak panel", a + .001, b - .001, 22.772, 22.8, .07, 1.02, quiet, .0015)
    box("Oak panel top", x0, x1, 22.765, 22.8, 1.0205, 1.036, quiet, .0015)
    for side in (-1, 1):
        a, b = sorted((X, X + side * .97))
        t.padded("Headboard", a + .003, b - .003, 22.69, 22.77, .16, .92, l.nubby, .03, .006, seed=5 + side)
    group([box("Bed base", -.96, .96, -1.03, 1.02, .09, .27, l.nubby, .012), box("Bed foot", -.84, .84, -.92, .92, 0, .09, s.black, 0),
           *t.padded("Mattress", -.90, .90, -1.0, 1.0, .25, .50, washed, .05, .004)], (X, Y, 0))
    group(t.soft("duvet", washed) + t.soft("fold", under, (0, 0, -.012)) + t.soft("bedthrow", throw, (0, 0, .012)), (X, Y, 0))
    for name, m, x, y, z, turn, tilt, roll in (("sleep1", under, -.46, .80, .76, 2, 68, 0), ("sleep2", under, .45, .81, .76, -3, 66, 1),
                                               ("sleep3", washed, -.43, .61, .735, -4, 52, 2), ("sleep4", washed, .46, .60, .73, 5, 50, -2)):
        t.soft(name, m, (X + x, Y + y, z), turn, tilt=tilt, roll=roll)
    t.rug(5.62, 8.62, 19.75, 22.05, "#E4DDCF", seed=9)
    for side, x in ((-1, 5.86), (1, 8.34)):  # the bedside tables hang on the oak panel
        box("Bedside", x - .24, x + .24, 22.40, 22.77, .40, .58, l.black_oak, .002)
        box("Bedside drawer", x - .238, x + .238, 22.382, 22.399, .402, .562, l.black_oak, .0015)
        group(t.table_lamp(l.clay, l.brass, .42, r=.13), (x + side * .08, 22.62, .58))
    t.books(["hardcover_01_cover55", "hardcover_01_cover44"], (5.74, 22.50, .58), 15, lie=True, seed=6)
    k.put("ceramic_vase_01", (8.17, 22.50, .58), 20, .45)
    s.canvas("Picture", X, 22.798, 1.70, 1.62, .96, "y-", t.painting("stroke", high=1000, wide=1700, seed=17, kind="stroke"), l.oak, mat=.07)
    group(t.curtains(-1.35, 1.35, 0, 1, l.sheer, [("sheer1", -.86, .42), ("sheer3", .86, .42)], track=s.black), (5.20, 20.3, 0), 90)
    group(t.curtains(0, 0, 0, 1, l.drape, [("drape3", -1.10, .85), ("drape1", 1.10, .85)]), (5.27, 20.3, 0), 90)
    s.plate(9.1, 21.75, 1.0, "x-", "switch")
    s.ceiling([(x, y) for x in (5.9, 8.3) for y in (19.0, 21.4)])
    s.window_light(10, power=330, tilt=10)
    s.sun(31, 30, 6.0)
    fill = s.window_light(10, power=14, tilt=5)
    fill.location, fill.rotation_euler = (8.2, 18.2, 1.8), (math.radians(80), 0, 0)
    s.sky(way=180, part=0.27, seen=5.0)
    return {"at": (7.1, 16.4, 1.15), "face": "y+", "lens": 30, "shift": 0.0, "slide": 0.03, "exposure": 0.55, "focus": 4.8, "hide": (8, 9)}


ROOMS = {"living": living, "eating": eating, "kitchen": kitchen, "salon": salon, "gents": gents, "bedroom": bedroom}


# The camera and the darkroom

FACE = {"x-": 90, "x+": -90, "y+": 0, "y-": 180}


def camera(view):
    data = bpy.data.cameras.new("Camera")
    data.lens, data.shift_y, data.shift_x = view["lens"], view.get("shift", 0), view.get("slide", 0)
    data.clip_start, data.clip_end = 0.05, 500
    data.dof.use_dof, data.dof.focus_distance, data.dof.aperture_fstop = True, view["focus"], view.get("stop", 8)
    cam = k.link(bpy.data.objects.new("Camera", data))
    cam.location = view["at"]
    cam.rotation_euler = (math.radians(90), 0, math.radians(FACE[view["face"]] + view.get("yaw", 0)))
    bpy.context.scene.camera = cam


def use_gpu():
    """Turns the graphics card on. Without a card that Blender knows, the processor does the work."""
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "OPTIX"
    except TypeError:
        return False
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    return any(d.use for d in prefs.devices)


def render(view, a):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    gpu = use_gpu()
    c = scene.cycles
    c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = "GPU" if gpu else "CPU", a.samples, True, 0.006
    c.use_denoising, c.denoiser, c.denoising_input_passes, c.denoising_prefilter = True, "OPENIMAGEDENOISE", "RGB_ALBEDO_NORMAL", "ACCURATE"
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 14, 8, 5, 10, 24
    c.sample_clamp_indirect, c.caustics_reflective, c.caustics_refractive, c.blur_glossy = 6.0, False, False, 0.5
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1920, 1080, a.percent
    if a.crop:
        r.use_border = r.use_crop_to_border = True
        r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = a.crop[0], a.crop[1], 1 - a.crop[3], 1 - a.crop[2]
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = view.get("look", "AgX - Medium High Contrast")
    scene.view_settings.exposure = view["exposure"] + a.exposure
    scene.view_settings.use_white_balance = True
    scene.view_settings.white_balance_temperature = view.get("white", 6150)
    raw = WORK / f"raw-{a.room}.png"
    r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = "PNG", "RGB", "16"
    r.filepath = str(raw)
    bpy.ops.render.render(write_still=True)
    darkroom(raw, Path(a.out) if Path(a.out).is_absolute() else ROOT / a.out, a)


def darkroom(raw, out, a):
    """What a lens and a sensor add: a little bloom, darker corners, fine grain, light sharpening."""
    import OpenImageIO as oiio
    im = oiio.ImageBuf(str(raw)).get_pixels(oiio.FLOAT)[..., :3]
    h, w = im.shape[:2]
    lin = im ** 2.2
    buf = oiio.ImageBuf(np.ascontiguousarray(np.clip(lin - 0.72, 0, None).astype(np.float32)))
    glow = oiio.ImageBufAlgo.make_kernel("gaussian", *(2 * [int(w * 0.03) | 1]))
    lin = lin + 0.22 * oiio.ImageBufAlgo.convolve(buf, glow).get_pixels(oiio.FLOAT)
    lin = lin * getattr(a, "balance", (1, 1, 1))
    y, x = np.mgrid[0:h, 0:w]
    if not getattr(a, "crop", None):
        d = ((x / w - 0.5) ** 2 * 1.3 + (y / h - 0.5) ** 2)
        lin = lin * (1 - 0.32 * d)[..., None]
    im = np.clip(lin, 0, 1) ** (1 / 2.2)
    im = np.clip(im - 0.035 * (1 - im) ** 2, 0, 1)  # a firm black
    soft = oiio.ImageBufAlgo.convolve(oiio.ImageBuf(np.ascontiguousarray(im.astype(np.float32))), oiio.ImageBufAlgo.make_kernel("gaussian", 5, 5)).get_pixels(oiio.FLOAT)
    im = im + 0.25 * (im - soft)
    rng = np.random.default_rng(4)
    noise = rng.standard_normal((h, w, 1)) * 0.0065 + rng.standard_normal((h, w, 3)) * 0.0018
    im = np.clip(im + noise * (1.15 - im), 0, 1)
    out.parent.mkdir(parents=True, exist_ok=True)
    spec = oiio.ImageSpec(w, h, 3, "uint8")
    if out.suffix == ".jpg":
        spec.attribute("Compression", "jpeg:92")
    f = oiio.ImageOutput.create(str(out))
    f.open(str(out), spec)
    f.write_image((im * 255 + 0.5).astype(np.uint8))
    f.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--room", choices=ROOMS, default="living")
    p.add_argument("--samples", type=int, default=64)
    p.add_argument("--percent", type=int, default=100)
    p.add_argument("--exposure", type=float, default=0.0)
    p.add_argument("--crop", type=float, nargs=4, help="left right top bottom, 0 to 1")
    p.add_argument("--out", default=".blender/rooms/draft.png")
    a = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
    random.seed(7)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module="cycles")
    shell = Shell()
    view = ROOMS[a.room](shell, Look())
    shell.walls(hide=view.get("hide", ()))
    shell.skirting()
    shell.floors()
    camera(view)
    render(view, a)
