// Keeps the furniture meshes of a floor in step with the design's item list.
import * as THREE from '../vendor/three/three.module.js';
import { CATALOG } from './catalog.js';
import { buildFurniture, disposeFurniture, footprintOf } from './furniture.js';

// Without a ceiling to measure, lights hang from this height.
const HANG_HEIGHT = 2.4;

// Everything that needs a new mesh when it changes; position and rotation do not.
const shapeOf = i => `${i.type}|${i.w}|${i.d}|${i.color}|${i.ceiling}`;

// The surfaces that lamps and vases can stand on.
function surfacesOf(items) {
  return items.filter(i => CATALOG[i.type].top).map(i => ({ rect: footprintOf(i).rect, top: CATALOG[i.type].top + (i.lift ?? 0) }));
}

// The group of ceilings also holds lamps and cornices; the ceiling itself is the flat one.
function ceilingOf(built) {
  for (const mesh of built.ceilings.children) {
    const box = new THREE.Box3().setFromObject(mesh);
    if (box.max.y - box.min.y < 0.001) return box.max.y - built.group.position.y;
  }
  return HANG_HEIGHT;
}

// How far above the floor an item belongs: on the table below it, or on the floor.
function heightOf(item, surfaces) {
  const { rests } = CATALOG[item.type];
  if (!rests) return 0;
  const below = surfaces.filter(({ rect: r }) => item.x > r[0] && item.x < r[1] && item.y > r[2] && item.y < r[3]);
  return Math.max(0, ...below.map(s => s.top));
}

// Pieces lifted higher than a person can be walked under.
export const HEADROOM = 1.95;
export const inTheWay = footprint => footprint.low < HEADROOM;

export function syncFurniture(built, items) {
  const keep = new Set(items.map(i => i.id));
  for (const [id, mesh] of built.items) {
    if (keep.has(id)) continue;
    built.items.delete(id);
    mesh.removeFromParent();
    disposeFurniture(mesh);
  }
  const surfaces = surfacesOf(items);
  const ceiling = ceilingOf(built);
  for (const own of items) {
    // Lights keep their height above the floor and get a cord as long as the ceiling asks for.
    // Curtains are cut to fit under a low one.
    const { hangs, h } = CATALOG[own.type];
    const item = hangs || h > ceiling ? { ...own, ceiling } : own;
    let mesh = built.items.get(item.id);
    if (mesh && mesh.userData.shape !== shapeOf(item)) {
      mesh.removeFromParent();
      disposeFurniture(mesh);
      mesh = null;
    }
    if (!mesh) {
      mesh = buildFurniture(item);
      mesh.userData.shape = shapeOf(item);
      mesh.userData.itemId = item.id;
      built.items.set(item.id, mesh);
      built.furniture.add(mesh);
    }
    const rest = heightOf(item, surfaces);
    mesh.userData.rest = rest; // where it would be without `lift`
    mesh.position.set(item.x, rest + (item.lift ?? 0), -item.y);
    mesh.rotation.y = THREE.MathUtils.degToRad(item.rot);
  }
  Object.assign(built, footprintsOf(items));
}

// What the layout check needs to know about furniture: pieces on the walls and on the floor.
export function footprintsOf(items) {
  const hung = items.filter(i => CATALOG[i.type].loose && CATALOG[i.type].wall).map(i => ({ type: i.type, ...footprintOf(i) }));
  const footprints = items.filter(i => !CATALOG[i.type].loose).map(i => {
    const { rect, height } = footprintOf(i);
    const low = i.lift ?? 0;
    return { id: i.id, type: i.type, rect, low, height: low + height };
  });
  return { hung, footprints };
}
