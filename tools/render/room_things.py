"""The furniture for the interior pictures. Each function builds one piece about the origin,
front towards -y, and returns its objects; `kit.group` puts it in the room."""
import math
import random

import bpy  # first: outside Blender itself, it is what makes the other modules known
import bmesh
import numpy as np
from mathutils import Matrix, Vector, noise

import room_kit as k
from room_kit import WORK, box, lathe, rod, tube

_soft = {}


def soft(name, material, at=(0, 0, 0), turn=0.0, scale=(1, 1, 1), tilt=0.0, roll=0.0, trim=None, smooth=1):
    """A cushion or cloth from room_soft.py. `tilt` stands it up (90 = upright), `roll` turns it in its own plane."""
    if name not in _soft:
        with bpy.data.libraries.load(str(WORK / "soft" / f"{name}.blend")) as (there, here):
            here.objects = list(there.objects)
        _soft[name] = sorted(here.objects, key=lambda o: o.type != "MESH")
    move = Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Rotation(math.radians(tilt), 4, "X") @ Matrix.Rotation(math.radians(roll), 4, "Z")
    move = move @ Matrix.Diagonal((*scale, 1))
    out = []
    for o in _soft[name]:
        n = bpy.data.objects.new(o.name, o.data.copy())
        n.data.materials.clear()
        n.data.materials.append(material if o.type == "MESH" else trim or material)
        for m in o.modifiers:
            if m.type == "SOLIDIFY":
                s = n.modifiers.new("Thick", "SOLIDIFY")
                s.thickness, s.offset = m.thickness, m.offset
        if o.type == "MESH" and smooth:
            s = n.modifiers.new("Smooth", "SUBSURF")
            s.levels = s.render_levels = smooth
        n.matrix_basis = move
        out.append(k.link(n))
    return out


def padded(name, x0, x1, y0, y1, z0, z1, material, bevel=0.022, puff=0.004, step=0.04, seed=1, seams=()):
    """An upholstered solid: soft edges, and cloth that never lies perfectly flat."""
    b = bmesh.new()
    bmesh.ops.create_cube(b, size=1)
    size = Vector((x1 - x0, y1 - y0, z1 - z0))
    for axis in range(3):
        edges = [e for e in b.edges if abs((e.verts[0].co - e.verts[1].co)[axis]) > 0.5]
        bmesh.ops.subdivide_edges(b, edges=edges, cuts=max(1, round(size[axis] / step)) - 1, use_grid_fill=True)
    b.normal_update()
    layer = b.loops.layers.uv.verify()
    for f in b.faces:
        n = [abs(c) for c in f.normal]
        axis = n.index(max(n))
        a, c = [i for i in range(3) if i != axis]
        for loop in f.loops:
            loop[layer].uv = (loop.vert.co[a] * size[a] + axis * 1.3 + seed, loop.vert.co[c] * size[c])
    half = size / 2
    for v in b.verts:
        p = Vector((v.co.x * size.x, v.co.y * size.y, v.co.z * size.z))
        core = Vector([max(-(h - bevel), min(h - bevel, c)) for h, c in zip(half, p)])
        d = p - core
        if d.length > 1e-6:
            if sum(abs(c) > 1e-6 for c in d) > 1:
                p = core + d.normalized() * bevel
            p += d.normalized() * (puff * noise.noise(p * 3.1 + Vector((seed, 0, 0))) + puff * 0.35 * noise.noise(p * 11 + Vector((0, seed, 0))))
        v.co = p
    o = k.from_bmesh(name, b, material)
    o.location = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    s = o.modifiers.new("Smooth", "SUBSURF")
    s.levels = s.render_levels = 2
    out = [o]
    for line in seams:  # each is a list of points; sewn piping along an edge
        out.append(tube("Seam", line, 0.0028, material, smooth=False, resolution=3))
    return out


def sofa(cloth, legs, wide=0.92, count=3, deep=0.95, piped=True, seats=("seat80a", "seat80b", "seat80c"), backs=("back80a", "back80b", "back80c"), arm=0.17, seed=1):
    """A low sofa: box arms, loose seat and back cushions with piping."""
    half = 0.80 * wide * count / 2
    out = []
    f, b = -deep / 2, deep / 2
    out += padded("Sofa base", -half - 0.005, half + 0.005, f + 0.03, b - 0.02, 0.11, 0.25, cloth, 0.015, 0.007, seed=seed)
    r = 0.022
    for s in (-1, 1):
        x0, x1 = sorted((s * half, s * (half + arm)))
        edge = [(x, f + r * 0.3, z) for x, z in ((x0 + r * .3, 0.13), (x0 + r * .3, 0.56 - r * .3), (x1 - r * .3, 0.56 - r * .3), (x1 - r * .3, 0.13))]
        out += padded("Sofa arm", x0, x1, f, b, 0.10, 0.56, cloth, r, 0.008, seed=seed + s, seams=[edge] if piped else ())
    out += padded("Sofa back", -half - 0.004, half + 0.004, b - 0.15, b, 0.10, 0.70, cloth, r, 0.008, seed=seed + 5)
    rng = random.Random(seed)
    for i in range(count):
        x = (i - (count - 1) / 2) * 0.80 * wide
        out += soft(seats[i % len(seats)], cloth, (x, f + 0.395, 0.307), rng.uniform(-0.6, 0.6), (wide, 1.0, 0.62))
        out += soft(backs[(i + 1) % len(backs)], cloth, (x + rng.uniform(-.008, .008), b - 0.235 + rng.uniform(-.012, .008), 0.585 + rng.uniform(-.006, .006)),
                    rng.uniform(-1.5, 1.5), (wide, 0.95, 0.68), tilt=90 - rng.uniform(9, 13), roll=rng.uniform(-1, 1))
    for x in (-half - arm + 0.06, half + arm - 0.06):
        for y in (f + 0.07, b - 0.07):
            out.append(box("Sofa leg", x - 0.02, x + 0.02, y - 0.02, y + 0.02, 0, 0.11, legs, 0.002))
    return out


def cushion(name, material, at, turn=0.0, lean=18, roll=0.0, scale=1.0, trim=None):
    """A scatter cushion standing on its edge against something. `at`: the middle of its lower edge."""
    high = 0.35 if name == "lumbar" else 0.54 if "60" in name else 0.46
    a = math.radians(lean)
    lift = high * scale / 2 * math.cos(a)
    back = high * scale / 2 * math.sin(a)
    t = math.radians(turn)
    pos = (at[0] - math.sin(t) * back, at[1] + math.cos(t) * back, at[2] + lift)
    return soft(name, material, pos, turn, (scale,) * 3, 90 - lean, roll, trim)


# Rugs with a real pile

def rug(x0, x1, y0, y1, color="#E6DFD1", line="#3a3733", pattern=None, pile=0.013, thick=0.0013, density=95000, seed=1, turn=0.0):
    """A wool rug made of real tufts: one square of pile, repeated and turned.
    `pattern(m, x, y)` returns a 0..1 socket that is 1 where the dark lines run."""
    rng = random.Random(seed)
    np.random.seed(seed)
    m = k.Mat("Wool pile")
    m.set(Sheen_Weight=0.35, Sheen_Roughness=0.5, Specular_IOR_Level=0.2)
    where = m.node("ShaderNodeSeparateXYZ")
    m.wire(m.node("ShaderNodeNewGeometry").outputs["Position"], where.inputs[0])
    shade = m.node("ShaderNodeAttribute", attribute_name="shade").outputs["Fac"]
    slow = m.noise(1.6, 5, 0.6, vector=m.node("ShaderNodeNewGeometry").outputs["Position"])
    tone = m.tinted(color, m.math("MULTIPLY", m.around(shade, 1.0, 0.16), m.around(slow, 1.0, 0.14)))
    if pattern:
        mix = m.node("ShaderNodeMix", data_type="RGBA")
        m.wire(pattern(m, where.outputs[0], where.outputs[1]), mix.inputs["Factor"])
        m.wire(tone, mix.inputs[6])
        m.wire(m.tinted(line, m.around(shade, 1.0, 0.25)), mix.inputs[7])
        tone = mix.outputs[2]
    m.set(Roughness=0.95)
    m.done(tone)

    patches = []
    size = 0.5
    for p in range(3):
        n = int(density * size * size)
        at = np.random.rand(n, 2) * size
        lean = np.random.normal(0, 0.0045, (n, 2))
        # Neighbouring tufts lean the same way, as after a hoover or a footstep.
        for f in (1, 2, 3):
            ph = np.random.rand(4) * math.tau
            lean[:, 0] += 0.0032 / f * np.sin(math.tau * f * at[:, 0] / size + ph[0]) * np.sin(math.tau * f * at[:, 1] / size + ph[1])
            lean[:, 1] += 0.0032 / f * np.sin(math.tau * f * at[:, 0] / size + ph[2]) * np.sin(math.tau * f * at[:, 1] / size + ph[3])
        high = pile * np.random.uniform(0.8, 1.12, n)
        r = thick * np.random.uniform(0.75, 1.25, n)
        spin = np.random.rand(n) * math.tau
        rings = []
        for t, wide in ((0.0, 1.0), (0.6, 1.05), (1.0, 0.35)):
            c = np.column_stack([at[:, 0] + lean[:, 0] * t * t, at[:, 1] + lean[:, 1] * t * t, high * t])
            for j in range(3):
                a = spin + j * math.tau / 3
                rings.append(c + np.column_stack([np.cos(a) * r * wide, np.sin(a) * r * wide, np.zeros(n)]))
        verts = np.stack(rings, 1).reshape(-1, 3)
        verts[:, :2] -= size / 2
        base = np.arange(n)[:, None] * 9
        quads = np.array([[lvl * 3 + j, lvl * 3 + (j + 1) % 3, lvl * 3 + 3 + (j + 1) % 3, lvl * 3 + 3 + j] for lvl in range(2) for j in range(3)])
        q = (base[:, :, None] + quads[None]).reshape(-1, 4)
        mesh = bpy.data.meshes.new(f"Pile {p}")
        mesh.vertices.add(len(verts))
        mesh.vertices.foreach_set("co", verts.ravel())
        mesh.loops.add(q.size)
        mesh.loops.foreach_set("vertex_index", q.ravel())
        mesh.polygons.add(len(q))
        mesh.polygons.foreach_set("loop_start", np.arange(0, q.size, 4))
        mesh.update()
        mesh.attributes.new("shade", "FLOAT", "FACE").data.foreach_set("value", np.repeat(np.random.rand(n), 6))
        mesh.shade_smooth()
        mesh.materials.append(m.m)
        patches.append(mesh)
    out = []
    nx, ny = round((x1 - x0) / size), round((y1 - y0) / size)
    sx, sy = (x1 - x0) / nx, (y1 - y0) / ny
    for i in range(nx):
        for j in range(ny):
            o = bpy.data.objects.new("Pile", rng.choice(patches))
            quarter = rng.randrange(4)
            o.scale = ((sx, sy) if quarter % 2 == 0 else (sy, sx)) + (size,)
            o.scale = [v / size for v in o.scale]
            o.rotation_euler = (0, 0, quarter * math.pi / 2)
            o.location = (x0 + (i + 0.5) * sx, y0 + (j + 0.5) * sy, 0.004)
            out.append(k.link(o))
    out.append(box("Rug back", x0 + .002, x1 - .002, y0 + .002, y1 - .002, 0.0005, 0.0055, k.solid("Rug back", color, 0.95), 0.001))
    # The bound edge: a cord that wanders a few millimetres.
    pts = []
    for (ax, ay), (bx, by) in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
        steps = 24
        for s in range(steps):
            t = s / steps
            px, py = ax + (bx - ax) * t, ay + (by - ay) * t
            w = 0.006 * noise.noise(Vector((px * 1.7, py * 1.7, seed)))
            pts.append((px + w, py + w, 0.0055))
    out.append(tube("Rug edge", pts, 0.0055, m.m, closed=True))
    return out


def lines(spacing_x, spacing_y, width=0.012, wobble=0.012, offset=(0, 0)):
    """A thin hand-drawn grid for a rug."""
    def pattern(m, x, y):
        pos = m.node("ShaderNodeNewGeometry").outputs["Position"]
        shift = m.math("MULTIPLY", m.math("SUBTRACT", m.noise(2.4, 3, vector=pos), 0.5), wobble * 4)
        hits = []
        for v, gap, o in ((x, spacing_x, offset[0]), (y, spacing_y, offset[1])):
            if not gap:
                continue
            t = m.math("FRACT", m.math("DIVIDE", m.math("ADD", m.math("ADD", v, shift), 100 * gap - o), gap))
            d = m.math("MULTIPLY", m.math("ABSOLUTE", m.math("SUBTRACT", t, 0.5)), gap)
            hits.append(m.math("GREATER_THAN", width / 2, d))
        out = hits[0]
        for h in hits[1:]:
            out = m.math("MAXIMUM", out, h)
        return out
    return pattern


def bands(gap, width, offset=0.0):
    """Broad woven bands across a rug, each with a thin one beside it."""
    def pattern(m, x, y):
        pos = m.node("ShaderNodeNewGeometry").outputs["Position"]
        shift = m.math("MULTIPLY", m.math("SUBTRACT", m.noise(5.0, 3, vector=pos), 0.5), 0.03)
        t = m.math("MULTIPLY", m.math("FRACT", m.math("DIVIDE", m.math("ADD", m.math("ADD", y, shift), 100 * gap - offset), gap)), gap)
        broad = m.math("GREATER_THAN", width, t)
        thin = m.math("MULTIPLY", m.math("GREATER_THAN", t, width + 0.035), m.math("GREATER_THAN", width + 0.06, t))
        return m.math("MAXIMUM", broad, thin)
    return pattern


def diamonds(cell=0.62, width=0.016, wobble=0.014, middle=0.0):
    """The open diamonds of a Berber rug, drawn by hand rather than by ruler."""
    def pattern(m, x, y):
        pos = m.node("ShaderNodeNewGeometry").outputs["Position"]
        shift = m.math("MULTIPLY", m.math("SUBTRACT", m.noise(3.0, 3, vector=pos), 0.5), wobble * 4)
        hits = []
        for sign in (1, -1):
            v = m.math("ADD", m.math("ADD", m.math("SUBTRACT", x, middle), m.math("MULTIPLY", y, 0.62 * sign)), m.math("ADD", shift, 100 * cell))
            t = m.math("FRACT", m.math("DIVIDE", v, cell))
            hits.append(m.math("GREATER_THAN", width / 2, m.math("MULTIPLY", m.math("ABSOLUTE", m.math("SUBTRACT", t, 0.5)), cell)))
        return m.math("MAXIMUM", *hits)
    return pattern


# Tables, lamps, shelves

def round_table(top, legs, r=0.46, high=0.34, thick=0.045, leg=0.05):
    """A round table with three stout round legs set in from the edge."""
    e = 0.010
    prof = [(0, 0), (r - 0.05, 0), (r - e, 0), (r - e * .3, e * .3), (r, e), (r, thick - e), (r - e * .3, thick - e * .3), (r - e, thick), (r - 0.05, thick), (0, thick)]
    out = [lathe("Table top", prof, (0, 0, high - thick), top, 128, subdivide=1)]
    for i in range(3):
        a = math.tau * i / 3 + 0.5
        d = r - leg - 0.06
        p = [(0, 0), (leg - .004, 0), (leg, 0.004), (leg, high - thick), (0, high - thick)]
        out.append(lathe("Table leg", p, (d * math.cos(a), d * math.sin(a), 0), legs, 64, subdivide=0))
    return out


def shade_cloth(name="Lamp shade", glow=0.0):
    m = k.Mat(name)
    f = k.files("rough_linen")
    place, fit = m.node("ShaderNodeTexCoord"), m.node("ShaderNodeMapping")
    fit.inputs["Scale"].default_value = (1 / 0.27,) * 3
    m.wire(place.outputs["UV"], fit.inputs["Vector"])
    t = m.node("ShaderNodeTexImage", image=k.picture(f["color"]))
    m.wire(fit.outputs[0], t.inputs["Vector"])
    g = m.node("ShaderNodeRGBToBW")
    m.wire(t.outputs[0], g.inputs[0])
    level = m.math("DIVIDE", g.outputs[0], sum(c * w for c, w in zip(k.mean(f["color"]), (0.2126, 0.7152, 0.0722))))
    tone = m.tinted("#ddd6c8", m.math("MULTIPLY_ADD", level, 0.5, 0.5))
    a, b, mix = m.node("ShaderNodeBsdfDiffuse"), m.node("ShaderNodeBsdfTranslucent"), m.node("ShaderNodeMixShader")
    m.wire(tone, a.inputs[0])
    m.wire(tone, b.inputs[0])
    mix.inputs[0].default_value = 0.35
    m.wire(a.outputs[0], mix.inputs[1])
    m.wire(b.outputs[0], mix.inputs[2])
    m.wire(mix.outputs[0], next(n for n in m.tree.nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
    m.tree.nodes.remove(m.shader)
    return m.m


def shade(r0, r1, high, z, cloth, metal):
    prof = [(r0, z), (r1, z + high)]
    fine = [(r0 + (r1 - r0) * t / 6, z + high * t / 6) for t in range(7)]
    out = [lathe("Shade", fine, (0, 0, 0), cloth, 96, thickness=0.0015, subdivide=0)]
    for r, zz in ((r0, z), (r1, z + high)):
        out.append(tube("Shade ring", [(r * math.cos(a), r * math.sin(a), zz) for a in [math.tau * i / 48 for i in range(48)]], 0.0022, cloth, True))
    for i in range(3):
        a = math.tau * i / 3
        out.append(rod("Shade arm", (0, 0, z + high - 0.03), (r1 * math.cos(a), r1 * math.sin(a), z + high - 0.004), 0.0015, metal))
    return out


def floor_lamp(metal, high=1.50, r=0.21, cloth=None):
    cloth = cloth or shade_cloth()
    base = [(0, 0), (0.135, 0), (0.14, 0.003), (0.14, 0.014), (0.136, 0.018), (0.02, 0.020), (0.011, 0.028), (0.011, 0.04)]
    return [lathe("Lamp foot", base, (0, 0, 0), metal, 96), rod("Lamp stem", (0, 0, 0.02), (0, 0, high - 0.05), 0.0085, metal)] + shade(r, r * 0.86, 0.27, high - 0.27, cloth, metal)


def table_lamp(body, metal, high=0.46, cloth=None, r=0.15):
    cloth = cloth or shade_cloth()
    p = [(0, 0), (0.05, 0), (0.056, 0.004), (0.075, 0.05), (0.083, 0.10), (0.075, 0.155), (0.045, 0.20), (0.022, 0.218), (0.018, 0.235), (0.0, 0.236)]
    return [lathe("Lamp body", p, (0, 0, 0), body, 96), rod("Lamp stem", (0, 0, 0.23), (0, 0, high - 0.03), 0.006, metal)] + shade(r, r * 0.85, 0.19, high - 0.19, cloth, metal)


def books(names, at, turn=0.0, lie=False, saturation=0.12, value=0.95, seed=1, gap=0.001):
    """Real scanned books, washed out to greys and creams, standing in a row or lying in a pile."""
    rng = random.Random(seed)
    out, run = [], 0.0
    objects = {o.name: o for o in k.model("decorative_book_set_01")}
    for n in names:
        o = next(v for key, v in objects.items() if key.endswith(n))
        c = [o.matrix_basis @ Vector(p) for p in o.bound_box]
        lo, hi = [Vector([f(v[i] for v in c) for i in range(3)]) for f in (min, max)]
        size = hi - lo
        new = bpy.data.objects.new(o.name, o.data)
        k.link(new)
        for m in o.modifiers:
            if m.type == "SUBSURF":
                s = new.modifiers.new("Smooth", "SUBSURF")
                s.levels = s.render_levels = 1
        home = Matrix.Translation(-(lo + Vector((size.x / 2, size.y / 2, 0)))) @ o.matrix_basis
        if lie:  # on its side: the thickness goes up
            home = Matrix.Translation((0, 0, size.x / 2)) @ Matrix.Rotation(math.radians(90), 4, "Y") @ Matrix.Translation((0, 0, -size.z / 2)) @ home
            new.matrix_basis = Matrix.Translation((rng.uniform(-.008, .008), rng.uniform(-.008, .008), run)) @ Matrix.Rotation(math.radians(rng.uniform(-7, 7)), 4, "Z") @ home
        else:
            new.matrix_basis = Matrix.Translation((run + size.x / 2, rng.uniform(-.012, .006), 0)) @ home
        run += size.x + gap
        out.append(new)
    k.recolor(out, saturation=saturation, value=value)
    return k.group(out, at, turn)


def pot_plant(at, pot, soil, scale=1.0, which="d", turn=0.0, r=0.19, high=0.34):
    """A money tree in a plain round pot."""
    p = [(0, 0), (r * .78, 0), (r * .82, 0.006), (r * .97, high * .5), (r, high - 0.006), (r - .004, high), (r - .016, high), (r - .020, high - .006), (r - .022, high - 0.05), (0, high - 0.05)]
    out = [lathe("Pot", p, at, pot, 96)]
    ground = lathe("Soil", [(0, 0.006), (r * .5, 0.004), (r - .023, 0)], (at[0], at[1], at[2] + high - 0.045), soil, 96, subdivide=3)
    d = ground.modifiers.new("Lumps", "DISPLACE")
    d.texture = bpy.data.textures.new("Lumps", "CLOUDS")
    d.texture.noise_scale, d.strength = 0.012, 0.012
    plant = k.model("pachira_aquatica_01", [f"_{which}"])
    base = plant[0].location.copy()
    move = Matrix.Translation((at[0], at[1], at[2] + high - 0.06)) @ Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Scale(scale, 4) @ Matrix.Translation(-base)
    for o in plant:
        n = bpy.data.objects.new(o.name, o.data)
        n.matrix_basis = move @ o.matrix_basis
        out.append(k.link(n))
    return out + [ground]


def bare_twigs(at, high=0.6, count=4, seed=1, spread=0.3):
    """Bare winter branches in a vase: they fork, bend at every bud and thin out to a point."""
    rng = random.Random(seed)
    bark = k.solid("Bare bark", "#4a3c30", 0.85, grain=0.6, grain_size=400, drift=0.15)
    out = []

    def grow(p, d, length, radius, depth):
        pts, steps = [p.copy()], max(4, int(length / .035))
        rs = [radius]
        for i in range(steps):
            d = (d + Vector((rng.gauss(0, .11), rng.gauss(0, .11), rng.gauss(.03, .06)))).normalized()
            p = p + d * length / steps
            pts.append(p.copy())
            now = radius * (1 - .72 * (i + 1) / steps)
            rs.append(now)
            bud = lathe("Bud", [(0, -.002), (.0017, 0), (.0021, .003), (.0009, .007), (0, .0085)], (0, 0, 0), bark, 10)
            aim = (d + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), .3))).to_track_quat("Z", "Y")
            bud.matrix_world = Matrix.Translation(p) @ aim.to_matrix().to_4x4()
            out.append(bud)
            if i >= 1 and depth < 2 and rng.random() < (.55, .35)[depth]:
                side = d + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(0, .4))) * .75
                grow(p.copy(), side.normalized(), length * (1 - i / steps) * rng.uniform(.45, .8), now * .75, depth + 1)
        for i in range(steps):
            out.append(k.rod("Bare twig", pts[i], pts[i + 1], (rs[i] + rs[i + 1]) / 2, bark))

    for i in range(count):
        a = math.tau * i / count + rng.uniform(-.5, .5)
        grow(Vector(at), Vector((math.cos(a) * spread, math.sin(a) * spread, 1)).normalized(), high * rng.uniform(.75, 1.1), .0034, 0)
    return out


def dry_grass(at, high=0.6, count=9, seed=1, spread=0.3):
    """Dried plume grass in a vase: thin stems, and feathery heads made of hundreds of fine hairs."""
    rng = random.Random(seed)
    straw = k.solid("Dry grass", "#B7A586", 0.85, drift=0.2)
    stems, hairs = [], []
    for i in range(count):
        a, out_ = math.tau * i / count + rng.uniform(-.4, .4), spread * rng.uniform(.3, 1)
        long, nod = high * rng.uniform(.75, 1.1), rng.uniform(.10, .28)
        way = Vector((math.cos(a), math.sin(a), 0))
        spot = lambda t: Vector(at) + way * (out_ * long * t + nod * long * t ** 3) + Vector((0, 0, long * (t - nod * .5 * t ** 4)))
        stems.append([spot(j / 14) for j in range(15)])
        for j in range(420):
            t = .60 + .40 * rng.random() ** .9
            p, q = spot(t), spot(min(t + .02, 1.02))
            d = (q - p).normalized()
            part = (t - .60) / .40
            size = .034 * math.sin(math.pi * min(1, part * .85 + .15)) ** .7 + .006
            off = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
            tip = d * size * 1.0 + off * size * .42
            hairs.append([p, p + tip * .5 + off * size * .06, p + tip - Vector((0, 0, size * .14))])
    made = []
    for name, lines, radius in (("Grass stems", stems, .0011), ("Grass heads", hairs, .00032)):
        c = bpy.data.curves.new(name, "CURVE")
        c.dimensions, c.bevel_depth, c.bevel_resolution, c.resolution_u = "3D", radius, 0 if radius < .001 else 2, 2
        for line in lines:
            sp = c.splines.new("POLY")
            sp.points.add(len(line) - 1)
            for n, (pt, v) in enumerate(zip(sp.points, line)):
                pt.co, pt.radius = (*v, 1), 1 - .6 * n / (len(line) - 1)
        c.materials.append(straw)
        made.append(k.link(bpy.data.objects.new(name, c)))
    return made


def branches(at, high=0.55, count=3, seed=1, spread=0.35):
    """Olive-like twigs standing in a vase: scanned leaves on bent stems."""
    rng = random.Random(seed)
    bark = k.solid("Twig bark", "#5b4c3b", 0.85, grain=0.5, grain_size=300)
    leaves = k.model("island_tree_03", ["island_tree_leaves_a", "island_tree_leaves_b", "island_tree_leaves_c"])
    quiet = {o.name: bpy.data.objects.new(o.name, o.data) for o in leaves}
    k.recolor(list(quiet.values()), saturation=0.55, value=0.55, hue=0.53)
    for o in quiet.values():  # the light that shines through these leaves is far too yellow in the model
        for m in o.data.materials:
            for n in m.node_tree.nodes:
                if n.type == "GROUP" and "Translucency" in n.inputs:
                    n.inputs["Translucency"].default_value = 0.45
                    for inner in n.node_tree.nodes:
                        if inner.type == "HUE_SAT" and any(l.to_node.type == "BSDF_TRANSLUCENT" for l in inner.outputs[0].links):
                            for key, v in (("Hue", 0.51), ("Saturation", 0.9), ("Value", 1.2)):
                                inner.inputs[key].default_value = v
    leaves = list(quiet.values())
    out = []

    def grow(start, way, length, radius, depth):
        pts, p, d = [start], start.copy(), way.normalized()
        steps = 6
        for i in range(steps):
            d = (d + Vector((rng.gauss(0, .13), rng.gauss(0, .13), rng.gauss(0.02, .06)))).normalized()
            p = p + d * length / steps
            pts.append(p.copy())
            if i >= 1 and depth < 1 and rng.random() < 0.75:
                side = (d + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-.1, .5))) * 0.9)
                grow(p, side, length * rng.uniform(.3, .5), radius * .6, depth + 1)
            if i >= 2 or depth:
                leaf = rng.choice(leaves)
                n = bpy.data.objects.new("Leaves", leaf.data)
                aim = (d + Vector((rng.uniform(-.7, .7), rng.uniform(-.7, .7), rng.uniform(-.2, .3)))).to_track_quat("Z", "Y")
                n.matrix_basis = Matrix.Translation(p) @ aim.to_matrix().to_4x4() @ Matrix.Rotation(rng.uniform(0, 6.28), 4, "Z") @ Matrix.Scale(rng.uniform(.45, .8), 4)
                out.append(k.link(n))
        out.append(tube("Twig", pts, radius, bark, resolution=2))

    for i in range(count):
        a = math.tau * i / count + rng.uniform(-.5, .5)
        grow(Vector(at), Vector((math.cos(a) * spread, math.sin(a) * spread, 1)), high * rng.uniform(.75, 1.05), 0.0028, 0)
    return out


# Curtains

def curtains(x0, x1, y, side, cloth, names, ceiling=k.CEILING, track=None, z=0.0):
    """Curtains along x on a flat ceiling track. `names`: (soft name, middle, width scale)."""
    out = []
    if track:
        out.append(box("Curtain track", x0, x1, y - 0.009, y + 0.009, ceiling - 0.014, ceiling + 0.002, track, 0.001))
    for name, at, stretch in names:
        out += soft(name, cloth, (at, y, z), 0 if side > 0 else 180, (stretch, 1, 1), smooth=1)
    return out


# Pictures for the walls

def painting(name, high=1600, wide=1200, seed=1, kind="ink"):
    """An abstract drawn here from noise: broad ink shapes on rough cream paper. Ours, so no licence."""
    path = WORK / f"art-{name}.png"
    if not path.exists() and kind in PRINTS:
        save_art(path, PRINTS[kind](high, wide, np.random.default_rng(seed)))
    elif not path.exists():
        rng = np.random.default_rng(seed)

        def field(cells, octaves=5, fall=0.5):
            out, amp = np.zeros((high, wide)), 1.0
            for o in range(octaves):
                n = cells * 2 ** o
                ny, nx = n + 3, int(n * wide / high) + 3
                g = rng.standard_normal((ny, nx))
                yy, xx = np.linspace(0, n, high), np.linspace(0, n * wide / high, wide)
                iy, ix = yy.astype(int), xx.astype(int)
                fy, fx = (yy - iy)[:, None], (xx - ix)[None]
                fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
                a = g[iy][:, ix] * (1 - fx) + g[iy][:, ix + 1] * fx
                b_ = g[iy + 1][:, ix] * (1 - fx) + g[iy + 1][:, ix + 1] * fx
                out += amp * (a * (1 - fy) + b_ * fy)
                amp *= fall
            return out

        # A broad flat brush, hair by hair: each carries its own ink and runs dry at its own pace.
        paper = 0.80 + 0.012 * field(200, 2) + 0.010 * field(6, 3)
        ink = np.zeros((high, wide))
        tooth = field(150, 2)
        strokes = {
            "ink": [([(.24, .30), (.52, .17), (.78, .30), (.70, .50), (.42, .52)], .150), ([(.30, .74), (.52, .69), (.76, .76)], .115)],
            "arc": [([(.30, .70), (.20, .42), (.46, .20), (.76, .34), (.74, .64), (.50, .76)], .095)],
            "stroke": [([(.12, .36), (.38, .30), (.64, .37), (.88, .31)], .150), ([(.24, .70), (.48, .66), (.70, .72)], .105)]}[kind]
        for points, broad in strokes:
            P = np.array(points) * (wide, high)
            broad *= high
            t = np.linspace(0, len(P) - 1, 5200)
            i = np.clip(t.astype(int), 0, len(P) - 2)
            f = (t - i)[:, None]
            Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
            p0, p1, p2, p3 = Q[i], Q[i + 1], Q[i + 2], Q[i + 3]
            track = .5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f ** 2 + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3)
            d = np.gradient(track, axis=0)
            d /= np.linalg.norm(d, axis=1, keepdims=True)
            side = np.column_stack([-d[:, 1], d[:, 0]])
            run = np.linspace(0, 1, len(track))
            hairs = int(broad * 1.6)
            load = np.interp(np.linspace(0, 24, hairs), np.arange(25), rng.uniform(.35, 1.35, 25)) + rng.normal(0, .10, hairs)
            for h_ in range(hairs):
                o = (h_ / (hairs - 1) - .5) * broad + 1.5 * np.sin(run * rng.uniform(4, 14) + rng.uniform(0, 6))
                q = (track + side * o[:, None]).round().astype(int)
                begin, end = rng.uniform(0, .018) + .010 * (h_ / hairs), 1 - abs(rng.normal(0, .022))
                on = (run > begin) & (run < end) & (q[:, 0] > 0) & (q[:, 0] < wide - 2) & (q[:, 1] > 0) & (q[:, 1] < high - 2)
                left = load[h_] - .75 * run ** 1.6
                q, left = q[on], left[on]
                wet = np.clip((left + .22 * tooth[q[:, 1], q[:, 0]]) * 3.2, 0, 1)
                for ox in (0, 1):
                    for oy in (0, 1):
                        np.maximum.at(ink, (q[:, 1] + oy, q[:, 0] + ox), wet)
        ink = (ink + np.roll(ink, 1, 0) + np.roll(ink, 1, 1) + np.roll(ink, (1, 1), (0, 1))) / 4 * (.94 + .02 * field(8, 3)).clip(.8, 1)
        tone = paper * (1 - ink) + 0.012 * ink
        rgb = np.stack([tone * 1.0, tone * 0.975, tone * 0.925], -1).clip(0.01, 0.9)
        save_art(path, np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * rgb ** (1 / 2.4) - 0.055))
    return print_of(path, name)


def save_art(path, rgb):
    """Writes sRGB colours, 0 to 1 and from the top row down, as a picture."""
    high, wide = rgb.shape[:2]
    out = np.ones((high, wide, 4), np.float32)
    out[..., :3] = rgb[::-1]
    im = bpy.data.images.new(path.stem, wide, high)
    im.pixels.foreach_set(out.ravel())
    im.filepath_raw, im.file_format = str(path), "PNG"
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save()
    bpy.data.images.remove(im)


def hex_rgb(code):
    return np.array([int(code[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def _land(high, wide, rng, paper, sun, layers):
    """Layers of land in flat colours, one behind the other, as in a screen print."""
    yy, xx = np.mgrid[0:high, 0:wide]
    u, v = xx / wide, yy / high
    rgb = np.ones((high, wide, 3)) * hex_rgb(paper)
    x, y, r, color = sun
    disc = np.clip((r - np.hypot((u - x) * wide / high, v - y)) * high / 2, 0, 1)[..., None]
    rgb = rgb * (1 - disc) + hex_rgb(color) * disc
    for top, swell, code in layers:
        edge = top + sum(swell / (k + 1) * np.sin(u * math.tau * (0.55 + 0.6 * k) + rng.uniform(0, math.tau)) for k in range(4))
        on = np.clip((v - edge) * high / 2, 0, 1)[..., None]
        tone = hex_rgb(code) * (1 + 0.10 * np.clip((v - edge) * 2.2, 0, 1))[..., None]
        rgb = rgb * (1 - on) + tone * on
    return (rgb + rng.normal(0, 0.012, (high, wide, 1))).clip(0.02, 0.97)


def _sprig(high, wide, rng, paper="#efe8d8", wood="#5c5a3a", greens=("#5f7350", "#748a62", "#4d6350", "#8a9a70"), broad=0.2, pairs=11):
    """One branch with pairs of leaves, as in an old book of plants."""
    yy, xx = np.mgrid[0:high, 0:wide].astype(float)
    rgb = np.ones((high, wide, 3)) * hex_rgb(paper)
    def paint(mask, code):
        nonlocal rgb
        m = np.clip(mask, 0, 1)[..., None]
        rgb = rgb * (1 - m) + hex_rgb(code) * m
    stem = lambda t: (wide * (0.47 + 0.07 * math.sin(2.1 * t + 0.4)), high * (0.9 - 0.74 * t))
    points = [stem(t) for t in np.linspace(0, 1, 160)]
    for i, (px, py) in enumerate(points):
        paint((high * (0.0045 - 0.0025 * i / 160) - np.hypot(xx - px, yy - py)), wood)
    for i in range(pairs):
        t = 0.16 + 0.88 / pairs * i
        x0, y0 = stem(t)
        long = high * (0.155 - 0.0935 / pairs * i)
        for side in (-1, 1):
            a = math.radians(-90 + side * (58 - 2.6 * i) + rng.uniform(-6, 6))
            dx, dy = xx - x0, yy - y0
            along, across = (dx * math.cos(a) + dy * math.sin(a)) / long, (-dx * math.sin(a) + dy * math.cos(a)) / long
            half = broad * np.sin(np.clip((along - 0.08) / 0.92, 0, 1) * math.pi) ** 0.8
            paint((half - np.abs(across)) * long / 1.5 * (along > 0.08) * (along < 1), greens[rng.integers(4)])
            paint((0.006 - np.abs(across)) * long * (along > 0) * (along < 0.93), paper if rng.random() < 0.5 else wood)
    return (rgb + rng.normal(0, 0.012, (high, wide, 1))).clip(0.02, 0.97)


PRINTS = {
    "hills": lambda h, w, rng: _land(h, w, rng, "#efe3cf", (0.68, 0.3, 0.1, "#d98a4e"), [(0.46, 0.035, "#b9c3bd"), (0.56, 0.045, "#8ea39f"), (0.67, 0.04, "#5f7f86"), (0.8, 0.035, "#36535f")]),
    "field": lambda h, w, rng: _land(h, w, rng, "#e9e4d6", (0.3, 0.26, 0.08, "#e6c46c"), [(0.5, 0.02, "#9fb0a4"), (0.58, 0.02, "#c9a554"), (0.72, 0.025, "#b5763f"), (0.86, 0.02, "#6d5138")]),
    "sprig": _sprig,
    "fern": lambda h, w, rng: _sprig(h, w, rng, "#33505f", "#d8d3c2", ("#d8d3c2", "#c4c8bb", "#e6e1d2", "#b3bdb6"), 0.09, 19),
}


def print_of(path, name, grey=False):
    """A flat print that fills the front of its box, whatever its size."""
    m = k.Mat(f"Print {name}")
    t = m.node("ShaderNodeTexImage", image=k.picture(path))
    t.extension = "EXTEND"
    m.wire(m.node("ShaderNodeTexCoord").outputs["Generated"], t.inputs["Vector"])
    # The picture stands upright: its height runs along z.
    fit = m.node("ShaderNodeSeparateXYZ")
    put = m.node("ShaderNodeCombineXYZ")
    m.wire(m.node("ShaderNodeTexCoord").outputs["Generated"], fit.inputs[0])
    m.wire(m.math("SUBTRACT", 1.0, fit.outputs[0]), put.inputs[0])
    m.wire(fit.outputs[2], put.inputs[1])
    m.wire(put.outputs[0], t.inputs["Vector"])
    color = t.outputs[0]
    if grey:
        g = m.node("ShaderNodeRGBToBW")
        m.wire(color, g.inputs[0])
        color = g.outputs[0]
    m.set(Roughness=0.9, Specular_IOR_Level=0.3)
    return m.done(color)


# Chairs, beds and kitchen units

def band(name, path, high, thick, material, taper=0.0, tilt=0.0):
    """A bent wooden board that follows a line of points, `high` upright and `thick` deep."""
    b = bmesh.new()
    layer = b.loops.layers.uv.verify()
    rings, run = [], 0.0
    pts = [Vector(p) for p in path]
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = Vector((-d.y, d.x, 0)).normalized()
        up = Vector((0, 0, 1)) + side * tilt
        t = i / (len(pts) - 1)
        h = high * (1 - taper * (2 * t - 1) ** 4)
        ring = []
        for a in range(16):  # a soft rounded rectangle
            ang = math.tau * a / 16
            c, s = math.cos(ang), math.sin(ang)
            u = math.copysign(abs(c) ** 0.45, c) * thick / 2
            v = math.copysign(abs(s) ** 0.45, s) * h / 2
            ring.append((b.verts.new(p + side * u + up * v), v + u))
        if i:
            run += (p - pts[i - 1]).length
        rings.append((ring, run))
    for (r0, l0), (r1, l1) in zip(rings, rings[1:]):
        for a in range(16):
            n = (a + 1) % 16
            f = b.faces.new((r0[a][0], r0[n][0], r1[n][0], r1[a][0]))
            for loop, uv in zip(f.loops, ((r0[a][1], l0), (r0[n][1], l0), (r1[n][1], l1), (r1[a][1], l1))):
                loop[layer].uv = uv
    for r, _ in (rings[0], rings[-1]):
        b.faces.new([v for v, _ in r])
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    o = k.from_bmesh(name, b, material)
    e = o.modifiers.new("Bevel", "BEVEL")
    e.width, e.segments, e.limit_method = 0.003, 3, "ANGLE"
    return o


def taper_leg(name, points, radii, material):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution, curve.use_fill_caps = "3D", 1.0, 8, True
    line = curve.splines.new("BEZIER")
    line.bezier_points.add(len(points) - 1)
    for p, at, r in zip(line.bezier_points, points, radii):
        p.co, p.radius, p.handle_left_type, p.handle_right_type = at, r, "AUTO", "AUTO"
    curve.materials.append(material)
    return k.link(bpy.data.objects.new(name, curve))


def dining_chair(wood, cord):
    """A round-legged chair with a bent back rail and a seat woven from paper cord."""
    out = []
    w, d, z = 0.235, 0.215, 0.44
    for s in (-1, 1):
        out.append(taper_leg("Leg", [(s * (w + .015), -d - .012, 0), (s * w, -d, 0.25), (s * w, -d, z + 0.012)], [.0115, .0165, .0145], wood))
        out.append(taper_leg("Leg", [(s * (w - .01), d + .055, 0), (s * (w - .025), d, 0.30), (s * (w - .025), d + .004, z + .02), (s * (w - .012), d + .065, 0.70)], [.0115, .0165, .0165, .0125], wood))
        out.append(rod("Side rail", (s * w, -d, z - .012), (s * (w - .025), d, z - .012), 0.0105, wood))
        out.append(rod("Stretcher", (s * (w + .003), -d - .002, 0.25), (s * (w - .022), d + .008, 0.22), 0.0085, wood))
    out.append(rod("Front rail", (-w, -d, z - .004), (w, -d, z - .004), 0.0105, wood))
    out.append(rod("Back rail", (-w + .025, d, z - .004), (w - .025, d, z - .004), 0.0105, wood))
    out.append(rod("Stretcher", (-w - .0, -d * .1, 0.236), (w + .0, -d * .1, 0.236), 0.008, wood))
    arc = lambda z_, deep, grow, back: [(math.sin(a) * (w + grow) / math.sin(1.0), d + back - deep * (math.cos(a) - math.cos(1.0)) / (1 - math.cos(1.0)) * -1, z_) for a in [-1.0 + 2.0 * i / 28 for i in range(29)]]
    out.append(band("Top rail", arc(0.715, 0.085, 0.028, 0.055), 0.085, 0.017, wood, 0.35, -0.12))
    out.append(band("Mid rail", arc(0.585, 0.055, -0.026, 0.036), 0.035, 0.013, wood, 0.2, -0.12))
    # The seat: cords run in from each rail and meet along the two diagonals.
    curve = bpy.data.curves.new("Cord seat", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = "3D", 0.0023, 2
    rng = random.Random(5)
    corners = [Vector((-w, -d)), Vector((w, -d)), Vector((w - .025, d)), Vector((-w + .025, d))]
    middle = Vector((0, 0))
    for e in range(4):
        a, b_ = corners[e], corners[(e + 1) % 4]
        n = int((b_ - a).length / 0.0047)
        for i in range(n):
            t = (i + 0.5) / n
            p = a.lerp(b_, t)
            depth = 1 - abs(2 * t - 1)
            q = p.lerp(middle, 1.0) if depth > .999 else (a.lerp(middle, depth) if t < .5 else b_.lerp(middle, depth))
            out_ = (p - middle).normalized()
            line = curve.splines.new("POLY")
            pts = []
            j = rng.uniform(-.0004, .0004)
            top = z + 0.0085
            for s in (0.0, .12, .35, .65, 1.0):
                r = p.lerp(q, s)
                sag = 0.012 * (1 - max(abs(r.x) / w, abs(r.y) / d) ** 2)
                pts.append((r.x, r.y, top - sag + j))
            o_ = Vector((p.x, p.y)) + (p - q).normalized() * 0.010 if (p - q).length > 1e-4 else p
            pts = [(o_.x, o_.y, z - 0.012), (o_.x + (p.x - o_.x) * .15, o_.y + (p.y - o_.y) * .15, z + .001)] + pts
            line.points.add(len(pts) - 1)
            for c, at in zip(line.points, pts):
                c.co = (*at, 1)
    curve.materials.append(cord)
    out.append(k.link(bpy.data.objects.new("Cord seat", curve)))
    out.append(box("Seat filling", -w + .012, w - .012, -d + .008, d - .008, z - .016, z - .008, cord, 0.002))
    return out


def rect_table(wood, long=2.2, wide=1.0, high=0.75, thick=0.032, legs=None):
    """An oak table: a boarded top with softened edges on two broad slab-and-rail legs."""
    out = []
    n = 5
    for i in range(n):
        x0 = -wide / 2 + wide * i / n
        out.append(box("Table board", x0 + .0003, x0 + wide / n - .0003, -long / 2, long / 2, high - thick, high, wood, 0.0012 if 0 < i < n - 1 else 0.004))
    for y in (-long / 2 + 0.32, long / 2 - 0.32):
        for x in (-wide / 2 + 0.14, wide / 2 - 0.14):
            out.append(taper_leg("Table leg", [(x * 1.08, y + math.copysign(.05, y), 0), (x, y, high - thick)], [.024, .034], legs or wood))
        out.append(box("Table rail", -wide / 2 + .12, wide / 2 - .12, y - .016, y + .016, high - thick - .07, high - thick, wood, .003))
    out.append(box("Table beam", -.03, .03, -long / 2 + .32, long / 2 - .32, high - thick - .06, high - thick - .02, wood, .003))
    return out


def bar_stool(wood, pad, high=0.66):
    """A black stool with a low bent back."""
    out = []
    r = 0.165
    out.append(lathe("Stool seat", [(0, high - .028), (r - .02, high - .028), (r, high - .02), (r + .004, high - .008), (r - .004, high), (r * .6, high - .004), (0, high - .010)], (0, 0, 0), pad, 96))
    for sx in (-1, 1):
        for sy in (-1, 1):
            out.append(taper_leg("Stool leg", [(sx * .20, sy * .20, 0), (sx * .12, sy * .12, high - .025)], [.0105, .0145], wood))
    ring = lambda zz, rr: [(rr * math.cos(math.tau * i / 48), rr * math.sin(math.tau * i / 48), zz) for i in range(48)]
    out.append(tube("Foot ring", ring(0.24, 0.232), 0.0075, wood, closed=True))
    arc = [(math.sin(a) * .185, math.cos(a) * .185, high + .15) for a in [-1.05 + 2.1 * i / 20 for i in range(21)]]
    out.append(band("Stool back", arc, 0.06, 0.014, wood, 0.3, -0.08))
    for s in (-.85, .85):
        out.append(rod("Stool post", (math.sin(s) * .150, math.cos(s) * .150, high - .015), (math.sin(s) * .183, math.cos(s) * .183, high + .14), .007, wood))
    return out


def linear_lamp(metal, light, long, z, ceiling=k.CEILING):
    """One slim black bar on two thin wires, its lit side facing down."""
    out = [box("Lamp bar", -.016, .016, -long / 2, long / 2, z, z + .042, metal, .003),
           box("Lamp strip", -.010, .010, -long / 2 + .01, long / 2 - .01, z - .001, z + .001, light, 0),
           box("Ceiling plate", -.022, .022, -.18, .18, ceiling - .022, ceiling, metal, .003)]
    for y, c in ((-long * .36, -.15), (long * .36, .15)):
        out.append(rod("Wire", (0, y, z + .04), (0, c, ceiling - .02), .0009, metal))
    return out


def dome_pendant(metal, inside, z, r=0.15, ceiling=k.CEILING):
    p = [(r, 0), (r * .985, .03), (r * .90, .075), (r * .70, .115), (r * .40, .14), (.028, .152), (.022, .160), (.020, .20), (0, .202)]
    out = [lathe("Pendant", p, (0, 0, z), metal, 96, thickness=.0018)]
    out.append(lathe("Pendant inside", [(a * .985, b_ - .0024) for a, b_ in p[:6]] + [(0, .148)], (0, 0, z), inside, 96))
    k_ = 0.045
    out.append(lathe("Bulb", [(0, .035), (k_ * .7, .048), (k_, .08), (k_ * .7, .112), (.012, .14)], (0, 0, z), k.solid("Opal bulb", "#e6e3dc", .4), 48))
    out.append(rod("Cable", (0, 0, z + .2), (0, 0, ceiling), .0025, metal))
    out.append(lathe("Rose", [(0, -.024), (.04, -.024), (.045, -.02), (.045, 0)], (0, 0, ceiling), metal, 64))
    return out


def tumbler(at, glass, r=.032, high=.085, tea=None, level=.6):
    p = [(0, .004), (r * .80, .004), (r * .86, .008), (r - .0018, high), (r - .0008, high + .0008), (r, high), (r * .89, .003), (r * .82, 0), (0, 0)]
    out = [lathe("Glass", p, at, glass, 64, subdivide=1)]
    if tea:
        q = r * (.86 + .14 * level) - .0022
        out.append(lathe("Tea", [(0, .0048), (r * .80, .0048), (r * .855, .009), (q, high * level), (0, high * level)], at, tea, 64, subdivide=1))
    return out


# Carved plaster

def star_panel(name, wide, high, material, cell=0.24, deep=0.012, step=0.0032):
    """A panel of plaster carved with the eight-pointed star and cross. Faces -y, its base at z = 0."""
    nx, nz = int(wide / step), int(high / step)
    x = np.linspace(-wide / 2, wide / 2, nx + 1)
    z = np.linspace(0, high, nz + 1)
    X, Z = np.meshgrid(x, z, indexing="ij")
    u = ((X / cell + 0.5) % 1.0) - 0.5
    v = ((Z / cell + 0.5 - (high / cell % 1.0) / 2) % 1.0) - 0.5
    a, b_ = np.abs(u), np.abs(v)
    s = 0.355
    square = np.maximum(a, b_) - s
    diamond = (a + b_) / math.sqrt(2) - s
    star = np.minimum(square, diamond) * cell            # eight-pointed star: two squares together
    inner = np.minimum(np.maximum(a, b_) - s * .52, (a + b_) / math.sqrt(2) - s * .52) * cell
    dot = (np.hypot(u, v) - .085) * cell
    groove = lambda d, w: np.clip(1 - np.abs(d) / w, 0, 1) ** 0.7
    h = 1.0 - 0.85 * groove(star, .0065) - 0.55 * groove(inner, .005)
    h -= 0.45 * np.clip(-dot / .006, 0, 1)
    h -= 0.30 * np.clip(star / .004, 0, 1)               # the crosses between the stars lie deeper
    h += 0.10 * np.cos(np.arctan2(v, u) * 8) * np.clip((-star) / .02, 0, 1) * np.clip(inner / .006, 0, 1)
    rng = np.random.default_rng(3)
    h += rng.normal(0, .012, h.shape)
    edge = np.minimum(np.minimum(X + wide / 2, wide / 2 - X), np.minimum(Z, high - Z))
    h = np.where(edge < .02, 1.15, h)                    # a plain raised border
    co = np.stack([X, -h * deep, Z], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(nx), np.arange(nz), indexing="ij")
    n = nz + 1
    q = np.stack([i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1], -1).reshape(-1, 4)
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(co))
    mesh.vertices.foreach_set("co", co.ravel())
    mesh.loops.add(q.size)
    mesh.loops.foreach_set("vertex_index", q.ravel())
    mesh.polygons.add(len(q))
    mesh.polygons.foreach_set("loop_start", np.arange(0, q.size, 4))
    mesh.update()
    mesh.shade_smooth()
    mesh.materials.append(material)
    t = .018
    frame = [box(name, -wide / 2 - t, wide / 2 + t, -deep * 1.5, 0, *zz, material, .002) for zz in ((-t, 0), (high, high + t))]
    frame += [box(name, *xx, -deep * 1.5, 0, 0, high, material, .002) for xx in ((-wide / 2 - t, -wide / 2), (wide / 2, wide / 2 + t))]
    return [k.link(bpy.data.objects.new(name, mesh))] + frame


def lantern(brass, light, z, r=0.13, high=0.34, ceiling=k.CEILING):
    """A pierced brass lantern: a bellied shape cut with rows of small diamonds."""
    m = k.Mat("Pierced brass")
    m.set(Metallic=1.0)
    uv = m.node("ShaderNodeSeparateXYZ")
    m.wire(m.node("ShaderNodeTexCoord").outputs["Object"], uv.inputs[0])
    turn = m.math("DIVIDE", m.math("ARCTAN2", uv.outputs[1], uv.outputs[0]), math.tau)
    row = m.math("DIVIDE", uv.outputs[2], .024)
    odd = m.math("MULTIPLY", m.math("MODULO", m.math("FLOOR", row), 2.0), .5)
    a = m.math("ABSOLUTE", m.math("SUBTRACT", m.math("FRACT", m.math("ADD", m.math("ADD", m.math("MULTIPLY", turn, 28), 40), odd)), .5))
    b_ = m.math("ABSOLUTE", m.math("SUBTRACT", m.math("FRACT", row), .5))
    hole = m.math("GREATER_THAN", .31, m.math("ADD", a, b_))
    inside = m.math("MULTIPLY", m.math("GREATER_THAN", uv.outputs[2], .03), m.math("GREATER_THAN", high * .86, uv.outputs[2]))
    m.wire(m.math("SUBTRACT", 1.0, m.math("MULTIPLY", hole, inside)), m.shader.inputs["Alpha"])
    m.done(m.tinted("#7D6E52", m.around(m.noise(9, 4), 1, .15)), m.around(m.noise(14, 5), .36, .12))
    prof = [(r * .35, 0), (r * .62, high * .06), (r * .92, high * .22), (r, high * .38), (r * .90, high * .56), (r * .62, high * .74), (r * .34, high * .86), (r * .22, high * .93), (r * .20, high)]
    out = [lathe("Lantern", prof, (0, 0, z), m.m, 128, subdivide=2)]
    out.append(lathe("Lantern bulb", [(0, high * .28), (.022, high * .33), (.028, high * .42), (.02, high * .5), (0, high * .54)], (0, 0, z), light, 32))
    out.append(lathe("Lantern cap", [(r * .24, high * .985), (r * .24, high * 1.01), (r * .06, high * 1.06), (0, high * 1.07)], (0, 0, z), brass, 64))
    n = int((ceiling - z - high * 1.05) / .022)
    for i in range(n):  # the chain
        c = z + high * 1.05 + .011 + i * .022
        ring = [((.0065 * math.cos(q)), 0, .0135 * math.sin(q)) for q in [math.tau * j / 14 for j in range(14)]]
        out += k.group([tube("Chain", ring, .0014, brass, closed=True, resolution=2)], (0, 0, c), 90 * (i % 2))
    out.append(lathe("Rose", [(0, -.02), (.038, -.02), (.045, -.012), (.045, 0)], (0, 0, ceiling), brass, 64))
    return out


# A Moroccan bench, a kitchen run, bedroom pieces

def bench(long, plinth, cloth, back, count, backs, seed=1, deep=0.74, off=0.10, start=0.0):
    """A low bench along a wall: plinth, separate mattresses, loose back cushions. The wall is
    at y = 0 and the bench runs along x about the origin."""
    rng = random.Random(seed)
    out = [box("Bench plinth", -long / 2 + .002, long / 2 - .002, -off - deep + .05, -off, 0.03, .215, plinth, .003),
           box("Bench foot", -long / 2 + .02, long / 2 - .02, -off - deep + .09, -off - .02, 0, .03, plinth, 0)]
    wide = long / count
    for i in range(count):
        x = -long / 2 + wide * (i + .5)
        out += soft("mattress110", cloth, (x, -off - deep / 2, .27), rng.uniform(-.4, .4) + 180 * (i % 2), ((wide - .006) / 1.095, deep / .735, .60))
    if backs:
        span = long - 2 * start
        w = span / backs
        for i in range(backs):
            x = -long / 2 + start + w * (i + .5)
            out += soft(rng.choice(("salonback", "salonback2")), back, (x + rng.uniform(-.01, .01), -off - .115 + rng.uniform(-.012, .012), .595), rng.uniform(-2, 2),
                        ((w - .008) / .73, .92, .62), tilt=90 - rng.uniform(8, 13), roll=rng.uniform(-1.2, 1.2))
    return out


def pouf(cloth, r=.27, high=.36):
    p = [(0, 0), (r * .8, 0), (r * .93, .02), (r, high * .28), (r * 1.01, high * .5), (r, high * .74), (r * .93, high * .93), (r * .80, high * .99), (r * .4, high * 1.015), (0, high * 1.02)]
    return [lathe("Pouf", p, (0, 0, 0), cloth, 96)]


def side_table(top, leg, r=.23, high=.48):
    p = lambda a, z, th: [(0, z), (a - .004, z), (a, z + .004), (a, z + th - .004), (a - .004, z + th), (0, z + th)]
    return [lathe("Side top", p(r, high - .022, .022), (0, 0, 0), top, 96, subdivide=0), lathe("Side foot", p(r * .72, 0, .014), (0, 0, 0), leg, 96, subdivide=0),
            rod("Side stem", (0, 0, .01), (0, 0, high - .02), .013, leg)]
