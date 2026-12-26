"""Building blocks for villa.py: simple solids, materials and scattered plants.

Everything uses the plan's own metres: x and y as in data/house.json, z is up."""
import math
import random
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / ".blender" / "assets"


# Solids

def mesh_object(name, verts, faces, materials, face_materials=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for m in materials:
        mesh.materials.append(m)
    if face_materials:
        mesh.polygons.foreach_set("material_index", face_materials)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


class Boxes:
    """Many boxes in one object. Each box is (x0, x1, y0, y1, z0, z1)."""
    FACES = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]

    def __init__(self):
        self.verts, self.faces, self.shades = [], [], []

    def add(self, x0, x1, y0, y1, z0, z1, shade=0.5):
        if x1 - x0 < 1e-4 or y1 - y0 < 1e-4 or z1 - z0 < 1e-4:
            return
        n = len(self.verts)
        self.verts += [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
        self.faces += [tuple(n + i for i in f) for f in self.FACES]
        self.shades.append(shade)

    def build(self, name, material, bevel=0.0):
        obj = mesh_object(name, self.verts, self.faces, [material])
        # A number per box, so that a material can give every stone its own colour.
        values = [s for s in self.shades for _ in range(6)]
        obj.data.attributes.new("shade", "FLOAT", "FACE").data.foreach_set("value", values)
        if bevel:
            m = obj.modifiers.new("Bevel", "BEVEL")
            m.width, m.segments, m.limit_method = bevel, 2, "ANGLE"
        return obj


def inside(rect, x, y):
    return rect[0] < x < rect[1] and rect[2] < y < rect[3]


def grow(rect, by):
    return (rect[0] - by, rect[1] + by, rect[2] - by, rect[3] + by)


def slab(name, rects, holes, z0, z1, top, bottom, side):
    """One solid plate in the shape of all the rectangles together, minus the holes."""
    xs = sorted({round(v, 4) for r in [*rects, *holes] for v in r[:2]})
    ys = sorted({round(v, 4) for r in [*rects, *holes] for v in r[2:]})

    def full(i, j):
        if not (0 <= i < len(xs) - 1 and 0 <= j < len(ys) - 1):
            return False
        x, y = (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
        return any(inside(r, x, y) for r in rects) and not any(inside(h, x, y) for h in holes)

    verts, faces, mats = [], [], []

    def quad(points, m):
        n = len(verts)
        verts.extend(points)
        faces.append((n, n + 1, n + 2, n + 3))
        mats.append(m)

    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            if not full(i, j):
                continue
            x0, x1, y0, y1 = xs[i], xs[i + 1], ys[j], ys[j + 1]
            quad([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], 0)
            quad([(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)], 1)
            if not full(i, j - 1):
                quad([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], 2)
            if not full(i, j + 1):
                quad([(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)], 2)
            if not full(i - 1, j):
                quad([(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)], 2)
            if not full(i + 1, j):
                quad([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], 2)
    return mesh_object(name, verts, faces, [top, bottom, side], mats)


# Materials

def srgb(code):
    def channel(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(channel(int(code[i:i + 2], 16)) for i in (1, 3, 5)) + (1,)


def new_material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    return m, nodes, m.node_tree.links, next(n for n in nodes if n.type == "BSDF_PRINCIPLED")


def plain(name, color, rough=0.6, metal=0.0, bump=0.0, bump_size=60.0):
    m, nodes, links, shader = new_material(name)
    shader.inputs["Base Color"].default_value = srgb(color)
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Metallic"].default_value = metal
    if bump:
        place = nodes.new("ShaderNodeTexCoord")
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = bump_size
        noise.inputs["Detail"].default_value = 6
        relief = nodes.new("ShaderNodeBump")
        relief.inputs["Strength"].default_value = bump
        relief.inputs["Distance"].default_value = 0.01
        links.new(place.outputs["Object"], noise.inputs["Vector"])
        links.new(noise.outputs[0], relief.inputs["Height"])
        links.new(relief.outputs[0], shader.inputs["Normal"])
    return m


def photo(name, files, size, tint=None, turn=0.0, relief=0.5, rough=None):
    """A material from photos, laid flat on every side of an object. `size` in metres."""
    m, nodes, links, shader = new_material(name)
    place = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1 / size,) * 3
    mapping.inputs["Rotation"].default_value = (0, 0, turn)
    links.new(place.outputs["Object"], mapping.inputs["Vector"])

    def picture(path, data):
        node = nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(str(path), check_existing=True)
        node.image.colorspace_settings.name = "Non-Color" if data else "sRGB"
        node.projection, node.projection_blend = "BOX", 0.1
        links.new(mapping.outputs[0], node.inputs["Vector"])
        return node

    color = picture(files["color"], False).outputs["Color"]
    if tint:
        mix = nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs["Factor"].default_value = 1
        links.new(color, mix.inputs[6])
        mix.inputs[7].default_value = srgb(tint)
        color = mix.outputs[2]
    links.new(color, shader.inputs["Base Color"])
    if rough is not None:
        shader.inputs["Roughness"].default_value = rough
    elif files.get("rough"):
        links.new(picture(files["rough"], True).outputs["Color"], shader.inputs["Roughness"])
    if files.get("height"):
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = relief
        bump.inputs["Distance"].default_value = 0.02
        links.new(picture(files["height"], True).outputs["Color"], bump.inputs["Height"])
        links.new(bump.outputs[0], shader.inputs["Normal"])
    return m


def scanned(name):
    """The picture files of a downloaded surface."""
    folder = ASSETS / name / "textures"
    find = lambda word: next(iter(sorted(folder.glob(f"*{word}*"))), None)
    return {"color": find("diff"), "rough": find("rough"), "height": find("disp")}


def site_surface(folder):
    """The picture files of a floor that the web page uses."""
    base = ROOT / "textures" / folder
    rough = base / "roughness.webp"
    return {"color": base / "color.webp", "rough": rough if rough.exists() else None}


def stone_material():
    """Pale split stone: every piece has its own tone, with a rough grain."""
    m, nodes, links, shader = new_material("Stone")
    shade = nodes.new("ShaderNodeAttribute")
    shade.attribute_name = "shade"
    ramp = nodes.new("ShaderNodeValToRGB")
    stops = ramp.color_ramp.elements
    stops[0].color, stops[1].color = srgb("#8f867a"), srgb("#d9d1c3")
    for at, code in ((0.3, "#b3a997"), (0.55, "#c6bcab"), (0.8, "#bfb0a0")):
        stops.new(at).color = srgb(code)
    place = nodes.new("ShaderNodeTexCoord")
    grain = nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value = 14
    grain.inputs["Detail"].default_value = 10
    grain.inputs["Roughness"].default_value = 0.65
    links.new(place.outputs["Object"], grain.inputs["Vector"])
    links.new(shade.outputs["Fac"], ramp.inputs[0])
    tone = nodes.new("ShaderNodeMix")
    tone.data_type, tone.blend_type = "RGBA", "OVERLAY"
    tone.inputs["Factor"].default_value = 0.55
    links.new(ramp.outputs[0], tone.inputs[6])
    links.new(grain.outputs[0], tone.inputs[7])
    links.new(tone.outputs[2], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = 0.88
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.9
    bump.inputs["Distance"].default_value = 0.012
    links.new(grain.outputs[0], bump.inputs["Height"])
    links.new(bump.outputs[0], shader.inputs["Normal"])
    return m


def glass_material():
    """A window pane: reflects like glass, but lets light and the view straight through."""
    m, nodes, links, shader = new_material("Glass")
    nodes.remove(shader)
    out = next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
    clear = nodes.new("ShaderNodeBsdfTransparent")
    clear.inputs["Color"].default_value = (0.93, 0.95, 0.94, 1)
    shine = nodes.new("ShaderNodeBsdfGlossy")
    shine.inputs["Roughness"].default_value = 0.0
    angle = nodes.new("ShaderNodeFresnel")
    # On the far side of a pane this node expects solid glass, and turns black at a slant.
    # Turning the number upside down there makes both sides behave the same.
    side = nodes.new("ShaderNodeNewGeometry")
    ior = nodes.new("ShaderNodeMapRange")
    ior.inputs["To Min"].default_value, ior.inputs["To Max"].default_value = 1.52, 1 / 1.52
    links.new(side.outputs["Backfacing"], ior.inputs["Value"])
    links.new(ior.outputs[0], angle.inputs["IOR"])
    mix = nodes.new("ShaderNodeMixShader")
    links.new(angle.outputs[0], mix.inputs[0])
    links.new(clear.outputs[0], mix.inputs[1])
    links.new(shine.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs["Surface"])
    return m


def glow(name, color, strength):
    m, nodes, links, shader = new_material(name)
    shader.inputs["Emission Color"].default_value = srgb(color)
    shader.inputs["Emission Strength"].default_value = strength
    return m


# Lights

WARM = (1.0, 0.62, 0.32)


def light(kind, at, power, size=0.05, color=WARM, down=None, angle=70, blend=0.6):
    data = bpy.data.lights.new(kind, kind)
    data.energy, data.color = power, color
    obj = bpy.data.objects.new(kind, data)
    obj.location = at
    if kind == "AREA":
        data.shape, data.size = "SQUARE", size
    else:
        data.shadow_soft_size = size
    if kind == "SPOT":
        data.spot_size, data.spot_blend = math.radians(angle), blend
        if down is False:
            obj.rotation_euler = (math.pi, 0, 0)
    bpy.context.scene.collection.objects.link(obj)
    return obj


# Plants

def load_models(name, wanted):
    """The objects of a downloaded plant whose names contain one of the wanted words."""
    path = ASSETS / name / f"{name}.blend"
    with bpy.data.libraries.load(str(path)) as (there, here):
        here.objects = [o for o in there.objects if "geo" not in o and any(w in o for w in wanted)]
    found = sorted((o for o in here.objects if o and o.type == "MESH"), key=lambda o: o.name)
    if not found:
        raise RuntimeError(f"No {wanted} in {name}")
    for o in found:
        o.modifiers.clear()
        o.location = (0, 0, 0)
    return found


def tune(models, hue=0.5, saturation=1.0, value=1.0):
    """Shifts the colour of a plant. 0.5 leaves the hue alone, lower is towards red."""
    done = set()
    for m in {m for o in models for m in o.data.materials if m}:
        if m.name in done:
            continue
        done.add(m.name)
        tree = m.node_tree
        for node in list(tree.nodes):  # some plants keep their shader inside a group
            target = node.inputs.get({"BSDF_PRINCIPLED": "Base Color", "GROUP": "Color"}.get(node.type, ""))
            if not target or not target.links:
                continue
            source = target.links[0].from_socket
            change = tree.nodes.new("ShaderNodeHueSaturation")
            for key, v in (("Hue", hue), ("Saturation", saturation), ("Value", value)):
                change.inputs[key].default_value = v
            tree.links.new(source, change.inputs["Color"])
            tree.links.new(change.outputs[0], target)
    return models


def plant(source, x, y, z, scale=1.0, turn=None, rng=random):
    obj = bpy.data.objects.new(source.name, source.data)
    obj.location = (x, y, z)
    obj.scale = (scale,) * 3
    obj.rotation_euler = (0, 0, rng.uniform(0, math.tau) if turn is None else turn)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def scatter(surface, sources, density, scale, seed=1, lean=0.15):
    """Covers an object with thousands of copies: grass on a lawn."""
    group = bpy.data.collections.new(f"{surface.name} copies")
    for o in sources:
        group.objects.link(o)
    tree = bpy.data.node_groups.new("Scatter", "GeometryNodeTree")
    tree.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    tree.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    make, link = tree.nodes.new, tree.links.new
    start, end = make("NodeGroupInput"), make("NodeGroupOutput")
    points = make("GeometryNodeDistributePointsOnFaces")
    points.inputs["Density"].default_value = density
    points.inputs["Seed"].default_value = seed
    kinds = make("GeometryNodeCollectionInfo")
    kinds.inputs["Collection"].default_value = group
    kinds.inputs["Separate Children"].default_value = True
    kinds.inputs["Reset Children"].default_value = True

    def chance(kind, low, high, offset):
        node = make("FunctionNodeRandomValue")
        node.data_type = kind
        # The node has a set of sockets for each kind of number; only the right set is switched on.
        on = {i.name: i for i in node.inputs if i.enabled}
        on["Min"].default_value, on["Max"].default_value = low, high
        on["Seed"].default_value = seed + offset
        return next(o for o in node.outputs if o.enabled)

    copies = make("GeometryNodeInstanceOnPoints")
    copies.inputs["Pick Instance"].default_value = True
    join = make("GeometryNodeJoinGeometry")
    link(start.outputs[0], points.inputs["Mesh"])
    link(points.outputs["Points"], copies.inputs["Points"])
    link(kinds.outputs[0], copies.inputs["Instance"])
    link(chance("FLOAT_VECTOR", (-lean, -lean, 0), (lean, lean, math.tau), 1), copies.inputs["Rotation"])
    link(chance("FLOAT", *scale, 2), copies.inputs["Scale"])
    link(copies.outputs[0], join.inputs[0])
    link(start.outputs[0], join.inputs[0])
    link(join.outputs[0], end.inputs[0])
    surface.modifiers.new("Scatter", "NODES").node_group = tree


# Everything below builds the outside pictures.

def raw_mesh(name, verts, faces, material=None, shade=None, spot=None, smooth=False):
    """A mesh straight from number arrays. `faces` is (count, 3 or 4). `shade`: a number per face
    or per vertex that materials use for variation. `spot`: where in its photo each vertex looks."""
    verts, faces = np.asarray(verts, "f"), np.asarray(faces, "i")
    mesh = bpy.data.meshes.new(name)
    count, corners = faces.shape
    mesh.vertices.add(len(verts))
    mesh.vertices.foreach_set("co", verts.ravel())
    mesh.loops.add(count * corners)
    mesh.loops.foreach_set("vertex_index", faces.ravel())
    mesh.polygons.add(count)
    mesh.polygons.foreach_set("loop_start", np.arange(0, count * corners, corners, dtype="i"))
    if material:
        mesh.materials.append(material)
    if shade is not None:
        shade = np.asarray(shade, "f")
        mesh.attributes.new("shade", "FLOAT", "FACE" if len(shade) == count else "POINT").data.foreach_set("value", shade)
    if spot is not None:
        mesh.attributes.new("spot", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", np.asarray(spot, "f").ravel())
    mesh.update(calc_edges=True)
    if smooth:
        mesh.shade_smooth()
    return bpy.data.objects.new(name, mesh)


def show(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


class Noise:
    """Smooth random numbers in space, about -1 to 1. Repeats every 64 units."""

    def __init__(self, seed=0):
        self.grid = np.random.default_rng(seed).uniform(-1, 1, (64, 64, 64)).astype("f")

    def __call__(self, p, scale=1.0, octaves=1):
        p = np.asarray(p, "f") * scale
        total, size = 0, 1.0
        for _ in range(octaves):
            i = np.floor(p).astype("i")
            f = p - i
            f = f * f * (3 - 2 * f)
            a, b = i & 63, (i + 1) & 63
            g, (x, y, z) = self.grid, (f[..., 0], f[..., 1], f[..., 2])
            low = (g[a[..., 0], a[..., 1], a[..., 2]] * (1 - x) + g[b[..., 0], a[..., 1], a[..., 2]] * x) * (1 - y) + (g[a[..., 0], b[..., 1], a[..., 2]] * (1 - x) + g[b[..., 0], b[..., 1], a[..., 2]] * x) * y
            up = (g[a[..., 0], a[..., 1], b[..., 2]] * (1 - x) + g[b[..., 0], a[..., 1], b[..., 2]] * x) * (1 - y) + (g[a[..., 0], b[..., 1], b[..., 2]] * (1 - x) + g[b[..., 0], b[..., 1], b[..., 2]] * x) * y
            total = total + (low * (1 - z) + up * z) * size
            p, size = p * 2.03 + 11.7, size * 0.5
        return total


def instances(name, sources, at, turn, size, kind=None):
    """Copies of objects at given places. `turn`: three angles each, `size`: a number each."""
    at = np.asarray(at, "f").reshape(-1, 3)
    if not len(at):
        return None
    rng = np.random.default_rng(len(at))
    group = bpy.data.collections.new(f"{name} kinds")
    for k, o in enumerate(sources):
        o.name = f"{name} {k:03d}"  # Blender picks from a group in the order of the names
        group.objects.link(o)
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(at))
    mesh.vertices.foreach_set("co", at.ravel())
    kind = rng.integers(0, len(sources), len(at)) if kind is None else kind
    for key, form, field, values in (("turn", "FLOAT_VECTOR", "vector", np.asarray(turn, "f").ravel()), ("size", "FLOAT", "value", np.asarray(size, "f")), ("kind", "INT", "value", np.asarray(kind, "i"))):
        mesh.attributes.new(key, form, "POINT").data.foreach_set(field, values)
    tree = bpy.data.node_groups.new(name, "GeometryNodeTree")
    tree.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    tree.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    make, link = tree.nodes.new, tree.links.new
    start, end = make("NodeGroupInput"), make("NodeGroupOutput")
    kinds = make("GeometryNodeCollectionInfo")
    kinds.inputs["Collection"].default_value = group
    kinds.inputs["Separate Children"].default_value = True
    kinds.inputs["Reset Children"].default_value = True
    copies = make("GeometryNodeInstanceOnPoints")
    copies.inputs["Pick Instance"].default_value = True
    for key, form, socket in (("turn", "FLOAT_VECTOR", "Rotation"), ("size", "FLOAT", "Scale"), ("kind", "INT", "Instance Index")):
        read = make("GeometryNodeInputNamedAttribute")
        read.data_type = form
        read.inputs["Name"].default_value = key
        link(next(o for o in read.outputs if o.enabled and o.name == "Attribute"), copies.inputs[socket])
    link(start.outputs[0], copies.inputs["Points"])
    link(kinds.outputs[0], copies.inputs["Instance"])
    link(copies.outputs[0], end.inputs[0])
    obj = show(bpy.data.objects.new(name, mesh))
    obj.modifiers.new("Copies", "NODES").node_group = tree
    return obj


# Growing things

def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def leaf_material(name, dark, light, back=None, through=0.35, rough=0.45, spread=0.05, patches=None):
    """A leaf: a waxy top, a paler back, and light that shines through. Every leaf differs."""
    m, nodes, links, shader = new_material(name)
    shade = nodes.new("ShaderNodeAttribute")
    shade.attribute_name = "shade"
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = srgb(dark), srgb(light)
    links.new(shade.outputs["Fac"], ramp.inputs[0])
    # Whole plants differ a little too.
    one, shift = nodes.new("ShaderNodeObjectInfo"), nodes.new("ShaderNodeHueSaturation")
    value, hue = nodes.new("ShaderNodeMapRange"), nodes.new("ShaderNodeMapRange")
    value.inputs["To Min"].default_value, value.inputs["To Max"].default_value = 1 - spread * 4, 1 + spread * 4
    hue.inputs["To Min"].default_value, hue.inputs["To Max"].default_value = 0.5 - spread / 4, 0.5 + spread / 4
    links.new(one.outputs["Random"], value.inputs["Value"])
    links.new(one.outputs["Random"], hue.inputs["Value"])
    links.new(value.outputs[0], shift.inputs["Value"])
    links.new(hue.outputs[0], shift.inputs["Hue"])
    links.new(ramp.outputs[0], shift.inputs["Color"])
    color = shift.outputs[0]
    if patches:  # drier and lusher areas in a lawn
        color = blend(nodes, links, "MIX", color, srgb(patches), ranged(nodes, links, spots(nodes, links, 1.1, 6), 0.42, 0.78, 0, 0.55))
    if back:
        side, mix = nodes.new("ShaderNodeNewGeometry"), nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        links.new(side.outputs["Backfacing"], mix.inputs["Factor"])
        links.new(color, mix.inputs[6])
        mix.inputs[7].default_value = srgb(back)
        color = mix.outputs[2]
    links.new(color, shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = rough
    glowing, more = nodes.new("ShaderNodeBsdfTranslucent"), nodes.new("ShaderNodeHueSaturation")
    more.inputs["Value"].default_value, more.inputs["Saturation"].default_value, more.inputs["Hue"].default_value = 1.5, 1.0, 0.488
    links.new(color, more.inputs["Color"])
    links.new(more.outputs[0], glowing.inputs["Color"])
    both = nodes.new("ShaderNodeMixShader")
    both.inputs[0].default_value = through
    links.new(shader.outputs[0], both.inputs[1])
    links.new(glowing.outputs[0], both.inputs[2])
    links.new(both.outputs[0], next(n for n in nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
    return m


def leaves(at, along, up, length, width, shade, fold=0.25, droop=0.15):
    """Leaves as (verts, faces, shades): each a folded blade of four triangles."""
    along = unit(along)
    side = unit(np.cross(along, up))
    up = np.cross(side, along)
    length, width = np.asarray(length)[:, None], np.asarray(width)[:, None]
    rib = at + along * length * 0.45 - up * width * fold
    left = at + along * length * 0.42 - side * width / 2
    right = at + along * length * 0.42 + side * width / 2
    tip = at + along * length - up * length * droop
    verts = np.stack([at, right, rib, left, tip], 1).reshape(-1, 3)
    n = np.arange(len(at))[:, None, None] * 5
    faces = (np.array([[0, 1, 2], [0, 2, 3], [2, 1, 4], [2, 4, 3]])[None] + n).reshape(-1, 3)
    return verts, faces, np.repeat(shade, 4)


def tubes(paths, sides=6):
    """Branches: each path is (points, radii)."""
    verts, faces, seen = [], [], 0
    turn = np.linspace(0, math.tau, sides, endpoint=False)
    for points, radii in paths:
        step = unit(np.gradient(points, axis=0))
        a = unit(np.cross(step, np.where(np.abs(step[:, 2:]) > 0.9, [[1.0, 0, 0]], [[0, 0, 1.0]])))
        b = np.cross(step, a)
        ring = points[:, None] + radii[:, None, None] * (np.cos(turn)[None, :, None] * a[:, None] + np.sin(turn)[None, :, None] * b[:, None])
        n, k = len(points), np.arange(sides)
        for r in range(n - 1):
            base = seen + r * sides
            faces.append(np.stack([base + k, base + (k + 1) % sides, base + sides + (k + 1) % sides, base + sides + k], 1))
        verts.append(ring.reshape(-1, 3))
        seen += n * sides
    return np.concatenate(verts), np.concatenate(faces)


def tree(name, leaf, bark, seed=0, height=8.0, trunk=0.28, stems=1, spread=0.55, limbs=9, boughs=9, twigs=8, per_twig=60,
         leaf_size=(0.07, 0.035), cloud=0.13, rise=0.25, girth=0.02):
    """Grows a tree: stems, limbs, boughs, twigs, then leaves around the twigs. Returns [wood, leaves].
    `trunk`: bare share of the height, `spread`: length of the lowest limbs, `rise`: how much they turn up."""
    rng = np.random.default_rng(seed)
    paths, ends = [], []

    def walk(start, heading, length, radius, wander, lift, steps=7):
        points, h = [start], unit(heading)
        for _ in range(steps):
            h = unit(h + rng.normal(0, wander, 3) + [0, 0, lift])
            points.append(points[-1] + h * length / steps)
        points = np.array(points)
        paths.append((points, np.linspace(radius, radius * 0.35, steps + 1)))
        return points

    def along(points, t):
        k = min(int(t * (len(points) - 1)), len(points) - 2)
        f = t * (len(points) - 1) - k
        return points[k] * (1 - f) + points[k + 1] * f, unit(points[k + 1] - points[k])

    def out(heading, angle, around):
        a = unit(np.cross(heading, [0.3, 0.9, 0.2]))
        b = np.cross(heading, a)
        return heading * math.cos(angle) + (a * math.cos(around) + b * math.sin(around)) * math.sin(angle)

    for s in range(stems):
        lean = rng.uniform(0, math.tau) if stems == 1 else math.tau * s / stems + rng.uniform(-0.4, 0.4)
        tilt = 0.05 if stems == 1 else 0.3
        h = height * rng.uniform(0.85, 1)
        base = np.array([math.cos(lean), math.sin(lean), 0]) * (0.0 if stems == 1 else 0.12)
        stem = walk(base, np.array([math.cos(lean) * tilt, math.sin(lean) * tilt, 1]), h * 0.9, girth * h, 0.07, 0.06, 12)
        paths[-1][1][0] *= 1.5  # the root flare
        around = rng.uniform(0, math.tau)
        for i in range(limbs):
            t = trunk + (0.97 - trunk) * ((i + rng.uniform(0, 0.8)) / limbs)
            at, heading = along(stem, t)
            around += 2.4 + rng.normal(0, 0.35)
            full = 1 - ((t - trunk) / (1 - trunk)) ** 1.6 * 0.72
            size = h * spread * full * rng.uniform(0.75, 1.1) * (0.8 if t - trunk < 0.08 else 1)
            limb = walk(at, out(heading, rng.uniform(0.8, 1.15) - 0.35 * (t - trunk), around), size, girth * h * 0.42 * full, 0.13, rise * 0.3)
            for j in range(boughs):
                u = 0.22 + 0.78 * (j + rng.uniform(0, 0.9)) / boughs
                at2, heading2 = along(limb, min(u, 0.99))
                bough = walk(at2, out(heading2, rng.uniform(0.5, 1.1), rng.uniform(0, math.tau)), size * rng.uniform(0.32, 0.62) * (1.15 - 0.5 * u), girth * h * 0.13 * full, 0.2, rise * 0.2, 5)
                for _ in range(twigs):
                    at3, heading3 = along(bough, rng.uniform(0.25, 1))
                    ends.append(walk(at3, out(heading3, rng.uniform(0.3, 1.1), rng.uniform(0, math.tau)), h * rng.uniform(0.045, 0.1), girth * h * 0.035, 0.25, -0.05, 3))
    ends = np.array(ends)
    count = len(ends) * per_twig
    pick, t = rng.integers(0, len(ends), count), rng.uniform(0, 2.999, count)
    k = t.astype("i")
    stem = ends[pick, k] * (1 - (t - k))[:, None] + ends[pick, k + 1] * (t - k)[:, None]
    push = unit(rng.normal(0, 1, (count, 3))) * rng.uniform(0.3, 1.5, (count, 1))
    at = stem + push * cloud * np.array([1, 1, 0.7]) * rng.uniform(0.2, 1, (count, 1))
    heading = unit(push + unit(ends[pick, 3] - ends[pick, 0]) * 0.8 + [0, 0, -0.25])
    up = unit(rng.normal(0, 0.45, (count, 3)) + [0, 0, 1])
    grow_by = rng.uniform(0.65, 1.2, count)
    shade = np.clip(rng.normal(0.45, 0.2, count) + 0.12 * np.repeat(rng.normal(0, 1, len(ends)), 1)[pick], 0, 1)
    v, f, s = leaves(at, heading, up, leaf_size[0] * grow_by, leaf_size[1] * grow_by, shade)
    wood = raw_mesh(f"{name} wood", *tubes(paths[:], 7), bark, smooth=True)
    return [wood, raw_mesh(f"{name} leaves", v, f, leaf, s)]


def cypress(name, leaf, bark, seed=0, height=7.0, radius=0.55, count=42000):
    """A slim Italian cypress: sprays pressed upwards against a narrow column."""
    rng, noise = np.random.default_rng(seed), Noise(seed)
    t = rng.uniform(0, 1, count) ** 1.15
    around = rng.uniform(0, math.tau, count)
    profile = radius * np.minimum(1, (t * 9 + 0.35)) ** 0.5 * (1 - t ** 2.4) ** 0.75
    lumps = 1 + 0.28 * noise(np.stack([np.cos(around) * 1.6, np.sin(around) * 1.6, t * height * 1.1], 1), 1.4, 3)
    r = profile * lumps * (1 - rng.exponential(0.12, count).clip(0, 0.7))
    outward = np.stack([np.cos(around), np.sin(around), np.zeros(count)], 1)
    at = outward * r[:, None] + np.stack([np.zeros(count)] * 2 + [t * height + 0.1], 1)
    heading = unit(outward * 0.35 + [0, 0, 1] + rng.normal(0, 0.22, (count, 3)))
    size = rng.uniform(0.6, 1.2, count)
    shade = np.clip(0.4 + (lumps - 1) * 1.4 + rng.normal(0, 0.16, count), 0, 1)
    v, f, s = leaves(at, heading, outward + rng.normal(0, 0.5, (count, 3)), 0.13 * size, 0.035 * size, shade)
    core = [(np.array([[0, 0, 0], [0, 0, height * 0.5], [0, 0, height * 0.9]]), np.array([radius * 0.55, radius * 0.5, 0.05]))]
    return [raw_mesh(f"{name} wood", *tubes(core, 9), bark), raw_mesh(f"{name} leaves", v, f, leaf, s)]


def clipped(name, leaf, core, shape, density=5200, leaf_size=(0.022, 0.012), seed=0, rough=0.03, sprouts=0.06):
    """A clipped bush or hedge covered in real leaves. `shape`: a radius for a ball, or (long, wide, high)."""
    rng, noise = np.random.default_rng(seed), Noise(seed + 1)
    if isinstance(shape, tuple):
        lx, ly, lz = shape
        sides = [((lx, lz), lambda a, b: (a, 0 * a, b), (0, -1, 0)), ((lx, lz), lambda a, b: (a, 0 * a + ly, b), (0, 1, 0)),
                 ((ly, lz), lambda a, b: (0 * a, a, b), (-1, 0, 0)), ((ly, lz), lambda a, b: (0 * a + lx, a, b), (1, 0, 0)), ((lx, ly), lambda a, b: (a, b, 0 * a + lz), (0, 0, 1))]
        spots, outs = [], []
        for (w, h), place, facing in sides:
            n = int(w * h * density)
            spots.append(np.stack(place(rng.uniform(0, w, n), rng.uniform(0, h, n)), 1))
            outs.append(np.tile(np.array(facing, "f"), (n, 1)))
        at, outward = np.concatenate(spots), np.concatenate(outs)
        middle = np.array([lx / 2, ly / 2, lz / 2])
        # Rounded edges, as shears leave them.
        gap = np.minimum(at, np.array(shape) - at)
        near = np.sort(np.where(np.abs(outward) > 0.5, 9, gap), 1)[:, 0]
        at = at + (middle - at) / np.linalg.norm(middle - at, axis=1, keepdims=True) * (np.clip(0.07 - near, 0, 1) ** 1.3)[:, None]
        inner = Boxes()
        inner.add(0.05, lx - 0.05, 0.05, ly - 0.05, 0, lz - 0.05)
        body = bpy.data.objects.new(f"{name} core", bpy.data.meshes.new(f"{name} core"))
        body.data.from_pydata(inner.verts, [], inner.faces)
        body.data.materials.append(core)
    else:
        n = int(4 * math.pi * shape ** 2 * density)
        outward = unit(rng.normal(0, 1, (n, 3)))
        at = outward * shape * np.array([1, 1, 0.94]) + [0, 0, shape * 0.86]
        keep = at[:, 2] > 0
        outward, at, n = outward[keep], at[keep], keep.sum()
        u, w = np.meshgrid(np.linspace(0, math.tau, 25), np.linspace(0, math.pi, 13))
        ball = np.stack([np.sin(w) * np.cos(u), np.sin(w) * np.sin(u), np.cos(w)], -1).reshape(-1, 3) * shape * 0.88 + [0, 0, shape * 0.84]
        k = np.array([[r * 25 + c, (r + 1) * 25 + c, (r + 1) * 25 + c + 1, r * 25 + c + 1] for r in range(12) for c in range(24)])
        body = raw_mesh(f"{name} core", ball, k, core)
    n = len(at)
    wave = noise(at, 4.0, 3)
    depth = wave * rough - rng.exponential(0.013, n) + (rng.uniform(0, 1, n) < sprouts) * rng.uniform(0, 0.03, n)
    at = at + outward * depth[:, None]
    heading = unit(outward * 0.9 + rng.normal(0, 0.6, (n, 3)) + [0, 0, 0.35])
    size = rng.uniform(0.65, 1.2, n)
    shade = np.clip(0.42 + depth * 7 + 0.16 * noise(at, 1.7, 2) + rng.normal(0, 0.15, n), 0, 1)
    v, f, s = leaves(at, heading, unit(outward + rng.normal(0, 0.5, (n, 3))), leaf_size[0] * size, leaf_size[1] * size, shade)
    return [body, raw_mesh(f"{name} leaves", v, f, leaf, s)]


def blades(rng, base, heading, length, width, bend, segments=5, shade=None):
    """Grass blades that arch over: (verts, faces, shade per vertex: darker and browner at the foot)."""
    n = len(base)
    t = np.linspace(0, 1, segments + 1)
    flat = unit(heading * [1, 1, 0])
    side = np.stack([-flat[:, 1], flat[:, 0], np.zeros(n)], 1)
    twist = rng.uniform(-0.5, 0.5, n)[:, None]
    side = unit(side + flat * twist)
    lean = np.arctan2(np.linalg.norm(heading[:, :2], axis=1), heading[:, 2])
    at, rows = base.copy(), []
    for i, u in enumerate(t):
        w = width * (1 - u ** 2.2) * (0.7 + 0.3 * min(1, u * 4))
        rows.append(np.stack([at - side * w[:, None] / 2, at + side * w[:, None] / 2], 1))
        angle = lean + bend * u ** 1.4
        at = at + (flat * np.sin(angle)[:, None] + np.array([0, 0, 1.0]) * np.cos(angle)[:, None]) * (length / segments)[:, None]
    verts = np.stack(rows, 1).reshape(-1, 3)  # blade, row, side
    step = np.arange(segments)[None, :, None] * 2 + np.arange(n)[:, None, None] * (segments + 1) * 2
    faces = (np.array([0, 1, 3, 2])[None, None] + step).reshape(-1, 4)
    shade = rng.uniform(0.35, 0.75, n) if shade is None else shade
    tone = (shade[:, None] * (0.25 + 0.75 * np.clip(t * 2.2, 0, 1))[None]).repeat(2, 1)
    return verts, faces, tone.ravel()


def join(parts):
    """Puts several (verts, faces, shade) together."""
    seen, vs, fs, ss = 0, [], [], []
    for v, f, s in parts:
        vs.append(v)
        fs.append(f + seen)
        ss.append(s)
        seen += len(v)
    return np.concatenate(vs), np.concatenate(fs), np.concatenate(ss)


def turf(name, material, seed=0, radius=0.075, count=46, length=(0.026, 0.05), width=0.0032):
    """A small patch of mown lawn, to be copied thousands of times."""
    rng = np.random.default_rng(seed)
    r, a = radius * np.sqrt(rng.uniform(0, 1, count)), rng.uniform(0, math.tau, count)
    base = np.stack([r * np.cos(a), r * np.sin(a), np.full(count, -0.006)], 1)
    turn = rng.uniform(0, math.tau, count)
    lean = np.abs(rng.normal(0, 0.45, count))
    heading = np.stack([np.cos(turn) * np.sin(lean), np.sin(turn) * np.sin(lean), np.cos(lean)], 1)
    return raw_mesh(name, *blades_mesh(rng, base, heading, rng.uniform(*length, count), rng.uniform(0.7, 1.2, count) * width, rng.uniform(0.1, 1.1, count), 3, material))


def blades_mesh(rng, base, heading, length, width, bend, segments, material):
    v, f, s = blades(rng, base, heading, length, width, bend, segments)
    return v, f, material, s


def fountain_grass(name, material, plume, seed=0, height=0.85, count=420, plumes=16, foot=0.07):
    """An ornamental grass: a fountain of thin blades with soft seed heads above it."""
    rng = np.random.default_rng(seed)

    def spray(n, lean_by):
        r, a = foot * np.sqrt(rng.uniform(0, 1, n)), rng.uniform(0, math.tau, n)
        base = np.stack([r * np.cos(a), r * np.sin(a), np.full(n, -0.01)], 1)
        turn, lean = a + rng.normal(0, 0.7, n), np.abs(rng.normal(0.1, lean_by, n))
        return base, np.stack([np.cos(turn) * np.sin(lean), np.sin(turn) * np.sin(lean), np.cos(lean)], 1)

    base, heading = spray(count, 0.28)
    v, f, s = blades(rng, base, heading, height * rng.uniform(0.55, 1.25, count), rng.uniform(0.003, 0.0055, count), rng.uniform(0.5, 1.9, count), 7)
    green = raw_mesh(f"{name} blades", v, f, material, s)
    if not plumes:
        return [green]
    base, heading = spray(plumes, 0.2)
    long, bend = height * rng.uniform(1.15, 1.5, plumes), rng.uniform(0.2, 0.7, plumes)
    parts = [blades(rng, base, heading, long, np.full(plumes, 0.0035), bend, 7, np.full(plumes, 0.6))]
    # The seed head: hundreds of fine hairs around the last part of each stem.
    rows = parts[0][0].reshape(plumes, 8, 2, 3).mean(2)
    hairs = 210
    t = rng.uniform(5.4, 6.98, (plumes, hairs))
    k = t.astype("i")
    one = np.arange(plumes)[:, None]
    spine = (rows[one, k] * (1 - (t - k))[..., None] + rows[one, k + 1] * (t - k)[..., None]).reshape(-1, 3)
    axis = (rows[one, k + 1] - rows[one, k]).reshape(-1, 3)
    n = len(spine)
    heading = unit(unit(axis) * 1.1 + rng.normal(0, 0.55, (n, 3)))
    size = (0.03 * np.sin((t - 5.3) / 1.75 * math.pi).clip(0.15, 1)).ravel() * height / 0.85
    parts.append(blades(rng, spine, heading, size * rng.uniform(0.7, 1.3, n), np.full(n, 0.0016), rng.uniform(0, 0.5, n), 2, rng.uniform(0.5, 1, n)))
    return [green, raw_mesh(f"{name} plumes", *(lambda p: (p[0], p[1], plume, p[2]))(join(parts)))]


def lavender(name, leaf, flower, seed=0, size=0.42, stems=150):
    """A mound of thin grey leaves with flower spikes standing out of it."""
    rng = np.random.default_rng(seed)
    n = 1700
    outward = unit(rng.normal(0, 1, (n, 3)) * [1, 1, 0.75] + [0, 0, 0.35])
    outward[:, 2] = np.abs(outward[:, 2])
    base = outward * size * 0.5 * rng.uniform(0.15, 0.95, (n, 1)) * [1, 1, 0.85]
    v, f, s = blades(rng, base, unit(outward + rng.normal(0, 0.3, (n, 3)) + [0, 0, 0.4]), size * rng.uniform(0.09, 0.2, n), np.full(n, 0.0032), rng.uniform(-0.3, 0.6, n), 3)
    outward = unit(rng.normal(0, 1, (stems, 3)) * [0.62, 0.62, 0.2] + [0, 0, 0.85])
    base = outward * size * 0.35
    long = size * rng.uniform(0.5, 0.95, stems)
    st = blades(rng, base, outward, long, np.full(stems, 0.0022), rng.uniform(-0.2, 0.3, stems), 4, np.full(stems, 0.7))
    green = raw_mesh(f"{name} leaves", *(lambda p: (p[0], p[1], leaf, p[2]))(join([(v, f, s), st])))
    rows = st[0].reshape(stems, 5, 2, 3).mean(2)
    buds = 26
    t = rng.uniform(0.0, 1.0, (stems, buds, 1)) ** 0.8
    spots = (rows[:, None, 3] * (1 - t) + rows[:, None, 4] * t).reshape(-1, 3)
    m = len(spots)
    heading = unit(rng.normal(0, 0.7, (m, 3)) + [0, 0, 0.7])
    pv, pf, ps = leaves(spots, heading, unit(rng.normal(0, 1, (m, 3))), rng.uniform(0.007, 0.012, m), rng.uniform(0.004, 0.007, m), rng.uniform(0, 1, m))
    return [green, raw_mesh(f"{name} flowers", pv, pf, flower, ps)]


def pebble(name, material, seed=0):
    """One small stone, to be copied over the gravel."""
    rng, noise = np.random.default_rng(seed), Noise(seed)
    u, w = np.meshgrid(np.linspace(0, math.tau, 9)[:-1], np.linspace(0, math.pi, 6))
    p = np.stack([np.sin(w) * np.cos(u), np.sin(w) * np.sin(u), np.cos(w)], -1).reshape(-1, 3)
    p = p * (1 + 0.35 * noise(p + seed, 1.3))[:, None] * [1, rng.uniform(0.6, 0.95), rng.uniform(0.4, 0.7)]
    f = np.array([[r * 8 + c, (r + 1) * 8 + c, (r + 1) * 8 + (c + 1) % 8, r * 8 + (c + 1) % 8] for r in range(5) for c in range(8)])
    return raw_mesh(name, p, f, material, smooth=True)


def fallen_leaf(name, material, seed=0, size=0.05):
    rng = np.random.default_rng(seed)
    v, f, s = leaves(np.zeros((1, 3)), np.array([[1.0, 0, 0.1]]), np.array([[0, 0, 1.0]]), [size], [size * 0.55], rng.uniform(0, 1, 1), -0.5, -0.12)
    return raw_mesh(name, v, f, material, s)


# Boards, slabs and stones, each piece different

class Pieces(Boxes):
    """Boxes that each show their own part of a photo. `grain`: the axis (0, 1, 2) the photo runs along."""

    def __init__(self, seed=0):
        super().__init__()
        self.rng, self.uv = random.Random(seed), []

    def add(self, x0, x1, y0, y1, z0, z1, shade=None, grain=None):
        size = (x1 - x0, y1 - y0, z1 - z0)
        if min(size) < 1e-4:
            return
        super().add(x0, x1, y0, y1, z0, z1, self.rng.random() if shade is None else shade)
        grain = size.index(max(size)) if grain is None else grain
        du, dv = self.rng.uniform(0, 40), self.rng.uniform(0, 40)
        corners = self.verts[-8:]
        for f, flat in zip(self.FACES, (2, 2, 1, 0, 1, 0)):
            a = grain if grain != flat else (flat + 1) % 3
            b = 3 - flat - a
            self.uv += [(corners[i][a] + du, corners[i][b] + dv + flat * 0.37) for i in f]

    def build(self, name, material, bevel=0.0):
        obj = super().build(name, material, bevel)
        layer = obj.data.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", np.array(self.uv, "f").ravel())
        return obj


def blend(nodes, links, kind, a, b, factor):
    """Mixes two colours. Each may be a socket or a colour; `factor` a socket or a number."""
    mix = nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", kind
    for socket, v in ((mix.inputs[6], a), (mix.inputs[7], b), (mix.inputs[0], factor)):
        if hasattr(v, "links"):
            links.new(v, socket)
        else:
            socket.default_value = v
    return mix.outputs[2]


def ranged(nodes, links, source, low, high, to_low=0.0, to_high=1.0):
    node = nodes.new("ShaderNodeMapRange")
    node.interpolation_type = "SMOOTHSTEP"
    for key, v in (("From Min", low), ("From Max", high), ("To Min", to_low), ("To Max", to_high)):
        node.inputs[key].default_value = v
    links.new(source, node.inputs["Value"])
    return node.outputs[0]


def spots(nodes, links, size, detail=5, stretch=(1, 1, 1)):
    """A cloudy pattern fixed in the world, for dirt and wear."""
    place, mapping, noise = nodes.new("ShaderNodeNewGeometry"), nodes.new("ShaderNodeMapping"), nodes.new("ShaderNodeTexNoise")
    mapping.inputs["Scale"].default_value = stretch
    noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value, noise.inputs["Roughness"].default_value = 1 / size, detail, 0.6
    links.new(place.outputs["Position"], mapping.inputs["Vector"])
    links.new(mapping.outputs[0], noise.inputs["Vector"])
    return noise.outputs[0]


def surface(name, files, size, tint="#ffffff", plain_by=0.0, vary=0.0, rough=(0.0, 1.0), relief=1.0, foot=None, streaks=0.0, worn=0.0, pieces=False, turn=0.0, shine=0.5, fade=1.0):
    """A weathered surface from photos.
    size: metres the photo covers   plain_by: 0 to 1, how much of the photo's colour to replace by `tint`
    vary: how much pieces differ    rough: (added, times) roughness   foot: (height, top, strength) of splashed dirt
    streaks: rain marks on walls    worn: large lighter and darker patches   pieces: use each piece's own place"""
    m, nodes, links, shader = new_material(name)
    place = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1 / size,) * 3
    mapping.inputs["Rotation"].default_value = (0, 0, turn)
    links.new(place.outputs["UV" if pieces else "Object"], mapping.inputs["Vector"])

    def picture(path, data):
        node = nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(str(path), check_existing=True)
        node.image.colorspace_settings.name = "Non-Color" if data else "sRGB"
        if not pieces:
            node.projection, node.projection_blend = "BOX", 0.1
        links.new(mapping.outputs[0], node.inputs["Vector"])
        return node.outputs["Color"]

    color = picture(files["color"], False)
    if plain_by:
        color = blend(nodes, links, "MIX", color, (1, 1, 1, 1), plain_by)
    color = blend(nodes, links, "MULTIPLY", color, srgb(tint), 1.0)
    if fade != 1:  # less colour, as wood that has seen some weather
        less = nodes.new("ShaderNodeHueSaturation")
        less.inputs["Saturation"].default_value = fade
        links.new(color, less.inputs["Color"])
        color = less.outputs[0]
    if vary:
        shade, change = nodes.new("ShaderNodeAttribute"), nodes.new("ShaderNodeHueSaturation")
        shade.attribute_name = "shade"
        links.new(ranged(nodes, links, shade.outputs["Fac"], 0, 1, 1 - vary, 1 + vary), change.inputs["Value"])
        links.new(ranged(nodes, links, shade.outputs["Fac"], 0, 1, 1 + vary * 0.4, 1 - vary * 0.4), change.inputs["Saturation"])
        links.new(color, change.inputs["Color"])
        color = change.outputs[0]
    if worn:
        color = blend(nodes, links, "MULTIPLY", color, (0.55, 0.52, 0.47, 1), ranged(nodes, links, spots(nodes, links, 1.3, 8), 0.45, 0.8, 0, worn))
    if streaks:
        color = blend(nodes, links, "MULTIPLY", color, (0.5, 0.47, 0.42, 1), ranged(nodes, links, spots(nodes, links, 0.16, 5, (1, 1, 0.06)), 0.52, 0.8, 0, streaks))
    if foot:
        low, high, strength = foot
        where, split, sum_ = nodes.new("ShaderNodeNewGeometry"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeMath")
        links.new(where.outputs["Position"], split.inputs[0])
        jitter = ranged(nodes, links, spots(nodes, links, 0.12, 6), 0.25, 0.75, -0.18, 0.18)
        links.new(split.outputs["Z"], sum_.inputs[0])
        links.new(jitter, sum_.inputs[1])
        color = blend(nodes, links, "MULTIPLY", color, (0.42, 0.35, 0.27, 1), ranged(nodes, links, sum_.outputs[0], low, high, strength, 0))
    links.new(color, shader.inputs["Base Color"])
    shader.inputs["Specular IOR Level"].default_value = shine
    if files.get("rough"):
        maths = nodes.new("ShaderNodeMath")
        maths.operation, maths.use_clamp = "MULTIPLY_ADD", True
        links.new(picture(files["rough"], True), maths.inputs[0])
        maths.inputs[1].default_value, maths.inputs[2].default_value = rough[1], rough[0]
        links.new(maths.outputs[0], shader.inputs["Roughness"])
    else:
        shader.inputs["Roughness"].default_value = rough[0]
    if files.get("height") and relief:
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = min(relief, 1), 0.006 * max(relief, 1)
        links.new(picture(files["height"], True), bump.inputs["Height"])
        links.new(bump.outputs[0], shader.inputs["Normal"])
    return m


def metal(name, color, rough=0.45, wave=0.15):
    """Folded painted sheet: slightly wavy, with dust and uneven shine."""
    m, nodes, links, shader = new_material(name)
    base = blend(nodes, links, "MIX", srgb(color), srgb("#77716a"), ranged(nodes, links, spots(nodes, links, 0.5, 8), 0.5, 0.9, 0, 0.09))
    links.new(base, shader.inputs["Base Color"])
    links.new(ranged(nodes, links, spots(nodes, links, 0.25, 8), 0.3, 0.8, rough - 0.08, rough + 0.2), shader.inputs["Roughness"])
    shader.inputs["Metallic"].default_value = 0.15
    if wave:
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = wave, 0.02
        links.new(spots(nodes, links, 0.7, 1), bump.inputs["Height"])
        links.new(bump.outputs[0], shader.inputs["Normal"])
    return m


def split_stone():
    """Colour of the split stone: tone per stone, with real rock texture at a place of its own."""
    m, nodes, links, shader = new_material("Split stone")
    shade, spot = nodes.new("ShaderNodeAttribute"), nodes.new("ShaderNodeAttribute")
    shade.attribute_name, spot.attribute_name = "shade", "spot"
    ramp = nodes.new("ShaderNodeValToRGB")
    stops = ramp.color_ramp.elements
    stops[0].color, stops[1].color = srgb("#aaa297"), srgb("#d8cbb4")
    for at, code in ((0.18, "#bdb6ab"), (0.36, "#cdc6ba"), (0.55, "#d9d1c3"), (0.72, "#c8bba6"), (0.86, "#e0dad0")):
        stops.new(at).color = srgb(code)
    links.new(shade.outputs["Fac"], ramp.inputs[0])

    def picture(folder, word, size, data=False):
        mapping, node = nodes.new("ShaderNodeMapping"), nodes.new("ShaderNodeTexImage")
        mapping.inputs["Scale"].default_value = (1 / size,) * 3
        node.image = bpy.data.images.load(str(scanned(folder)[word]), check_existing=True)
        node.image.colorspace_settings.name = "Non-Color" if data else "sRGB"
        links.new(spot.outputs["Vector"], mapping.inputs["Vector"])
        links.new(mapping.outputs[0], node.inputs["Vector"])
        return node.outputs["Color"]

    grey = nodes.new("ShaderNodeHueSaturation")
    grey.inputs["Saturation"].default_value, grey.inputs["Value"].default_value = 0.2, 2.6
    links.new(picture("rock_face_04", "color", 0.8), grey.inputs["Color"])
    color = blend(nodes, links, "OVERLAY", ramp.outputs[0], grey.outputs[0], 0.45)
    rust = ranged(nodes, links, spots(nodes, links, 0.35, 9), 0.55, 0.85, 0, 0.22)
    color = blend(nodes, links, "MULTIPLY", color, srgb("#cfae88"), rust)
    links.new(color, shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = 0.86
    shader.inputs["Specular IOR Level"].default_value = 0.35
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 1.0, 0.012
    links.new(picture("rock_face_04", "height", 0.8, True), bump.inputs["Height"])
    links.new(bump.outputs[0], shader.inputs["Normal"])
    return m


class Stones:
    """Split stone laid in courses. Every stone has a real broken face, and corners interlock."""

    def __init__(self, marks, top, seed=7):
        self.rng, self.noise = np.random.default_rng(seed), Noise(seed)
        self.parts, self.seen = [], 0
        # The courses are shared by all walls, so that they meet at the corners.
        self.courses, marks = [], sorted({round(m, 4) for m in marks})
        for low, high in zip(marks, marks[1:]):
            z = low
            while z < high - 1e-6:
                tall = float(self.rng.choice((0.04, 0.055, 0.07, 0.09, 0.115), p=(0.2, 0.28, 0.27, 0.17, 0.08)))
                if high - z < tall + 0.04:
                    tall = high - z
                self.courses.append((z, z + tall, float(self.rng.uniform(0.05, 0.075)), len(self.courses) % 2, self.rng.uniform(0, 1), self.rng.uniform(0.24, 0.5), self.rng.uniform(0.07, 0.15)))
                z += tall

    def stone(self, axis, face, out, s0, s1, z0, z1, deep, shade, ends=(False, False), step=0.0085):
        """One broken face. `ends`: which ends are corners, where the face must meet its neighbour."""
        gap = 0.0022
        s0, s1, z0, z1 = s0 + (0 if ends[0] else gap), s1 - (0 if ends[1] else gap), z0 + gap, z1 - gap
        nu, nv = max(4, int((s1 - s0) / step)), max(4, int((z1 - z0) / step))
        s, z = np.meshgrid(np.linspace(s0, s1, nu), np.linspace(z0, z1, nv), indexing="ij")
        away = self.rng.uniform(0, 60, 3)
        p = np.stack([s, z, np.zeros_like(s)], -1)
        rough = self.noise(p + away, 8, 5) * 0.012 - np.abs(self.noise(p + away[::-1], 16, 4)) * 0.008
        lean = (s - (s0 + s1) / 2) * self.rng.normal(0, 0.025) + (z - (z0 + z1) / 2) * self.rng.normal(0, 0.1)
        edge = np.minimum(z - z0, z1 - z)
        if not ends[0]:
            edge = np.minimum(edge, s - s0)
        if not ends[1]:
            edge = np.minimum(edge, s1 - s)
        chip = 0.0045 + 0.004 * self.noise(p + away, 30, 2)
        d = rough + lean - chip * np.exp(-edge / 0.004)
        for end, dist in ((ends[0], s - s0), (ends[1], s1 - s)):
            if end:
                d = d * np.clip(dist / 0.03, 0, 1)
        d = deep + d
        # A skirt around the face goes back into the wall.
        wrap = lambda a: np.pad(a, 1, mode="edge")
        s, z, d = wrap(s), wrap(z), np.pad(d, 1, constant_values=-0.012)
        across = face + out * d
        verts = np.stack([s, across, z] if axis == "x" else [across, s, z], -1).reshape(-1, 3)
        i, j = np.meshgrid(np.arange(nu + 1), np.arange(nv + 1), indexing="ij")
        a = (i * (nv + 2) + j).ravel()
        faces = np.stack([a, a + nv + 2, a + nv + 3, a + 1], 1)
        if (axis == "x") == (out > 0):
            faces = faces[:, ::-1]
        spot = np.stack([s + away[0], z + away[1], d], -1).reshape(-1, 3)
        self.parts.append((verts, faces + self.seen, np.full(len(faces), shade), spot))
        self.seen += len(verts)

    def wall(self, axis, face, out, a, b, z0, z1, holes=(), corners=(False, False)):
        """Covers a wall from a to b. At a corner the stones turn, long and short by turns."""
        for low, high, deep, even, tone, long, short in self.courses:
            if low < z0 - 1e-6 or high > z1 + 1e-6:
                continue
            start, stop, cuts = a, b, []
            if all(corners) and b - a < 0.6:  # a pillar: one stone from corner to corner
                self.stone(axis, face, out, a - deep, b + deep, low, high, deep, tone, (True, True))
                continue
            leg = (long if (axis == "x") == bool(even) else short)
            if corners[0]:
                start = a + leg
                self.stone(axis, face, out, a - deep, start, low, high, deep, tone, (True, False))
            if corners[1]:
                stop = b - leg
                self.stone(axis, face, out, stop, b + deep, low, high, deep, tone, (False, True))
            at = start
            while at < stop - 1e-6:
                wide = float(self.rng.uniform(0.14, 0.5)) * (1.25 if high - low < 0.06 else 1)
                end = at + wide if stop - at - wide > 0.1 else stop
                pieces = [(at, end)]
                for h0, h1, lo, up in holes:
                    if lo - 1e-6 < (low + high) / 2 < up + 1e-6:
                        pieces = [q for s, e in pieces for q in ((s, min(e, h0)), (max(s, h1), e)) if q[1] - q[0] > 0.02]
                for s, e in pieces:
                    self.stone(axis, face, out, s, e, low, high, float(self.rng.uniform(0.035, 0.085)), self.rng.uniform(0, 1))
                at = end

    def build(self, name, material):
        v, f, s, p = (np.concatenate(k) for k in zip(*self.parts))
        obj = show(raw_mesh(name, v, f, material, s, p))
        return obj


def outline(rects, holes):
    """The outer edges of rectangles joined together: (axis, a, b, at, out, grows at a, grows at b).
    It grows where the corner points outwards, so that trims can wrap around it."""
    xs = sorted({round(v, 4) for r in [*rects, *holes] for v in r[:2]})
    ys = sorted({round(v, 4) for r in [*rects, *holes] for v in r[2:]})
    full = lambda x, y: any(inside(r, x, y) for r in rects) and not any(inside(h, x, y) for h in holes)
    e, found = 1e-3, []
    for axis, runs, lines in (("x", xs, ys), ("y", ys, xs)):
        test = full if axis == "x" else (lambda s, t: full(t, s))
        for at in lines:
            for out in (-1, 1):
                start = None
                for s0, s1 in [*zip(runs, runs[1:]), (None, None)]:
                    edge = s0 is not None and test((s0 + s1) / 2, at - out * e) and not test((s0 + s1) / 2, at + out * e)
                    if edge and start is None:
                        start = s0
                    if not edge and start is not None:
                        end = last
                        found.append((axis, start, end, at, out, not test(start - e, at + out * e) and not test(start - e, at - out * e), not test(end + e, at + out * e) and not test(end + e, at - out * e)))
                        start = None
                    last = s1
    return found


def drape(name, material, axis, a, b, at, z0, z1, seed=0, pleat=0.11, deep=0.035):
    """A hanging curtain with uneven folds, along x or y."""
    rng, noise = np.random.default_rng(seed), Noise(seed)
    n = int((b - a) / 0.006)
    s, z = np.meshgrid(np.linspace(a, b, n), np.linspace(z0, z1, 24), indexing="ij")
    p = np.stack([s * 2.5, z * 0.5, s * 0], -1)
    phase = s / pleat * math.tau + noise(p, 1.0, 2) * 2.2 + rng.uniform(0, 6)
    t = (z - z0) / (z1 - z0)
    d = np.sin(phase) * deep * (0.75 + 0.35 * noise(p + 9, 1.2)) + 0.012 * np.sin(phase * 2.1 + 1) + noise(p + 20, 0.8) * 0.02 * (1 - t)
    s = s + noise(p + 5, 0.9) * 0.02 * (1 - t)
    verts = np.stack([s, at + d, z] if axis == "x" else [at + d, s, z], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(23), indexing="ij")
    k = (i * 24 + j).ravel()
    return show(raw_mesh(name, verts, np.stack([k, k + 24, k + 25, k + 1], 1), material, smooth=True))


def cloth_material(name, color, through=0.0, weave=0.4, size=0.5):
    """Woven fabric. `through`: how much light comes through, for curtains."""
    m = surface(name, scanned("rough_linen"), size, color, plain_by=0.85, rough=(0.85, 0.1), relief=weave, shine=0.2)
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Sheen Weight"].default_value = 0.25
    if through:
        glowing, both = nodes.new("ShaderNodeBsdfTranslucent"), nodes.new("ShaderNodeMixShader")
        glowing.inputs["Color"].default_value = srgb(color)
        both.inputs[0].default_value = through
        links.new(shader.outputs[0], both.inputs[1])
        links.new(glowing.outputs[0], both.inputs[2])
        links.new(both.outputs[0], next(n for n in nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
    return m


def cushion(name, material, size, puff=0.05, seed=0, sag=0.0):
    """A sewn cushion: full in the middle, thin at the seams, with creases that run in from the corners."""
    lx, ly, lz = size
    rng, noise = np.random.default_rng(seed), Noise(seed)
    n = 46
    u, v = np.meshgrid(np.linspace(-1, 1, n), np.linspace(-1, 1, n), indexing="ij")
    full = ((1 - np.abs(u) ** 6) * (1 - np.abs(v) ** 6)).clip(0, 1) ** 0.42
    dome = (1 - u ** 2) * (1 - v ** 2)
    parts = []
    # Corners stay sharp while the sides pull in.
    x, y = u * lx / 2 * (1 - 0.035 * (1 - v ** 2) * np.abs(u) ** 3), v * ly / 2 * (1 - 0.035 * (1 - u ** 2) * np.abs(v) ** 3)
    for up in (1, -1):
        p = np.stack([u * lx, v * ly, np.full_like(u, up * 3.0)], -1)
        crease = np.abs(noise(p + seed, 7, 2)) * 0.012 * (np.abs(u * v) * 2.2 + 0.25) + noise(p, 2.2, 2) * 0.012
        z = up * (full * lz / 2 + dome * puff - crease * full) - (sag * dome if up > 0 else 0)
        verts = np.stack([x, y, z], -1).reshape(-1, 3)
        i, j = np.meshgrid(np.arange(n - 1), np.arange(n - 1), indexing="ij")
        a = (i * n + j).ravel()
        f = np.stack([a, a + n, a + n + 1, a + 1], 1)
        parts.append((verts, f if up > 0 else f[:, ::-1], np.zeros(len(f))))
    vs, fs, _ = join(parts)
    body = raw_mesh(name, vs, fs, material, smooth=True)
    # The piping around the seam.
    t = np.linspace(-1, 1, 24)
    ring = np.concatenate([np.stack([t, 0 * t - 1], 1), np.stack([0 * t + 1, t], 1), np.stack([-t, 0 * t + 1], 1), np.stack([0 * t - 1, -t], 1)])
    ring = np.stack([ring[:, 0] * lx / 2 * (1 - 0.035 * (1 - ring[:, 1] ** 2)), ring[:, 1] * ly / 2 * (1 - 0.035 * (1 - ring[:, 0] ** 2)), noise(np.stack([ring[:, 0], ring[:, 1], ring[:, 0] * 0], 1), 3) * 0.004], 1)
    seam = raw_mesh(f"{name} seam", *tubes([(ring + 1e-5 * rng.normal(0, 1, ring.shape), np.full(len(ring), 0.0035))], 6), material, smooth=True)
    return [body, seam]


def coated_glass():
    """Modern double glazing: reflects more than plain glass, and no pane is perfectly flat."""
    m = glass_material()
    nodes, links = m.node_tree.nodes, m.node_tree.links
    mix = next(n for n in nodes if n.type == "MIX_SHADER")
    next(n for n in nodes if n.type == "BSDF_TRANSPARENT").inputs["Color"].default_value = (0.985, 0.985, 0.98, 1)
    more = nodes.new("ShaderNodeMath")
    more.operation, more.use_clamp = "MULTIPLY_ADD", True
    links.new(mix.inputs[0].links[0].from_socket, more.inputs[0])
    more.inputs[1].default_value, more.inputs[2].default_value = 1.1, 0.055
    links.new(more.outputs[0], mix.inputs[0])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.12, 0.012
    links.new(spots(nodes, links, 0.6, 1), bump.inputs["Height"])
    links.new(bump.outputs[0], next(n for n in nodes if n.type == "BSDF_GLOSSY").inputs["Normal"])
    return m


def lit_curtain(name, color, strength):
    """A far window with a lamp on behind drawn curtains: folds, and a brighter spot near the lamp."""
    m = glow(name, color, strength)
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = srgb("#6b6257")
    folds = ranged(nodes, links, spots(nodes, links, 0.09, 2, (1, 1, 0.02)), 0.3, 0.7, 0.35, 1.0)
    lamp = ranged(nodes, links, spots(nodes, links, 1.1, 1), 0.35, 0.7, 0.25 * strength, 1.6 * strength)
    both = nodes.new("ShaderNodeMath")
    both.operation = "MULTIPLY"
    links.new(folds, both.inputs[0])
    links.new(lamp, both.inputs[1])
    links.new(both.outputs[0], shader.inputs["Emission Strength"])
    return m


def merged(name, groups, material):
    """Many overlapping boxes as one solid skin. Overlapping boxes have faces in the same place, which
    shade each other and show as stripes where two walls meet; here only the outside faces are left."""
    boxes = [(v[i][0], v[i + 1][0], v[i][1], v[i + 2][1], v[i][2], v[i + 4][2]) for g in groups for v in [g.verts] for i in range(0, len(v), 8)]
    boxes = np.round(np.array(boxes), 4)
    cuts = [np.unique(boxes[:, 2 * a:2 * a + 2]) for a in range(3)]
    full = np.zeros([len(c) + 1 for c in cuts], bool)  # one empty cell all around
    for box in boxes:
        full[tuple(slice(np.searchsorted(cuts[a], box[2 * a]) + 1, np.searchsorted(cuts[a], box[2 * a + 1]) + 1) for a in range(3))] = True
    index, verts, faces = {}, [], []

    def corner(at):
        if at not in index:
            index[at] = len(verts)
            verts.append(tuple(float(cuts[a][at[a]]) for a in range(3)))
        return index[at]

    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        for side in (-1, 1):
            for cell in np.argwhere(full & ~np.roll(full, -side, axis)):
                low = [int(c) - 1 for c in cell]
                loop = []
                for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1)):
                    at = list(low)
                    at[axis] += side > 0
                    at[u] += du
                    at[v] += dv
                    loop.append(corner(tuple(at)))
                faces.append(tuple(loop if side > 0 else loop[::-1]))
    return mesh_object(name, verts, faces, [material])
