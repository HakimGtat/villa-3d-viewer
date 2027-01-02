"""Building blocks for the interior pictures (rooms.py): scanned materials at true size,
rounded solids with real seams, and scanned models. Plan metres: x, y as in house.json, z up."""
import json
import math
import random
from pathlib import Path

import bpy  # first: outside Blender itself, it is what makes the other modules known
import bmesh
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / ".blender" / "assets"
WORK = ROOT / ".blender" / "rooms"
CEILING = json.loads((ROOT / "data/house.json").read_text(encoding="utf-8"))["defaults"]["ceiling"]
MEANS = WORK / "means.json"


# Objects

def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def from_bmesh(name, b, material=None, smooth=True):
    mesh = bpy.data.meshes.new(name)
    b.to_mesh(mesh)
    b.free()
    if material:
        mesh.materials.append(material)
    if smooth:
        mesh.shade_smooth()
    return link(bpy.data.objects.new(name, mesh))


def uv_box(b, turn=False, offset=None):
    """Lays the surface flat on every side, in metres, so that a scan keeps its true size.
    `turn` runs the grain across instead of along the longest side."""
    layer = b.loops.layers.uv.verify()
    size = [max(v.co[i] for v in b.verts) - min(v.co[i] for v in b.verts) for i in range(3)]
    long = size.index(max(size))
    ox, oy = offset or (0, 0)
    for f in b.faces:
        n = [abs(c) for c in f.normal]
        axis = n.index(max(n))
        a, c = [i for i in range(3) if i != axis]
        if a == long:
            a, c = c, a  # the grain (upright in the scans) follows the longest side
        if turn:
            a, c = c, a
        for loop in f.loops:
            loop[layer].uv = (loop.vert.co[a] + ox, loop.vert.co[c] + oy)


def box(name, x0, x1, y0, y1, z0, z1, material, bevel=0.002, segments=3, turn=False, rng=None):
    """A solid with softly rounded edges: every real edge catches a thin line of light."""
    b = bmesh.new()
    bmesh.ops.create_cube(b, size=1)
    middle = Vector(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    for v in b.verts:
        v.co = Vector((v.co.x * (x1 - x0), v.co.y * (y1 - y0), v.co.z * (z1 - z0)))
    if bevel:
        bevel = min(bevel, 0.49 * min(x1 - x0, y1 - y0, z1 - z0))
        bmesh.ops.bevel(b, geom=b.edges[:], offset=bevel, segments=segments, profile=0.5, affect="EDGES")
    rng = rng or random.Random(hash((round(x0, 3), round(y0, 3), round(z0, 3))))
    uv_box(b, turn, (rng.uniform(0, 5), rng.uniform(0, 5)))
    obj = from_bmesh(name, b, material, smooth=bool(bevel))
    obj.location = middle
    if bevel:
        m = obj.modifiers.new("Normals", "WEIGHTED_NORMAL")
        m.keep_sharp = False
    return obj


def lathe(name, profile, at, material, steps=96, thickness=0.0, subdivide=1):
    """Turns a list of (radius, height) into a round object, like a potter's wheel."""
    b = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-5:
            rings.append([b.verts.new((0, 0, z))])
        else:
            rings.append([b.verts.new((r * math.cos(math.tau * k / steps), r * math.sin(math.tau * k / steps), z)) for k in range(steps)])
    layer = b.loops.layers.uv.verify()
    run = 0
    for (p, q), (low, high) in zip(zip(profile, profile[1:]), zip(rings, rings[1:])):
        step = math.dist(p, q)
        wide = max(max(p[0], q[0]), 0.01) * math.tau
        for k in range(steps):
            n = (k + 1) % steps
            if len(low) == 1 and len(high) == 1:
                continue
            if len(low) == 1:
                vs, uvs = (low[0], high[n], high[k]), ((k + .5, 0), (k + 1, 1), (k, 1))
            elif len(high) == 1:
                vs, uvs = (low[k], low[n], high[0]), ((k, 0), (k + 1, 0), (k + .5, 1))
            else:
                vs, uvs = (low[k], low[n], high[n], high[k]), ((k, 0), (k + 1, 0), (k + 1, 1), (k, 1))
            f = b.faces.new(vs)
            flat = abs(p[1] - q[1]) < abs(p[0] - q[0]) * 0.3
            for loop, (u, v) in zip(f.loops, uvs):
                loop[layer].uv = loop.vert.co.xy if flat else (u / steps * wide, run + v * step)
        run += step
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    obj = from_bmesh(name, b, material)
    obj.location = at
    if thickness:
        s = obj.modifiers.new("Solid", "SOLIDIFY")
        s.thickness, s.offset = thickness, -1
        e = obj.modifiers.new("Bevel", "BEVEL")
        e.width, e.segments = thickness * 0.35, 3
    if subdivide:
        m = obj.modifiers.new("Smooth", "SUBSURF")
        m.levels = m.render_levels = subdivide
    return obj


def tube(name, points, radius, material, closed=False, smooth=True, resolution=6):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = "3D", radius, resolution
    curve.use_fill_caps = True
    if smooth:
        line = curve.splines.new("BEZIER")
        line.bezier_points.add(len(points) - 1)
        for p, at in zip(line.bezier_points, points):
            p.co, p.handle_left_type, p.handle_right_type = at, "AUTO", "AUTO"
    else:
        line = curve.splines.new("POLY")
        line.points.add(len(points) - 1)
        for p, at in zip(line.points, points):
            p.co = (*at, 1)
    line.use_cyclic_u, line.use_smooth = closed, True
    curve.materials.append(material)
    return link(bpy.data.objects.new(name, curve))


def rod(name, a, b, radius, material):
    return tube(name, [a, b], radius, material, smooth=False)


def bent(points, radius, steps=6):
    """The points of a line whose corners are rounded, for bent metal tube."""
    out = [Vector(points[0])]
    for a, p, c in zip(points, points[1:], points[2:]):
        a, p, c = Vector(a), Vector(p), Vector(c)
        u, v = (a - p).normalized(), (c - p).normalized()
        r = min(radius, (a - p).length / 2, (c - p).length / 2)
        for k in range(steps + 1):
            t = k / steps
            out.append((p + u * r) * (1 - t) ** 2 + p * 2 * t * (1 - t) + (p + v * r) * t ** 2)
    return out + [Vector(points[-1])]


def group(objects, at=(0, 0, 0), turn=0.0, scale=1.0):
    """Moves finished objects together: turned about the origin (degrees), then placed."""
    move = Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Scale(scale, 4)
    bpy.context.view_layer.update()
    for o in objects:
        if o.parent is None:
            o.matrix_world = move @ o.matrix_basis
    return objects


def copy(objects, at=(0, 0, 0), turn=0.0, scale=1.0):
    new = []
    for o in objects:
        n = o.copy()
        link(n)
        new.append(n)
    return group(new, at, turn, scale)


# Materials

def srgb(code):
    def channel(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(channel(int(code[i:i + 2], 16)) for i in (1, 3, 5)) + (1,)


class Mat:
    """A material being wired up. Everything is laid out in metres."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.tree = self.m.node_tree
        self.shader = next(n for n in self.tree.nodes if n.type == "BSDF_PRINCIPLED")

    def node(self, kind, **values):
        n = self.tree.nodes.new(kind)
        for key, v in values.items():
            setattr(n, key, v)
        return n

    def wire(self, a, b):
        self.tree.links.new(a, b)

    def set(self, **values):
        for key, v in values.items():
            self.shader.inputs[key.replace("_", " ")].default_value = v
        return self

    def math(self, how, a, b=None, c=None, clamp=False):
        n = self.node("ShaderNodeMath", operation=how, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                self.wire(v, n.inputs[i])
        return n.outputs[0]

    def noise(self, scale, detail=4, rough=0.5, space="Object", vector=None):
        n = self.node("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        self.wire(vector or self.node("ShaderNodeTexCoord").outputs[space], n.inputs["Vector"])
        return n.outputs[0]

    def around(self, value, middle, spread):
        """Turns a 0..1 pattern into middle ± spread."""
        return self.math("MULTIPLY_ADD", self.math("SUBTRACT", value, 0.5), spread * 2, middle)

    def tinted(self, color, amount):
        """A colour multiplied by a grey pattern."""
        mix = self.node("ShaderNodeVectorMath", operation="SCALE")
        if isinstance(color, str):
            mix.inputs[0].default_value = srgb(color)[:3]
        else:
            self.wire(color, mix.inputs[0])
        self.wire(amount, mix.inputs["Scale"])
        return mix.outputs[0]

    def bump(self, height, strength, distance, normal=None):
        n = self.node("ShaderNodeBump")
        n.inputs["Strength"].default_value = strength
        n.inputs["Distance"].default_value = distance
        self.wire(height, n.inputs["Height"])
        if normal:
            self.wire(normal, n.inputs["Normal"])
        return n.outputs[0]

    def done(self, color=None, rough=None, normal=None):
        for key, v in (("Base Color", color), ("Roughness", rough), ("Normal", normal)):
            if v is not None:
                self.wire(v, self.shader.inputs[key])
        return self.m


# The page's own smaller surfaces stand in for the scans that room_fetch.py has not downloaded.
STAND_INS = {
    "rough_linen": "models/textures/rough_linen", "caban": "models/textures/rough_linen", "poly_wool_herringbone": "models/textures/rough_linen",
    "Fabric030": "models/textures/soft_linen", "Fabric045": "models/textures/rough_linen", "Fabric061": "models/textures/soft_linen",
    "curly_teddy_natural": "models/textures/wool_boucle", "white_oak_veneer": "models/textures/oak_veneer_01",
    "black_oak_veneer": "models/textures/oak_veneer_01", "Marble012": "textures/marble", "smooth_concrete_floor": "textures/concrete",
}


def files(name):
    """The pictures of a downloaded surface, or of the one that stands in for it."""
    folder = ASSETS / name
    if not folder.exists():
        place = ROOT / STAND_INS[name]
        color, normal = (place / "color.webp", place / "normal.webp") if place.is_dir() else (place.with_suffix(".webp"), place.with_name(f"{place.name}_n.webp"))
        return {"color": color, "rough": None, "normal": normal if normal.exists() else None, "height": None}
    find = lambda *words: next((p for w in words for p in sorted(folder.glob(f"*{w}*.jpg"))), None)
    return {"color": find("Diffuse", "_Color"), "rough": find("Rough"), "normal": find("nor_gl", "NormalGL"), "height": find("Displacement")}


def picture(path, data=False):
    image = bpy.data.images.load(str(path), check_existing=True)
    image.colorspace_settings.name = "Non-Color" if data else "sRGB"
    return image


def mean(path):
    """The average brightness of a picture (linear), so that a scan can be given any colour."""
    known = json.loads(MEANS.read_text()) if MEANS.exists() else {}
    key = path.parent.name if path.is_relative_to(ASSETS) else path.relative_to(ROOT).as_posix()
    if key not in known:
        small = picture(path).copy()
        small.scale(128, 128)
        p = np.array(small.pixels[:]).reshape(-1, 4)[:, :3]
        p = np.where(p <= 0.04045, p / 12.92, ((p + 0.055) / 1.055) ** 2.4) if small.colorspace_settings.name == "sRGB" and not small.is_float else p
        known[key] = [float(v) for v in p.mean(0)]
        bpy.data.images.remove(small)
        WORK.mkdir(parents=True, exist_ok=True)
        MEANS.write_text(json.dumps(known))
    return known[key]


def scan(name, surface, size, color=None, contrast=1.0, rough=(0.0, 1.0), relief=1.0, turn=0, mapping="UV",
         drift=0.04, keep=0.0, per_object=False, sheen=0.0, spec=0.5, crumple=0.0):
    """A scanned surface. `size`: the width of the scan in metres. `color` recolours it but
    keeps its weave or grain; `crumple` adds the fine creases of washed cloth; `keep` keeps part of its own colour shifts. `rough`: (add, times)."""
    m, f = Mat(name), files(surface)
    place = m.node("ShaderNodeTexCoord")
    fit = m.node("ShaderNodeMapping")
    fit.inputs["Scale"].default_value = (1 / size,) * 3
    fit.inputs["Rotation"].default_value = (0, 0, math.radians(turn))
    m.wire(place.outputs[mapping], fit.inputs["Vector"])
    if per_object:  # every plank and tile shows another part of the scan
        info = m.node("ShaderNodeObjectInfo")
        spread = m.node("ShaderNodeVectorMath", operation="SCALE")
        spread.inputs[0].default_value = (17.3, 31.7, 5.1)
        m.wire(info.outputs["Random"], spread.inputs["Scale"])
        m.wire(spread.outputs[0], fit.inputs["Location"])

    def image(key, data):
        n = m.node("ShaderNodeTexImage", image=picture(f[key], data))
        if mapping != "UV":
            n.projection, n.projection_blend = "BOX", 0.2
        m.wire(fit.outputs[0], n.inputs["Vector"])
        return n.outputs["Color"]

    tone = image("color", False)
    big = m.noise(0.9, 3)
    if color:
        average = mean(f["color"])
        grey = m.node("ShaderNodeRGBToBW")
        m.wire(tone, grey.inputs[0])
        level = 0.2126 * average[0] + 0.7152 * average[1] + 0.0722 * average[2]
        weave = m.math("ADD", m.math("MULTIPLY", m.math("SUBTRACT", m.math("DIVIDE", grey.outputs[0], level), 1.0), contrast), 1.0)
        weave = m.math("MINIMUM", m.math("MAXIMUM", weave, 0.12), 2.2)
        out = m.tinted(color, m.math("MULTIPLY", weave, m.around(big, 1.0, drift)))
        if keep:
            own = m.node("ShaderNodeVectorMath", operation="MULTIPLY")
            target = srgb(color)
            own.inputs[1].default_value = [t / max(a, 1e-3) for t, a in zip(target, average)]
            m.wire(tone, own.inputs[0])
            mix = m.node("ShaderNodeMix", data_type="VECTOR")
            mix.inputs["Factor"].default_value = keep
            m.wire(out, mix.inputs[4])
            m.wire(own.outputs[0], mix.inputs[5])
            out = mix.outputs[1]
    else:
        out = m.tinted(tone, m.around(big, 1.0, drift))
    level = m.math("MULTIPLY_ADD", image("rough", True), rough[1], rough[0]) if f["rough"] else m.around(big, rough[0] or 0.6, 0.0)
    level = m.math("ADD", level, m.math("MULTIPLY", m.math("SUBTRACT", m.noise(2.2, 5), 0.5), 0.10), clamp=True)
    normal = None
    if relief and mapping == "UV" and f["normal"]:
        n = m.node("ShaderNodeNormalMap")
        n.inputs["Strength"].default_value = relief
        m.wire(image("normal", True), n.inputs["Color"])
        normal = n.outputs[0]
    elif relief and f["height"]:
        normal = m.bump(image("height", True), min(relief, 1.0), 0.004 * max(relief, 1.0))
    if crumple:  # soft wrinkles that run mostly one way, over a few that cross them
        total = None
        for angle, stretch, share in ((25, (3.2, 11, 1), 1.0), (-50, (4.5, 13, 1), 0.6), (80, (11, 34, 1), 0.22)):
            lay = m.node("ShaderNodeMapping")
            lay.inputs["Rotation"].default_value, lay.inputs["Scale"].default_value = (0, 0, math.radians(angle)), stretch
            m.wire(place.outputs["UV"], lay.inputs["Vector"])
            fold = m.node("ShaderNodeTexNoise")
            fold.inputs["Scale"].default_value, fold.inputs["Detail"].default_value, fold.inputs["Distortion"].default_value = 1, 2.5, 0.35
            m.wire(lay.outputs[0], fold.inputs["Vector"])
            part = m.math("MULTIPLY", fold.outputs[0], share)
            total = part if total is None else m.math("ADD", total, part)
        normal = m.bump(total, crumple, 0.03, normal)
    m.set(Sheen_Weight=sheen, Sheen_Roughness=0.4, Specular_IOR_Level=spec)
    return m.done(out, level, normal)


def paint(name, color, rough=0.9, roller=0.12, drift=0.015, spec=0.4):
    """Wall paint: a faint roller texture and very slow changes in tone."""
    m = Mat(name)
    m.set(Specular_IOR_Level=spec)
    fine, slow = m.noise(420, 3, 0.6), m.noise(1.1, 4)
    wavy = m.bump(m.noise(2.6, 3), 0.05, 0.01)  # no plastered wall is truly flat
    return m.done(m.tinted(color, m.around(slow, 1, drift)), m.around(m.noise(3, 4), rough, 0.05), m.bump(fine, roller, 0.0008, wavy))


def solid(name, color, rough=0.5, metal=0.0, grain=0.0, grain_size=900, drift=0.03, spec=0.5, coat=0.0, smudge=0.06):
    """Metal, powder coat, lacquer, ceramic: one colour, but never one shine."""
    m = Mat(name)
    m.set(Metallic=metal, Specular_IOR_Level=spec, Coat_Weight=coat, Coat_Roughness=0.1)
    normal = m.bump(m.noise(grain_size, 2), grain, 0.0006) if grain else None
    return m.done(m.tinted(color, m.around(m.noise(5, 3), 1, drift)), m.around(m.noise(7, 6, 0.65), rough, smudge), normal)


def glass(name="Glass"):
    """A window pane: reflects like glass, but lets light and the view straight through."""
    m = Mat(name)
    nodes = m.tree.nodes
    nodes.remove(m.shader)
    clear, shine = m.node("ShaderNodeBsdfTransparent"), m.node("ShaderNodeBsdfGlossy")
    clear.inputs["Color"].default_value = (0.95, 0.965, 0.955, 1)
    shine.inputs["Roughness"].default_value = 0.0
    angle, side, ior = m.node("ShaderNodeFresnel"), m.node("ShaderNodeNewGeometry"), m.node("ShaderNodeMapRange")
    ior.inputs["To Min"].default_value, ior.inputs["To Max"].default_value = 1.5, 1 / 1.5
    m.wire(side.outputs["Backfacing"], ior.inputs["Value"])
    m.wire(ior.outputs[0], angle.inputs["IOR"])
    mix = m.node("ShaderNodeMixShader")
    for a, b in ((angle.outputs[0], 0), (clear.outputs[0], 1), (shine.outputs[0], 2)):
        m.wire(a, mix.inputs[b])
    m.wire(mix.outputs[0], next(n for n in nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
    return m.m


def clear_glass(name="Drinking glass", color="#ffffff", rough=0.0):
    m = Mat(name).set(Transmission_Weight=1.0, Roughness=rough, IOR=1.5)
    m.shader.inputs["Base Color"].default_value = srgb(color)
    return m.m


def sheer(name="Sheer linen", color="#efebe2", open_=0.32, dim=0.0):
    """Thin curtain cloth: glows when the light is behind it, and lets a little view through."""
    m = Mat(name)
    nodes = m.tree.nodes
    f = files("rough_linen")
    place, fit = m.node("ShaderNodeTexCoord"), m.node("ShaderNodeMapping")
    fit.inputs["Scale"].default_value = (1 / 0.27,) * 3
    m.wire(place.outputs["UV"], fit.inputs["Vector"])
    weave = m.node("ShaderNodeTexImage", image=picture(f["color"]))
    m.wire(fit.outputs[0], weave.inputs["Vector"])
    grey = m.node("ShaderNodeRGBToBW")
    m.wire(weave.outputs[0], grey.inputs[0])
    level = m.math("DIVIDE", grey.outputs[0], sum(c * w for c, w in zip(mean(f["color"]), (0.2126, 0.7152, 0.0722))))
    tone = m.tinted(color, m.math("MULTIPLY_ADD", level, 0.35, 0.65))
    front, back, hole = m.node("ShaderNodeBsdfDiffuse"), m.node("ShaderNodeBsdfTranslucent"), m.node("ShaderNodeBsdfTransparent")
    m.wire(tone, front.inputs["Color"])
    # The photographer's second, darker exposure for the bright windows: only the camera sees it.
    ray = m.node("ShaderNodeLightPath")
    m.wire(m.tinted(tone, m.math("SUBTRACT", 1.0, m.math("MULTIPLY", ray.outputs["Is Camera Ray"], dim))), back.inputs["Color"])
    cloth, all_ = m.node("ShaderNodeMixShader"), m.node("ShaderNodeMixShader")
    cloth.inputs[0].default_value = 0.55
    m.wire(front.outputs[0], cloth.inputs[1])
    m.wire(back.outputs[0], cloth.inputs[2])
    # Seen at a slant the threads close up, so folds look denser than the flat parts.
    facing = m.node("ShaderNodeLayerWeight")
    facing.inputs["Blend"].default_value = 0.4
    m.wire(m.math("MULTIPLY", m.math("SUBTRACT", 1.0, facing.outputs["Facing"]), m.math("MULTIPLY", open_, m.math("SUBTRACT", 2.0, level)), clamp=True), all_.inputs[0])
    m.wire(cloth.outputs[0], all_.inputs[1])
    m.wire(hole.outputs[0], all_.inputs[2])
    m.wire(all_.outputs[0], next(n for n in nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
    nodes.remove(m.shader)
    return m.m


def glow(name, color, strength):
    m = Mat(name)
    m.shader.inputs["Emission Color"].default_value = srgb(color)
    m.shader.inputs["Emission Strength"].default_value = strength
    return m.m


# Scanned models

_models = {}


def model(name, wanted=None, skip=("LOD1", "LOD2", "LOD3")):
    """The objects of a downloaded model, not yet in the picture. Placed with `put`."""
    if name not in _models:
        path = ASSETS / name / f"{name}.blend"
        with bpy.data.libraries.load(str(path)) as (there, here):
            here.objects = list(there.objects)
        _models[name] = [o for o in here.objects if o and o.type == "MESH"]
    return [o for o in _models[name] if not any(s in o.name for s in skip) and (not wanted or any(w in o.name for w in wanted))]


def put(name, at, turn=0.0, scale=1.0, wanted=None, center=True, tilt=None):
    """Places a scanned model: middle of its base at `at`, turned in degrees."""
    objects = model(name, wanted)
    if not objects:
        raise RuntimeError(f"No {wanted} in {name}: {[o.name for o in _models[name]]}")
    corners = [o.matrix_basis @ Vector(c) for o in objects for c in o.bound_box]
    low = [min(c[i] for c in corners) for i in range(3)]
    high = [max(c[i] for c in corners) for i in range(3)]
    base = Vector(((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, low[2])) if center else Vector()
    move = Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn), 4, "Z")
    if tilt:
        move = move @ Matrix.Rotation(math.radians(tilt[0]), 4, "X") @ Matrix.Rotation(math.radians(tilt[1]), 4, "Y")
    move = move @ Matrix.Scale(scale, 4) @ Matrix.Translation(-base)
    new = []
    for o in objects:
        n = bpy.data.objects.new(o.name, o.data)
        for m in o.modifiers:
            if m.type == "SUBSURF":
                s = n.modifiers.new("Smooth", "SUBSURF")
                s.levels, s.render_levels = 1, 1
        n.matrix_basis = move @ o.matrix_basis
        new.append(link(n))
    return new


def recolor(objects, only=None, saturation=1.0, value=1.0, hue=0.5, contrast=0.0, rough=None):
    """Gives a scanned model quieter colours without losing its texture. Copies the materials."""
    seen = {}
    for o in objects:
        o.data = o.data.copy()
        for i, m in enumerate(o.data.materials):
            if not m or (only and not any(w in m.name for w in only)):
                continue
            if m.name not in seen:
                n = m.copy()
                seen[m.name] = n
                tree = n.node_tree
                shader = next((s for s in tree.nodes if s.type == "BSDF_PRINCIPLED"), None)
                # Right after each colour picture, because leaves use it in more than one place.
                sources = [p.outputs[0] for p in tree.nodes if p.type == "TEX_IMAGE" and p.image and p.image.colorspace_settings.name == "sRGB"]
                for source in sources:
                    ends = [l.to_socket for l in source.links]
                    change = tree.nodes.new("ShaderNodeHueSaturation")
                    for key, v in (("Hue", hue), ("Saturation", saturation), ("Value", value)):
                        change.inputs[key].default_value = v
                    tree.links.new(source, change.inputs["Color"])
                    for end in ends:
                        tree.links.new(change.outputs[0], end)
                if not sources and shader:
                    c = shader.inputs["Base Color"]
                    grey = sum(c.default_value[:3]) / 3
                    c.default_value = [*((grey + (v - grey) * saturation) * value for v in c.default_value[:3]), 1]
                if shader is None:
                    continue
                if rough is not None:
                    level = shader.inputs["Roughness"]
                    for l in list(level.links):
                        tree.links.remove(l)
                    level.default_value = rough
            o.data.materials[i] = seen[m.name]
    return objects


def dress(objects, material):
    for o in objects:
        o.data = o.data.copy()
        o.data.materials.clear()
        o.data.materials.append(material)
    return objects
