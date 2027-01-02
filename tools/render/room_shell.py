"""The empty rooms: walls, windows, doors, floors and daylight, from data/house.json."""
import json
import math
import random

import bpy  # first: outside Blender itself, it is what makes the other modules known
import bmesh
from mathutils import Vector

import room_kit as k
from room_kit import ASSETS, ROOT, Mat, box

WALL = "#E8E4DB"
TRIM = "#E3DFD6"
BLACK = "#232221"


class Shell:
    """`hide`: names of walls (by position in house.json) that would block the camera's view.
    They vanish for the camera only: their shadow and bounced light stay."""

    def __init__(self):
        self.house = json.loads((ROOT / "data/house.json").read_text(encoding="utf-8"))
        self.floor = self.house["floors"][0]
        self.h = self.house["defaults"]
        self.top = self.h["ceiling"]
        self.wall = k.paint("Wall paint", WALL)
        self.trim = k.solid("Satin trim", TRIM, 0.42, drift=0.01, grain=0.05, grain_size=500)
        self.black = k.solid("Black powder coat", BLACK, 0.48, grain=0.25, grain_size=1400, spec=0.45)
        self.steel = k.solid("Brushed steel", "#9b9893", 0.32, 1.0)
        self.glass = k.glass()
        self.plastic = k.solid("Switch plate", "#e4e1da", 0.35, drift=0.0)

    def heights(self, hole):
        if hole["type"] != "window":
            return 0, hole.get("head", self.h["doorHead"])
        return hole.get("sill", self.h["smallSill"] if hole.get("small") else self.h["windowSill"]), hole.get("head", self.h["windowHead"])

    # Walls

    def walls(self, hide=()):
        for i, wall in enumerate(self.floor["walls"]):
            # Where two walls meet, their faces must not lie in the same place: that renders black.
            hair = 0.0003 * (i % 9)
            x0, x1, y0, y1 = (v + s * hair for v, s in zip(wall["r"], (-1, 1, -1, 1)))
            along = x1 - x0 > y1 - y0

            def part(name, a, b, z0, z1, material, c=None, d=None, bevel=0.0):
                if b - a < 1e-3 or z1 - z0 < 1e-3:
                    return
                lo, hi = (y0, y1) if along else (x0, x1)
                c, d = lo if c is None else c, hi if d is None else d
                o = box(name, *((a, b, c, d) if along else (c, d, a, b)), z0, z1, material, bevel)
                if i in hide:
                    o.visible_camera = False
                return o

            at, end = (x0, x1) if along else (y0, y1)
            for hole in sorted(wall.get("open", []), key=lambda o: o["from"]):
                a, b = hole["from"], hole["to"]
                sill, head = self.heights(hole)
                part("Wall", at, a, -0.1, self.top + 0.1, self.wall)
                part("Wall", a, b, -0.1, sill, self.wall)
                part("Wall", a, b, head, self.top + 0.1, self.wall)
                at = b
                if hole["type"] == "window":
                    self.window(part, wall["r"], along, a, b, sill, head, hole.get("small"))
                elif hole["type"] in ("door", "double"):
                    self.door(part, along, wall["r"], a, b, head, hole)
            part("Wall", at, end, -0.1, self.top + 0.1, self.wall)
        for g in self.floor["glass"]:
            x0, x1, y0, y1 = g["r"]
            box("Garden glass", x0 + .035, x1 - .035, y0 + .035, y1 - .035, 0.03, self.top - 0.03, self.glass, 0)
            along = x1 - x0 > y1 - y0
            for z in ((0, 0.04), (self.top - 0.04, self.top)):
                box("Glass rail", x0 + .015, x1 - .015, y0 + .015, y1 - .015, *z, self.black, 0.002)
            n = 2
            for j in range(n + 1):
                t = j / n
                cx, cy = (x0 + .02 + (x1 - x0 - .04) * t, (y0 + y1) / 2) if along else ((x0 + x1) / 2, y0 + .02 + (y1 - y0 - .04) * t)
                box("Glass post", cx - .02, cx + .02, cy - .02, cy + .02, 0.04, self.top - 0.04, self.black, 0.002)

    def window(self, part, r, along, a, b, sill, head, small):
        lo, hi = (r[2], r[3]) if along else (r[0], r[1])
        mid = (lo + hi) / 2
        bar, n = 0.045, 1 if small else 3 if b - a > 2.3 else 2
        fc, fd = mid - 0.035, mid + 0.035
        part("Frame", a, b, sill, sill + bar, self.black, fc, fd, 0.003)
        part("Frame", a, b, head - bar, head, self.black, fc, fd, 0.003)
        for j in range(n + 1):
            c = a + bar / 2 + (b - a - bar) * j / n
            part("Frame", c - bar / 2, c + bar / 2, sill + bar, head - bar, self.black, fc, fd, 0.003)
        for j in range(n):  # a sash inside the frame, with a rubber line round the pane
            s0, s1 = a + bar + (b - a - bar) * j / n, a + (b - a - bar) * (j + 1) / n
            z0, z1, w = sill + bar, head - bar, 0.032
            sc, sd = mid - 0.022, mid + 0.022
            for e in ((s0, s1, z0, z0 + w), (s0, s1, z1 - w, z1), (s0, s0 + w, z0 + w, z1 - w), (s1 - w, s1, z0 + w, z1 - w)):
                part("Sash", e[0] - .002, e[1] + .002, e[2], e[3], self.black, sc, sd, 0.004)
            part("Pane", s0 + w, s1 - w, z0 + w, z1 - w, self.glass, mid - 0.003, mid + 0.003)
        # A thin stone shelf on the inside of the sill, on both sides of the wall (outside it is the drip).
        part("Window shelf", a - 0.0, b + 0.0, sill, sill + 0.018, self.trim, lo + 0.002, fc, 0.002)
        part("Window shelf", a - 0.0, b + 0.0, sill, sill + 0.018, self.trim, fd, hi - 0.002, 0.002)

    def door(self, part, along, r, a, b, head, hole):
        lo, hi = (r[2], r[3]) if along else (r[0], r[1])
        mid = (lo + hi) / 2
        for e in ((a, a + 0.035, 0, head), (b - 0.035, b, 0, head), (a + 0.035, b - 0.035, head - 0.035, head)):
            part("Door frame", *e, self.trim, lo - 0.006, hi + 0.006, 0.003)
        part("Door", a + 0.038, b - 0.038, 0.008, head - 0.038, self.trim, mid - 0.021, mid + 0.021, 0.003)
        grip = b - 0.10 if hole.get("hinge") == "from" else a + 0.10
        for side in (-1, 1):
            c, d = sorted((mid + side * 0.021, mid + side * 0.075))
            part("Handle", grip - 0.009, grip + 0.009, 1.0, 1.018, self.black, c, d, 0.004)
            c, d = sorted((mid + side * 0.060, mid + side * 0.076))
            way = -1 if hole.get("hinge") == "from" else 1
            e = sorted((grip - way * 0.009, grip + way * 0.125))
            part("Handle", *e, 1.0, 1.018, self.black, c, d, 0.004)

    def skirting(self, high=0.07, deep=0.012, rooms=None):
        """A plain low board, following every inside wall face and stopping at the openings."""
        rects = [r for room in self.floor["rooms"] for r in room["rects"] if rooms is None or room.get("label", room.get("name")) in rooms]
        for wall in self.floor["walls"]:
            x0, x1, y0, y1 = wall["r"]
            along = x1 - x0 > y1 - y0
            (at, end), faces = ((x0, x1), (y0, y1)) if along else ((y0, y1), (x0, x1))
            stretches = []
            for hole in sorted((h for h in wall.get("open", []) if h["type"] != "window"), key=lambda o: o["from"]):
                stretches.append((at, hole["from"]))
                at = hole["to"]
            stretches.append((at, end))
            for face, out in ((faces[0], -1), (faces[1], 1)):
                for r in rects:
                    run, edge = (r[:2], r[2:]) if along else (r[2:], r[:2])
                    if abs(edge[0 if out > 0 else 1] - face) > 0.02:
                        continue
                    for a, b in stretches:
                        a, b = max(a, run[0]), min(b, run[1])
                        if b - a > 0.02:
                            c, d = sorted((face - out * 0.001, face + out * deep))
                            box("Skirting", *((a, b, c, d) if along else (c, d, a, b)), 0.001, high, self.trim, 0.003)

    def ceiling(self, lights=()):
        rects = [r for room in self.floor["rooms"] for r in room["rects"]]
        # One plate over everything but the two open gardens.
        for i, r in enumerate(((4.6, 11.0, 2.4, 8.8), (11.0, 17.9, 3.4, 8.8), (4.6, 11.0, 8.8, 13.0), (13.5, 17.9, 8.8, 13.0),
                  (4.6, 16.2, 13.0, 17.8), (4.6, 19.4, 17.0, 25.6))):
            z = self.top + 0.0004 * i
            box("Ceiling", *r, z, z + 0.25, self.wall, 0)
        for x, y in lights:  # small sunken lamps, switched off by day
            k.lathe("Downlight ring", [(0.034, 0.0), (0.043, 0.0), (0.043, -0.004), (0.036, -0.005), (0.034, -0.003), (0.034, 0.0)], (x, y, self.top), self.black, 48, subdivide=0)
            k.lathe("Downlight cup", [(0.0, 0.0004), (0.035, 0.0004), (0.035, -0.001)], (x, y, self.top - 0.0012), k.solid("Lamp cup", "#1f1e1d", 0.3), 48, subdivide=0)

    # Floors

    def boards(self, x0, x1, y0, y1, along="x", wide=0.19, seed=1, color="#B08D66", lengths=(1.6, 2.4)):
        """Oak boards laid one by one. Every board shows another piece of a real oak scan."""
        rng = random.Random(seed)
        m, f = Mat("Oak boards"), k.files("white_oak_veneer")
        uv = m.node("ShaderNodeTexCoord").outputs["UV"]
        shade = m.node("ShaderNodeAttribute", attribute_name="shade").outputs["Fac"]

        def image(key, data):
            n = m.node("ShaderNodeTexImage", image=k.picture(f[key], data))
            m.wire(uv, n.inputs["Vector"])
            return n.outputs["Color"]

        average, target = k.mean(f["color"]), k.srgb(color)
        own = m.node("ShaderNodeVectorMath", operation="MULTIPLY")
        own.inputs[1].default_value = [t / a for t, a in zip(target, average)]
        m.wire(image("color", False), own.inputs[0])
        soft = m.node("ShaderNodeHueSaturation")
        soft.inputs["Saturation"].default_value = 0.78
        calm = m.node("ShaderNodeMix", data_type="VECTOR")  # brushed and oiled: the grain is quieter than in the scan
        calm.inputs["Factor"].default_value = 0.10
        calm.inputs[5].default_value = target[:3]
        m.wire(own.outputs[0], calm.inputs[4])
        m.wire(calm.outputs[1], soft.inputs["Color"])
        tone = m.tinted(soft.outputs[0], m.math("MULTIPLY", m.around(shade, 1.0, 0.16), m.around(m.noise(1.3, 4), 1, 0.05)))
        rough = m.math("ADD", m.math("MULTIPLY_ADD", image("rough", True), 0.35, 0.30) if f["rough"] else 0.42, m.math("MULTIPLY", m.math("SUBTRACT", m.noise(3.5, 6, 0.6), 0.5), 0.16))
        grain = None
        if f["normal"]:
            nm = m.node("ShaderNodeNormalMap")
            nm.inputs["Strength"].default_value = 0.5
            m.wire(image("normal", True), nm.inputs["Color"])
            grain = nm.outputs[0]
        m.set(Specular_IOR_Level=0.45)
        m.done(tone, rough, m.bump(m.noise(1.8, 2), 0.06, 0.01, grain))

        b = bmesh.new()
        layer = b.loops.layers.uv.verify()
        shades = b.faces.layers.float.new("shade")
        lo, hi, start, stop = (y0, y1, x0, x1) if along == "x" else (x0, x1, y0, y1)
        gap, edge, size = 0.0006, 0.0012, 1.5
        at = lo - rng.uniform(0, wide)
        while at < hi:
            run = start - rng.uniform(0, lengths[1])
            while run < stop:
                long = rng.uniform(*lengths)
                a, b_ = max(run, start) + gap, min(run + long, stop) - gap
                c, d = max(at, lo) + gap, min(at + wide, hi) - gap
                ou, ov, tone_, lift = rng.uniform(0, 9), rng.uniform(0, 9), rng.random(), rng.uniform(-0.0003, 0.0003)
                flip = rng.random() < 0.5
                run += long
                if b_ - a < 0.02 or d - c < 0.01:
                    continue
                # Top face, four small bevels and a dark joint below.
                top = [(a + edge, c + edge), (b_ - edge, c + edge), (b_ - edge, d - edge), (a + edge, d - edge)]
                low = [(a, c), (b_, c), (b_, d), (a, d)]
                up = [b.verts.new((*(p if along == "x" else p[::-1]), lift)) for p in top]
                dn = [b.verts.new((*(p if along == "x" else p[::-1]), lift - edge)) for p in low]
                bt = [b.verts.new((*(p if along == "x" else p[::-1]), -0.012)) for p in low]
                uvs = {**dict(zip(up, top)), **dict(zip(dn, low)), **dict(zip(bt, low))}
                quads = [up] + [[dn[j], dn[(j + 1) % 4], up[(j + 1) % 4], up[j]] for j in range(4)] + [[bt[j], bt[(j + 1) % 4], dn[(j + 1) % 4], dn[j]] for j in range(4)]
                for q in quads:
                    f_ = b.faces.new(q if along == "x" else q[::-1])
                    f_[shades] = tone_
                    for loop in f_.loops:
                        s, t = uvs[loop.vert]
                        s, t = (-s, -t) if flip else (s, t)
                        loop[layer].uv = (t / size + ov, s / size + ou)  # the scan's grain runs upwards
            at += wide
        obj = k.from_bmesh("Oak boards", b, m.m, smooth=False)
        box("Under the boards", x0, x1, y0, y1, -0.08, -0.011, k.solid("Joint", "#1f1a15", 0.9), 0)
        return obj

    def tiles(self, x0, x1, y0, y1, size=(1.2, 0.6), color="#c9c5bd", surface="smooth_concrete_floor", scale=2.0, seed=3, start=(0, 0), rough=(0.05, 0.6), contrast=0.55):
        """Large stone tiles with thin joints, each cut from another part of the scan."""
        m = k.scan("Floor stone", surface, scale, color, contrast=contrast, rough=rough, relief=0.25, drift=0.03, spec=0.45)
        rng = random.Random(seed)
        b = bmesh.new()
        layer = b.loops.layers.uv.verify()
        gap, edge = 0.001, 0.0008
        i0, j0 = math.floor((x0 - start[0]) / size[0]), math.floor((y0 - start[1]) / size[1])
        for i in range(i0, math.ceil((x1 - start[0]) / size[0])):
            for j in range(j0, math.ceil((y1 - start[1]) / size[1])):
                a, b_ = max(x0, start[0] + i * size[0] + gap), min(x1, start[0] + (i + 1) * size[0] - gap)
                c, d = max(y0, start[1] + j * size[1] + gap), min(y1, start[1] + (j + 1) * size[1] - gap)
                if b_ - a < 0.01 or d - c < 0.01:
                    continue
                ou, ov, lift = rng.uniform(0, 9), rng.uniform(0, 9), rng.uniform(-0.0002, 0.0002)
                top = [(a + edge, c + edge), (b_ - edge, c + edge), (b_ - edge, d - edge), (a + edge, d - edge)]
                low = [(a, c), (b_, c), (b_, d), (a, d)]
                up = [b.verts.new((*p, lift)) for p in top]
                dn = [b.verts.new((*p, lift - edge)) for p in low]
                bt = [b.verts.new((*p, -0.006)) for p in low]
                for q in [up] + [[dn[n], dn[(n + 1) % 4], up[(n + 1) % 4], up[n]] for n in range(4)] + [[bt[n], bt[(n + 1) % 4], dn[(n + 1) % 4], dn[n]] for n in range(4)]:
                    f = b.faces.new(q)
                    for loop in f.loops:
                        loop[layer].uv = (loop.vert.co.x + ou, loop.vert.co.y + ov)
        k.from_bmesh("Tiles", b, m, smooth=False)
        box("Grout", x0, x1, y0, y1, -0.08, -0.0022, k.solid("Grout", "#8f8a82", 0.95, grain=0.4), 0)

    def floors(self, rest="#B08D66"):
        """Plain floors for the rooms that are only glimpsed or only bounce light."""
        for room in self.floor["rooms"] + self.floor["patches"]:
            for r in room["rects"]:
                box("Far floor", *r, -0.1, -0.013, k.solid("Far floor", "#a89c8b", 0.5), 0)

    # Small things that every real wall has

    def plate(self, x, y, z, face, kind="socket"):
        """A socket or switch on a wall. `face`: the way the wall looks: x+, x-, y+ or y-."""
        dark = k.solid("Socket hole", "#1f1e1d", 0.6)
        out = 1 if face[1] == "+" else -1
        def at(a0, a1, z0, z1, d0, d1, m, bevel=0.0015):
            d = sorted((out * d0, out * d1))
            if face[0] == "x":
                box("Plate", x + d[0], x + d[1], y + a0, y + a1, z + z0, z + z1, m, bevel)
            else:
                box("Plate", x + a0, x + a1, y + d[0], y + d[1], z + z0, z + z1, m, bevel)
        at(-0.043, 0.043, -0.043, 0.043, 0, 0.009, self.plastic, 0.003)
        if kind == "socket":
            for s in (-0.0095, 0.0095):
                at(s - 0.0025, s + 0.0025, -0.0025, 0.0025, 0.0086, 0.0094, dark, 0)
        else:
            at(-0.032, 0.032, -0.032, 0.032, 0.009, 0.0115, self.plastic, 0.002)

    def canvas(self, name, x, y, z, wide, high, face, picture, frame=None, mat=0.06, deep=0.028):
        """A framed picture: moulding, paper mount with a cut edge, and print, without glass."""
        frame = frame or self.black
        objs = []
        t = 0.014
        w, h = wide / 2, high / 2
        for e in ((-w, w, -h, -h + t), (-w, w, h - t, h), (-w, -w + t, -h + t, h - t), (w - t, w, -h + t, h - t)):
            objs.append(box(name, e[0], e[1], 0, deep, e[2], e[3], frame, 0.0012))
        paper = k.solid("Mount", "#e6e2d8", 0.95, grain=0.3, grain_size=1200, drift=0.01)
        i, j = w - t, h - t
        for e in ((-i, i, -j, -j + mat), (-i, i, j - mat, j), (-i, -i + mat, -j + mat, j - mat), (i - mat, i, -j + mat, j - mat)):
            objs.append(box(name, e[0], e[1], 0.006, 0.0105, e[2], e[3], paper, 0.0007))
        objs.append(box(name, -i, i, 0.001, 0.0075, -j, j, picture, 0))
        turn = {"y+": 0, "y-": 180, "x+": -90, "x-": 90}[face]
        return k.group(objs, (x, y, z), turn)

    # Daylight

    def sky(self, photo="studio_garden", way=180, part=0.27, light=1.0, seen=5.0, saturation=0.75, brightest=6.0):
        """A photo taken all round in a real garden: it lights the rooms and is the view.
        `way`: the direction the window looks, in plan degrees from +x. `part`: which part of
        the photo stands there, 0..1 from its left edge. `seen`: how bright the view itself is,
        as when a photographer joins two exposures. The sun in the photo is dimmed to `brightest`:
        a patch of sun, where wanted, is put in on purpose with `sun`."""
        turn = (0.5 - part) * 360 - way
        world = bpy.data.worlds.new("Garden")
        bpy.context.scene.world = world
        world.use_nodes = True
        t = world.node_tree
        make, wire = t.nodes.new, t.links.new
        place, fit = make("ShaderNodeTexCoord"), make("ShaderNodeMapping")
        fit.inputs["Rotation"].default_value = (0, 0, math.radians(turn))
        image = make("ShaderNodeTexEnvironment")
        image.image = bpy.data.images.load(str(ASSETS / photo / f"{photo}.hdr"), check_existing=True)
        wire(place.outputs["Generated"], fit.inputs["Vector"])
        wire(fit.outputs[0], image.inputs["Vector"])
        quiet = make("ShaderNodeHueSaturation")
        quiet.inputs["Saturation"].default_value = 0.45  # the camera is balanced for the room
        calm = make("ShaderNodeVectorMath")
        calm.operation = "MINIMUM"
        calm.inputs[1].default_value = (brightest,) * 3
        wire(image.outputs[0], calm.inputs[0])
        wire(calm.outputs[0], quiet.inputs["Color"])
        far = make("ShaderNodeHueSaturation")
        far.inputs["Saturation"].default_value = saturation
        wire(image.outputs[0], far.inputs["Color"])
        back = next(n for n in t.nodes if n.type == "BACKGROUND")
        back.inputs["Strength"].default_value = light
        wire(quiet.outputs[0], back.inputs["Color"])
        view = make("ShaderNodeBackground")
        view.inputs["Strength"].default_value = seen
        wire(far.outputs[0], view.inputs["Color"])
        ray, choose = make("ShaderNodeLightPath"), make("ShaderNodeMixShader")
        wire(ray.outputs["Is Camera Ray"], choose.inputs[0])
        wire(back.outputs[0], choose.inputs[1])
        wire(view.outputs[0], choose.inputs[2])
        wire(choose.outputs[0], next(n for n in t.nodes if n.type == "OUTPUT_WORLD").inputs["Surface"])

    def backdrop(self, wall, way, part, photo="studio_garden", seen=1.5, saturation=0.75):
        """Another part of the garden photo behind one window. `way`: the direction the camera looks through it."""
        r, h = self.floor["walls"][wall]["r"], self.floor["walls"][wall]["open"][0]
        m = Mat("Garden view")
        turn, fit, image = m.node("ShaderNodeVectorMath", operation="SCALE"), m.node("ShaderNodeMapping"), m.node("ShaderNodeTexEnvironment")
        turn.inputs["Scale"].default_value = -1
        m.wire(m.node("ShaderNodeNewGeometry").outputs["Incoming"], turn.inputs[0])
        m.wire(turn.outputs[0], fit.inputs["Vector"])
        fit.inputs["Rotation"].default_value = (0, 0, math.radians((0.5 - part) * 360 - way))
        image.image = bpy.data.images.load(str(ASSETS / photo / f"{photo}.hdr"), check_existing=True)
        m.wire(fit.outputs[0], image.inputs["Vector"])
        quiet, shine = m.node("ShaderNodeHueSaturation"), m.node("ShaderNodeEmission")
        quiet.inputs["Saturation"].default_value, shine.inputs["Strength"].default_value = saturation, seen
        m.wire(image.outputs[0], quiet.inputs["Color"])
        m.wire(quiet.outputs[0], shine.inputs["Color"])
        m.wire(shine.outputs[0], next(n for n in m.tree.nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
        o = box("Garden view", r[1] + .5, r[1] + .51, h["from"] - 1.5, h["to"] + 1.5, -1, 4, m.m, 0)
        o.visible_diffuse = o.visible_glossy = o.visible_transmission = o.visible_shadow = o.visible_volume_scatter = False
        return o

    def window_light(self, wall, hole=0, power=60, color=(0.97, 0.985, 1.0), out=0.35, grow=0.3, lift=0.0, tilt=12):
        """A soft sheet of sky just outside a window, leaning down as real sky light does."""
        w = self.floor["walls"][wall]
        h = w["open"][hole]
        r = w["r"]
        along = r[1] - r[0] > r[3] - r[2]
        sill, head = self.heights(h)
        mid = (h["from"] + h["to"]) / 2
        data = bpy.data.lights.new("Window light", "AREA")
        data.shape, data.size, data.size_y = "RECTANGLE", h["to"] - h["from"] + grow, head - sill + grow
        data.energy, data.color = power, color
        obj = k.link(bpy.data.objects.new("Window light", data))
        inside = {True: Vector((0, 1, 0)), False: Vector((1, 0, 0))}[along]
        if (r[0] > 12 if not along else r[2] > 20):
            inside = -inside
        base = Vector((mid, (r[2] + r[3]) / 2, 0)) if along else Vector(((r[0] + r[1]) / 2, mid, 0))
        obj.location = base - inside * out + Vector((0, 0, (sill + head) / 2 + lift))
        aim = inside - Vector((0, 0, math.tan(math.radians(tilt))))
        obj.rotation_euler = aim.to_track_quat("-Z", "Y").to_euler()
        obj.visible_camera = obj.visible_glossy = False
        return obj

    def sun(self, azimuth, height, power=4.0, soft=1.2, color=(1.0, 0.93, 0.82)):
        """`azimuth`: the compass direction the light travels towards, in plan degrees from +x."""
        data = bpy.data.lights.new("Sun", "SUN")
        data.energy, data.angle, data.color = power, math.radians(soft), color
        obj = k.link(bpy.data.objects.new("Sun", data))
        a, h = math.radians(azimuth), math.radians(height)
        way = Vector((math.cos(a) * math.cos(h), math.sin(a) * math.cos(h), -math.sin(h)))
        obj.rotation_euler = way.to_track_quat("-Z", "Y").to_euler()
        return obj
