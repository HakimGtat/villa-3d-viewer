// Shapes shared between identical pieces. Six dining chairs use one shape; when the
// last piece using a shape is gone, its memory on the graphics card is freed.
import { CATALOG } from '../catalog.js';
import { bedroom } from './bedroom.js';
import { decor } from './decor.js';
import { Kit } from './kit.js';
import { lighting } from './lighting.js';
import { loading } from './loading.js';
import { fitted, loadModel } from './models.js';
import { seating } from './seating.js';
import { service } from './service.js';
import { tables } from './tables.js';

const BUILDERS = { ...seating, ...tables, ...bedroom, ...service, ...lighting, ...decor };
const shapes = new Map();

// The real size of an item: its own w and d if it has them, else the catalogue's. Lights
// that hang are as tall as the room (see furnish.js).
export function sizeOf(item) {
  const c = CATALOG[item.type];
  if (!c) throw new Error(`Unknown furniture type: ${item.type}`);
  return { w: item.w ?? c.w, d: item.d ?? c.d, h: item.ceiling ?? c.h };
}

function buildInCode(type, size) {
  const kit = new Kit();
  BUILDERS[type](kit, size);
  return kit.finish();
}

// Borrows the shape for an item. `shape.parts` is null while its model is loading;
// `shape.waiting` holds what to call once it is there. Give it back with `release`.
export function borrow(item) {
  const size = sizeOf(item);
  const key = `${item.type}|${size.w}|${size.d}|${size.h}`;
  let shape = shapes.get(key);
  if (!shape) {
    shape = { key, users: 0, parts: null, waiting: new Set() };
    shapes.set(key, shape);
    const { model } = CATALOG[item.type];
    if (model) fetchParts(shape, item.type, size);
    else shape.parts = buildInCode(item.type, size);
  }
  shape.users++;
  return shape;
}

async function fetchParts(shape, type, size) {
  const { model: file, turn, tall = size.h } = CATALOG[type];
  const parts = await loadModel(file);
  // Nobody wants it any more, or the download failed and the stand-in stays.
  if (!parts || !shape.users) return;
  shape.parts = fitted(parts, { w: size.w, d: size.d, h: tall }, turn);
  for (const p of shape.parts) p.geometry.translate(0, size.h - tall, 0);
  for (const show of shape.waiting) show();
  shape.waiting.clear();
  loading.dispatchEvent(new CustomEvent('modelloaded', { detail: { file } }));
}

export function release(shape) {
  shape.users--;
  if (shape.users) return;
  shapes.delete(shape.key);
  shape.parts?.forEach(p => p.geometry.dispose());
}
