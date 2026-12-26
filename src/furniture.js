// Turns a design item into something to put in the scene.
//
// buildFurniture answers at once. Pieces made in code are complete straight away;
// pieces that come from a model file show a soft stand-in until the file arrives.
// Sizes come from the catalogue, so they are right before anything has loaded.
import * as THREE from '../vendor/three/three.module.js';
import { RoundedBoxGeometry } from '../vendor/three/jsm/geometries/RoundedBoxGeometry.js';
import { borrow, release, sizeOf } from './furniture/shapes.js';
import { isTint, plainName, surface, tinted } from './furniture/surfaces.js';

export { loading } from './furniture/loading.js';

const LAMPS = new Set(['shade', 'bulb']);
const SEE_THROUGH = new Set(['glass', 'water']);

let standInParts = null;

// One soft box shared by every piece that is still loading.
function standIn({ w, d, h }) {
  standInParts ??= {
    geometry: new RoundedBoxGeometry(1, 1, 1, 3, 0.06),
    material: new THREE.MeshStandardMaterial({ color: '#d8d1c4', roughness: 0.95 }),
  };
  const mesh = new THREE.Mesh(standInParts.geometry, standInParts.material);
  mesh.scale.set(w, h, d);
  mesh.position.y = h / 2;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// Which material a part gets. Recoloured ones belong to this piece alone.
function materialFor(part, color, owned) {
  if (part.material) return part.material;
  if (!color || !isTint(part.name)) return surface(plainName(part.name));
  const own = tinted(plainName(part.name), color);
  owned.push(own.release);
  return own.material;
}

function meshesOf(shape, color, owned) {
  return shape.parts.map(part => {
    const name = part.name && plainName(part.name);
    const mesh = new THREE.Mesh(part.geometry, materialFor(part, color, owned));
    mesh.castShadow = !SEE_THROUGH.has(name) && !name?.startsWith('rug');
    mesh.receiveShadow = true;
    if (LAMPS.has(name)) mesh.userData.lamp = true;
    return mesh;
  });
}

export function buildFurniture(item) {
  const group = new THREE.Group();
  const shape = borrow(item);
  const owned = [];
  const show = () => {
    group.clear();
    group.add(...meshesOf(shape, item.color, owned));
  };
  if (shape.parts) {
    show();
  } else {
    group.add(standIn(sizeOf(item)));
    shape.waiting.add(show);
  }
  // Undoes everything above. Safe to call more than once.
  group.userData.release = () => {
    group.userData.release = null;
    shape.waiting.delete(show);
    owned.forEach(free => free());
    release(shape);
  };
  group.position.set(item.x, 0, -item.y);
  group.rotation.y = THREE.MathUtils.degToRad(item.rot ?? 0);
  return group;
}

// Frees what only this piece used. Shared shapes and materials stay for the others.
export function disposeFurniture(group) {
  group.userData.release?.();
}

// Local outline before rotation: { x0, x1, z0, z1, h }. Front is +z.
export function boundsOf(item) {
  const { w, d, h } = sizeOf(item);
  return { x0: -w / 2, x1: w / 2, z0: -d / 2, z1: d / 2, h };
}

// The plan rectangle an item covers, [x0, x1, y0, y1], and its height.
export function footprintOf(item) {
  const b = boundsOf(item);
  const a = THREE.MathUtils.degToRad(item.rot ?? 0);
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  const xs = [];
  const ys = [];
  for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) {
    xs.push(item.x + x * cos + z * sin);
    ys.push(item.y + x * sin - z * cos);
  }
  return { rect: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], height: b.h };
}

// A potted plant for places that are not part of the design, such as the courts.
export function plant(g, scale = 1) {
  const p = buildFurniture({ type: 'plant', x: 0, y: 0 });
  p.scale.setScalar(scale);
  g.add(p);
}
