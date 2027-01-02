"""Makes ray-traced pictures of a house, from outside and, with --room, of its rooms.

  python tools/render/outside.py --view front --time sunset --samples 96     (needs: pip install bpy)
  python tools/render/outside.py --house farmhouse --room "Living Room" --time day

Run tools/render/shell.js for the same house first: it hands over the house and furniture exactly
as the page shows them, and where the tour stands in each room. The outside cameras are `pictures`
in the house's data file: `at` and `to` are where a camera stands and looks, `open` the walls round
the plot it stands behind, `sun` the turn and height of the sun by day in degrees, `trees` and
`bushes` what hangs into the picture. The full trees and bushes come from .blender/assets, where room_fetch.py puts them;
without them the lighter trees in plants/ stand in. Everything else comes from this repository or
is made by this file. Plan metres throughout: x and y as in data/house.json, z up
from the floor indoors."""
import argparse
import json
import math
import random
import time as clock
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

from scenes import SCENES

ROOT = Path(__file__).resolve().parents[2]

ask = argparse.ArgumentParser()
ask.add_argument("--house", default="villa", help="a house in src/houses.js")
ask.add_argument("--view", help="one of `pictures` in the data file")
ask.add_argument("--room", help="a room the tour visits")
ask.add_argument("--time", choices=("morning", "day", "sunset", "night"), default="sunset", help="the scene says which there are: see scenes.py")
ask.add_argument("--samples", type=int, default=96)
ask.add_argument("--width", type=int, default=1920)
ask.add_argument("--out", type=Path, default=ROOT / "renders")
ASKED = ask.parse_args()

HOUSE = json.loads((ROOT / f"data/{'house' if ASKED.house == 'villa' else ASKED.house}.json").read_text(encoding="utf-8"))
SHELL = json.loads((ROOT / f".blender/shell-{ASKED.house}.json").read_text())
SITE = HOUSE["site"]
CEILING = HOUSE["defaults"]["ceiling"]
FLOOR = HOUSE["floors"][0]
PLAN = FLOOR["outside"]
LOT_WALLS = PLAN.get("lotWalls", {"height": 0, "rects": []})
BEDS = PLAN.get("beds", [])
GROUND = PLAN["ground"]

SCENE = SCENES[PLAN.get("scene", "rain")]
LANE = SCENE["road"] == "lane"
ROAD = (-6.4, -2.6) if LANE else (-8.6, -1.7)  # y from, to
ROAD_TOP = GROUND - 0.1
BALANCE = (1.06, 0.99, 0.925)  # the camera's white balance indoors: daylight on white walls looks cold
BRIGHT = 0.55  # the average of a room picture by day, 0 to 1
WARM = (1.0, 0.66, 0.36)
rng = random.Random(4)
nrng = np.random.default_rng(4)


def srgb(code):
    values = [int(code[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*[v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values], 1)


# Materials

class Nodes:
    """A material with short ways to add and join nodes."""

    def __init__(self, name):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.shader = next(n for n in self.tree.nodes if n.type == "BSDF_PRINCIPLED")
        self.output = next(n for n in self.tree.nodes if n.type == "OUTPUT_MATERIAL")

    def add(self, kind, inputs=None, **settings):
        node = self.tree.nodes.new(f"ShaderNode{kind}")
        for key, value in settings.items():
            setattr(node, key, value)
        for key, value in (inputs or {}).items():
            self.set(node.inputs[key], value)
        return node

    def set(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        elif isinstance(value, bpy.types.Node):
            self.tree.links.new(value.outputs[0], socket)
        else:
            socket.default_value = value

    def put(self, **inputs):
        for key, value in inputs.items():
            self.set(self.shader.inputs[key.replace("_", " ")], value)

    def place(self, scale=(1, 1, 1)):
        return self.add("Mapping", {"Vector": self.add("NewGeometry").outputs["Position"], "Scale": scale})

    def noise(self, size, detail=4, scale=(1, 1, 1), rough=0.55):
        return self.add("TexNoise", {"Vector": self.place(scale), "Scale": size, "Detail": detail, "Roughness": rough}).outputs[0]

    def range(self, value, a, b, c=0.0, d=1.0):
        return self.add("MapRange", {0: value, 1: a, 2: b, 3: c, 4: d}).outputs[0]

    def math(self, operation, a, b=0.0):
        return self.add("Math", {0: a, 1: b}, operation=operation).outputs[0]

    def mix(self, share, a, b, blend="MIX"):
        node = self.add("Mix", data_type="RGBA", blend_type=blend)
        for i, value in ((0, share), (6, a), (7, b)):
            self.set(node.inputs[i], value)
        return node.outputs[2]

    def bump(self, height, distance, normal=None):
        node = self.add("Bump", {"Height": height, "Distance": distance, "Strength": 1.0})
        if normal:
            self.set(node.inputs["Normal"], normal)
        return node.outputs[0]

    def picture(self, path, data=False, vector=None):
        image = bpy.data.images.load(str(ROOT / path), check_existing=True)
        if data:
            image.colorspace_settings.name = "Non-Color"
        node = self.add("TexImage", image=image)
        if vector:
            self.set(node.inputs["Vector"], vector)
        return node


def stucco(name, color):
    m = Nodes(name)
    broad = m.noise(5, 5, rough=0.6)
    m.put(Base_Color=m.mix(m.range(m.noise(1.1, 5), 0.3, 0.7, 0, 0.35), srgb(color), tuple(v * 0.86 for v in srgb(color)[:3]) + (1,)), Roughness=0.9)
    trowel = m.math("ABSOLUTE", m.math("SUBTRACT", broad, 0.5))
    grain = m.math("ADD", m.math("MULTIPLY", trowel, 1.5), m.math("MULTIPLY", m.noise(38, 6, rough=0.65), 0.9))
    m.put(Normal=m.bump(grain, 0.012))
    return m.material


def wet_stone(pool_from, pool_to):
    """The paving in front of the house, with a film of rain on it."""
    m = Nodes("Paving")
    uv = m.add("UVMap")
    at = m.add("Mapping", {"Vector": uv.outputs[0], "Scale": (1 / 2.4, 1 / 2.4, 1)})
    pool = m.range(m.noise(0.55, 5), pool_from, pool_to)
    color = m.picture("textures/paving/color.webp", vector=at.outputs[0]).outputs[0]
    normal = m.add("NormalMap", {"Color": m.picture("textures/paving/normal.webp", True, at.outputs[0]).outputs[0], "Strength": m.range(pool, 0, 1, 0.9, 0.12)})
    m.put(Base_Color=m.mix(pool, color, m.mix(1.0, color, (0.62, 0.58, 0.55, 1), "MULTIPLY")), Roughness=m.range(pool, 0, 1, 0.42, 0.05), Normal=normal)
    return m.material


def street():
    """Dark asphalt after rain: rough where it has dried, a mirror where water stands."""
    m = Nodes("Street")
    wide = m.noise(0.22, 4, scale=(0.55, 1, 1), rough=0.5)
    pool = m.range(wide, 0.47, 0.51)
    stones = m.noise(130, 3)
    color = m.mix(m.range(stones, 0.35, 0.65), (0.018, 0.018, 0.02, 1), (0.085, 0.082, 0.078, 1))
    m.put(Base_Color=m.mix(pool, color, (0.012, 0.012, 0.013, 1)), Roughness=m.range(pool, 0, 1, 0.38, 0.015), Specular_IOR_Level=m.range(pool, 0, 1, 0.5, 0.75))
    height = m.math("MULTIPLY", stones, m.range(pool, 0, 1, 1, 0))
    m.put(Normal=m.bump(m.math("ADD", height, m.math("MULTIPLY", m.noise(2.2, 2), 0.12)), 0.004))
    return m.material


def gravel():
    """Pale crushed stone, finer and lighter in the two wheel tracks."""
    m = Nodes("Gravel")
    stones = m.add("TexVoronoi", {"Vector": m.place(), "Scale": 42.0}, feature="F1")
    tone = m.add("SeparateColor", {0: stones.outputs["Color"]}).outputs[0]
    color = m.mix(m.range(tone, 0, 1), srgb("#8d7f6a"), srgb("#cdbfa6"))
    color = m.mix(m.range(m.noise(0.9, 5), 0.35, 0.7, 0, 0.6), color, srgb("#a8977b"))
    m.put(Base_Color=color, Roughness=0.95, Normal=m.bump(m.math("SUBTRACT", 1.0, stones.outputs["Distance"]), 0.012))
    return m.material


def paint_on_road():
    m = Nodes("Road paint")
    worn = m.range(m.noise(24, 6, rough=0.7), 0.4, 0.62)
    m.put(Base_Color=m.mix(worn, (0.62, 0.61, 0.58, 1), (0.36, 0.35, 0.34, 1)), Roughness=0.3)
    return m.material


def concrete(name, color, size=26):
    m = Nodes(name)
    stones = m.noise(size, 5, rough=0.7)
    m.put(Base_Color=m.mix(m.range(stones, 0.35, 0.65), tuple(v * 0.6 for v in srgb(color)[:3]) + (1,), srgb(color)), Roughness=0.45, Normal=m.bump(stones, 0.004))
    return m.material


def plain(name, color, rough=0.6, metal=0.0):
    m = Nodes(name)
    m.put(Base_Color=color if isinstance(color, tuple) else srgb(color), Roughness=rough, Metallic=metal)
    return m.material


def glow(name, color, strength):
    m = Nodes(name)
    m.put(Base_Color=(*color, 1), Emission_Color=(*color, 1), Emission_Strength=strength)
    return m.material


def window_glass():
    m = Nodes("Glass")
    clear, shine = m.add("BsdfTransparent", {"Color": (0.9, 0.93, 0.94, 1)}), m.add("BsdfGlossy", {"Roughness": 0.0})
    fresnel = m.add("Fresnel", {"IOR": 1.55})
    see = m.add("LightPath")
    share = m.math("MULTIPLY", m.math("MINIMUM", fresnel, 0.22), see.outputs["Is Camera Ray"])
    m.set(m.output.inputs[0], m.add("MixShader", {0: share, 1: clear, 2: shine}))
    return m.material


def sheer():
    """Thin white curtains in soft folds."""
    m = Nodes("Sheers")
    place = m.add("SeparateXYZ", {0: m.add("UVMap").outputs[0]})
    fold = m.add("TexNoise", {"Vector": m.add("CombineXYZ", {0: m.math("MULTIPLY", place.outputs[0], 11.0)}), "Scale": 1.0, "Detail": 2}, noise_dimensions="3D").outputs[0]
    color = m.mix(m.range(fold, 0.32, 0.68), (0.5, 0.5, 0.5, 1), (0.92, 0.91, 0.89, 1))
    bump = m.bump(fold, 0.05)
    front, through = m.add("BsdfDiffuse", {"Color": color, "Normal": bump}), m.add("BsdfTranslucent", {"Color": color, "Normal": bump})
    m.set(m.output.inputs[0], m.add("MixShader", {0: 0.55, 1: front, 2: through}))
    return m.material


def leaf(picture, tint, light=1.0, colors=True):
    m = Nodes(f"Leaves {picture}")
    image = m.picture(f"plants/{picture}.webp")
    color = m.mix(1.0, image.outputs[0], (*tint, 1), "MULTIPLY")
    vary = m.add("ObjectInfo").outputs["Random"]
    color = m.mix(m.range(vary, 0, 1, 0, 0.35), color, m.mix(1.0, color, (0.55, 0.62, 0.45, 1), "MULTIPLY"))
    # The cards in the plant files carry bent normals for the web page, which turn black here.
    flat = m.add("NewGeometry").outputs["True Normal"]
    front, through = m.add("BsdfPrincipled", {"Base Color": color, "Roughness": 0.5, "Normal": flat}), m.add("BsdfTranslucent", {"Color": color, "Normal": flat})
    body = m.add("MixShader", {0: 0.35 * light, 1: front, 2: through})
    cut = m.math("GREATER_THAN", image.outputs[1], 0.35)
    m.set(m.output.inputs[0], m.add("MixShader", {0: cut, 1: m.add("BsdfTransparent"), 2: body}))
    return m.material


# Shapes

def mesh_object(name, points, faces, material, uv=None, smooth=False, link=True):
    """points: n by 3. faces: n by 3 or n by 4 corner numbers. uv: one pair per point."""
    points, faces = np.asarray(points, np.float32), np.asarray(faces, np.int32)
    mesh = bpy.data.meshes.new(name)
    count, sides = faces.shape
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set("co", points.ravel())
    mesh.loops.add(count * sides)
    mesh.loops.foreach_set("vertex_index", faces.ravel())
    mesh.polygons.add(count)
    mesh.polygons.foreach_set("loop_start", np.arange(0, count * sides, sides, dtype=np.int32))
    if uv is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", np.asarray(uv, np.float32)[faces.ravel()].ravel())
    mesh.polygons.foreach_set("use_smooth", np.full(count, smooth))
    mesh.materials.append(material)
    mesh.update(calc_edges=True)
    mesh.validate()
    obj = bpy.data.objects.new(name, mesh)
    if link:
        bpy.context.scene.collection.objects.link(obj)
    return obj


BOX = np.array([(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])


def boxes(name, list_, material, bevel=0.0):
    points, faces = [], []
    for x0, x1, y0, y1, z0, z1 in list_:
        faces.append(BOX + len(points))
        points += [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    obj = mesh_object(name, points, np.concatenate(faces), material)
    if bevel:
        m = obj.modifiers.new("Bevel", "BEVEL")
        m.width, m.segments = bevel, 2
    return obj


def scatter(name, child, spots, sizes, tilt=0.0):
    """Many copies of `child` (made one metre tall), one on each small triangle of a hidden mesh."""
    n = len(spots)
    if not n:
        return
    spots, sizes = np.asarray(spots, float), np.asarray(sizes, float)
    turn = nrng.uniform(0, 2 * math.pi, n)
    # The copies take the size of their triangle: the square root of its area.
    reach = sizes * math.sqrt(4 / (3 * math.sqrt(3)))
    corners = []
    for k in range(3):
        a = turn + k * 2 * math.pi / 3
        lean = nrng.normal(0, tilt, n) * reach if tilt else 0
        corners.append(np.stack([spots[:, 0] + np.cos(a) * reach, spots[:, 1] + np.sin(a) * reach, spots[:, 2] + lean], -1))
    points = np.stack(corners, 1).reshape(-1, 3)
    parent = mesh_object(name, points, np.arange(3 * n).reshape(-1, 3), plain(f"{name} hidden", "#335522"))
    parent.instance_type = "FACES"
    parent.use_instance_faces_scale = True
    parent.show_instancer_for_render = False
    child.parent = parent
    return parent


def load_plant(file, materials, only=None):
    """The parts of a plant in one object, one metre tall, standing on the origin."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / f"plants/{file}.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    parts = [o for o in new if o.type == "MESH"]
    bpy.context.view_layer.update()
    points, top = [], 0
    for o in parts:
        o.data.transform(o.matrix_world)
        o.parent = None
        o.matrix_world = Matrix()
        top = max(top, max(v.co.z for v in o.data.vertices))
        name = o.name.split(".")[0]
        o.data.materials.clear()
        o.data.materials.append(materials[name])
    for o in parts:
        o.data.transform(Matrix.Scale(1 / top, 4))
    parts = [o for o in parts if not only or o.name.split(".")[0] == only]
    for o in new:
        if o not in parts:
            bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    return parts[0]


ASSETS = ROOT / ".blender/assets"


def load_full(file, *names):
    """A plant from Poly Haven in full detail, one metre tall and standing on the origin. The files
    are too big for the repository: see tools/render/ROOMS_CREDITS.md. Returns None without them."""
    path = ASSETS / file / f"{file}.blend"
    if not path.exists():
        return None
    with bpy.data.libraries.load(str(path)) as (there, here):
        here.objects = [n for n in there.objects if n in names]
    parts = here.objects
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.modifiers.clear()
        o.parent = None
        o.matrix_world = Matrix()
        bpy.context.scene.collection.objects.link(o)
        o.select_set(True)
        for m in o.data.materials:
            if "leaves" in m.name:
                brighten(m)
    obj = bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    points = np.empty(len(obj.data.vertices) * 3, np.float32)
    obj.data.vertices.foreach_get("co", points)
    points = points.reshape(-1, 3)
    foot = points[points[:, 2] < points[:, 2].min() + 0.03 * np.ptp(points[:, 2])].mean(0)
    points = (points - (foot[0], foot[1], max(0, points[:, 2].min()))) / points[:, 2].max()
    obj.data.vertices.foreach_set("co", points.ravel())
    obj.data.update()
    obj.hide_render = True
    return obj


def brighten(material, by=2.1):
    """The scanned leaves are darker than leaves look under an open sky, and let no light through."""
    if "brighter" in material:
        return
    material["brighter"] = True
    tree = material.node_tree
    pictures = {link.to_socket.name: link.from_socket for link in tree.links if link.from_node.type == "TEX_IMAGE"}
    color, alpha = (next((s for name, s in pictures.items() if name in names), None) for names in (("Diffuse", "Base Color"), ("Alpha",)))
    if not color or not alpha:
        return
    def add(kind, inputs):
        node = tree.nodes.new(f"ShaderNode{kind}")
        for key, value in inputs.items():
            if isinstance(value, bpy.types.NodeSocket):
                tree.links.new(value, node.inputs[key])
            else:
                node.inputs[key].default_value = value
        return node.outputs[0]
    fresh = add("HueSaturation", {"Hue": 0.475, "Value": by, "Color": color})
    body = add("MixShader", {0: 0.38, 1: add("BsdfPrincipled", {"Base Color": fresh, "Roughness": 0.5}), 2: add("BsdfTranslucent", {"Color": fresh})})
    end = add("MixShader", {0: alpha, 1: add("BsdfTransparent", {}), 2: body})
    tree.links.new(end, next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL").inputs[0])


def copy_of(obj):
    twin = obj.copy()
    bpy.context.scene.collection.objects.link(twin)
    return twin


def stand(obj, x, y, z, size, wide=None):
    obj.location = (x, y, z)
    obj.rotation_mode = "XYZ"  # plants come in with another one, which ignores the line below
    obj.rotation_euler = (0, 0, rng.uniform(0, 6.28))
    obj.scale = (wide or size, wide or size, size)
    return obj


def tuft(blades, height, spread, seed, color, slim=1.0):
    """A few bent blades of grass, one metre tall before scaling."""
    r = np.random.default_rng(seed)
    points, faces = [], []
    for _ in range(blades):
        x, y = r.normal(0, spread, 2)
        a, lean, tall, wide = r.uniform(0, 6.28), r.uniform(0.05, 0.55), height * r.uniform(0.55, 1.1), r.uniform(0.03, 0.06) * slim
        side = np.array([-math.sin(a), math.cos(a), 0]) * wide
        ahead = np.array([math.cos(a), math.sin(a), 0])
        n = len(points)
        for t, w in ((0, 1), (0.5, 0.8), (1, 0.06)):
            at = np.array([x, y, 0]) + ahead * lean * tall * t * t + np.array([0, 0, tall * t * (1 - 0.25 * lean * t)])
            points += [at - side * w, at + side * w]
        faces += [(n, n + 1, n + 3, n + 2), (n + 2, n + 3, n + 5, n + 4)]
    return mesh_object("Tuft", points, faces, color)


def flower(seed, color):
    """A few thin stems, each with a small flat flower, one metre tall before scaling."""
    r = np.random.default_rng(seed)
    points, faces, petals = [], [], []
    for _ in range(4):
        x, y = r.normal(0, 0.22, 2)
        tall, lean, n = r.uniform(0.65, 1.0), r.uniform(-0.15, 0.15, 2), len(points)
        top = np.array([x + lean[0], y + lean[1], tall])
        points += [np.array([x - 0.008, y, 0]), np.array([x + 0.008, y, 0]), top]
        faces.append((n, n + 1, n + 2))
        n = len(points)
        tip = np.array([r.uniform(-0.5, 0.5), r.uniform(-0.5, 0.5)])
        for i in range(40):
            a = i / 40 * 2 * math.pi
            reach = 0.03 + 0.034 * abs(math.sin(4 * a)) ** 0.5  # eight round petals
            dx, dy = math.cos(a) * reach, math.sin(a) * reach
            points.append(top + [dx, dy, dx * tip[0] + dy * tip[1]])
        points.append(top)
        petals += [(n + 40, n + i, n + (i + 1) % 40) for i in range(40)]
    body = mesh_object("Flower", points, faces + petals, plain("Stems", "#5d6b2e"))
    body.data.materials.append(plain(f"Petals {color}", color, 0.7))
    for polygon in body.data.polygons[len(faces):]:
        polygon.material_index = 1
    return body


def grass_material(name, low, high):
    m = Nodes(name)
    place = m.add("NewGeometry").outputs["Position"]
    big = m.range(m.noise(0.35, 4), 0.35, 0.65)
    vary = m.add("ObjectInfo").outputs["Random"]
    color = m.mix(m.math("MULTIPLY", m.math("ADD", big, vary), 0.5), srgb(low), srgb(high))
    del place
    front, through = m.add("BsdfPrincipled", {"Base Color": color, "Roughness": 0.45}), m.add("BsdfTranslucent", {"Color": color})
    m.set(m.output.inputs[0], m.add("MixShader", {0: 0.4, 1: front, 2: through}))
    return m.material


# The scene

class Outside:
    def __init__(self, view, time, indoors=False):
        self.view, self.indoors = view, indoors
        self.time = {**SCENE["times"][time], **(SCENE["indoors"][time] if indoors else {})}
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.scene = bpy.context.scene
        self.white = stucco("White stucco", "#efece5")
        self.made = set()  # the pieces that furnish.py built in full detail
        if indoors:
            import furnish
            self.made = furnish.furnish(view["pieces"], CEILING, [q for r in FLOOR["rooms"] if r["floor"] == "wood" for q in r["rects"] if q in view["space"]], view["unseen"], FLOOR["walls"], SCENE["style"], [furnish.id_of(i) for i in FLOOR["furniture"] if i["type"].startswith("wallArt")])
            self.window_lights()
        self.shell()
        self.lane() if LANE else self.street()
        self.walls()
        self.plants()
        self.lights()
        self.sky()
        if self.time.get("mist"):
            self.mist()
        self.camera()

    def shell(self):
        """The house and its furniture, as shell.js wrote them."""
        data = SHELL
        lamps, rooms = self.time["lamps"], self.time["rooms"]
        own = {
            "outside": self.white, "beige": stucco("Beige stucco", "#b5a68c"),
            "edge": plain("Edge", "#2f2d2b", 0.45, 0.4), "frame": plain("Window frames", "#201f1e", 0.35, 0.5), "coping": plain("Coping", "#46443f", 0.4, 0.6),
            "glass": window_glass(), "sheer": sheer(), "paving": wet_stone(0.95, 0.99) if LANE else wet_stone(0.42, 0.56),
            "step": concrete("Steps", "#6d655c"), "deck": concrete("Roof", "#aaa69c"),
        }
        if "look" in PLAN:  # a house with walls and colours of its own: as the page shows them
            for name in ("edge", "frame", *(["outside"] if data["materials"]["outside"]["map"] else [])):
                del own[name]
            if "outside" in own:
                own["outside"] = stucco("Stucco", "#%02x%02x%02x" % tuple(round(255 * (12.92 * c if c < 0.0031 else 1.055 * c ** (1 / 2.4) - 0.055)) for c in data["materials"]["outside"]["color"]))
        made = {}

        def material(name):
            if name in own:
                return own[name]
            if name in made:
                return made[name]
            d = data["materials"][name]
            m = Nodes(name)
            color = (*[min(1, c) for c in d["color"]], 1)
            if d["map"]:
                at = m.add("Mapping", {"Vector": m.add("UVMap").outputs[0], "Scale": (*d["repeat"], 1)})
                color = m.mix(1.0, m.picture(d["map"], vector=at.outputs[0]).outputs[0], (*d["color"], 1), "MULTIPLY")
                if d["normal"]:
                    m.put(Normal=m.add("NormalMap", {"Color": m.picture(d["normal"], True, at.outputs[0]).outputs[0], "Strength": 0.7}))
            if d["painted"]:
                paint = m.add("Attribute", attribute_name="Tint").outputs["Color"]
                color = m.mix(1.0, color, paint, "MULTIPLY")
            wet = name in ("terrace",)
            m.put(Base_Color=color, Roughness=0.22 if wet else d["rough"], Metallic=d["metal"])
            if d["glow"]:
                strip = d["color"][2] > 0.6
                m.put(Emission_Color=(*WARM, 1), Emission_Strength=(16 * lamps if strip else 5 * rooms))
            if d["clear"] < 0.5:
                m.put(Alpha=0.35, Roughness=0.02)
            made[name] = m.material
            return m.material

        for i, d in enumerate(data["meshes"]):
            if d.get("item") in self.made or self.indoors and d["material"] == "sheer":
                continue  # only seen from outside
            points = np.array(d["points"]).reshape(-1, 3)
            faces = np.array(d["index"]).reshape(-1, 3)
            uv = None if d["uv"] is None else np.array(d["uv"]).reshape(-1, 2)
            if uv is not None and not data["materials"][d["material"]]["flip"]:
                uv = uv * [1, -1] + [0, 1]
            if not d["smooth"] and len(points) % 4 == 0 and d["material"] not in ("glass", "sheer"):
                # Walls overlap at the corners, and two faces in the very same place shade each
                # other black. So every face moves out by its own fraction of a millimetre.
                corners = points[: len(points) // 4 * 4].reshape(-1, 4, 3)
                normal = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
                normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
                facing = np.zeros((len(corners), 1))
                first = faces[::2][: len(corners)]
                if len(first) == len(corners):
                    out = np.cross(points[first[:, 1]] - points[first[:, 0]], points[first[:, 2]] - points[first[:, 0]])
                    facing = np.sign((out * normal).sum(1, keepdims=True))
                points = (corners + (normal * facing * nrng.uniform(0.0001, 0.0012, (len(corners), 1)))[:, None]).reshape(-1, 3)
            obj = mesh_object(f"Shell {i}", points, faces, material(d["material"]), uv, d["smooth"])
            if self.indoors and d.get("item") in self.view["unseen"]:
                obj.visible_camera = False
            if d["tint"]:
                layer = obj.data.color_attributes.new("Tint", "FLOAT_COLOR", "POINT")
                layer.data.foreach_set("color", np.insert(np.array(d["tint"], np.float32).reshape(-1, 3), 3, 1, axis=1).ravel())
            if d["smooth"]:
                # Corners that share a place join up, so curved things shade smoothly.
                weld = obj.modifiers.new("Weld", "WELD")
                weld.merge_threshold = 0.0002
                obj.data.set_sharp_from_angle(angle=math.radians(40)) if hasattr(obj.data, "set_sharp_from_angle") else None

    def street(self):
        far = 90
        y0, y1 = ROAD
        boxes("Road", [(-far, far + 20, y0, y1, ROAD_TOP - 0.3, ROAD_TOP)], street())
        slabs, kerbs, joints = [], [], 0.012
        x = -24.0
        while x < 44:
            slabs.append((x, x + 1.2 - joints, y1 + 0.16, 0.0, GROUND - 0.2, GROUND + 0.005))
            kerbs.append((x, x + 1.2 - joints, y1, y1 + 0.15, GROUND - 0.3, GROUND + 0.01))
            slabs.append((x, x + 1.2 - joints, y0 - 6, y0 - 0.16, GROUND - 0.2, GROUND + 0.005))
            kerbs.append((x, x + 1.2 - joints, y0 - 0.15, y0, GROUND - 0.3, GROUND + 0.01))
            x += 1.2
        boxes("Pavement", slabs, concrete("Pavement", "#a3917f", 60), 0.006)
        boxes("Kerbs", kerbs, concrete("Kerb", "#a89c8d"), 0.012)
        crossing = PLAN.get("crossing", SITE["width"] / 2)
        paint = [(crossing - 2, crossing + 2, y, y + 0.45, ROAD_TOP - 0.01, ROAD_TOP + 0.003) for y in np.arange(y0 + 0.4, y1 - 0.5, 0.92)]
        middle = (y0 + y1) / 2
        paint += [(x, x + 2.4, middle - 0.05, middle + 0.05, ROAD_TOP - 0.01, ROAD_TOP + 0.003) for x in np.arange(-60, 80, 6) if not crossing - 5 < x < crossing + 3]
        boxes("Road paint", paint, paint_on_road())
        for name, low, high in (("Land", y1, 240), ("Land across the street", -240, y0 - 0.16)):
            mesh_object(name, [(-200, low, GROUND - 0.01), (220, low, GROUND - 0.01), (220, high, GROUND - 0.01), (-200, high, GROUND - 0.01)], [(0, 1, 2, 3)], concrete("Earth", "#3f4a20", 8))

    def lane(self):
        """A dry gravel lane with grass down its middle, and a white fence with an opening for the path."""
        mesh_object("Land", [(-200, -240, GROUND - 0.01), (220, -240, GROUND - 0.01), (220, 240, GROUND - 0.01), (-200, 240, GROUND - 0.01)], [(0, 1, 2, 3)], concrete("Earth", "#4b5526", 8))
        y0, y1 = ROAD
        boxes("Lane", [(-90, 110, y0, y1, GROUND - 0.2, GROUND + 0.004)], gravel())
        white, gate, at = plain("Fence", "#e9e6dd", 0.55), PLAN.get("crossing", SITE["width"] / 2), -0.9
        parts = []
        for start, end in ((-26, gate - 1.15), (gate + 1.15, 48)):
            parts += [(start, end, at + 0.012, at + 0.05, GROUND + z, GROUND + z + 0.08) for z in (0.24, 0.72)]
            parts += [(x, x + 0.075, at - 0.012, at + 0.012, GROUND + 0.05, GROUND + 0.95) for x in np.arange(start, end, 0.155)]
            count = max(1, round((end - start) / 2.4))
            parts += [(x - 0.055, x + 0.055, at - 0.03, at + 0.08, GROUND - 0.1, GROUND + 1.08) for x in np.linspace(start, end, count + 1)]
        boxes("Fence", parts, white, 0.006)

    def walls(self):
        height = LOT_WALLS["height"]
        stay = [r for i, r in enumerate(LOT_WALLS["rects"]) if i not in self.view.get("open", [])]
        self.lot = stay
        if not stay:
            return
        boxes("Walls", [(*r, GROUND - 0.2, GROUND + height) for r in stay], self.white)
        boxes("Wall caps", [(r[0] - 0.02, r[1] + 0.02, r[2] - 0.02, r[3] + 0.02, GROUND + height, GROUND + height + 0.035) for r in stay], plain("Cap", "#46443f", 0.4, 0.6))

    def green(self, x, y):
        """Whether grass grows at each of these points."""
        free = (y > ROAD[1]) | (y < ROAD[0]) | (np.abs(y - sum(ROAD) / 2) < 0.38) if LANE else y > 0.02
        for x0, x1, y0, y1 in [*[r for b in PLAN["blocks"] for r in b["rects"]], *[f[:4] for f in PLAN.get("floors", [])], *[s["r"] for s in PLAN.get("steps", [])], *PLAN.get("bare", []), *self.lot, *BEDS, *([PLAN["planter"]["r"]] if "planter" in PLAN else [])]:
            free &= ~((x > x0 - 0.02) & (x < x1 + 0.02) & (y > y0 - 0.02) & (y < y1 + 0.02))
        return free

    def plants(self):
        cx, cy, _ = self.view["at"]
        look = np.array(self.view["to"], float) - [cx, cy]
        look /= np.linalg.norm(look)
        lawn = grass_material("Lawn", *(("#5f7334", "#a3b266") if self.time["sun"] else ("#718a3e", "#bdcc7c")))
        # Grass: thick near the camera, thinner and coarser further away.
        for ring, (near, far, density, size) in enumerate(((0, 9, 420, 0.055), (9, 20, 170, 0.075), (20, 46, 45, 0.12))):
            n = int(density * (2 * far) ** 2)
            x, y = cx + nrng.uniform(-far, far, n), cy + nrng.uniform(-far, far, n)
            d = np.hypot(x - cx, y - cy)
            ahead = ((x - cx) * look[0] + (y - cy) * look[1]) > d * 0.62
            keep = (d >= near) & (d < far) & ahead & self.green(x, y)
            x, y = x[keep], y[keep]
            for k in range(3):
                pick = np.arange(len(x)) % 3 == k
                m = pick.sum()
                scatter(f"Lawn {ring}{k}", tuft(9, 1.0, 0.55, 10 * ring + k, lawn), np.stack([x[pick], y[pick], np.full(m, GROUND)], -1), nrng.uniform(0.7, 1.2, m) * size)

        if LANE and not self.indoors:
            self.meadow(cx, cy, look)

        shrub = leaf("shrub", (2.4, 3.1, 1.8))
        kinds = {
            "shrub": load_plant("shrub", {"plant": shrub}),
            "greyshrub": load_plant("greyshrub", {"plant": leaf("greyshrub", (2.0, 2.6, 1.8))}),
            "grass": load_plant("grass", {"plant": leaf("grass", (2.4, 3.0, 1.8))}),
        }
        for kind in kinds.values():
            kind.hide_render = True

        def plant(kind, x, y, z, tall, wide=None):
            o = copy_of(kinds[kind])
            o.hide_render = False
            return stand(o, x, y, z, tall, wide)

        if BEDS:
            boxes("Beds", [(x0, x1, y0, y1, GROUND - 0.1, GROUND + 0.02) for x0, x1, y0, y1 in BEDS], concrete("Soil", "#4a3a2b", 30))
        for x0, x1, y0, y1 in BEDS if not self.indoors else []:  # wide ones would reach through the wall
            for _ in range(int((x1 - x0) * (y1 - y0) * (9 if "look" in PLAN else 5))):
                kind = rng.choice(["shrub", "greyshrub", "grass"])
                plant(kind, rng.uniform(x0 + 0.2, x1 - 0.2), rng.uniform(y0 + 0.2, y1 - 0.2), GROUND, rng.uniform(0.35, 0.75))
        if "planter" in PLAN:
            x0, x1, y0, y1 = PLAN["planter"]["r"]
            for y in np.arange(y0 + 0.1, y1 - 0.05, 0.11):
                plant("shrub", (x0 + x1) / 2 + rng.uniform(-0.03, 0.08), y, PLAN["planter"]["top"], rng.uniform(0.3, 0.58), rng.uniform(0.4, 0.6))
        for x, y, size in PLAN.get("agaves", []):
            self.agave(x, y, size)
        for x, y, tall in PLAN.get("cypresses", []):
            self.cypress(x, y, tall)
        self.trees(plant)

    def meadow(self, cx, cy, look):
        """Long grass and wild flowers along the lane, the fence and the edge of the garden."""
        n = 60000
        x, y = cx + nrng.uniform(-30, 30, n), nrng.uniform(-16, SITE["depth"] + 16, n)
        d = np.hypot(x - cx, y - cy)
        x0, x1, y0, y1 = (f(v) for v, f in zip(zip(*[r for b in PLAN["blocks"] for r in b["rects"]]), (min, max, min, max)))
        tended = (x > x0 - 7) & (x < x1 + 7) & (y > -0.6) & (y < y1 + 7)
        ahead = ((x - cx) * look[0] + (y - cy) * look[1]) > d * 0.6
        keep = (d > 1.6) & ahead & ~tended & self.green(x, y) & (np.abs(y - sum(ROAD) / 2) > 0.6)
        # In drifts rather than evenly.
        keep &= nrng.uniform(0, 1, n) < 0.45 + 0.55 * np.sin(x * 0.9 + 2 * np.sin(y * 0.7)) * np.sin(y * 1.1 + 1.3)
        x, y = x[keep], y[keep]
        tall = grass_material("Long grass", "#6f7f35", "#b9b06c")
        kinds = [(tuft(26, 1.0, 0.2, 71, tall, 0.3), 0.62, (0.3, 0.55))]
        for i, color in enumerate(("#f4f1e6", "#e8b93a", "#7c86c4")):
            kinds.append((flower(81 + i, color), (0.16, 0.13, 0.09)[i], (0.28, 0.5)))
        pick = nrng.choice(len(kinds), len(x), p=[share for _, share, _ in kinds])
        for i, (child, _, size) in enumerate(kinds):
            m = pick == i
            scatter(f"Meadow {i}", child, np.stack([x[m], y[m], np.full(m.sum(), GROUND)], -1), nrng.uniform(*size, m.sum()))

    def trees(self, plant):
        """Leafy trees that reach into the picture, bushes at its edge, and a belt of trees around."""
        cx, cy, _ = self.view["at"]
        bark = plain("Bark", "#5b4c3d", 0.9)
        leafy = load_full("tree_small_02", "tree_small_02_LOD0")
        full = leafy is not None
        if not full:
            leafy = load_plant("tree", {"leaves": leaf("tree-leaves", (3.4, 3.9, 2.6)), "wood": bark})
        def put(tree, x, y, tall, turn=None, wide=1.0):
            o = stand(copy_of(tree), x, y, GROUND, tall, tall * wide)
            o.hide_render = False
            if turn is not None:
                o.rotation_euler = (0, 0, math.radians(turn))
        for x, y, tall, turn in self.view.get("trees", []):
            put(leafy, x, y, tall, turn, 1.25)
        bushes = [load_full("searsia_lucida", f"searsia_lucida_{k}_LOD0") for k in "abd"] if full else []
        for i, (x, y, tall) in enumerate(self.view.get("bushes", [])):
            put(bushes[i % 3], x, y, tall) if full else plant("shrub", x, y, GROUND, tall, tall * 1.15)

        if full:
            belt = [load_full("tree_small_02", "tree_small_02_LOD1"), load_full("island_tree_03", "island_tree_03_LOD1"), load_full("jacaranda_tree", "jacaranda_tree_LOD1")]
            bare = load_full("jacaranda_tree", "jacaranda_tree_geometry_nodes", "jacaranda_tree_trunk_LOD1")
        else:
            belt = [load_plant("tree-light", {"leaves": leaf("tree-leaves", (3.0, 3.5, 2.5)), "wood": bark})]
            bare = load_plant("tree", {"leaves": bark, "wood": bark}, only="wood")
        for tree in (leafy, bare, *belt, *bushes):
            tree.hide_render = True
        middle = np.array([SITE["width"] / 2, SITE["depth"] / 2])
        for _ in range(330):
            a, far = rng.uniform(0, 6.283), rng.uniform(25, 66)
            x, y = middle + far * np.array([math.cos(a), math.sin(a)])
            if ROAD[0] - 9 < y < ROAD[1] + 7 or math.hypot(x - cx, y - cy) < 17:
                continue
            if "low" in self.time and math.cos(a - math.radians(self.view["sun"][0])) > 0.86:
                continue  # a low sun has to reach the house
            # One in four has lost its leaves, as in the architect's pictures.
            if rng.random() < 0.26:
                put(bare, x, y, rng.uniform(7, 10.5))
            else:
                put(rng.choice(belt), x, y, rng.uniform(4.2, 8.0), wide=rng.uniform(1.0, 1.3))
        for i in range(150):  # low bushes further off, so no bare horizon shows between the trunks
            a, far = i / 150 * 6.283, rng.uniform(44, 58)
            x, y = middle + far * np.array([math.cos(a), math.sin(a)])
            if not ROAD[0] - 2 < y < ROAD[1] + 2:
                put(belt[len(belt) // 2], x, y, rng.uniform(2.6, 3.6), wide=1.5)

    def agave(self, x, y, size):
        points, faces = [], []
        for i in range(34):
            a, rise = i * 2.4, 0.25 + 1.15 * (i / 34) ** 0.8
            long, side = size * (0.75 + 0.25 * rng.random()), np.array([-math.sin(a), math.cos(a), 0])
            ahead = np.array([math.cos(a) * math.cos(rise), math.sin(a) * math.cos(rise), math.sin(rise)])
            n = len(points)
            for t, w in ((0, 0.7), (0.35, 1), (0.7, 0.65), (1, 0.02)):
                at = np.array([x, y, GROUND + 0.03]) + ahead * long * t - np.array([0, 0, 0.18 * long * t * t])
                fold = np.array([0, 0, 0.35 * w * size * 0.05])
                points += [at - side * w * size * 0.05 + fold, at, at + side * w * size * 0.05 + fold]
            for k in range(3):
                b = n + 3 * k
                faces += [(b, b + 1, b + 4, b + 3), (b + 1, b + 2, b + 5, b + 4)]
        self.agave_green = getattr(self, "agave_green", None) or plain("Agave", "#6d8250", 0.45)
        mesh_object("Agave", points, faces, self.agave_green, smooth=True)

    def cypress(self, x, y, tall):
        """Forty thousand small sprays on the shape of a flame."""
        n = 26000
        up = nrng.uniform(0, 1, n) ** 1.15
        turn = nrng.uniform(0, 2 * math.pi, n)
        lobes = 1 + 0.16 * np.sin(turn * 5 + up * 13) + 0.1 * np.sin(turn * 9 - up * 31)
        wide = tall * 0.088 * np.minimum(1, up * 7 + 0.35) * (1 - up) ** 0.55 * lobes * nrng.uniform(0.72, 1.06, n)
        at = np.stack([x + np.cos(turn) * wide, y + np.sin(turn) * wide, GROUND + 0.06 + up * tall], -1)
        out = np.stack([np.cos(turn) * 0.45, np.sin(turn) * 0.45, np.ones(n)], -1) + nrng.normal(0, 0.28, (n, 3))
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        side = np.cross(out, nrng.normal(0, 1, (n, 3)))
        side /= np.linalg.norm(side, axis=1, keepdims=True)
        long, thick = nrng.uniform(0.05, 0.11, (n, 1)), nrng.uniform(0.007, 0.014, (n, 1))
        points = np.stack([at - side * thick, at + side * thick, at + out * long], 1).reshape(-1, 3)
        self.cypress_green = getattr(self, "cypress_green", None) or grass_material("Cypress", "#3c5226", "#6c8440")
        mesh_object("Cypress", points, np.arange(3 * n).reshape(-1, 3), self.cypress_green)
        core = [(x + math.cos(a) * tall * 0.045 * w, y + math.sin(a) * tall * 0.045 * w, GROUND + h * tall) for h, w in ((0, 0.6), (0.15, 1), (0.6, 0.75), (0.93, 0.05)) for a in np.linspace(0, 6.28, 9)[:-1]]
        mesh_object("Cypress core", core, [(8 * r + i, 8 * r + (i + 1) % 8, 8 * r + 8 + (i + 1) % 8, 8 * r + 8 + i) for r in range(3) for i in range(8)], plain("Cypress core", "#141d0d", 1))

    def lamp(self, kind, at, energy, towards=None, **settings):
        data = bpy.data.lights.new(kind, kind)
        data.energy, data.color = energy, WARM
        for key, value in settings.items():
            setattr(data, key, value)
        obj = bpy.data.objects.new(kind, data)
        obj.location = at
        if towards:
            obj.rotation_euler = Vector(towards).to_track_quat("-Z", "Y").to_euler()
        self.scene.collection.objects.link(obj)
        return obj

    def lights(self):
        lamps, rooms = self.time["lamps"], self.time["rooms"]
        if lamps:
            for x, y, fx, fy in PLAN.get("lamps", []):
                for way in (-1, 1):
                    self.lamp("SPOT", (x + fx * 0.085, y + fy * 0.085, 1.685 + way * 0.1), 34 * lamps, (-fx * 0.1, -fy * 0.1, way), spot_size=math.radians(62), spot_blend=0.85, shadow_soft_size=0.02)
            # Small lights in the canopies over the doors.
            for x, y, low in [(*spot, c["low"]) for c in PLAN.get("canopies", []) for spot in c.get("spots", [])]:
                self.lamp("SPOT", (x, y, low - 0.02), 55 * lamps, (0, 0.12, -1), spot_size=math.radians(110), spot_blend=0.8, shadow_soft_size=0.05)
            height = LOT_WALLS["height"]
            for x, y, z0, z1 in PLAN.get("lines", []) if 0 not in self.view.get("open", []) else []:
                boxes("Line of light", [(x + 0.002, x + 0.022, y - 0.02, y + 0.02, z0, min(z1, GROUND + height - 0.1))], glow("Line", WARM, 45 * lamps))
        if rooms:
            for room in FLOOR["rooms"]:
                for x0, x1, y0, y1 in room["rects"]:
                    area = (x1 - x0) * (y1 - y0)
                    if area > 2 and room.get("label") != "ENTRANCE":
                        self.lamp("POINT", ((x0 + x1) / 2, (y0 + y1) / 2, CEILING - 0.45), rooms * min(260, 40 + 11 * area), shadow_soft_size=0.25).data.color = (1.0, 0.93, 0.84) if self.indoors and self.time["sun"] else WARM
        for item in self.view["pieces"] if self.time.get("reading") else []:
            high = {"tableLamp": 0.5 + 0.32, "floorLamp": 1.35}.get(item["type"])
            if high:
                self.lamp("POINT", (item["x"], item["y"], high), 26 * self.time["reading"], shadow_soft_size=0.035).data.color = (1.0, 0.72, 0.44)
        if self.time["sun"]:
            turn, high = (math.radians(v) for v in (self.view["sun"][0], self.time.get("low", self.view["sun"][1])))
            way = (-math.cos(turn) * math.cos(high), -math.sin(turn) * math.cos(high), -math.sin(high))
            sun = self.lamp("SUN", (0, 0, 30), self.time["sun"], way, angle=math.radians(0.9))
            sun.data.color = self.time.get("sun_color", (1.0, 0.91, 0.79))

    def window_lights(self):
        """A soft sheet of sky outside each window of the room, as a real bright sky gives."""
        if not self.time["sun"]:
            return
        for wall in FLOOR["walls"]:
            x0, x1, y0, y1 = wall["r"]
            along = x1 - x0 > y1 - y0
            for hole in wall.get("open", []):
                if hole["type"] != "window":
                    continue
                mid = (hole["from"] + hole["to"]) / 2
                for face, way in ((y0, 1), (y1, -1)) if along else ((x0, 1), (x1, -1)):
                    inner = (y1 if way > 0 else y0) if along else (x1 if way > 0 else x0)
                    if not within(self.view["space"], *((mid, inner + way * 0.1) if along else (inner + way * 0.1, mid))):
                        continue
                    low, high = hole.get("sill", HOUSE["defaults"]["smallSill" if hole.get("small") else "windowSill"]), hole.get("head", HOUSE["defaults"]["windowHead"])
                    wide = hole["to"] - hole["from"]
                    at = (mid, face - way * 0.3) if along else (face - way * 0.3, mid)
                    light = self.lamp("AREA", (*at, (low + high) / 2), 70 * self.time.get("windows", 1) * wide * (high - low), (0, way, -0.22) if along else (way, 0, -0.22), shape="RECTANGLE", size=wide + 0.2, size_y=high - low + 0.2)
                    light.data.color = (0.97, 0.985, 1.0)
                    light.visible_camera = light.visible_glossy = False

    def sky(self):
        world = bpy.data.worlds.new("Sky")
        self.scene.world = world
        world.use_nodes = True
        nodes, links = world.node_tree.nodes, world.node_tree.links
        back = nodes["Background"]
        place = nodes.new("ShaderNodeTexCoord")
        split = nodes.new("ShaderNodeSeparateXYZ")
        ramp = nodes.new("ShaderNodeValToRGB")
        links.new(place.outputs["Generated"], split.inputs[0])
        links.new(split.outputs[2], ramp.inputs[0])
        low, middle, high = self.time["sky"]
        ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = srgb(low), srgb(high)
        ramp.color_ramp.elements[1].position = 0.75
        ramp.color_ramp.elements.new(0.24).color = srgb(middle)
        # Long thin clouds, drawn out along the horizon.
        flat = nodes.new("ShaderNodeMapping")
        flat.inputs["Scale"].default_value = (1.2, 2.0, 5.5)
        links.new(place.outputs["Generated"], flat.inputs[0])
        cloud = nodes.new("ShaderNodeTexNoise")
        cloud.inputs["Scale"].default_value, cloud.inputs["Detail"].default_value = 1.5, 7
        cloud.inputs["Distortion"].default_value = 0.6
        links.new(flat.outputs[0], cloud.inputs["Vector"])
        thin = nodes.new("ShaderNodeMapRange")
        for i, v in ((1, 0.45), (2, 0.8), (3, 0), (4, self.time["cloud"])):
            thin.inputs[i].default_value = v
        links.new(cloud.outputs[0], thin.inputs[0])
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        links.new(thin.outputs[0], mix.inputs[0])
        links.new(ramp.outputs[0], mix.inputs[6])
        mix.inputs[7].default_value = srgb(low)
        links.new(self.sky_extras(nodes, links, place.outputs["Generated"], mix.outputs[2]), back.inputs[0])
        back.inputs[1].default_value = self.time["light"] * 1.0

    def sky_extras(self, nodes, links, way, color):
        """White heaps of cloud, a glow round the low sun, and stars, where the scene asks for them."""
        def node(kind, *inputs, **settings):
            n = nodes.new(f"ShaderNode{kind}")
            for key, value in settings.items():
                setattr(n, key, value)
            for i, v in enumerate(inputs):
                if isinstance(v, bpy.types.NodeSocket):
                    links.new(v, n.inputs[i])
                elif v is not None:
                    n.inputs[i].default_value = v
            return n

        def over(share, below, above, blend="MIX"):
            n = node("Mix", data_type="RGBA", blend_type=blend)
            for i, v in ((0, share), (6, below), (7, above)):
                if isinstance(v, bpy.types.NodeSocket):
                    links.new(v, n.inputs[i])
                else:
                    n.inputs[i].default_value = v
            return n.outputs[2]

        math_ = lambda what, a, b=0.0: node("Math", a, b, operation=what).outputs[0]
        if self.time.get("heaps"):
            # As on a flat ceiling high above: heaps grow smaller and closer towards the horizon.
            split = node("SeparateXYZ", way)
            up = math_("ADD", math_("MAXIMUM", split.outputs[2], 0.0), 0.16)
            flat = node("CombineXYZ", math_("DIVIDE", split.outputs[0], up), math_("DIVIDE", split.outputs[1], up), math_("MULTIPLY", split.outputs[2], 1.5)).outputs[0]
            heap = lambda at: node("TexNoise", at, None, 0.62, 9.0, 0.56).outputs[0]
            here = heap(flat)
            lit = heap(node("VectorMath", flat, (0.12, 0.16, -0.1), operation="ADD").outputs[0])
            share = node("MapRange", here, 0.53, 0.64, 0.0, 0.96 * self.time["heaps"]).outputs[0]
            shade = node("MapRange", math_("SUBTRACT", here, lit), -0.05, 0.07, 0.0, 1.0).outputs[0]
            color = over(share, color, over(shade, (0.52, 0.58, 0.67, 1), (1.0, 0.99, 0.97, 1)))
        if self.time.get("glow"):
            turn, high = math.radians(self.view["sun"][0]), math.radians(self.time.get("low", 20))
            near = node("VectorMath", way, (math.cos(turn) * math.cos(high), math.sin(turn) * math.cos(high), math.sin(high)), operation="DOT_PRODUCT").outputs["Value"]
            color = over(math_("MULTIPLY", math_("POWER", math_("MAXIMUM", near, 0.0), 5.0), 0.75), color, srgb(self.time["glow"]))
        if self.time.get("stars"):
            spots = node("TexVoronoi", way, None, 130.0, feature="F1")
            size = node("SeparateColor", spots.outputs["Color"])
            star = math_("MULTIPLY", math_("GREATER_THAN", math_("MULTIPLY", size.outputs[0], 0.085), spots.outputs["Distance"]), math_("POWER", size.outputs[1], 4.0))
            color = over(star, color, (3.0, 3.1, 3.4, 1))
        return color

    def mist(self):
        """Thin mist that lies over the land, so that what is further away fades into the light."""
        m = bpy.data.materials.new("Mist")
        m.use_nodes = True
        nodes, links = m.node_tree.nodes, m.node_tree.links
        nodes.clear()
        air, out = nodes.new("ShaderNodeVolumeScatter"), nodes.new("ShaderNodeOutputMaterial")
        air.inputs["Color"].default_value = (1, 0.97, 0.93, 1)
        air.inputs["Density"].default_value, air.inputs["Anisotropy"].default_value = self.time["mist"], 0.45
        links.new(air.outputs[0], out.inputs["Volume"])
        boxes("Mist", [(-75, 95, -75, 100, GROUND - 0.5, 9)], m)

    def camera(self):
        x, y, z = self.view["at"]
        tx, ty = self.view["to"]
        data = bpy.data.cameras.new("Camera")
        data.clip_start = self.view.get("clip", 0.02)
        data.lens, data.shift_y = self.view["lens"], self.view["shift"]
        obj = bpy.data.objects.new("Camera", data)
        obj.location = (x, y, z)
        obj.rotation_euler = (math.pi / 2, 0, math.atan2(ty - y, tx - x) - math.pi / 2)  # level, so uprights stay upright
        self.scene.collection.objects.link(obj)
        self.scene.camera = obj

    def render(self, out, width, samples):
        s = self.scene
        s.render.engine = "CYCLES"
        c = s.cycles
        c.samples, c.use_adaptive_sampling, c.adaptive_threshold = samples, True, 0.02
        c.use_denoising, c.denoiser = True, "OPENIMAGEDENOISE"
        c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 7, 4, 3, 90  # crowns are deep: fewer turns them black
        c.sample_clamp_indirect = 4
        c.caustics_reflective = c.caustics_refractive = False
        s.render.resolution_x, s.render.resolution_y = width, width * 9 // 16
        s.view_settings.view_transform = "AgX"
        s.view_settings.look = "AgX - Medium High Contrast"
        s.view_settings.exposure = self.time["exposure"]
        s.render.image_settings.file_format = "JPEG"
        s.render.image_settings.quality = 88
        if not self.indoors:
            s.render.filepath = str(out)
            bpy.ops.render.render(write_still=True)
            return
        from rooms import darkroom
        c.adaptive_threshold, c.max_bounces, c.diffuse_bounces, c.transmission_bounces = 0.008, 14, 8, 8
        raw = ROOT / ".blender" / f"raw-{out.stem}.png"
        s.render.image_settings.file_format, s.render.image_settings.color_depth = "PNG", "16"
        s.render.filepath = str(raw)
        # A small trial first, to set the exposure as a camera does: every room as bright as the villa's.
        for _ in range(2 if self.time["sun"] or "bright" in self.time else 0):
            s.render.resolution_x, s.render.resolution_y, c.samples = 320, 180, 16
            bpy.ops.render.render(write_still=True)
            picture = bpy.data.images.load(str(raw), check_existing=False)
            shown = np.array(picture.pixels[:]).reshape(-1, 4)[:, :3] @ [0.3, 0.59, 0.11]
            bpy.data.images.remove(picture)
            s.view_settings.exposure += max(-1.5, min(1.5, (self.time.get("bright", BRIGHT) - shown.mean()) * 5))
        s.render.resolution_x, s.render.resolution_y, c.samples = width, width * 9 // 16, samples
        bpy.ops.render.render(write_still=True)
        darkroom(raw, out, argparse.Namespace(balance=self.time.get("balance", BALANCE)))


def within(rects, x, y, by=0.0):
    return any(x0 - by < x < x1 + by and y0 - by < y < y1 + by for x0, x1, y0, y1 in rects)


def room_view(name):
    """A level camera that looks straight at the main piece of a room: its bed, sofa or
    kitchen counter, or along a room without one to the window at its end. It may stand in the next room: what is nearer than `clip` is not
    drawn, which takes away the wall in between but leaves its light and shadow."""
    stop = next((r for r in SHELL["rooms"] if r["name"] == name), None)
    if not stop:
        raise SystemExit(f"The tour does not visit {name!r}. It visits: {', '.join(r['name'] for r in SHELL['rooms'])}")
    called = lambda r: r.get("name") or r.get("label")
    room = next(r for r in FLOOR["rooms"] if called(r) == name)
    space = [q for r in FLOOR["rooms"] if r is room or ("open" in room and r.get("open") == room["open"]) for q in r["rects"]]
    main = max(room["rects"], key=lambda r: (r[1] - r[0]) * (r[3] - r[2]))
    middle = ((main[0] + main[1]) / 2, (main[2] + main[3]) / 2)
    pieces = [i for i in FLOOR["furniture"] if within(space, i["x"], i["y"])]
    piece = next((i for kind in ("bed", "singleBed", "sofa", "counter") for i in pieces if i["type"] == kind and within(room["rects"], i["x"], i["y"], 0.3)), None)
    if piece:
        turn = math.radians(piece["rot"])
        out = (round(math.sin(turn)), -round(math.cos(turn)))  # the way the piece faces
        far = {"sofa": 4.5, "counter": 4.1}.get(piece["type"], 4.2)
    else:
        # Towards the end with the widest window, along the longest side.
        ends = [(1, 0), (-1, 0)] if main[1] - main[0] > main[3] - main[2] else [(0, 1), (0, -1)]
        glass = lambda way: max([o["to"] - o["from"] for w in FLOOR["walls"] for o in w.get("open", []) if o["type"] == "window"
                                 and abs((w["r"][0] + w["r"][1]) / 2 - middle[0] if way[0] else (o["from"] + o["to"]) / 2 - middle[0]) < (9 if way[0] else 1.3)
                                 and abs((w["r"][2] + w["r"][3]) / 2 - (main[3] + 0.1 if way[1] > 0 else main[2] - 0.1) if way[1] else (o["from"] + o["to"]) / 2 - middle[1]) < (0.2 if way[1] else 1.3)] or [0])
        seen = max(ends, key=glass)
        out = (-seen[0], -seen[1])
    axis = 0 if out[0] else 1
    side = 1 - axis
    # Along the picture's width: on the piece if it stands near the middle of the room.
    low, high = main[2 * side], main[2 * side + 1]
    line = (low + high) / 2
    if piece and (piece["type"] == "counter" or abs((piece["x"], piece["y"])[side] - line) < 0.5):
        line = (piece["x"], piece["y"])[side]
    edge = max(out[axis] * q[2 * axis + (out[axis] > 0)] for q in ([main] if piece else space) if q[2 * side] < line < q[2 * side + 1])  # the wall behind the camera
    start = out[axis] * (piece["x"], piece["y"])[axis] + far if piece else edge + 0.9
    clip = max(0.05, start - edge + (0.5 if piece and piece["type"] == "sofa" else 0.12))
    at = [0, 0]
    at[axis], at[side] = out[axis] * start, line
    # What stands at the cut would be shown sliced open.
    unseen = {f"{i['type']}@{i['x']:g},{i['y']:g}" for i in FLOOR["furniture"] if start - out[axis] * (i["x"], i["y"])[axis] < clip + 0.75 and not i["type"].startswith("rug")}
    # Narrow enough that the side walls begin before the cut does.
    lens = max(24.0, 18.8 * clip / max(0.5, min(line - low, high - line)))
    if piece and piece["type"] == "counter":
        lens = max(lens, 36 * far / (piece.get("w", 3) + 2.2))
    return {"at": (*at, 1.2), "to": (at[0] - out[0], at[1] - out[1]), "lens": lens, "shift": -0.01, "sun": (stop["sun"], 34), "clip": clip, "space": space, "pieces": pieces, "unseen": unseen}


if __name__ == "__main__":
    started = clock.time()
    pictures = PLAN["pictures"]
    if ASKED.room:
        view, name = room_view(ASKED.room), ASKED.room.lower().replace(" ", "-")
    else:
        name = ASKED.view or "front"
        if name not in pictures:
            raise SystemExit(f"{name!r} is not one of the views: {', '.join(pictures)}")
        view = pictures[name]
    picture = Outside(view, ASKED.time, indoors=bool(ASKED.room))
    print(f"built in {clock.time() - started:.0f} s", flush=True)
    picture.render(ASKED.out / f"{name}-{ASKED.time}.jpg", ASKED.width, ASKED.samples)
    print(f"{name} {ASKED.time}: {clock.time() - started:.0f} s", flush=True)
