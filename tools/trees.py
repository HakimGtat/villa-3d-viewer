"""Makes plants/tree-light.glb, a light copy of plants/tree.glb for trees further away.

Keeps some of the leaf cards, enlarged to fill the gaps, and simplifies the wood.
Run: blender -b --python tools/trees.py"""
import random
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

PLANTS = Path(__file__).resolve().parents[1] / "plants"
CARDS, WOOD = 2400, 700  # how many leaf cards and wood triangles stay

random.seed(3)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(PLANTS / "tree.glb"))
leaves, wood = (bpy.data.objects[n] for n in ("leaves", "wood"))

bm = bmesh.new()
bm.from_mesh(leaves.data)
cards, seen = [], set()
for face in bm.faces:
    if face in seen:
        continue
    card = {face} | {f for v in face.verts for f in v.link_faces}
    seen |= card
    cards.append(card)
random.shuffle(cards)
grow = (len(cards) / CARDS) ** 0.5 * 1.25
for card in cards[:CARDS]:
    corners = {v for f in card for v in f.verts}
    middle = sum((v.co for v in corners), Vector()) / len(corners)
    for v in corners:
        v.co = middle + (v.co - middle) * grow
bmesh.ops.delete(bm, geom=[f for card in cards[CARDS:] for f in card], context="FACES")
bm.to_mesh(leaves.data)

# Only the trunk and its big branches: the twigs are hidden by the leaves.
bm = bmesh.new()
bm.from_mesh(wood.data)
bm.faces.ensure_lookup_table()
twigs, seen = [], set()
for face in bm.faces:
    if face in seen:
        continue
    part, todo = {face}, [face]
    while todo:
        for v in todo.pop().verts:
            for f in v.link_faces:
                if f not in part:
                    part.add(f)
                    todo.append(f)
    seen |= part
    if len(part) < 100:
        twigs += part
bmesh.ops.delete(bm, geom=twigs, context="FACES")
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-3)
bm.to_mesh(wood.data)
bpy.context.view_layer.objects.active = wood
# The scan is full of loose edges, which cannot be simplified, so cast it as one solid first.
wood.select_set(True)
solid = wood.modifiers.new("solid", "REMESH")
solid.mode, solid.voxel_size = "VOXEL", 0.007
bpy.ops.object.modifier_apply(modifier="solid")
wood.modifiers.new("triangles", "TRIANGULATE")
bpy.ops.object.modifier_apply(modifier="triangles")
simpler = wood.modifiers.new("simpler", "DECIMATE")
simpler.ratio = WOOD / len(wood.data.polygons)
bpy.ops.object.modifier_apply(modifier="simpler")
bpy.ops.object.shade_smooth()
if not wood.data.color_attributes:
    wood.data.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
for corner in wood.data.color_attributes[0].data:
    corner.color = (0.8, 0.8, 0.8, 1)
print("TREE", len(leaves.data.polygons), len(wood.data.polygons))
bpy.ops.export_scene.gltf(filepath=str(PLANTS / "tree-light.glb"), export_format="GLB", export_materials="NONE",
                          export_vertex_color="ACTIVE", export_all_vertex_colors=True)
