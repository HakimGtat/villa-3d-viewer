"""Makes the soft goods for the interior pictures by simulating real cloth, once:
cushions blown up from flat sewn covers, bedding dropped on a bed, curtains left to hang.

  .blender/blender-5.3.1-windows-x64/blender.exe -b --factory-startup \
      --python tools/render/room_soft.py -- [names]     (no names: all of them)

Each is saved as .blender/rooms/soft/<name>.blend and used by rooms.py."""
import math
import random
import sys
from pathlib import Path

import bpy  # first: outside Blender itself, it is what makes the other modules known
import bmesh
from mathutils import Vector, noise

sys.path.insert(0, str(Path(__file__).resolve().parent))
from room_kit import CEILING, WORK, link  # noqa: E402

HOME = WORK / "soft"


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, 200
    scene.render.fps = 24


def sheet(nx, ny, place, uv):
    """A grid of cloth: place(u, v) gives the point, u and v run 0..1."""
    b = bmesh.new()
    layer = b.loops.layers.uv.verify()
    grid = [[b.verts.new(place(i / nx, j / ny)) for j in range(ny + 1)] for i in range(nx + 1)]
    spot = {}
    for i in range(nx + 1):
        for j in range(ny + 1):
            spot[grid[i][j]] = uv(i / nx, j / ny)
    for i in range(nx):
        for j in range(ny):
            f = b.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
            for loop in f.loops:
                loop[layer].uv = spot[loop.vert]
    return b, grid


def finish(b, name):
    mesh = bpy.data.meshes.new(name)
    b.to_mesh(mesh)
    b.free()
    mesh.shade_smooth()
    return link(bpy.data.objects.new(name, mesh))


def simulate(obj, frames, pressure=None, gravity=1.0, mass=0.3, stretch=20, shear=10, bend=0.4, air=1.0, shrink=0.0,
             seam=None, seam_shrink=0.0, pin=None, self_hit=False, gap=0.006, quality=8, damping=5):
    cloth = obj.modifiers.new("Cloth", "CLOTH")
    s = cloth.settings
    s.quality, s.mass, s.air_damping = quality, mass, air
    s.tension_stiffness = s.compression_stiffness = stretch
    s.shear_stiffness, s.bending_stiffness = shear, bend
    s.tension_damping = s.compression_damping = damping
    s.effector_weights.gravity = gravity
    if pressure is not None:
        s.use_pressure, s.uniform_pressure_force = True, pressure
    s.shrink_min = shrink
    if seam:
        g = obj.vertex_groups.new(name="seam")
        g.add(seam, 1.0, "REPLACE")
        s.vertex_group_shrink, s.shrink_max = "seam", seam_shrink
    if pin:
        g = obj.vertex_groups.new(name="pin")
        g.add(pin, 1.0, "REPLACE")
        s.vertex_group_mass = "pin"
    c = cloth.collision_settings
    c.use_self_collision, c.distance_min, c.self_distance_min = self_hit, gap, gap
    c.collision_quality = 4
    cloth.point_cache.frame_start, cloth.point_cache.frame_end = 1, frames
    scene = bpy.context.scene
    for f in range(1, frames + 1):
        scene.frame_set(f)
    shape = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    obj.modifiers.remove(cloth)
    obj.data = shape
    shape.shade_smooth()
    return obj


def solid(name, x0, x1, y0, y1, z0, z1, round_=0.03, friction=30):
    """Something hard for the cloth to land on."""
    b = bmesh.new()
    bmesh.ops.create_cube(b, size=1)
    for v in b.verts:
        v.co = Vector(((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.y * (y1 - y0), (z0 + z1) / 2 + v.co.z * (z1 - z0)))
    if round_:
        bmesh.ops.bevel(b, geom=b.edges[:], offset=round_, segments=4, profile=0.5, affect="EDGES")
    obj = finish(b, name)
    obj.modifiers.new("Hit", "COLLISION")
    obj.collision.thickness_outer = 0.004
    obj.collision.cloth_friction = friction
    return obj


def keep(name, *objects):
    HOME.mkdir(parents=True, exist_ok=True)
    for i, o in enumerate(objects):
        o.name = o.data.name = name if i == 0 else f"{name}.{i}"
    bpy.data.libraries.write(str(HOME / f"{name}.blend"), set(objects), fake_user=True)
    size = [round(v, 2) for v in objects[0].dimensions]
    print(f"SOFT {name} {size} {len(objects[0].data.polygons)} faces", flush=True)


# Cushions

def pillow(name, wide, high, fill, seed, bend=0.25, chop=0.0, n=70, ears=0.012, frames=45):
    """Two pieces of cloth sewn round the edge and filled. Lies flat, x wide, y high."""
    fresh()
    ny = int(n * high / wide)
    off = Vector((seed * 7.7, seed * 3.1, 0))

    def side(sign):
        def place(u, v):
            x, y = (u - 0.5) * wide, (v - 0.5) * high
            # Covers are cut slightly hollow along the sides, or the corners stick out.
            x -= x * 2 * ears / wide * (1 - (2 * v - 1) ** 2)
            y -= y * 2 * ears / high * (1 - (2 * u - 1) ** 2)
            edge = min(u, 1 - u, v, 1 - v)
            return Vector((x, y, sign * (0.004 + 0.02 * min(1, edge * 8)) * (edge > 1e-6) + 0.006 * noise.noise(Vector((x * 9, y * 9, sign)) + off) * min(1, edge * 10)))
        return sheet(n, ny, place, lambda u, v: ((u - 0.5) * wide, (v - 0.5) * high + (sign > 0) * 3))[0]

    b, other = side(1), side(-1)
    for f in other.faces:
        f.normal_flip()
    m = bpy.data.meshes.new("x")
    other.to_mesh(m)
    other.free()
    b.from_mesh(m)
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-4)
    b.normal_update()
    b.verts.index_update()
    seam = [v.index for v in b.verts if any(abs(abs(f.normal.z)) >= 0 for f in v.link_faces) and _border(v, wide, high, ears)]
    obj = finish(b, name)
    simulate(obj, frames, pressure=fill, gravity=0, bend=bend, seam=seam, seam_shrink=0.05, stretch=25)
    for v in obj.data.vertices:
        x, y = v.co.x / wide, v.co.y / high
        if chop and v.co.z > -1:  # the dent of a hand, pressed into the top edge
            v.co.y -= chop * math.exp(-((x - 0.02) / 0.11) ** 2) * max(0, y + 0.12) * 1.6
        v.co.x += 0.012 * noise.noise(Vector((x * 1.5, y * 1.5, seed)))
        v.co.y += 0.012 * noise.noise(Vector((x * 1.5, y * 1.5, seed + 9)))
    keep(name, obj)


def _border(v, wide, high, ears):
    x, y = v.co.x, v.co.y
    u, w = x / wide, y / high
    return abs(v.co.z) < 1e-5 and (abs(x) > wide / 2 - ears * 1.01 or abs(y) > high / 2 - ears * 1.01) and (abs(u) > 0.44 or abs(w) > 0.44)


def block(name, wide, deep, high, fill, seed, bend=0.6, step=0.018, crown=0.02, frames=40, sink=0.0, piping=0.004, wrinkle=0.004):
    """A box cushion for a seat: panels sewn together, with piping along both seams."""
    fresh()
    b = bmesh.new()
    bmesh.ops.create_cube(b, size=1)
    cuts = [max(1, round(s / step)) for s in (wide, deep, high)]
    for axis, count in enumerate(cuts):
        edges = [e for e in b.edges if abs((e.verts[0].co - e.verts[1].co)[axis]) > 0.5]
        bmesh.ops.subdivide_edges(b, edges=edges, cuts=count - 1, use_grid_fill=True)
    b.normal_update()
    layer = b.loops.layers.uv.verify()
    size = Vector((wide, deep, high))
    for f in b.faces:
        n = [abs(c) for c in f.normal]
        axis = n.index(max(n))
        a, c = [i for i in range(3) if i != axis]
        for loop in f.loops:
            loop[layer].uv = (loop.vert.co[a] * size[a] + axis, loop.vert.co[c] * size[c] + 2 * (f.normal[axis] > 0))
    off = Vector((seed * 5.3, seed * 2.9, 0))
    for v in b.verts:
        x, y, z = v.co
        r = 0.035  # round the upright corners
        px, py = x * wide, y * deep
        cx, cy = wide / 2 - r, deep / 2 - r
        if abs(px) > cx and abs(py) > cy:
            d = Vector((abs(px) - cx, abs(py) - cy))
            k = max(d.x, d.y) / d.length if d.length > 1e-6 else 1
            px, py = math.copysign(cx + d.x * k, px), math.copysign(cy + d.y * k, py)
        dome = crown * (1 - (2 * x) ** 4) * (1 - (2 * y) ** 4) * (1 if z > 0 else 0)
        v.co = Vector((px, py, z * high + dome)) + noise.noise_vector(Vector((px, py, z)) * 6 + off) * wrinkle
    b.verts.index_update()
    lines = []
    for sign in (1, -1):
        ring = [v for v in b.verts if any(f.normal.z * sign > 0.7 for f in v.link_faces) and any(abs(f.normal.z) < 0.3 for f in v.link_faces)]
        ring.sort(key=lambda v: math.atan2(v.co.y / deep, v.co.x / wide))
        lines.append([v.index for v in ring])
    pin = [v.index for v in b.verts if v.co.z < -high / 2 + 0.01 and abs(v.co.x) < wide * 0.4 and abs(v.co.y) < deep * 0.4]
    obj = finish(b, name)
    simulate(obj, frames, pressure=fill, gravity=0, bend=bend, seam=lines[0] + lines[1], seam_shrink=0.035, stretch=30, pin=pin)
    for v in obj.data.vertices:  # someone has sat here
        if v.co.z > 0 and sink:
            v.co.z -= sink * math.exp(-((v.co.x - 0.04 * math.sin(seed)) / 0.2) ** 2 - ((v.co.y + 0.03) / 0.22) ** 2)
    parts = [obj]
    if piping:
        for line in lines:
            curve = bpy.data.curves.new("piping", "CURVE")
            curve.dimensions, curve.bevel_depth, curve.bevel_resolution = "3D", piping, 3
            s = curve.splines.new("POLY")
            s.points.add(len(line) - 1)
            middle = Vector((0, 0, 0))
            for p, i in zip(s.points, line):
                at = obj.data.vertices[i].co
                p.co = (*(at + (at - middle).normalized() * piping * 0.4), 1)
            s.use_cyclic_u = True
            parts.append(link(bpy.data.objects.new("piping", curve)))
    keep(name, *parts)


# Hanging and lying cloth

def curtain(name, cloth_width, hung_width, high, folds, seed, depth=0.055, frames=70, mass=0.25, bend=1.5):
    """Hangs from a track along x, from z = high down to the floor. Every fold is different."""
    fresh()
    rng = random.Random(seed)
    knots = [0.0]
    for _ in range(folds):
        knots.append(knots[-1] + rng.uniform(0.7, 1.35))
    knots = [k / knots[-1] for k in knots]
    deep = [rng.uniform(0.75, 1.15) for _ in range(folds)]

    def wave(u):
        k = max(i for i in range(folds) if u >= knots[i] - 1e-9)
        t = (u - knots[k]) / (knots[k + 1] - knots[k])
        return math.sin(math.tau * t) * deep[k]

    nx, ny = int(folds * 22), round(high * 38)

    def place(u, v):
        x = (u - 0.5) * hung_width
        drop = 1 - v
        lazy = 0.02 * noise.noise(Vector((u * folds * 0.5, v * 1.5, seed))) * drop * 2
        return Vector((x + lazy, wave(u) * depth * (0.75 + 0.35 * drop) + 0.03 * drop * noise.noise(Vector((u * 5, v * 2, seed + 4))), 0.012 + v * (high - 0.012)))

    b, grid = sheet(nx, ny, place, lambda u, v: (u * cloth_width, v * high))
    b.verts.index_update()
    pin = [grid[i][ny].index for i in range(nx + 1)] + [grid[i][ny - 1].index for i in range(nx + 1)]
    obj = finish(b, name)
    solid("floor", -3, 3, -2, 2, -0.2, 0, 0)
    simulate(obj, frames, mass=mass, bend=bend, stretch=30, shear=8, pin=pin, air=3, gap=0.004)
    keep(name, obj)


def throw(name, wide, long, supports, start, seed, gap=0.007, self_hit=True, cell=0.016, turn=0.0, frames=110, thick=0.007, fringe=True, mass=0.45, bend=1.2, gather=0.8):
    """A wool throw dropped on something. `supports`: boxes (x0, x1, y0, y1, z0, z1, round)."""
    fresh()
    for k, s in enumerate(supports):
        if isinstance(s, str):  # something soft made earlier
            with bpy.data.libraries.load(str(HOME / f"{s}.blend")) as (there, here):
                here.objects = list(there.objects)
            for o in here.objects:
                link(o)
                light = o.modifiers.new("Light", "DECIMATE")  # the full cloth takes minutes to test against
                light.ratio = 0.12
                o.modifiers.new("Hit", "COLLISION")
                o.collision.thickness_outer, o.collision.cloth_friction = 0.02, 30
        else:
            solid(f"support {k}", *s[:6], round_=s[6])
    c, s_ = math.cos(turn), math.sin(turn)
    nx, ny = int(wide / cell), int(long / cell)

    def place(u, v):
        x, y = (u - 0.5) * wide, (v - 0.5) * long
        # Gathered a little before it is let go, or it would land flat as paper.
        x *= gather + 0.06 * (1 - gather) * 5 * noise.noise(Vector((v * 3, seed, 0)))
        ripple = (1 - gather) * 5 * 0.045 * math.sin(u * math.tau * 3.3 + 2.4 * noise.noise(Vector((v * 2.3, seed, 5)))) + (0.004 + (1 - gather) * 0.23) * noise.noise(Vector((x * 3, y * 3, seed)))
        return Vector((start[0] + x * c - y * s_, start[1] + x * s_ + y * c, start[2] + ripple))

    b, _ = sheet(nx, ny, place, lambda u, v: (u * wide, v * long))
    obj = finish(b, name)
    simulate(obj, frames, mass=mass, bend=bend, stretch=20, shear=6, self_hit=self_hit, gap=gap, air=2)
    s = obj.modifiers.new("Thick", "SOLIDIFY")
    s.thickness, s.offset = thick, 0
    keep(name, obj)


def draped(name, over, wide, long, at, slant, seed, thick=0.012, lift=0.014):
    """A blanket laid across a bed. It follows the real surface of what lies under it, always a
    little above, and hangs down on both sides. Quicker than a simulation and never torn."""
    import numpy as np
    from mathutils.bvhtree import BVHTree
    fresh()
    trees = []
    for o_name in over:
        with bpy.data.libraries.load(str(HOME / f"{o_name}.blend")) as (there, here):
            here.objects = list(there.objects)
        for o in here.objects:
            trees.append(BVHTree.FromPolygons([v.co for v in o.data.vertices], [tuple(f.vertices) for f in o.data.polygons]))
    cell, x0, y0 = 0.012, -1.6, -1.7
    nx, ny = int(3.2 / cell), int(2.5 / cell)
    h = np.zeros((nx, ny))
    for i in range(nx):
        for j in range(ny):
            for tree in trees:
                hit = tree.ray_cast(Vector((x0 + i * cell, y0 + j * cell, 3)), Vector((0, 0, -1)))[0]
                if hit:
                    h[i, j] = max(h[i, j], hit.z)
    around = lambda a, how, r: how([np.roll(a, (i, j), (0, 1)) for i in range(-r, r + 1) for j in range(-r, r + 1)], 0)
    h = around(around(around(h, np.max, 3), np.mean, 2), np.mean, 2)  # cloth bridges the small hollows

    def height(x, y):
        fx, fy = (x - x0) / cell, (y - y0) / cell
        i, j = int(fx), int(fy)
        a, c = fx - i, fy - j
        return (h[i, j] * (1 - a) + h[i + 1, j] * a) * (1 - c) + (h[i, j + 1] * (1 - a) + h[i + 1, j + 1] * a) * c

    nu, nv = int(long / 0.014), int(wide / 0.014)
    rows = []
    for j in range(nv + 1):
        t = (j / nv - 0.5) * wide
        both = []
        for way in (-1, 1):
            x, side = at[0], []
            y = at[1] + t + slant * x
            z = height(x, y)
            for i in range(nu // 2 + 1):
                side.append(Vector((x, y, max(z, 0.004))))
                left = long / nu
                while left > 0 and z > 0.01:  # walk along the surface, so that the cloth does not stretch
                    y2 = at[1] + t * (1 + 0.10 * abs(x)) + slant * (x + way * 0.002) + 0.03 * noise.noise(Vector((x * 1.6, seed, t * 1.5)))
                    z2 = height(x + way * 0.002, y2)
                    left -= max(0.002, math.hypot(0.002, z2 - z))
                    x, y, z = x + way * 0.002, y2, z2
            both.append(side)
        rows.append(both[0][:0:-1] + both[1])
    n = min(len(r) for r in rows) - 1
    for j, row in enumerate(rows):  # loose folds along its length, as when it is thrown over by hand
        for i, v in enumerate(row):
            s, t = i / len(row) * long, j / nv * wide
            wave = noise.noise(Vector((s * .9 + seed, t * 9 + .6 * math.sin(s * 2.1), 3.7))) + .45 * noise.noise(Vector((s * 2.6, t * 19, 8.1)))
            v.z += .085 * max(0, wave + .10) ** 1.2 * min(1, v.z / .2)
    b, _ = sheet(n, nv, lambda u, v: rows[round(v * nv)][round(u * n)], lambda u, v: (u * long, v * wide))
    b.normal_update()
    moves = []
    for v in b.verts:
        q = v.co
        # Long soft folds that run across the bed and fade in and out.
        fold = noise.noise(Vector((q.x * 1.3 + q.z, q.y * 9 + 1.6 * noise.noise(Vector((q.x * 1.5, q.y * 2, seed))), seed)))
        small = noise.noise(Vector((q.x * 5, q.y * 15, q.z * 4 + seed)))
        n_ = v.normal if v.normal.z > -0.2 else -v.normal
        moves.append(n_ * (lift + 0.030 * max(0, fold + 0.15) ** 1.3 + 0.004 * max(0, small)))
    for v, m in zip(b.verts, moves):
        v.co += m
    obj = finish(b, name)
    s = obj.modifiers.new("Thick", "SOLIDIFY")
    s.thickness, s.offset = thick, 1
    keep(name, obj)


def duvet(name, wide, long, supports, start, seed, fill=1.6, bend=0.5, frames=100, thick=0.05, loose=0.07, n=0.022):
    """A filled cover: two sheets sewn round the edge with down between them, dropped on a bed."""
    fresh()
    for k, s in enumerate(supports):
        solid(f"support {k}", *s[:6], round_=s[6])
    nx, ny = int(wide / n), int(long / n)

    def side(sign):
        def place(u, v):
            x, y = (u - 0.5) * wide, (v - 0.5) * long
            edge = min(u * wide, (1 - u) * wide, v * long, (1 - v) * long)
            puff = sign * thick / 2 * min(1, (edge / 0.06)) ** 0.5
            # More cloth than room: it was thrown over the bed and pulled about straight.
            wave = loose * (1.3 * noise.noise(Vector((x * 2.2, y * 2.2, seed))) + 0.8 * noise.noise(Vector((x * 5 + y * 2, y * 4, seed + 3))))
            slip = Vector((noise.noise(Vector((x * 2, y * 2, seed + 7))), noise.noise(Vector((x * 2, y * 2, seed + 8))))) * loose
            return Vector((start[0] + x * (1 - loose) + slip.x, start[1] + y * (1 - loose) + slip.y, start[2] + loose + puff + wave))
        return sheet(nx, ny, place, lambda u, v: (u * wide + (sign < 0) * 5, v * long))[0]

    b, other = side(1), side(-1)
    for f in other.faces:
        f.normal_flip()
    m = bpy.data.meshes.new("x")
    other.to_mesh(m)
    other.free()
    b.from_mesh(m)
    bmesh.ops.remove_doubles(b, verts=[v for v in b.verts if v.is_boundary], dist=2e-3)
    b.normal_update()
    obj = finish(b, name)
    simulate(obj, frames, pressure=fill, mass=0.4, bend=bend, stretch=18, shear=6, gap=0.006, air=2, quality=10, self_hit=True)
    keep(name, obj)


BED = (1.8, 2.0, 0.50)  # mattress: wide, long, height of its top

MAKE = {}


def item(name, how, *a, **k):
    MAKE[name] = lambda: how(name, *a, **k)


# Scatter cushions: 50 cm squares, a 60 cm square and long ones, all different.
item("cushion50a", pillow, 0.52, 0.52, 6, 1, chop=0.04)
item("cushion50b", pillow, 0.52, 0.52, 5, 2, chop=0.02)
item("cushion50c", pillow, 0.50, 0.50, 9, 3)
item("cushion60a", pillow, 0.62, 0.62, 5, 4, chop=0.045, n=80)
item("cushion60b", pillow, 0.62, 0.62, 6, 5, chop=0.02, n=80)
item("lumbar", pillow, 0.62, 0.36, 7, 6)
item("sleep1", pillow, 0.76, 0.52, 5, 7, n=90, bend=0.15)
item("sleep2", pillow, 0.76, 0.52, 4, 8, n=90, bend=0.15)
item("sleep3", pillow, 0.76, 0.52, 6, 9, n=90, bend=0.15)
item("sleep4", pillow, 0.76, 0.52, 5, 10, n=90, bend=0.15)
# Seats and backs.
item("seat80a", block, 0.80, 0.78, 0.17, 3.2, 1, sink=0.012)
item("seat80b", block, 0.80, 0.78, 0.17, 2.6, 2, sink=0.018)
item("seat80c", block, 0.80, 0.78, 0.17, 3.6, 3, sink=0.008)
item("back80a", block, 0.80, 0.42, 0.16, 5, 4, crown=0.03, bend=0.3, wrinkle=0.008)
item("back80b", block, 0.80, 0.42, 0.16, 4, 5, crown=0.03, bend=0.3, wrinkle=0.010)
item("back80c", block, 0.80, 0.42, 0.16, 4.5, 6, crown=0.03, bend=0.3, wrinkle=0.009)
item("mattress110", block, 1.10, 0.74, 0.17, 2.8, 7, sink=0.01, step=0.02)
item("salonback", block, 0.72, 0.42, 0.15, 5, 8, crown=0.03, bend=0.3, wrinkle=0.009)
item("salonback2", block, 0.72, 0.42, 0.15, 4, 9, crown=0.03, bend=0.3, wrinkle=0.011)
item("chairpad", block, 0.45, 0.43, 0.045, 1.2, 10, crown=0.012, step=0.012, piping=0.0)
# Curtains: sheer and heavy.
for k in range(1, 5):
    item(f"sheer{k}", curtain, 1.9, 0.95, CEILING - 0.03, 11 + k % 2, 20 + k)
    item(f"drape{k}", curtain, 1.3, 0.50, CEILING - 0.03, 7 + k % 2, 30 + k, depth=0.075, mass=0.5, bend=4)
# The bed: head at +y, its middle at the origin.
w, l, h = BED
MATTRESS = (-w / 2, w / 2, -l / 2, l / 2, 0.2, h, 0.06)
FRAME = (-w / 2 - 0.05, w / 2 + 0.05, -l / 2 - 0.05, l / 2 + 0.05, 0.05, 0.27, 0.02)
GROUND = (-3, 3, -3, 3, -0.2, 0, 0)
item("duvet", duvet, 2.55, 2.10, (MATTRESS, FRAME, GROUND), (0.02, -0.36, h + 0.09), 3, fill=2.0, loose=0.075)
item("fold", duvet, 2.50, 0.56, (MATTRESS, FRAME, GROUND, (-w / 2 - .02, w / 2 + .02, -l / 2, 0.5, h, h + 0.045, 0.02)), (0.02, 0.40, h + 0.13), 5, thick=0.045, frames=90, n=0.02, loose=0.05)
item("bedthrow", draped, ("duvet",), 0.62, 2.75, (0.0, -0.66), 0.10, 6)
# Over the arm and seat of the living room sofa: the arm runs along y at the origin.
item("sofathrow", throw, 0.95, 1.65, ((-0.10, 0.10, -0.48, 0.48, 0.0, 0.56, 0.03), (0.10, 1.6, -0.5, 0.5, 0.0, 0.44, 0.03), GROUND), (0.12, -0.10, 0.68), 8, turn=math.radians(84))

item("runner", throw, 0.38, 2.75, ((-0.49, 0.49, -1.1, 1.1, -0.4, 0.0, 0.004), (-3, 3, -3, 3, -1.0, -0.75, 0)), (0, 0, 0.03), 12, frames=60, thick=0.0016, bend=2, mass=0.3, gather=1.0)

if __name__ == "__main__":
    wanted = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for n in wanted or MAKE:
        MAKE[n]()
