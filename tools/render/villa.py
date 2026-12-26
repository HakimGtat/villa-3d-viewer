"""Makes the realistic pictures of the villa with Blender.

  .blender/blender-5.3.1-windows-x64/blender.exe -b --factory-startup \
      --python tools/render/villa.py -- --view front --samples 64 --width 1200

Walls, doors and windows come from data/house.json, so they are where the architect drew
them. Heights come from the questionnaire where it is filled in, and are guesses otherwise.
The roof, stone, wood, lamps and garden are our own design: the drawing has none of them.
Needs: tools/render/fetch.py (plants and surfaces) and tools/render/export.js (furniture)."""
import argparse
import json
import math
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kit  # noqa: E402
from kit import ASSETS, ROOT, Boxes, Pieces, grow, light, slab  # noqa: E402

# Where the camera stands, what it looks towards (both in plan metres) and the lens.
VIEWS = {
    "front": {"at": (4.6, -12.6, 1.55), "to": (11.1, 4.0), "lens": 33, "shift": 0.05},
    "porch": {"at": (9.0, -7.0, 1.55), "to": (11.2, 5.0), "lens": 34, "shift": 0.07},
    "corner": {"at": (20.4, -8.6, 1.5), "to": (11.4, 4.4), "lens": 29, "shift": 0.055},
    "terrace": {"at": (-3.4, 21.8, 1.55), "to": (5.6, 12.6), "lens": 30, "shift": 0.02},
    "living": {"at": (10.75, 13.45, 1.35), "to": (6.9, 16.5), "lens": 19, "shift": -0.03},
    "eating": {"at": (11.3, 14.6, 1.4), "to": (15.6, 15.7), "lens": 21, "shift": -0.03},
    "kitchen": {"at": (13.95, 12.75, 1.45), "to": (17.2, 9.6), "lens": 19, "shift": -0.03},
    "salon": {"at": (8.6, 8.4, 1.4), "to": (5.7, 3.4), "lens": 20, "shift": -0.03},
    "gents": {"at": (13.4, 8.4, 1.4), "to": (16.6, 4.0), "lens": 20, "shift": -0.03},
    "bedroom": {"at": (8.95, 18.6, 1.4), "to": (6.0, 22.0), "lens": 19, "shift": -0.03},
}
INDOOR_EXPOSURE = 2.15  # rooms are far dimmer than the garden, so the camera opens up
INDOORS = {"living", "eating", "kitchen", "salon", "gents", "bedroom"}

# The light of each time of day.
#   sky: the photo   sun: where its brightest spot sits in the photo   from: where that spot should
#   be, as a compass turn in the plan (0 is along x, 90 along y), for each view
#   light: how strongly the sky lights the house   seen: how bright it looks in the picture itself
#   lamps, rooms: power of the lamps outside and inside   exposure, warmth: the camera's settings
TIMES = {
    "day": {"sky": "kloofendal_48d_partly_cloudy_puresky", "sun": -34, "from": {"front": 232, "corner": 236, "porch": 238, "terrace": 212}, "light": 1.0, "seen": 1.06, "rich": 0.72, "tinted": 0.85, "lamps": 0.0, "rooms": 0.05, "exposure": 1.0, "warmth": 6200},
    "sunset": {"sky": "industrial_sunset_02_puresky", "sun": -36, "from": {"front": 99, "corner": 150, "porch": 105, "terrace": 292}, "light": 1.0, "seen": 0.42, "rich": 1.3, "tinted": 0.5, "lamps": 1.25, "rooms": 1.0, "exposure": 0.4, "warmth": 7000},
    "night": {"sky": "qwantani_dusk_1_puresky", "sun": -34, "from": {"front": 128, "corner": 65, "porch": 128, "terrace": 222}, "light": 0.14, "seen": 0.5, "rich": 1.5, "tinted": 0.9, "lamps": 0.6, "rooms": 0.4, "exposure": 1.75, "warmth": 5300},
}
RAW = ROOT / ".blender/outside/raw"  # untouched light of the outside pictures
GROUND = -0.15          # the garden lies one step below the floors
STONE = (4.6, 9.0, 2.4)  # the front wall of the women salon: x from, x to, y
PORCH = (9.0, 13.0)      # the entrance: x from, x to
LAWN_TREES = [(2.4, 2.9), (20.9, 5.4), (0.6, 9.6), (21.4, -3.0)]  # the olive trees
TERRACE = (1.2, 6.4, 11.45, 17.6)  # beside the living room: x from, x to, y from, y to


def read_house():
    house = json.loads((ROOT / "data/house.json").read_text(encoding="utf-8"))
    path = ROOT / "plans/answers.json"
    answers = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    if "ceiling" in answers:
        house["defaults"]["ceiling"] = float(answers["ceiling"])
    return house, house["floors"][0]


def kit_inside(points, r, by):
    """Which points lie inside a rectangle grown by some metres."""
    return (points[:, 0] > r[0] - by) & (points[:, 0] < r[1] + by) & (points[:, 1] > r[2] - by) & (points[:, 1] < r[3] + by)


class Villa:
    def __init__(self, time="sunset", view=None):
        self.view, self.view_name = VIEWS.get(view), view
        self.outside = view is not None and view not in INDOORS
        self.time = TIMES[time]
        self.house, self.floor = read_house()
        self.h = self.house["defaults"]
        self.top = self.h["ceiling"]
        self.rng = random.Random(21)
        self.make_materials()

    def make_materials(self):
        maps = kit.scanned
        self.plaster = kit.surface("Plaster", maps("white_stucco"), 2.2, "#ece8df", plain_by=0.75, rough=(0.55, 0.4), relief=1.6, foot=(GROUND - 0.05, GROUND + 0.5, 0.5), streaks=0.16, worn=0.12, shine=0.3)
        if not self.outside:  # no rain marks inside
            self.plaster = kit.plain("Plaster inside", "#efece6", 0.85, bump=0.1, bump_size=90)
        self.inner = kit.plain("Inner walls", "#efece6", 0.85)
        self.dark = kit.metal("Charcoal metal", "#2a2927", 0.42)
        self.frame = kit.metal("Window metal", "#232221", 0.38, 0)
        self.stone = kit.split_stone()
        self.cedar = kit.surface("Cedar", maps("teak_veneer"), 0.9, "#bda482", vary=0.22, fade=0.8, rough=(0.42, 0.35), relief=1.2, pieces=True, shine=0.4)
        self.door = kit.surface("Door wood", maps("teak_veneer"), 1.1, "#a88c74", vary=0.14, fade=0.75, rough=(0.3, 0.3), relief=0.6, pieces=True, shine=0.4)
        self.paving = kit.surface("Paving", maps("concrete_floor_worn_001"), 2.6, "#cfc8bc", plain_by=0.35, vary=0.15, rough=(0.5, 0.5), relief=1.2, worn=0.3, pieces=True, shine=0.35)
        self.tiles = kit.surface("Porch tiles", maps("sandstone_cracks"), 5.0, "#d8d0c4", plain_by=0.72, vary=0.06, rough=(0.4, 0.45), relief=0.25, worn=0.15, pieces=True, shine=0.4)
        self.concrete = kit.surface("Concrete", maps("concrete_floor_worn_001"), 2.6, "#a8a39a", plain_by=0.3, rough=(0.55, 0.5), worn=0.35)
        self.pebbles = kit.photo("Pebbles", kit.scanned("clean_pebbles"), 1.6, tint="#e8dfd2", relief=1)
        self.soil = kit.photo("Soil", kit.site_surface("grass"), 2.3, tint="#8aa562", rough=1)
        self.earth = kit.surface("Earth", maps("brown_mud_leaves_01"), 1.7, "#b9a48c", rough=(0.3, 0.7), relief=2)
        self.glass = kit.coated_glass() if self.outside else kit.glass_material()
        self.lamp = kit.glow("Lamp", "#ffcf98", 28 * self.time["lamps"]) if self.time["lamps"] else kit.plain("Lamp off", "#dedbd3", 0.4)
        self.white = kit.plain("White trim", "#f4f2ed", 0.45)
        self.cushion = kit.plain("Outdoor cushions", "#d8d0c2", 0.95, bump=0.15, bump_size=260)
        self.floors = {
            "wood": kit.photo("Oak floor", kit.site_surface("oak"), 2.0),
            "tile": kit.photo("Tile floor", kit.site_surface("tile"), 1.6),
            "stone": kit.photo("Stone floor", kit.site_surface("travertine"), 2.0),
        }

    # The house

    def heights(self, hole):
        if hole["type"] != "window":
            return 0, self.h["doorHead"]
        return (self.h["smallSill"] if hole.get("small") else self.h["windowSill"]), self.h["windowHead"]

    def walls(self):
        solid, frames, panes = Boxes(), Boxes(), Boxes()
        self.frames, self.panes, self.gaskets, self.screens = frames, panes, Boxes(), Boxes()
        for wall in self.floor["walls"]:
            x0, x1, y0, y1 = wall["r"]
            along = x1 - x0 > y1 - y0

            def part(boxes, a, b, z0, z1, thin=None):
                if thin is None:
                    c, d = (y0, y1) if along else (x0, x1)
                else:
                    middle = (y0 + y1) / 2 if along else (x0 + x1) / 2
                    c, d = middle - thin / 2, middle + thin / 2
                boxes.add(*((a, b, c, d) if along else (c, d, a, b)), z0, z1)

            at, end = (x0, x1) if along else (y0, y1)
            for hole in sorted(wall.get("open", []), key=lambda o: o["from"]):
                a, b = hole["from"], hole["to"]
                sill, head = self.heights(hole)
                part(solid, at, a, GROUND, self.top)
                part(solid, a, b, GROUND, sill)
                part(solid, a, b, head, self.top)
                at = b
                if hole["type"] == "window" and self.outside:
                    self.window(wall["r"], along, a, b, sill, head, hole.get("small"))
                elif hole["type"] == "window":
                    bar = 0.05
                    count = 1 if hole.get("small") else 3 if b - a > 1.5 else 2
                    part(frames, a, b, sill, sill + bar, 0.07)
                    part(frames, a, b, head - bar, head, 0.07)
                    for k in range(count + 1):
                        c = a + bar / 2 + (b - a - bar) * k / count
                        part(frames, c - bar / 2, c + bar / 2, sill + bar, head - bar, 0.07)
                    part(panes, a + bar, b - bar, sill + bar, head - bar, 0.006)
            part(solid, at, end, GROUND, self.top)
        for wall in self.floor["glass"]:  # around the indoor garden
            x0, x1, y0, y1 = wall["r"]
            panes.add(x0 + 0.03, x1 - 0.03, y0 + 0.03, y1 - 0.03, 0, self.top)
        self.trims()
        self.solid = solid  # built with the upper walls, in roof()
        frames.build("Window frames", self.dark, 0.004)
        panes.build("Window panes", self.glass)
        if self.outside:
            self.gaskets.build("Window seals", kit.plain("Rubber", "#141414", 0.7))
            self.screens.build("Frosted panes", kit.cloth_material("Frosted", "#e6ebe8", through=0.8, weave=0.0))
            foot = Boxes()  # a plinth along the outside, which keeps the wet off the plaster
            for axis, a, b, at, out, grow_a, grow_b in self.edges():
                near, far = sorted((at, at + out * 0.009))
                a, b = a - 0.009 * grow_a, b + 0.009 * grow_b
                foot.add(*((a, b, near, far) if axis == "x" else (near, far, a, b)), GROUND - 0.2, GROUND + 0.13)
            foot.build("Plinth", self.concrete, 0.003)

    def edges(self):
        """The outer faces of the house walls."""
        rects = [r for room in self.floor["rooms"] + self.floor["patches"] for r in room["rects"] if room.get("label") != "Villa Entrance"] + [w["r"] for w in self.floor["walls"]]
        rects += [r for c in self.floor["courts"] for r in c["rects"]] + [(13.0, 13.7, 8.8, 13.2), (16.0, 19.4, 13.2, 17.0)]
        return [e for e in kit.outline(rects, []) if e[2] - e[1] > 0.05]

    def window(self, r, along, a, b, sill, head, small):
        """A metal window with an outer frame, a sash in each pane, seals, a sill and two sheets of glass."""
        x0, x1, y0, y1 = r
        near, far = (y0, y1) if along else (x0, x1)
        middle, centre = (near + far) / 2, (a + b) / 2
        rooms = [q for room in self.floor["rooms"] if room.get("label") != "Villa Entrance" for q in room["rects"]]
        within = lambda d: any(kit.inside(q, *((centre, d) if along else (d, centre))) for q in rooms)
        out = -1 if within(far + 0.15) else 1  # the garden side
        face = near if out < 0 else far

        def box(boxes, s0, s1, d0, d1, z0, z1):
            """d0, d1: distance from the middle of the wall, towards the garden."""
            c, d = sorted((middle + out * d0, middle + out * d1))
            boxes.add(*((s0, s1, c, d) if along else (c, d, s0, s1)), z0, z1)

        def ring(boxes, s0, s1, z0, z1, t, d0, d1):
            box(boxes, s0, s0 + t, d0, d1, z0, z1)
            box(boxes, s1 - t, s1, d0, d1, z0, z1)
            box(boxes, s0 + t, s1 - t, d0, d1, z0, z0 + t)
            box(boxes, s0 + t, s1 - t, d0, d1, z1 - t, z1)

        ring(self.frames, a, b, sill, head, 0.042, -0.05, 0.03)
        count = 1 if small else 3 if b - a > 1.5 else 2
        wide = (b - a - 0.084) / count
        for k in range(count):
            s0, s1 = a + 0.042 + k * wide, a + 0.042 + (k + 1) * wide
            deep = 0.012 * (k % 2)  # sliding panes run behind each other
            if k:
                box(self.frames, s0 - 0.014, s0 + 0.014, -0.05, 0.026, sill + 0.042, head - 0.042)
            ring(self.frames, s0 + 0.003, s1 - 0.003, sill + 0.045, head - 0.045, 0.038, -0.03 - deep, 0.012 - deep)
            ring(self.gaskets, s0 + 0.04, s1 - 0.04, sill + 0.082, head - 0.082, 0.004, -0.014 - deep, 0.003 - deep)
            for d in (-0.016, 0.0):
                box(self.panes, s0 + 0.036, s1 - 0.036, d - deep - 0.002, d - deep + 0.002, sill + 0.078, head - 0.078)
            if small:
                box(self.screens, s0 + 0.02, s1 - 0.02, -0.046, -0.042, sill + 0.06, head - 0.06)
        edge = abs(face - middle)
        clad = (along and abs(y0 - STONE[2]) < 0.01) or (not along and abs(x0 - STONE[0]) < 0.01)
        if clad:  # a metal box frame stands out of the stone
            ring(self.frames, a - 0.012, b + 0.012, sill - 0.012, head + 0.012, 0.014, 0.03, edge + 0.1)
        elif not (along and abs(y0 - 4.6) < 0.01) and not (not along and abs(x0 - 6.4) < 0.01):
            box(self.frames, a - 0.04, b + 0.04, 0.02, edge + 0.035, sill - 0.012, sill + 0.004)
            box(self.frames, a - 0.04, b + 0.04, edge + 0.031, edge + 0.035, sill - 0.04, sill - 0.012)

    def trims(self):
        """Skirting and cornices in the rooms, and frames and closed doors in the doorways."""
        trim, leaves, metal = Boxes(), Boxes(), Boxes()
        rooms = [r for room in self.floor["rooms"] if room.get("label") != "Villa Entrance" for r in room["rects"]]
        for wall in self.floor["walls"]:
            x0, x1, y0, y1 = wall["r"]
            along = x1 - x0 > y1 - y0
            (at, end), faces = ((x0, x1), (y0, y1)) if along else ((y0, y1), (x0, x1))

            def box(boxes, a, b, c, d, z0, z1):
                boxes.add(*((a, b, c, d) if along else (c, d, a, b)), z0, z1)

            holes = sorted((h for h in wall.get("open", []) if h["type"] != "window"), key=lambda o: o["from"])
            stretches = []
            for hole in holes:
                stretches.append((at, hole["from"]))
                at = hole["to"]
            stretches.append((at, end))
            for face, out in ((faces[0], -1), (faces[1], 1)):
                for r in rooms:
                    run, edge = (r[:2], r[2:]) if along else (r[2:], r[:2])
                    if abs(edge[0 if out > 0 else 1] - face) > 0.02:
                        continue
                    for a, b in stretches:
                        a, b = max(a, run[0]), min(b, run[1])
                        for deep, z0, z1 in ((0.014, 0, 0.09), (0.05, self.top - 0.05, self.top), (0.025, self.top - 0.1, self.top - 0.05)):
                            box(trim, a, b, *sorted((face, face + out * deep)), z0, z1)
            head = self.h["doorHead"]
            for hole in holes:
                if hole["type"] == "double":
                    continue  # the front door has its own design
                a, b, (c, d) = hole["from"], hole["to"], faces
                for e in ((a - 0.06, a + 0.02, 0, head + 0.06), (b - 0.02, b + 0.06, 0, head + 0.06), (a, b, head - 0.02, head + 0.06)):
                    box(trim, *e[:2], c - 0.015, d + 0.015, *e[2:])
                if hole["type"] == "door":
                    middle = (c + d) / 2
                    box(leaves, a + 0.02, b - 0.02, middle - 0.02, middle + 0.02, 0.005, head - 0.02)
                    grip = b - 0.09 if hole["hinge"] == "from" else a + 0.09
                    box(metal, grip - 0.055, grip + 0.055, middle - 0.075, middle + 0.075, 1.0, 1.018)
                    box(metal, grip - 0.01, grip + 0.01, middle - 0.075, middle + 0.075, 1.0, 1.018)
        trim.build("Trims", self.white, 0.004)
        leaves.build("Inner doors", self.floors["wood"], 0.003)
        metal.build("Door handles", self.dark, 0.003)

    def inside(self):
        for i, room in enumerate(self.floor["rooms"] + self.floor["patches"]):
            boxes = Boxes()
            for r in room["rects"]:
                boxes.add(*r, -0.05, 0)
            boxes.build(f"Floor {i}", self.floors.get(room["floor"], self.floors["stone"]))
        for court in self.floor["courts"]:
            boxes = Boxes()
            for r in court["rects"]:
                boxes.add(*r, -0.05, 0)
            boxes.build("Court", self.pebbles)
        furniture = ROOT / ".blender/furniture.glb"
        if self.outside:
            self.staging()
        elif furniture.exists():
            bpy.ops.import_scene.gltf(filepath=str(furniture))
        for room in self.floor["rooms"]:
            if room.get("label") == "Villa Entrance":
                continue
            for x0, x1, y0, y1 in room["rects"]:
                area = (x1 - x0) * (y1 - y0)
                if area > 2:
                    lit = light("AREA", ((x0 + x1) / 2, (y0 + y1) / 2, self.top - 0.04), (1.0 if self.outside else 7) * area * self.time["rooms"], 0.6, (1, 0.84, 0.66) if self.time["lamps"] else (1, 0.9, 0.78))
                    lit.visible_camera = lit.visible_glossy = False

    def roof(self):
        parts = [r for room in self.floor["rooms"] + self.floor["patches"] for r in room["rects"]] + [w["r"] for w in self.floor["walls"]]
        courts = [grow(r, 0.0) for c in self.floor["courts"] for r in c["rects"]]
        # A little wider than the opening, so no roof edge shows on the porch walls.
        entrance = [(PORCH[0] - 0.05, 11.35, -5, 5.7), (11.3, PORCH[1] + 0.05, -5, 4.7)]
        white, top = self.inner, self.top
        slab("Ceilings", parts, [*courts, *entrance], top, top + 0.05, white, white, self.plaster)
        eaves = [grow(r, 0.85) for r in parts]
        slab("Roof", eaves, [*courts, *entrance], top + 0.08, top + 0.34, self.dark, self.dark, self.dark)
        self.roof_edge(eaves, [*courts, *entrance], top + 0.05, top + 0.36)
        # The entrance is the tallest part, so the front door is easy to find.
        self.high = top + 1.05
        x0, x1 = PORCH
        high = [(x0 - 0.75, x1 + 0.75, 1.0, 7.6)]
        slab("Entrance roof", high, [], self.high + 0.03, self.high + 0.22, self.dark, self.dark, self.dark)
        self.roof_edge(high, [], self.high, self.high + 0.24)
        upper = Boxes()
        upper.add(x0, x1, 6.8, 7.0, top, self.high)
        upper.add(x1, x1 + 0.2, 3.4, 7.0, top, self.high)
        upper.add(x0, 11.3, 5.6, 5.8, top, self.high)
        upper.add(11.3, x1, 4.6, 4.8, top, self.high)
        upper.add(11.3, 11.5, 4.6, 5.8, top, self.high)
        kit.merged("Walls", [self.solid, upper], self.plaster)

    def roof_edge(self, rects, holes, low, high):
        """Cedar boards under the roof, and a folded metal edge around it: a face, a cap and a drip."""
        rng = random.Random(3)
        boards, metal = Pieces(5), Boxes()
        wide = 0.118
        low_y, high_y = min(r[2] for r in rects), max(r[3] for r in rects)
        lines = [low_y + k * wide for k in range(int((high_y - low_y) / wide) + 1)]
        cuts = sorted({round(v, 4) for v in [*lines, *(e for r in [*rects, *holes] for e in r[2:])] if low_y <= v <= high_y})
        for y, y_end in zip(cuts, cuts[1:]):  # boards are sawn to fit where the roof steps
            middle = (y + y_end) / 2
            spans = sorted((r[0], r[1]) for r in rects if r[2] < middle < r[3])
            joined = []
            for a, b in spans:
                if joined and a <= joined[-1][1] + 1e-6:
                    joined[-1][1] = max(b, joined[-1][1])
                else:
                    joined.append([a, b])
            for r in holes:
                if r[2] < middle < r[3]:
                    joined = [q for a, b in joined for q in ([a, min(b, r[0])], [max(a, r[1]), b]) if q[1] - q[0] > 0.01]
            for a, b in joined:
                at, end = a + 0.03, b - 0.03
                while at < end:
                    stop = min(at + rng.uniform(2.2, 4.4), end)
                    stop = end if end - stop < 0.5 else stop
                    boards.add(at + 0.0008, stop - 0.0008, y + 0.0025, y_end - 0.0025, low + rng.uniform(0, 0.0012), low + 0.02, grain=0)
                    at = stop
        boards.build("Roof boards", self.cedar, 0.002)
        for axis, a, b, at, out, grow_a, grow_b in kit.outline(rects, holes):
            def strip(s0, s1, d0, d1, z0, z1):
                c, d = sorted((at + out * d0, at + out * d1))
                metal.add(*((s0, s1, c, d) if axis == "x" else (c, d, s0, s1)), z0, z1)

            for d0, d1, z0, z1, joint in ((-0.01, 0.012, low - 0.012, high - 0.07, 2.5), (-0.05, 0.03, high - 0.062, high + 0.012, 3.0), (-0.012, 0.02, low - 0.016, low - 0.004, 2.5)):
                s, end = a - d1 * grow_a, b + d1 * grow_b
                while s < end - 1e-6:
                    stop = min(s + joint, end)
                    stop = end if end - stop < 0.4 else stop
                    slip = rng.uniform(-0.0012, 0.0012)
                    strip(s + (0.0016 if s > a else 0), stop - (0.0016 if stop < b else 0), d0, d1 + slip, z0, z1 + slip)
                    s = stop
        metal.build("Roof metal", self.dark, 0.003)

    def stonework(self):
        """Split stone on the women salon and the left side of the porch, laid piece by piece."""
        sill, head, small = self.h["windowSill"], self.h["windowHead"], self.h["smallSill"]
        x0, x1, y = STONE
        low, top, high = GROUND - 0.06, self.top + 0.05, self.high
        stones = kit.Stones([low, small, sill, head, top, high], high)
        t = 0.012
        front = [(5.8 - t, 7.8 + t, sill, head)]
        stones.wall("x", y, -1, x0, x1, low, top, front, (True, True))
        stones.wall("x", y, -1, x1 - 0.2, x1, top, high, (), (True, True))
        stones.wall("y", x0, -1, y, 11.4, low, top, [(4.6 - t, 6.6 + t, sill, head), (9.0 - t, 9.6 + t, small, head)], (True, False))
        stones.wall("y", x1, 1, y, 5.6, low, high, (), (True, False))
        stones.wall("y", x1 - 0.2, -1, y, 7.0, top, high, (), (True, False))
        stones.build("Stonework", self.stone)
        core = Boxes()
        core.add(x1 - 0.2, x1, y, 7.0, self.top, high)
        core.build("Stone core", kit.plain("Mortar", "#6f675c", 0.95))

    def entrance(self):
        x0, x1 = PORCH
        # Upright cedar boards beside the front door.
        boards = Pieces(8)
        sill, head = self.h["smallSill"], self.h["windowHead"]
        at = 11.3
        while at < x1 - 0.01:
            end = min(at + 0.12, x1)
            for z0, z1 in ((0, sill), (head, self.high)) if end > 11.95 and at < 12.55 else ((0, self.high),):
                boards.add(at + 0.0025, end - 0.0025, 4.565 + random.Random(at).uniform(0, 0.002), 4.6, z0 + 0.012, z1, grain=2)
            at += 0.12
        boards.build("Cedar boards", self.cedar, 0.003)
        trim = Boxes()
        a, b, z0, z1, t = 11.95, 12.55, sill, self.h["windowHead"], 0.035
        for box in ((11.895, a + t, z0, z1), (b - t, 12.625, z0, z1),  # out to the nearest whole boards
                    (a, b, z0, z0 + t), (a, b, z1 - t, z1)):
            trim.add(*box[:2], 4.53, 4.7, *box[2:])
        trim.build("Porch window trim", self.dark, 0.002)
        # The double door.
        leaves, metal = Pieces(2), Boxes()
        for a, b, grip in ((9.44, 10.195, 10.12), (10.205, 10.96, 10.28)):
            for k in range(5):  # upright boards with a fine groove between them
                w = (b - a) / 5
                leaves.add(a + k * w + 0.0015, a + (k + 1) * w - 0.0015, 5.66, 5.715, 0.012, self.h["doorHead"] - 0.043, grain=2)
            metal.add(grip - 0.014, grip + 0.014, 5.585, 5.612, 0.5, 1.6)
            for z in (0.62, 1.48):
                metal.add(grip - 0.01, grip + 0.01, 5.6, 5.67, z, z + 0.02)
        head = self.h["doorHead"]
        for box in ((9.4, 9.44, 5.58, 5.8, 0, head), (10.96, 11.0, 5.58, 5.8, 0, head), (9.4, 11.0, 5.58, 5.8, head - 0.04, head)):
            metal.add(*box)
        metal.add(9.44, 10.96, 5.725, 5.735, 0, self.h["doorHead"] - 0.04)  # keeps light out of the gaps
        leaves.build("Front door", self.door, 0.004)
        metal.build("Door metal", self.dark, 0.003)
        metal = Boxes()
        metal.add(9.4, 11.0, 5.5, 5.8, 0.0, 0.012)               # the threshold
        metal.add(10.31, 10.35, 5.645, 5.662, 0.98, 1.17)         # the lock
        metal.add(11.12, 11.19, 5.588, 5.602, 1.18, 1.34)         # the bell
        metal.build("Door fittings", self.frame, 0.002)
        tiles = Pieces(4)
        for area in ((x0, x1, 1.7, 4.6), (x0, 11.3, 4.6, 5.6)):
            nx, ny = round((area[1] - area[0]) / 0.98), max(1, round((area[3] - area[2]) / 0.73))
            w, d = (area[1] - area[0]) / nx, (area[3] - area[2]) / ny
            for i in range(nx):
                for j in range(ny):
                    lip = 0.03 if area[2] + j * d < 1.71 else 0  # the front row reaches over the step
                    tiles.add(area[0] + i * w + 0.0018, area[0] + (i + 1) * w - 0.0018, area[2] + j * d + 0.0018 - lip, area[2] + (j + 1) * d - 0.0018, -0.03, 0, grain=0)
        tiles.build("Porch tiles", self.tiles, 0.0025)
        base = Boxes()
        base.add(x0, x1, 1.72, 5.7, GROUND - 0.1, -0.002 - 0.028)
        base.add(x0, x1, 1.75, 5.7, -0.03, -0.0035)
        base.build("Porch base", self.concrete)
        mat = Boxes()
        mat.add(9.65, 10.75, 4.75, 5.4, 0, 0.014)
        rug = mat.build("Door mat", kit.surface("Coir", kit.scanned("rough_linen"), 0.4, "#3a352e", plain_by=0.6, rough=(0.95, 0), relief=3), 0.006)
        rug.rotation_euler.z = 0.0

    def lamps(self):
        body, lit = Boxes(), Boxes()
        power = self.time["lamps"]

        def sconce(x, y, z, side):
            """A box lamp that shines up and down the wall. `side`: which way it sticks out, (x, y)."""
            cx, cy = x + side[0] * 0.05, y + side[1] * 0.05
            body.add(cx - 0.05, cx + 0.05, cy - 0.05, cy + 0.05, z, z + 0.28)
            for edge, down in ((z - 0.004, True), (z + 0.28, False)):
                lit.add(cx - 0.035, cx + 0.035, cy - 0.035, cy + 0.035, edge, edge + 0.004)
                light("SPOT", (cx + side[0] * 0.04, cy + side[1] * 0.04, edge + (-0.02 if down else 0.03)), 26 * power, 0.03, down=down, angle=95, blend=0.9)

        sconce(5.2, STONE[2] - 0.08, 1.35, (0, -1))
        sconce(8.4, STONE[2] - 0.08, 1.35, (0, -1))
        sconce(13.75, 3.4, 1.35, (0, -1))
        sconce(17.15, 3.4, 1.35, (0, -1))

        def downlight(x, y, z, strong=14):
            lit.add(x - 0.04, x + 0.04, y - 0.04, y + 0.04, z - 0.006, z - 0.002)
            light("SPOT", (x, y, z - 0.02), strong * power, 0.03, angle=100, blend=0.9)

        for x in (9.9, 11.0, 12.1):
            for y in (1.9, 3.6):
                downlight(x, y, self.high, 75)
        for x in (5.4, 6.8, 8.2):
            downlight(x, 1.95, self.top + 0.05)
        for x in (14.3, 15.45, 16.6):
            downlight(x, 2.95, self.top + 0.05)
        # The terrace and the garden side.
        for y in (13.7, 17.1):
            sconce(6.36, y, 1.35, (-1, 0))
        for y in (18.6, 22.0):
            sconce(4.9, y, 1.35, (-1, 0))
        for y in (12.6, 14.6, 16.6):
            downlight(5.75, y, self.top + 0.05, 60)
        body.build("Wall lamps", self.dark, 0.004)
        lit.build("Lamp faces", self.lamp)

    def terrace(self):
        """A paved terrace outside the living room, with cedar on the wall and a place to sit."""
        x0, x1, y0, y1 = TERRACE
        floor = Pieces(12)
        nx, ny = 6, 5
        w, d = (x1 - x0) / nx, (y1 - y0) / ny
        for i in range(nx):
            for j in range(ny):
                lift = self.rng.uniform(-0.0015, 0.0015)
                floor.add(x0 + i * w + 0.002, x0 + (i + 1) * w - 0.002, y0 + j * d + 0.002, y0 + (j + 1) * d - 0.002, GROUND - 0.1, GROUND + 0.06 + lift, grain=0)
        floor.add(x1 + 0.002, 7.4, y0, 13.0, GROUND - 0.1, GROUND + 0.06, grain=0)  # on to the side door
        floor.add(6.9, 7.4, 11.5, 12.9, GROUND, 0.0, grain=0)
        floor.build("Terrace", self.paving, 0.004)
        boards = Pieces(9)
        sill, head = self.h["windowSill"], self.h["windowHead"]
        at = 13.0
        while at < 17.59:
            end = min(at + 0.12, 17.6)
            clear = end <= 14.401 or at >= 16.399
            for z0, z1 in ((GROUND + 0.06, self.top + 0.05),) if clear else ((GROUND + 0.06, sill), (head, self.top + 0.05)):
                if clear or (at > 14.39 and end < 16.41):
                    boards.add(6.36, 6.4, at + 0.004, end - 0.004, z0, z1)
                else:  # a board on the edge of the window is cut to fit
                    a, b = (at, 14.4) if at < 14.4 else (16.4, end)
                    boards.add(6.36, 6.4, a + 0.004, b, GROUND + 0.06, self.top + 0.05)
                    c, d = (14.4, end) if at < 14.4 else (at, 16.4)
                    boards.add(6.36, 6.4, c, d - 0.004, z0, z1)
            at += 0.12
        boards.build("Terrace cedar", self.cedar, 0.003)
        trim = Boxes()
        for box in ((14.36, 14.4, sill - 0.04, head + 0.04), (16.4, 16.44, sill - 0.04, head + 0.04), (14.4, 16.4, sill - 0.04, sill), (14.4, 16.4, head, head + 0.04)):
            trim.add(6.33, 6.5, *box)
        trim.build("Terrace window trim", self.dark, 0.002)
        door = Pieces(14)
        for k in range(8):
            door.add(7.44, 7.47, 11.69 + k * 0.1275, 11.69 + (k + 1) * 0.1275 - 0.003, 0.012, self.h["doorHead"] - 0.05, grain=2)
        door.build("Garden door", self.door, 0.002)
        edge = Boxes()
        for box in ((11.65, 11.69, 0, 2.0), (12.71, 12.75, 0, 2.0), (11.69, 12.71, self.h["doorHead"] - 0.045, 2.0)):
            edge.add(7.385, 7.5, *box)
        edge.add(7.39, 7.4, 11.76, 11.79, 0.85, 1.25)
        edge.build("Garden door frame", self.frame, 0.002)
        self.lounge(GROUND + 0.06)

    def lounge(self, z):
        """A corner sofa with real cushions, two chairs, a low table, a rug and pots with plants."""
        metal, teak = Boxes(), Pieces(13)
        rng = self.rng
        cream, dark = kit.cloth_material("Outdoor linen", "#ddd6c9", size=0.35), kit.cloth_material("Outdoor charcoal", "#45423e", size=0.35)
        stripe = kit.cloth_material("Outdoor sand", "#b9a88f", size=0.35)

        def soft(size, at, turn=(0, 0, 0), material=cream, puff=0.035, sag=0.0):
            for o in kit.cushion("Cushion", material, size, puff, rng.randrange(10 ** 6), sag):
                o.location, o.rotation_euler = at, turn
                kit.show(o)

        def frame(x0, x1, y0, y1):
            """A slatted teak seat on a thin black frame."""
            for a in ((x0, x1, y0, y0 + 0.04), (x0, x1, y1 - 0.04, y1), (x0, x0 + 0.04, y0 + 0.04, y1 - 0.04), (x1 - 0.04, x1, y0 + 0.04, y1 - 0.04)):
                metal.add(*a, z + 0.2, z + 0.25)
            for x in (x0, x1 - 0.04):
                for y in (y0, y1 - 0.04):
                    metal.add(x, x + 0.04, y, y + 0.04, z, z + 0.2)

        frame(1.65, 2.55, 12.05, 15.85)
        frame(2.55, 4.75, 12.05, 12.95)
        for k in range(5):  # the backs: thin teak slats between black posts
            h = z + 0.3 + k * 0.075
            teak.add(1.655, 1.675, 12.07, 15.83, h, h + 0.055, grain=1)
            teak.add(1.68, 4.73, 12.055, 12.075, h, h + 0.055, grain=0)
        for y in (12.05, 13.3, 14.6, 15.81):
            metal.add(1.675, 1.705, y, y + 0.04, z + 0.25, z + 0.68)
        for x in (3.2, 4.71):
            metal.add(x, x + 0.04, 12.075, 12.105, z + 0.25, z + 0.68)
        jit = lambda by=0.012: rng.uniform(-by, by)
        for k in range(4):  # along x = 1.7
            y = 12.5 + k * 0.95 if k else 12.52
            soft((0.86, 0.93, 0.15), (2.12 + jit(0.006), y + jit(0.006), z + 0.335), (0, 0, jit()), sag=0.012)
            if k:
                soft((0.9, 0.46, 0.17), (1.83 + jit(), y + jit(), z + 0.62), (math.radians(78 + rng.uniform(-3, 3)), 0, math.pi / 2 + jit(0.03)), puff=0.06)
        for k in range(2):
            x = 3.1 + k * 1.09
            soft((1.07, 0.86, 0.15), (x + jit(0.006), 12.52, z + 0.335), (0, 0, jit()), sag=0.012)
        for x in (2.2, 3.12, 4.2):
            soft((0.98, 0.46, 0.17), (x + jit(), 12.24 + jit(), z + 0.62), (math.radians(78 + rng.uniform(-3, 3)), 0, math.pi + jit(0.03)), puff=0.06)
        for x, y, turn, m in ((2.12, 13.05, 2.1, dark), (2.02, 15.35, 1.75, stripe), (2.1, 14.95, 1.45, dark), (4.3, 12.45, 3.3, stripe)):
            soft((0.45, 0.45, 0.1), (x, y, z + 0.62), (math.radians(68 + rng.uniform(-6, 6)), jit(0.12), turn), m, 0.06)
        # A throw left over the end of the sofa.
        noise = kit.Noise(5)
        u, v = np.meshgrid(np.linspace(0, 1, 60), np.linspace(0, 1, 90), indexing="ij")
        run = v * 1.55
        px = 1.72 + np.minimum(run, 0.86) + np.clip(run - 0.86, 0, 0.05)
        pz = z + 0.445 - np.clip(run - 0.9, 0, None) + 0.012 * noise(np.stack([u * 5, v * 7, u * 0], -1), 1, 3)
        py = 15.28 + u * 0.42 + 0.02 * noise(np.stack([v * 5, u * 0, u * 2], -1), 1, 2)
        i, j = np.meshgrid(np.arange(59), np.arange(89), indexing="ij")
        k = (i * 90 + j).ravel()
        throw = kit.show(kit.raw_mesh("Throw", np.stack([px + 0.015 * np.sin(u * 19 + v * 3) * np.clip(run - 0.86, 0, 0.3) * 3, py, pz], -1).reshape(-1, 3), np.stack([k, k + 90, k + 91, k + 1], 1), dark, smooth=True))
        throw.modifiers.new("Thick", "SOLIDIFY").thickness = 0.008
        # The low table: teak boards on a black frame, with a tray, glasses and a lantern.
        for k in range(9):
            teak.add(3.12, 4.42, 13.85 + k * 0.088, 13.85 + k * 0.088 + 0.082, z + 0.33, z + 0.355, grain=0)
        for a in ((3.14, 4.4, 13.87, 13.9), (3.14, 4.4, 14.6, 14.63), (3.14, 3.17, 13.9, 14.6), (4.37, 4.4, 13.9, 14.6)):
            metal.add(*a, z + 0.3, z + 0.329)
        for x in (3.14, 4.37):
            for y in (13.87, 14.6):
                metal.add(x, x + 0.03, y, y + 0.03, z, z + 0.3)
        metal.add(3.3, 3.75, 14.05, 14.35, z + 0.356, z + 0.364)
        clay = kit.plain("Glazed clay", "#d8d2c6", 0.35, bump=0.1, bump_size=30)

        def turned(name, material, at, profile, sides=48):
            """A round thing, from (radius, height) points."""
            t = np.linspace(0, math.tau, sides, endpoint=False)
            p = np.array(profile)
            verts = np.stack([p[:, None, 0] * np.cos(t), p[:, None, 0] * np.sin(t), np.repeat(p[:, 1:2], sides, 1)], -1).reshape(-1, 3) + at
            f = np.array([[a * sides + b, a * sides + (b + 1) % sides, (a + 1) * sides + (b + 1) % sides, (a + 1) * sides + b] for a in range(len(p) - 1) for b in range(sides)])
            return kit.show(kit.raw_mesh(name, verts, f, material, smooth=True))

        top = z + 0.355
        for x, y in ((3.4, 14.13), (3.52, 14.25)):
            turned("Cup", clay, (x, y, top + 0.009), [(0, 0), (0.028, 0), (0.036, 0.03), (0.038, 0.075), (0.035, 0.075), (0.033, 0.03), (0, 0.006)])
        turned("Jug", clay, (3.63, 14.16, top + 0.009), [(0, 0), (0.05, 0), (0.062, 0.05), (0.055, 0.12), (0.035, 0.17), (0.04, 0.2), (0.036, 0.2), (0.03, 0.17), (0, 0.16)])
        turned("Bowl", clay, (4.08, 14.36, top), [(0, 0), (0.06, 0), (0.13, 0.05), (0.15, 0.075), (0.143, 0.075), (0.12, 0.05), (0, 0.015)])
        # Two chairs across the table.
        for cx, cy, turn in ((5.25, 13.75, math.pi / 2 + 0.16), (5.2, 14.85, math.pi / 2 - 0.12)):
            put = lambda dx, dy: (cx + dx * math.cos(turn) - dy * math.sin(turn), cy + dx * math.sin(turn) + dy * math.cos(turn))
            before = len(metal.verts)
            for x in (-0.36, 0.33):
                metal.add(x, x + 0.03, -0.38, -0.35, 0, 0.56)
                metal.add(x, x + 0.03, 0.34, 0.37, 0, 0.72)
                metal.add(x, x + 0.03, -0.35, 0.34, 0.53, 0.56)
            metal.add(-0.33, 0.33, -0.38, -0.35, 0.24, 0.27)
            metal.add(-0.33, 0.33, 0.34, 0.37, 0.24, 0.27)
            metal.add(-0.33, 0.33, 0.34, 0.37, 0.69, 0.72)
            for m in range(before, len(metal.verts)):
                a, b, c = metal.verts[m]
                metal.verts[m] = (*put(a, -b), z + c)
            for o in kit.cushion("Chair seat", cream, (0.64, 0.68, 0.13), 0.035, int(cx * 100), 0.01):
                o.location, o.rotation_euler = (*put(0, 0.02), z + 0.335), (0, 0, turn)
                kit.show(o)
            for o in kit.cushion("Chair back", cream, (0.62, 0.42, 0.14), 0.05, int(cy * 100)):
                o.location, o.rotation_euler = (*put(0, -0.24), z + 0.6), (math.radians(76), 0, turn + math.pi)
                kit.show(o)
        metal.build("Lounge metal", self.frame, 0.003)
        teak.build("Lounge teak", self.cedar, 0.003)
        # A woven rug, a little wavy at the edge.
        u, v = np.meshgrid(np.linspace(0, 1, 90), np.linspace(0, 1, 90), indexing="ij")
        p = np.stack([2.35 + u * 3.1, 12.85 + v * 2.75, z + 0.008 + 0 * u], -1)
        p[..., :2] += 0.012 * noise(p * 1.3, 1, 2)[..., None]
        p[..., 2] += 0.003 * noise(p * 2 + 7, 1, 2)
        i, j = np.meshgrid(np.arange(89), np.arange(89), indexing="ij")
        k = (i * 90 + j).ravel()
        rug = kit.show(kit.raw_mesh("Outdoor rug", p.reshape(-1, 3), np.stack([k, k + 90, k + 91, k + 1], 1), kit.surface("Rug weave", kit.scanned("rough_linen"), 0.22, "#cbc1b0", plain_by=0.4, rough=(0.95, 0), relief=5, worn=0.25), smooth=True))
        rug.modifiers.new("Thick", "SOLIDIFY").thickness = 0.008
        # Big pots by the wall, and lanterns.
        pot = kit.surface("Pot", kit.scanned("concrete_floor_worn_001"), 1.2, "#77736c", plain_by=0.4, rough=(0.6, 0.4), worn=0.3)
        shape = lambda r, h: [(0, 0), (r * 0.72, 0), (r * 0.92, h * 0.5), (r, h), (r * 0.9, h), (r * 0.88, h * 0.9), (0, h * 0.88)]
        turned("Pot", pot, (5.95, 17.05, z), shape(0.3, 0.62))
        turned("Pot", pot, (5.55, 17.3, z), shape(0.2, 0.4))
        turned("Pot", pot, (6.95, 13.0 - 1.35, z), shape(0.2, 0.42))
        self.pots = [((5.95, 17.05, z + 0.52), "olive"), ((5.55, 17.3, z + 0.33), "sedge"), ((6.95, 11.65, z + 0.36), "ball")]
        case, flame = Boxes(), Boxes()
        for x, y, w, h in ((5.0, 17.2, 0.09, 0.42), (4.72, 17.3, 0.07, 0.28)):
            for a, b in ((-w, -w), (w - 0.01, -w), (-w, w - 0.01), (w - 0.01, w - 0.01)):
                case.add(x + a, x + a + 0.01, y + b, y + b + 0.01, z, z + h)
            for t in (0.0, h - 0.015):
                case.add(x - w, x + w, y - w, y + w, z + t, z + t + 0.015)
            flame.add(x - 0.03, x + 0.03, y - 0.03, y + 0.03, z + 0.015, z + 0.12)
            if self.time["lamps"]:
                light("POINT", (x, y, z + 0.16), 3 * self.time["lamps"], 0.025, (1, 0.5, 0.2))
        case.build("Lanterns", self.frame, 0.001)
        flame.build("Candles", kit.glow("Candle", "#ffd9ac", 6 * self.time["lamps"]))

    # The garden

    def garden(self):
        rng = np.random.default_rng(11)
        path = (9.3, 12.7, -8.1, 1.72)
        self.beds = [(3.0, 9.3, 0.1, 2.4), (7.9, 9.3, -7.6, 0.1), (12.7, 14.1, -7.6, 0.9), (12.7, 19.4, 0.9, 3.4), (3.3, 4.6, 2.4, 11.3), (3.6, 4.9, 17.75, 23.4)]
        house = [(4.6, 9, 2.4, 25.6), (9, 13, 1.7, 25.6), (13, 17.9, 3.4, 25.6), (17.9, 19.4, 13, 25.6), (4.6, 7.4, 11.3, 13.1)]
        solid = [path, TERRACE, *self.beds, *house]
        self.ground(rng, path, solid)
        self.lawn(rng, solid)
        self.planting(rng, path)
        self.background(rng)

    def ground(self, rng, path, solid):
        level = GROUND - 0.03
        turfy = kit.surface("Lawn soil", kit.scanned("brown_mud_leaves_01"), 1.7, "#6f7a4a", plain_by=0.4, rough=(0.6, 0.4), relief=2)
        slab("Lawn soil", [(-60, 80, -8.2, 90)], solid, level - 0.3, level, turfy, turfy, turfy)
        beds = Boxes()
        for r in [*self.beds, path]:
            beds.add(*r, level - 0.3, level)
        beds.build("Bed soil", self.pebbles)
        steel = Boxes()
        for axis, a, b, at, out, *_ in kit.outline(self.beds, [path, TERRACE, (4.6, 19.4, 2.4, 26)]):
            c, d = sorted((at, at - out * 0.006))
            steel.add(*((a, b, c, d) if axis == "x" else (c, d, a, b)), GROUND - 0.2, GROUND + 0.012)
        steel.build("Steel edging", kit.metal("Edging steel", "#4a3b30", 0.7, 0))
        slabs = Pieces(6)
        y = path[2]
        while y < 1.6:
            end = min(y + 1.12, 1.68)
            for a, b in ((9.52, 10.98), (11.02, 12.48)):
                drop = rng.uniform(-0.003, 0.003)
                slabs.add(a, b, y, end, GROUND - 0.1, GROUND + 0.018 + drop, grain=0)
            y += 1.2
        for k in range(-24, 40):  # the pavement along the street
            slabs.add(k * 1.6 + 0.004, k * 1.6 + 1.596, -10.3, -8.2, GROUND - 0.1, GROUND - 0.01 + rng.uniform(-0.003, 0.003), grain=0)
        slabs.build("Paving", self.paving, 0.006)
        kerb = Pieces(7)
        for k in range(-40, 64):
            kerb.add(k + 0.003, k + 0.997, -10.46, -10.305, GROUND - 0.3, GROUND + rng.uniform(-0.003, 0.003), grain=0)
        kerb.build("Kerb", self.concrete, 0.012)
        road = Boxes()
        road.add(-90, 110, -17.5, -10.46, GROUND - 0.3, GROUND - 0.12)
        road.build("Road", kit.surface("Asphalt", kit.scanned("clean_asphalt"), 3.0, "#8a8884", rough=(0.4, 0.6), relief=2, worn=0.5))
        far = Boxes()
        far.add(-250, 270, -200, -17.5, GROUND - 0.5, GROUND - 0.03)
        far.add(-250, 270, 90, 300, GROUND - 0.5, GROUND - 0.03)
        far.build("Land", self.soil)
        # Loose stones on the gravel.
        kinds = [kit.pebble(f"p{i}", kit.plain(f"Pebble {i}", c, 0.8), i) for i, c in enumerate(("#a09a8f", "#b9b1a3", "#857f76", "#cbc4b7", "#9b8e7d", "#aaa59d"))]
        at = []
        for r in self.beds:
            n = int((r[1] - r[0]) * (r[3] - r[2]) * 2600)
            at.append(np.stack([rng.uniform(r[0] + 0.01, r[1] - 0.01, n), rng.uniform(r[2] + 0.01, r[3] - 0.01, n), np.full(n, level + 0.003)], 1))
        at = np.concatenate(at)
        kit.instances("Gravel", kinds, at, rng.uniform(0, math.tau, (len(at), 3)), rng.uniform(0.005, 0.0125, len(at)))

    def lawn(self, rng, solid):
        eye = np.array(self.view["at"][:2]) if self.view else np.array([5.0, -10.0])
        fresh = kit.leaf_material("Lawn", "#3f5a24", "#86a04e", through=0.32, rough=0.4, spread=0.05, patches="#9a9a58")
        kinds = [kit.turf(f"t{i}", fresh, i, count=52) for i in range(12)]
        area = (-9.0, 27.0, -8.2, 34.0)
        n = int((area[1] - area[0]) * (area[3] - area[2]) * 300)
        at = np.stack([rng.uniform(*area[:2], n), rng.uniform(*area[2:], n)], 1)
        ahead = np.array(self.view["to"]) - eye if self.view else np.array([0.3, 1.0])
        far, ahead = np.linalg.norm(at - eye, axis=1), ahead / np.linalg.norm(ahead)
        seen = ((at - eye) @ ahead) / np.maximum(far, 1e-6) > 0.72
        keep = seen & (rng.uniform(0, 1, n) < np.clip(10 / np.maximum(far, 1), 0.3, 1) ** 1.2)
        for r in solid:  # a few blades lean over the edges
            keep &= ~kit_inside(at, r, -0.012)
        for x, y in LAWN_TREES:  # bare ground around the trunks
            keep &= np.hypot(at[:, 0] - x, at[:, 1] - y) > 0.55 + rng.normal(0, 0.03, len(at))
            m = 900
            a, d = rng.uniform(0, math.tau, m), 0.6 * np.sqrt(rng.uniform(0, 1, m))
            chips = np.column_stack([x + d * np.cos(a), y + d * np.sin(a), GROUND - 0.02 + 0.05 * (1 - d / 0.6)])
            kit.instances("Bark chips", [kit.pebble(f"c{i}", kit.plain(f"Bark chip {i}", c, 0.95), 70 + i) for i, c in enumerate(("#4a382a", "#5f4835", "#382b21"))], chips, rng.uniform(0, math.tau, (m, 3)), rng.uniform(0.012, 0.03, m))
        at, far = at[keep], far[keep]
        z = np.full(len(at), GROUND - 0.03)
        turn = np.stack([rng.normal(0, 0.06, len(at)), rng.normal(0, 0.06, len(at)), rng.uniform(0, math.tau, len(at))], 1)
        kit.instances("Turf", kinds, np.column_stack([at, z]), turn, rng.uniform(0.75, 1.15, len(at)) * np.clip(far / 14, 1, 1.35))
        # The joints of the path are green too.
        joints = []
        for y in np.arange(-8.1 + 1.12, 1.5, 1.2):
            m = 150
            joints.append(np.stack([rng.uniform(9.5, 12.5, m), y + 0.04 + rng.normal(0, 0.012, m), np.full(m, GROUND - 0.03)], 1))
        for x in (9.42, 12.58):
            m = 1100
            joints.append(np.stack([x + rng.uniform(-0.08, 0.06, m), rng.uniform(-8.1, 1.6, m), np.full(m, GROUND - 0.03)], 1))
        joints = np.concatenate(joints)
        small = [kit.turf(f"j{i}", fresh, 40 + i, 0.04, 26, (0.02, 0.045)) for i in range(5)]
        kit.instances("Joint grass", small, joints, np.column_stack([np.zeros((len(joints), 2)), rng.uniform(0, math.tau, len(joints))]), rng.uniform(0.6, 1.0, len(joints)))
        # Leaves that the wind left behind.
        dry = kit.leaf_material("Dry leaves", "#5c4326", "#b08d4f", through=0.15, rough=0.7)
        m = 420
        spread = np.stack([rng.uniform(-6, 24, m), rng.uniform(-10, 24, m)], 1)
        ok = ~np.any([kit_inside(spread, r, 0) for r in solid if r[1] > 14.2 or r[3] > 10], axis=0)
        spread = spread[ok]
        lift = np.where(spread[:, 1] < -8.2, GROUND + 0.0, np.where((spread[:, 0] > 9.5) & (spread[:, 0] < 12.5), GROUND + 0.024, GROUND + 0.012))
        kit.instances("Fallen leaves", [kit.fallen_leaf(f"l{i}", dry, i) for i in range(6)], np.column_stack([spread, lift]), np.stack([rng.normal(0, 0.2, len(spread)), rng.normal(0, 0.2, len(spread)), rng.uniform(0, math.tau, len(spread))], 1), rng.uniform(0.6, 1.2, len(spread)))

    def planting(self, rng, path):
        """Beds planted in drifts: grasses at the back, clipped balls, lavender, low sedge in between."""
        green = kit.leaf_material("Grass blades", "#59602f", "#9aa35f", through=0.3)
        plume = kit.leaf_material("Plumes", "#b8a688", "#e6dbc4", through=0.5, rough=0.9)
        sedge = kit.leaf_material("Sedge", "#4c5f35", "#8ea05f", through=0.3)
        grey = kit.leaf_material("Lavender leaves", "#5f6a55", "#9aa68c", through=0.2)
        purple = kit.leaf_material("Lavender flowers", "#6d6684", "#aea6c0", through=0.3, rough=0.9)
        box = kit.leaf_material("Box", "#2b4120", "#7a9748", through=0.25, rough=0.35)
        core = kit.plain("Box core", "#11170b", 1)
        sorts = {
            "grass": [kit.fountain_grass(f"g{i}", green, plume, i, 0.55 + 0.07 * (i % 3), 520, 12 + 4 * (i % 3)) for i in range(5)],
            "sedge": [kit.fountain_grass(f"s{i}", sedge, plume, 20 + i, 0.27, 260, 0, 0.05) for i in range(5)],
            "lavender": [kit.lavender(f"v{i}", grey, purple, i, 0.44, 190) for i in range(5)],
            "ball": [kit.clipped(f"b{i}", box, core, 0.3, 6500, (0.02, 0.011), i) for i in range(6)],
        }
        # Shears never leave two alike: some are flat domes, some lean, some are egg shaped.
        for (wide, deep, high, lean), parts in zip(((1, 1, 1, 0), (1.14, 0.98, 0.82, 0.05), (0.95, 1.05, 1.1, -0.06), (1.22, 1.08, 0.72, 0), (1.02, 0.94, 0.94, 0.1), (0.9, 0.96, 1.2, 0.03)), sorts["ball"]):
            for o in parts:
                v = np.empty(len(o.data.vertices) * 3, "f")
                o.data.vertices.foreach_get("co", v)
                v = v.reshape(-1, 3)
                v = np.stack([v[:, 0] * wide + v[:, 2] * lean, v[:, 1] * deep, v[:, 2] * high], 1)
                o.data.vertices.foreach_set("co", v.ravel())
                o.data.update()
        lamps = ((9.12, -6.4), (12.88, -4.9), (9.12, -3.4), (12.88, -1.9), (9.12, -0.4), (1.9, 9.2), (-0.7, 7.4), (2.6, 5.3))
        placed, taken = {k: [] for k in sorts}, [(x, y, 0.12) for x, y in lamps]  # plants keep clear of the lamps

        def fill(area, sort, count, room, size=(0.85, 1.15), tries=40):
            x0, x1, y0, y1 = area
            for _ in range(count):
                for _ in range(tries):
                    x, y = rng.uniform(x0, x1), rng.uniform(y0, y1)
                    if all(math.dist((x, y), t[:2]) > room + t[2] for t in taken):
                        taken.append((x, y, room))
                        placed[sort].append((x, y, rng.uniform(*size)))
                        break

        left, along_left, along_right, right, side, back = self.beds
        for area, n in (((3.3, 5.5, 1.75, 2.05), 5), ((8.1, 8.95, 1.7, 2.05), 2), ((13.2, 14.2, 2.7, 3.0), 2), ((16.7, 19.1, 2.7, 3.05), 6), ((3.75, 4.2, 2.6, 4.4), 4), ((3.75, 4.2, 6.9, 8.9), 5), ((3.75, 4.2, 9.8, 11.0), 3), ((4.05, 4.45, 18.0, 19.5), 3), ((4.05, 4.45, 21.2, 23.1), 4), ((8.15, 8.6, -7.3, -6.0), 3), ((8.15, 8.6, -3.2, -0.6), 4), ((13.2, 13.8, -7.2, -4.8), 5), ((13.2, 13.8, -1.0, 0.6), 3), ((9.6, 9.7, 9, 9.1), 0)):
            fill(area, "grass", n, 0.21, (0.9, 1.15))
        # Clipped balls in loose groups: one big, with none to three smaller ones close by.
        for area, n in (((3.6, 8.9, 0.75, 1.45), 3), ((13.4, 18.9, 1.7, 2.4), 4), ((8.35, 8.75, -7.0, -0.6), 2), ((13.2, 13.6, -7.0, 0.2), 2), ((3.75, 4.05, 3.2, 10.5), 3), ((4.0, 4.3, 18.4, 22.6), 2)):
            x0, x1, y0, y1 = area
            long = y1 - y0 > x1 - x0
            for k in range(n):
                share = (k + rng.uniform(0.15, 0.85)) / n
                size = rng.uniform(1.1, 1.5)
                for _ in range(60):
                    x, y = (rng.uniform(x0, x1), y0 + share * (y1 - y0)) if long else (x0 + share * (x1 - x0), rng.uniform(y0, y1))
                    if all(math.dist((x, y), t[:2]) > 0.27 * size + 0.75 * t[2] for t in taken):
                        break
                    share = (k + rng.uniform(0, 1)) / n
                group = [(x, y, size)]
                for _ in range(rng.choice([0, 1, 1, 2, 3])):
                    small = rng.uniform(0.42, 0.85)
                    for _ in range(30):
                        a, far = rng.uniform(0, math.tau), 0.3 * (size + small) * rng.uniform(0.86, 1.25)
                        u, v = x + far * math.cos(a), y + far * math.sin(a)
                        if x0 - 0.2 < u < x1 + 0.2 and y0 - 0.2 < v < y1 + 0.2 and all(math.dist((u, v), g[:2]) > 0.25 * (small + g[2]) for g in group):
                            group.append((u, v, small))
                            break
                others = list(taken)
                for u, v, one in group:
                    if all(math.dist((u, v), t[:2]) > 0.24 * one + 0.7 * t[2] for t in others):
                        taken.append((u, v, 0.27 * one))
                        placed["ball"].append((u, v, one))
        for area, n in (((3.3, 9.0, 0.35, 1.0), 9), ((13.0, 19.1, 1.15, 1.8), 10), ((8.3, 9.05, -6.4, -3.6), 7), ((12.95, 13.7, -4.6, -1.4), 7), ((3.55, 4.35, 2.6, 11.1), 9), ((3.85, 4.6, 17.9, 23.2), 7)):
            fill(area, "lavender", n, 0.19, (0.75, 1.15))
        for r in self.beds:
            area = (r[0] + 0.1, r[1] - 0.1, r[2] + 0.1, r[3] - 0.1)
            fill(area, "sedge", int((r[1] - r[0]) * (r[3] - r[2]) * 13), 0.07, (0.7, 1.25), 25)
        for sort, models in sorts.items():
            spots = np.array(placed[sort])
            kind = rng.integers(0, len(models), len(spots))
            turn = np.stack([rng.normal(0, 0.05, len(spots)), rng.normal(0, 0.05, len(spots)), rng.uniform(0, math.tau, len(spots))], 1)
            for part in range(len(models[0])):
                kit.instances(f"{sort} {part}", [m[part] for m in models], np.column_stack([spots[:, :2], np.full(len(spots), GROUND - 0.035)]), turn, spots[:, 2], kind)
        for at, sort in getattr(self, "pots", []):
            if sort in sorts:
                for o in sorts[sort][0]:
                    kit.show(bpy.data.objects.new("Potted", o.data)).location = at
        # Small spotlights in the ground: under the olive trees and against the stone.
        if self.time["lamps"]:
            for x, y, tx, ty, tz, power in ((2.2, 1.4, 2.6, 2.9, 3.0, 60), (3.3, 3.4, 2.4, 2.6, 3.0, 45), (20.2, 4.2, 21.0, 5.6, 3.0, 60), (1.5, 8.6, 0.5, 9.7, 3.0, 50), (6.3, 2.05, 6.3, 2.36, 2.0, 9), (3.95, 4.0, 4.5, 4.0, 2.0, 22), (3.95, 7.6, 4.5, 7.6, 2.0, 22), (3.95, 10.4, 4.5, 10.4, 2.0, 22),
                                             (-0.7, 8.2, 0.6, 9.6, 2.6, 90), *((-2.9, y, -4.9, y + 0.3, 2.4, 70) for y in (-5.5, -2.7, 0.2, 3.1, 6.2, 9.0, 12.1)), *((22.9, y, 24.9, y + 0.3, 2.4, 60) for y in (-5.0, -2.2, 0.9, 3.8, 6.9, 10.0)), *((x, -17.2, x, -19.6, 2.4, 150) for x in (-9.0, -5.2, -1.0, 3.2, 7.4))):
                spot = light("SPOT", (x, y, GROUND + 0.05), power * self.time["lamps"], 0.03, color=(1, 0.86, 0.68), angle=95, blend=1)
                spot.rotation_euler = Vector((tx - x, ty - y, tz)).to_track_quat("-Z", "Y").to_euler()
        # Low black lamps along the path.
        post, lit = Boxes(), Boxes()
        for x, y in lamps:
            post.add(x - 0.02, x + 0.02, y - 0.02, y + 0.02, GROUND - 0.1, GROUND + 0.42)
            post.add(x - 0.055, x + 0.055, y - 0.055, y + 0.055, GROUND + 0.42, GROUND + 0.435)
            lit.add(x - 0.035, x + 0.035, y - 0.035, y + 0.035, GROUND + 0.415, GROUND + 0.4195)
            light("SPOT", (x, y, GROUND + 0.4), 24 * self.time["lamps"], 0.03, angle=150, blend=1)
        post.build("Path lamps", self.frame, 0.002)
        lit.build("Path lamp faces", self.lamp)

    def background(self, rng):
        """Trees, hedges and other houses around the plot. No two trees near the house are the same."""
        bark = kit.surface("Bark", kit.scanned("bark_willow"), 1.0, "#a59888", plain_by=0.2, rough=(0.8, 0.2), relief=3)
        pale = kit.surface("Olive bark", kit.scanned("bark_willow"), 0.7, "#cfc4b2", plain_by=0.4, rough=(0.8, 0.2), relief=2)
        ash = kit.leaf_material("Ash leaves", "#2d3c1f", "#66793f", through=0.24)
        lime = kit.leaf_material("Lime leaves", "#384a22", "#768746", through=0.28)
        deep = kit.leaf_material("Dark leaves", "#232f1b", "#4e6235", through=0.2)
        silver = kit.leaf_material("Olive leaves", "#4d5a3f", "#8d9873", back="#a9b198", through=0.2)
        needle = kit.leaf_material("Cypress", "#1f3119", "#4d6634", through=0.12, rough=0.6)
        self.olive = [kit.tree(f"olive {i}", silver, pale, 30 + i, 3.9, trunk=0.3, stems=3, spread=0.4, limbs=8, boughs=8, twigs=7, per_twig=62, leaf_size=(0.055, 0.012), cloud=0.1, girth=0.013) for i in range(3)]
        big = [kit.tree(f"tree {i}", leaf, bark, i, 9.0, trunk=0.16 + 0.03 * (i % 3), spread=0.4 + 0.05 * (i % 3), limbs=17, boughs=12, twigs=9, per_twig=60, leaf_size=(0.085, 0.045), cloud=0.17, rise=0.1 + 0.1 * (i % 3)) for i, leaf in enumerate((ash, lime, deep, ash, deep, lime, ash, lime, deep))]
        slim = [kit.cypress(f"cypress {i}", needle, bark, i, 7.0 + i * 0.4, 0.5 + 0.05 * i) for i in range(3)]

        def set_out(name, models, spots):
            """`spots`: (x, y, size). Shows both parts of each tree."""
            spots = np.array(spots, "f")
            kind = np.arange(len(spots)) % len(models)
            turn = np.stack([np.zeros(len(spots)), np.zeros(len(spots)), rng.uniform(0, math.tau, len(spots))], 1)
            for part in range(2):
                kit.instances(f"{name} {part}", [m[part] for m in models], np.column_stack([spots[:, :2], np.full(len(spots), GROUND - 0.06)]), turn, spots[:, 2], kind)

        set_out("Olives", self.olive, [(x, y, size) for (x, y), size in zip(LAWN_TREES, (1.0, 1.08, 1.0, 0.95))])
        for at, sort in getattr(self, "pots", []):
            if sort == "olive":
                for o in self.olive[1]:
                    potted = kit.show(bpy.data.objects.new("Potted olive", o.data))
                    potted.location, potted.scale = at, (0.46,) * 3
        # Indoor trees near the windows.
        for x, y, size, one in ((12.2, 10.9, 0.62, 1), *(((6.95, 8.4, 0.17, 2), (13.6, 7.0, 0.32, 0), (9.3, 14.1, 0.32, 2)) if self.outside else ())):
            for o in self.olive[one]:
                indoor = kit.show(bpy.data.objects.new("Indoor olive", o.data))
                indoor.location, indoor.scale = (x, y, 1.02 if size < 0.2 else 0.35), (size,) * 3
        near = [(1.5, 33, 0.95), (8, 36, 1.1), (14.5, 34.5, 0.9), (20, 37, 1.15), (26.5, 32, 0.95), (31, 24, 1.05), (28.6, 12.5, 0.95), (28.2, 6.0, 0.8), (31.5, 17.5, 1.0), (30, 0.5, 0.9), (-7.6, 6.2, 0.85), (-7.4, 11.5, 0.9), (5, 31.8, 0.8), (17.5, 33, 0.8), (11.5, 40, 1.15), (-1.5, 41, 1.2), (-9, 27, 1.0), (-11, 14, 1.05), (-9.5, 2, 0.9), (33, 3, 1.0), (-5, 39, 1.2)]
        set_out("Trees", big, near)
        set_out("Cypresses", slim, [(24.9, 20.0, 1), (24.9, 21.5, 0.92), (24.9, 23.0, 1.05), (-6.3, 31.0, 1.1), (-6.4, 29.4, 0.95)])
        ring = []
        for k in range(110):
            a, r = math.tau * k / 110 + rng.normal(0, 0.02), rng.uniform(58, 105)
            x, y = 9 + r * math.cos(a), 5 + r * math.sin(a)
            ring.append((x, y, rng.uniform(0.9, 1.6)))
        ring += [(x + rng.uniform(-2, 2), -21 + rng.uniform(-1.5, 1.5), rng.uniform(0.75, 1.0)) for x in range(-34, 60, 9)]
        set_out("Far trees", big, ring)
        # Clipped hedges around the plot.
        hedge = kit.leaf_material("Hedge", "#2a3f1d", "#71893f", through=0.25, rough=0.4)
        core = kit.plain("Hedge core", "#0f140a", 1)
        kinds = [kit.clipped(f"hedge {i}", hedge, core, (2.0, 0.8, 1.75), 1900, (0.045, 0.026), 60 + i, 0.05, 0.12) for i in range(4)]
        runs = [((x, 31.0), 0) for x in np.arange(-5, 24.9, 1.97)] + [((24.6, y), math.pi / 2) for y in np.arange(-7.4, 31, 1.97)] + [((-4.6, y), math.pi / 2) for y in np.arange(-7.4, 31, 1.97)]
        runs += [((x, -19.2), 0) for x in np.arange(-40, 60, 1.97)]
        at = np.array([(x, y, GROUND - 0.05) for (x, y), _ in runs])
        turn = np.array([(0, 0, a + 0.008 * rng.normal()) for _, a in runs])
        kind = rng.integers(0, 4, len(at))
        for part in range(2):
            kit.instances(f"Hedges {part}", [k[part] for k in kinds], at, turn, rng.uniform(0.98, 1.03, len(at)), kind)
        self.neighbours()

    def neighbours(self):
        """Plain modern houses beyond the hedges. They only need to look right from far away."""
        walls = [Boxes(), Boxes()]
        roofs, glass, frames, home, at_home = Boxes(), Boxes(), Boxes(), Boxes(), random.Random(4)
        homes = [(36, 47, 8, 20, 5.9, 1), (-3, 8, 41, 52, 5.7, 1), (15, 28, 42, 53, 3.3, 0), (-24, -13, 6, 19, 5.8, 1), (36, 48, 30, 41, 6.0, 1),
                 (-12, 0, -38, -27, 5.8, 0), (5, 18, -39, -28, 5.9, 1), (24, 36, -38, -27, 3.4, 0), (42, 54, -39, -28, 5.8, 1), (-32, -19, -39, -28, 3.4, 1)]
        for x0, x1, y0, y1, tall, tone in homes:
            walls[tone].add(x0, x1, y0, y1, GROUND, tall)
            roofs.add(x0 - 0.4, x1 + 0.4, y0 - 0.4, y1 + 0.4, tall, tall + 0.28)
            for z in ((0.9, 2.3), (3.8, 5.1)) if tall > 4 else ((0.9, 2.4),):
                for a, b, c, d in ((x0, x1, y0, y0), (x0, x1, y1, y1), (x0, x0, y0, y1), (x1, x1, y0, y1)):
                    along = a != b
                    s0, s1 = (a, b) if along else (c, d)
                    for k in range(3):
                        s = s0 + (s1 - s0) * (0.12 + 0.3 * k)
                        e = 0.04 if (c == y1 if along else a == x1) else -0.04
                        for boxes, grown, deep in ((frames, 0.07, 0.9), (home if at_home.random() < 0.3 else glass, 0, 1.4)):
                            t0, t1 = sorted((-e, e * deep))
                            box = (s - grown, s + 1.8 + grown, c + t0, c + t1) if along else (a + t0, a + t1, s - grown, s + 1.8 + grown)
                            boxes.add(*box, z[0] - grown, z[1] + grown)
        walls[0].build("Neighbour walls", self.plaster)
        walls[1].build("Neighbour walls 2", kit.surface("Sand plaster", kit.scanned("white_stucco"), 2.2, "#d2c5b0", plain_by=0.7, rough=(0.6, 0.4), worn=0.25, streaks=0.2))
        roofs.build("Neighbour roofs", self.dark)
        frames.build("Neighbour frames", self.frame)
        pane = kit.plain("Dark panes", "#15181a", 0.04)
        home.build("Lit panes", kit.lit_curtain("Neighbour light", "#ffc88c", 0.32 * self.time["rooms"]) if self.time["lamps"] else pane)
        glass.build("Neighbour panes", pane)

    def staging(self):
        """What can be seen through the windows: curtains, a picture, a sofa and a lamp in each room."""
        linen = kit.cloth_material("Curtain", "#e8e3d8", through=0.35)
        sheer = kit.cloth_material("Sheer curtain", "#f1eee7", through=0.6)
        black = self.frame
        drop = lambda *a, m=linen, s=0, **k: kit.drape(f"Curtain {s}", m, *a, 0.01, self.top - 0.02, seed=s, **k)
        drop("x", 5.0, 6.12, 2.74, s=1)
        drop("x", 7.5, 8.5, 2.74, s=2)
        drop("y", 3.8, 4.85, 4.94, s=3)
        drop("y", 6.35, 7.3, 4.94, s=4)
        drop("x", 13.7, 14.78, 3.74, s=5)
        drop("x", 16.15, 17.2, 3.74, s=6)
        drop("y", 13.5, 14.72, 6.75, s=7)
        drop("y", 16.1, 17.3, 6.75, s=8)
        drop("y", 19.2, 20.15, 5.25, s=9, m=sheer)
        drop("y", 20.75, 21.5, 5.25, s=10)
        frames, art, ink = Boxes(), Boxes(), Boxes()

        def picture(axis, a, b, at, out, z0=1.0, z1=1.9, show=None):
            def put(boxes, s0, s1, d0, d1, low, high):
                c, d = sorted((at + out * d0, at + out * d1))
                boxes.add(*((s0, s1, c, d) if axis == "x" else (c, d, s0, s1)), low, high)
            put(frames, a, b, 0, 0.03, z0, z1)
            put(art, a + 0.025, b - 0.025, 0.0, 0.032, z0 + 0.025, z1 - 0.025)
            w, h = b - a, z1 - z0
            file = ROOT / f".blender/rooms/art-{show}.png"  # the prints rooms.py made
            if show and file.exists():
                near, m = at + out * 0.034, 0.07 if show == "lake" else 0.03
                line = [(a + m, z0 + m), (b - m, z0 + m), (b - m, z1 - m), (a + m, z1 - m)]
                if (out < 0) != (axis == "x"):  # seen from the other side, left and right swap
                    line = [line[1], line[0], line[3], line[2]]
                paper, nodes, links, shader = kit.new_material(f"Print {show}")
                image = nodes.new("ShaderNodeTexImage")
                image.image = bpy.data.images.load(str(file), check_existing=True)
                links.new(image.outputs[0], shader.inputs["Base Color"])
                o = kit.mesh_object(f"Print {show}", [(t, near, z) if axis == "x" else (near, t, z) for t, z in line], [(0, 1, 2, 3)], [paper])
                o.data.uv_layers.new(name="UVMap").data.foreach_set("uv", (0, 0, 1, 0, 1, 1, 0, 1))
                return
            for u, v, s, t in ((0.24, 0.2, 0.5, 0.012), (0.24, 0.24, 0.32, 0.3), (0.58, 0.24, 0.16, 0.46)):
                put(ink, a + w * u, a + w * (u + s), 0.0, 0.0335, z0 + h * v, z0 + h * (v + t))

        picture("x", 5.75, 6.65, 8.6, -1, 0.95, 2.15, "arc")
        picture("y", 6.9, 7.8, 4.8, 1, 0.95, 2.1, "ink")
        picture("x", 14.75, 16.25, 8.6, -1, 1.1, 2.0, "stroke")
        picture("y", 5.75, 7.55, 17.7, -1, 0.98, 2.1, "lake")
        picture("y", 5.0, 6.4, 17.7, -1)
        picture("x", 8.0, 9.4, 17.6, -1)
        picture("y", 18.6, 20.0, 9.1, -1)
        frames.build("Picture frames", black, 0.002)
        art.build("Picture paper", kit.plain("Paper", "#e9e5dc", 0.9))
        ink.build("Picture ink", kit.plain("Ink", "#262523", 0.9))
        body, legs = [], Boxes()
        cloth, charcoal = kit.cloth_material("Sofa linen", "#d6cfc2"), kit.cloth_material("Charcoal wool", "#3b3936")

        def sofa(x, y, turn, wide=2.2, material=cloth):
            base = kit.cushion("Sofa base", material, (wide, 0.9, 0.3), 0.01, 1)
            backs = [kit.cushion("Sofa back", material, (wide / 2 - 0.02, 0.24, 0.5), 0.04, 2 + k) for k in range(2)]
            for parts, dx, dy, z in ((base, 0, 0, 0.28), (backs[0], -wide / 4, 0.33, 0.62), (backs[1], wide / 4, 0.33, 0.62)):
                for o in parts:
                    o.location = (x + dx * math.cos(turn) - dy * math.sin(turn), y + dx * math.sin(turn) + dy * math.cos(turn), z)
                    o.rotation_euler = (0, 0, turn)
                    kit.show(o)

        sofa(6.8, 8.0, 0)
        sofa(15.4, 8.0, 0, material=charcoal)
        sofa(17.15, 6.65, -math.pi / 2, 2.4, charcoal)
        sofa(5.35, 6.2, math.pi / 2, 3.0)
        sofa(9.4, 15.6, -math.pi / 2)
        # Oak shelves with books and pots, and black globe lamps on cords.
        oak, things, globes, cords = Pieces(31), [Boxes(), Boxes(), Boxes()], [], Boxes()
        some = random.Random(8)

        def shelves(axis, a, b, wall, out, tall=2.15):
            def put(boxes, s0, s1, d0, d1, z0, z1):
                c, d = sorted((wall + out * d0, wall + out * d1))
                boxes.add(*((s0, s1, c, d) if axis == "x" else (c, d, s0, s1)), z0, z1)
            for s in (a, (a + b) / 2, b):
                put(oak, s - 0.012, s + 0.012, 0, 0.32, 0, tall)
            for k in range(6):
                z = 0.08 + k * (tall - 0.1) / 5
                put(oak, a, b, 0.002, 0.318, z, z + 0.024)
                s = a + 0.05
                while k < 5 and s < b - 0.15:
                    kind = some.random()
                    if kind < 0.6:
                        for _ in range(some.randint(3, 9)):
                            t = some.uniform(0.015, 0.04)
                            if s + t > b - 0.05:
                                break
                            put(some.choice(things), s, s + t - 0.001, 0.08, 0.08 + some.uniform(0.13, 0.2), z + 0.024, z + 0.024 + some.uniform(0.18, 0.29))
                            s += t
                        s += some.uniform(0.02, 0.15)
                    elif kind < 0.8:
                        t = some.uniform(0.1, 0.2)
                        put(some.choice(things), s, min(s + t, b - 0.03), 0.08, 0.24, z + 0.024, z + 0.024 + some.uniform(0.08, 0.22))
                        s += t + 0.06
                    else:
                        s += some.uniform(0.12, 0.3)

        shelves("x", 7.45, 8.75, 8.6, -1)
        shelves("x", 13.3, 14.4, 8.6, -1)
        shelves("y", 14.7, 16.9, 10.9, -1)
        shelves("y", 5.2, 6.6, 8.8, -1)
        oak.build("Oak shelves", kit.surface("Shelf oak", kit.scanned("teak_veneer"), 1.0, "#cbb497", vary=0.1, rough=(0.45, 0.3), fade=0.6, pieces=True), 0.001)
        for boxes, name, code in zip(things, ("Books light", "Books dark", "Books grey"), ("#d8d1c4", "#2b2a28", "#8d8578")):
            boxes.build(name, kit.plain(name, code, 0.7))
        for x, y, z, size in ((8.6, 15.3, 1.7, 0.18),):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=size, location=(x, y, z), segments=40, ring_count=20)
            globes.append(bpy.context.object)
            cords.add(x - 0.003, x + 0.003, y - 0.003, y + 0.003, z + size, self.top)
        milky = kit.glow("Opal globe", "#fff0da", 5 * self.time["rooms"]) if self.time["lamps"] else kit.plain("Opal globe off", "#e9e6df", 0.25)
        for o in globes:
            o.data.materials.append(milky)
            o.data.shade_smooth()
        cords.build("Lamp cords", black)
        lit = self.time["lamps"]
        shade = kit.glow("Lamp shade", "#ffe3c2", 5 * self.time["rooms"]) if lit else kit.plain("Lamp shade off", "#cfc9bd", 0.9)

        def rounded(size, at, material, stretch=(1, 1, 1)):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=size, location=at, segments=32, ring_count=16)
            o = bpy.context.object
            o.scale = stretch
            o.data.materials.append(material)
            o.data.shade_smooth()

        # Lamps: on the floor (x, y, 0) or on a table of some height, with a black pot as foot.
        for x, y, table in ((13.75, 7.9, 0), (10.3, 14.2, 0), (6.0, 18.4, 0), (5.45, 8.35, 0.76), (17.35, 5.15, 0.55), (17.35, 8.15, 0.55)):
            size, middle = (0.17, 1.45) if not table else (0.15, table + 0.47)
            bpy.ops.mesh.primitive_cone_add(radius1=size, radius2=size * 0.82, depth=size * 1.5, end_fill_type="NOTHING", location=(x, y, middle), vertices=40)
            bpy.context.object.data.materials.append(shade)
            bpy.ops.object.shade_smooth_by_angle()
            legs.add(x - 0.008, x + 0.008, y - 0.008, y + 0.008, table, middle)
            if table:
                rounded(0.1, (x, y, table + 0.14), black, (1, 1, 1.45))
            else:
                legs.add(x - 0.13, x + 0.13, y - 0.13, y + 0.13, 0, 0.02)
            if lit:
                glow = light("POINT", (x, y, middle), 48 * self.time["rooms"], 0.12, (1, 0.8, 0.58))
                glow.visible_camera = False
        # Women's salon: a console with a vase, and a pierced brass lantern. Gents' salon: side tables.
        legs.add(5.2, 7.2, 8.22, 8.58, 0.72, 0.76)
        for x in (5.22, 7.14):
            legs.add(x, x + 0.04, 8.24, 8.56, 0, 0.72)
        for y in (5.15, 8.15):
            legs.add(17.1, 17.6, y - 0.25, y + 0.25, 0.52, 0.55)
            legs.add(17.33, 17.37, y - 0.02, y + 0.02, 0, 0.52)
        chalk = kit.plain("Chalk vase", "#dcd7cd", 0.7)
        rounded(0.11, (6.95, 8.4, 0.88), chalk, (1, 1, 1.15))
        rounded(0.045, (6.95, 8.4, 1.0), chalk, (1, 1, 2))
        brass = kit.plain("Aged brass", "#a9793a", 0.35, metal=1.0)
        rounded(0.13, (6.75, 5.3, 1.68), brass, (1, 1, 1.3))
        rounded(0.045, (6.75, 5.3, 1.85), brass, (1, 1, 1.6))
        legs.add(6.747, 6.753, 5.297, 5.303, 1.85, self.top)
        if lit:
            light("POINT", (6.75, 5.3, 1.42), 14 * self.time["rooms"], 0.05, (1, 0.76, 0.5)).visible_camera = False
            # Small ceiling spots that wash the walls, so each room has bright and dark places.
            for x, y in ((6.2, 8.2), (8.1, 8.15), (5.2, 7.35), (17.3, 6.65), (13.85, 8.15), (15.5, 8.2), (8.7, 17.2), (10.55, 15.6), (9.2, 12.2)):
                light("SPOT", (x, y, self.top - 0.03), 42 * self.time["rooms"], 0.025, (1, 0.86, 0.7), angle=74, blend=0.8)
            # The small room behind the frosted window: a lamp to one side.
            light("POINT", (12.45, 6.1, 1.75), 11 * self.time["rooms"], 0.06, (1, 0.84, 0.66)).visible_camera = False
        rounded(0.075, (12.12, 4.9, 1.52), chalk, (1, 1, 1.6))  # a vase behind the frosted glass
        legs.build("Lamp stands", black)

    # The sky and the camera

    def sky(self, turn=None, strength=None):
        if turn is None:
            wanted = self.time["from"].get(self.view_name, 232)
            turn = self.time["sun"] - wanted
        strength = self.time["light"] if strength is None else strength
        world = bpy.data.worlds.new("Sky")
        bpy.context.scene.world = world
        world.use_nodes = True
        nodes, links = world.node_tree.nodes, world.node_tree.links
        place, mapping = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeMapping")
        mapping.inputs["Rotation"].default_value = (0, 0, math.radians(turn))
        photo = nodes.new("ShaderNodeTexEnvironment")
        photo.image = bpy.data.images.load(str(next(ASSETS.glob(f"{self.time['sky']}.*"))))
        back = next(n for n in nodes if n.type == "BACKGROUND")
        back.inputs["Strength"].default_value = strength
        links.new(place.outputs["Generated"], mapping.inputs["Vector"])
        links.new(mapping.outputs[0], photo.inputs["Vector"])
        calm = nodes.new("ShaderNodeHueSaturation")
        calm.inputs["Saturation"].default_value = self.time["tinted"]
        links.new(photo.outputs[0], calm.inputs["Color"])
        links.new(calm.outputs[0], back.inputs["Color"])
        # The sky you see is darker and richer than the sky that lights the house, as in a
        # photo that joins two exposures.
        seen = nodes.new("ShaderNodeBackground")
        seen.inputs["Strength"].default_value = strength * self.time["seen"]
        rich = nodes.new("ShaderNodeHueSaturation")
        rich.inputs["Saturation"].default_value = self.time["rich"]
        rich.inputs["Hue"].default_value = 0.5 if self.time["lamps"] else 0.482  # the camera turns a deep blue towards violet
        links.new(photo.outputs[0], rich.inputs["Color"])
        links.new(rich.outputs[0], seen.inputs["Color"])
        ray, choose = nodes.new("ShaderNodeLightPath"), nodes.new("ShaderNodeMixShader")
        links.new(ray.outputs["Is Camera Ray"], choose.inputs[0])
        links.new(back.outputs[0], choose.inputs[1])
        links.new(seen.outputs[0], choose.inputs[2])
        links.new(choose.outputs[0], next(n for n in nodes if n.type == "OUTPUT_WORLD").inputs["Surface"])

    def camera(self, view):
        data = bpy.data.cameras.new("Camera")
        data.lens, data.shift_y = view["lens"], view["shift"]
        data.clip_end = 1000
        cam = bpy.data.objects.new("Camera", data)
        cam.location = view["at"]
        x, y = (b - a for a, b in zip(view["at"], view["to"]))
        # Kept level, so that upright lines stay upright, as architecture photographers do.
        cam.rotation_euler = Vector((x, y, 0)).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.collection.objects.link(cam)
        bpy.context.scene.camera = cam

    def build(self):
        self.walls()
        self.inside()
        self.roof()
        self.stonework()
        self.entrance()
        self.lamps()
        self.terrace()
        self.garden()


def render(args):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    c = scene.cycles
    c.device, c.samples, c.use_denoising, c.denoiser = "GPU", args.samples, True, "OPENIMAGEDENOISE"
    c.adaptive_threshold = 0.02 if args.view in INDOORS else 0.01
    c.max_bounces, c.transparent_max_bounces = 10, 24
    c.sample_clamp_indirect = 6
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.use_white_balance = True
    scene.view_settings.white_balance_temperature = TIMES[args.time]["warmth"]
    scene.view_settings.exposure = args.exposure + TIMES[args.time]["exposure"] + (INDOOR_EXPOSURE if args.view in INDOORS else 0)
    if args.view in INDOORS:  # a camera set for warm rooms, so white walls look white
        scene.view_settings.use_white_balance = True
        scene.view_settings.white_balance_temperature = 4800
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = args.width, round(args.width * 9 / 16), 100
    r.use_persistent_data = False
    if args.view in INDOORS:
        r.image_settings.file_format = "JPEG" if args.out.endswith(".jpg") else "PNG"
        r.image_settings.quality = 93
        r.filepath = str(Path(args.out).resolve())
        bpy.ops.render.render(write_still=True)
        return
    # Outside pictures are kept as raw light first, and developed like a photo afterwards.
    raw = RAW / f"{Path(args.out).stem}.exr"
    raw.parent.mkdir(parents=True, exist_ok=True)
    r.image_settings.file_format, r.image_settings.color_depth = "OPEN_EXR", "16"
    r.filepath = str(raw)
    bpy.ops.render.render(write_still=True)
    develop(raw, args.out)


def develop(raw, out):
    """From raw light to a finished photo: glow around bright spots, colours, darker corners and fine grain."""
    scene = bpy.context.scene
    image = bpy.data.images.load(str(raw), check_existing=False)
    w, h = image.size
    data = np.empty(w * h * image.channels, "f")
    image.pixels.foreach_get(data)
    a = data.reshape(h, w, image.channels)[..., :3].copy()
    # Bright spots spill a little light over their surroundings, as in a real lens.
    limit = 2.0 ** -scene.view_settings.exposure
    hot = np.minimum(a, limit * 30)
    edge = w // 6  # room around the picture, or light from the top would come back in at the bottom
    hot = np.pad(hot, ((edge, edge), (edge, edge), (0, 0)), mode="edge")
    H, W = hot.shape[:2]
    fy, fx = np.fft.fftfreq(H)[:, None], np.fft.rfftfreq(W)[None]
    spill = np.zeros_like(a)
    for size, share in ((0.0022, 0.02), (0.011, 0.012), (0.05, 0.008)):
        curve = np.exp(-2 * (math.pi * size * w) ** 2 * (fx ** 2 + fy ** 2))
        for c in range(3):
            spill[..., c] += share * np.fft.irfft2(np.fft.rfft2(hot[..., c]) * curve, s=(H, W))[edge:edge + h, edge:edge + w]
    a = a * 0.96 + spill
    y, x = np.mgrid[0:h, 0:w]
    far = ((x / w - 0.5) ** 2 + ((y / h - 0.5) * h / w) ** 2) / 0.33
    a *= (1 - 0.28 * far ** 1.2)[..., None]
    ready = bpy.data.images.new("Developed", w, h, float_buffer=True, alpha=False)
    ready.colorspace_settings.name = image.colorspace_settings.name
    ready.pixels.foreach_set(np.concatenate([a, np.ones((h, w, 1), "f")], -1).astype("f").ravel())
    look = scene.render.image_settings
    look.file_format, look.color_depth = "PNG", "16"
    first = RAW / f"{Path(out).stem}.png"
    ready.save_render(str(first), scene=scene)
    # Film grain and a touch of sharpening, on the finished colours.
    plain = bpy.data.images.load(str(first), check_existing=False)
    plain.colorspace_settings.name = "Non-Color"
    data = np.empty(w * h * plain.channels, "f")
    plain.pixels.foreach_get(data)
    a = data.reshape(h, w, plain.channels)[..., :3].copy()
    soft = a.copy()
    soft[1:-1, 1:-1] = (a[:-2, 1:-1] + a[2:, 1:-1] + a[1:-1, :-2] + a[1:-1, 2:] + 4 * a[1:-1, 1:-1]) / 8
    a += (a - soft) * 0.35
    rng = np.random.default_rng(1)
    grain = rng.normal(0, 1, (h, w, 1)) * 0.8 + rng.normal(0, 1, (h, w, 3)) * 0.35
    light = a.mean(-1, keepdims=True).clip(0, 1)
    a = (a + grain * 0.006 * (0.35 + 2.2 * light * (1 - light))).clip(0, 1)
    final = bpy.data.images.new("Final", w, h, alpha=False)
    final.colorspace_settings.name = "Non-Color"
    final.pixels.foreach_set(np.concatenate([a, np.ones((h, w, 1))], -1).astype("f").ravel())
    final.filepath_raw = str(Path(out).resolve())
    final.file_format = "JPEG" if str(out).endswith(".jpg") else "PNG"
    final.save(quality=94)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--view", choices=VIEWS, default="front")
    p.add_argument("--time", choices=TIMES, default="sunset")
    p.add_argument("--samples", type=int, default=64)
    p.add_argument("--width", type=int, default=1200)
    p.add_argument("--exposure", type=float, default=0.0)
    p.add_argument("--sky", type=float, help="turns the sky, in degrees")
    p.add_argument("--light", type=float, help="brightness of the sky")
    p.add_argument("--out", default=str(ROOT / ".blender/out/front.png"), help="a .png or .jpg file")
    args = p.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.addons.get("cycles") or bpy.ops.preferences.addon_enable(module="cycles")
    villa = Villa(args.time, args.view)
    villa.build()
    villa.sky(args.sky, args.light)
    villa.camera(VIEWS[args.view])
    render(args)


if __name__ == "__main__":
    main()
