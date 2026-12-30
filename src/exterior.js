// The outside of the house in the style of the realistic pictures: split stone and cedar on
// the outer walls, dark overhanging roofs, a taller roof over the entrance and wall lamps.
// The drawing has none of this. It is our own design, from tools/render/villa.py, and only
// styles with `clad: true` wear it. Positions are plan metres.
import * as THREE from '../vendor/three/three.module.js';
import { Batch } from './batch.js';
import { fadeWithLamps } from './lamps.js';

const EAVES = 0.75; // how far the roof reaches past the walls
const ROOF = 0.32; // height of its edge
const LIFT = 1.05; // how much taller the entrance is
const PORCH = [9, 13]; // the entrance: x from, x to
const HIGH = [8.25, 13.75, 1.2, 7.5]; // the roof over it
const OPEN = [[8.95, 11.35, -5, 5.7], [11.3, 13.05, -5, 4.7]]; // where the low roof leaves room for it
export const ENTRANCE = 'Villa Entrance'; // the room under the tall roof

// Outer faces with something other than plaster: which way they run, where, and how far.
const CLAD = [
  { material: 'stone', alongX: true, at: 2.4, from: 4.6, to: 9 },
  { material: 'stone', alongX: false, at: 4.6, from: 2.4, to: 11.4 },
  { material: 'stone', alongX: false, at: 9, from: 2.4, to: 5.6 },
  { material: 'cedar', alongX: true, at: 4.6, from: 11.3, to: 13 },
];

// The walls that carry the tall roof, above the ordinary ceiling.
const UPPER = [[9, 13, 6.8, 7], [13, 13.2, 3.4, 7], [9, 11.3, 5.6, 5.8], [11.3, 13, 4.6, 4.8], [11.3, 11.5, 4.6, 5.8]];
const FIN = [8.8, 9, 2.4, 7]; // the stone wall that rises beside the front door

// Up and down lights: x, y of the wall face, and the way it looks.
const LAMPS = [
  { x: 5.25, y: 2.4, face: [0, -1] }, { x: 8.4, y: 2.4, face: [0, -1] },
  { x: 13.8, y: 3.4, face: [0, -1] }, { x: 17.1, y: 3.4, face: [0, -1] },
  { x: 9, y: 3.6, face: [1, 0] },
];
const LAMP_HEIGHT = 1.62;

const near = (a, b) => Math.abs(a - b) < 0.01;
const grow = ([x0, x1, y0, y1], by) => [x0 - by, x1 + by, y0 - by, y1 + by];
const holds = ([x0, x1, y0, y1], x, y) => x > x0 && x < x1 && y > y0 && y < y1;

// The material for a bit of an outer face, or null for plain plaster.
export function claddingAt(mats, alongX, at, along) {
  if (!mats.style.clad) return null;
  const found = CLAD.find(c => c.alongX === alongX && near(c.at, at) && along > c.from && along < c.to);
  return found ? mats[found.material] : null;
}

// One shape out of many overlapping rectangles, minus `holes`: its level parts and its rim.
function outline(rects, holes) {
  const cutsOf = i => [...new Set([...rects, ...holes].flatMap(r => [r[i], r[i + 1]]))].sort((a, b) => a - b);
  const [xs, ys] = [cutsOf(0), cutsOf(2)];
  const filled = (i, j) => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= ys.length - 1) return false;
    const [x, y] = [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2];
    return rects.some(r => holds(r, x, y)) && !holes.some(r => holds(r, x, y));
  };
  const parts = [];
  const rim = [];
  for (let j = 0; j < ys.length - 1; j++) {
    for (let i = 0; i < xs.length - 1; i++) {
      if (!filled(i, j)) continue;
      const cell = [xs[i], xs[i + 1], ys[j], ys[j + 1]];
      parts.push(cell);
      if (!filled(i - 1, j)) rim.push({ alongX: false, at: cell[0], from: cell[2], to: cell[3], facing: -1 });
      if (!filled(i + 1, j)) rim.push({ alongX: false, at: cell[1], from: cell[2], to: cell[3], facing: 1 });
      if (!filled(i, j - 1)) rim.push({ alongX: true, at: cell[2], from: cell[0], to: cell[1], facing: -1 });
      if (!filled(i, j + 1)) rim.push({ alongX: true, at: cell[3], from: cell[0], to: cell[1], facing: 1 });
    }
  }
  return { parts, rim };
}

// A flat roof: dark on top and along its edge, with cedar boards underneath.
function addRoof(batch, mats, { parts, rim }, low) {
  const high = low + ROOF;
  for (const part of parts) {
    const lapped = grow(part, 0.004); // parts that only touch let dots of light through
    batch.level(mats.roof, lapped, high - 0.03, 1);
    batch.level(mats.soffit, lapped, low, -1);
  }
  for (const { alongX, at, from, to, facing } of rim) {
    batch.upright(mats.roof, alongX, at, from, to, low - 0.012, high - 0.03, facing);
    // The metal cap on the edge stands out a little, which draws a fine line of light.
    const lip = [Math.min(at, at + facing * 0.025) - 0.02, Math.max(at, at + facing * 0.025)];
    batch.box(mats.roof, alongX ? [from - 0.025, to + 0.025, ...lip] : [...lip, from - 0.025, to + 0.025], high - 0.05, high);
  }
}

let fan = null;
// The light of one lamp on the wall above and below it: a soft fan each way.
function fanMaterial() {
  if (fan) return fan;
  const [w, h] = [128, 256];
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const c = canvas.getContext('2d');
  const picture = c.createImageData(w, h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const up = Math.abs(j - h / 2) / (h / 2) - 0.09; // from the lamp's end outwards
      const side = (i - w / 2) / (w / 2);
      const spread = 0.12 + up * 0.75;
      const light = up < 0 ? 0 : Math.exp(-((side / spread) ** 2) * 2.2) * Math.exp(-up * 3.4) * Math.min(1, up * 25) * (1 - up);
      picture.data.set([255 * light, 205 * light, 140 * light, 255], (j * w + i) * 4);
    }
  }
  c.putImageData(picture, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  fan = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 });
  fadeWithLamps(fan, 1.1);
  return fan;
}

function addLamps(group, batch, mats) {
  for (const { x, y, face: [fx, fy] } of LAMPS) {
    const [halfX, halfY] = fy ? [0.045, 0.04] : [0.04, 0.045];
    const [cx, cy] = [x + fx * 0.05, y + fy * 0.05];
    batch.box(mats.frame, [cx - halfX, cx + halfX, cy - halfY, cy + halfY], LAMP_HEIGHT - 0.11, LAMP_HEIGHT + 0.11);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.3), fanMaterial());
    glow.position.set(x + fx * 0.012, LAMP_HEIGHT, -(y + fy * 0.012));
    glow.rotation.y = Math.atan2(fx, -fy);
    glow.raycast = () => {};
    glow.userData.noAO = true;
    group.add(glow);
  }
}

// Fills `roof` with everything above the walls, and `walls` with the lamps on them.
export function addExterior(floor, ceiling, mats, { roof, walls }) {
  const covered = [...floor.rooms, ...(floor.patches ?? [])].flatMap(r => r.rects).concat(floor.walls.map(w => w.r));
  const courts = (floor.courts ?? []).flatMap(c => c.rects);
  const low = new Batch();
  addRoof(low, mats, outline(covered.map(r => grow(r, EAVES)), [...courts, ...OPEN]), ceiling - 0.003);
  low.addTo(roof, { solid: false });
  roof.children.forEach(m => { m.userData.eaves = true; });

  const tall = new Batch();
  const top = ceiling + LIFT;
  addRoof(tall, mats, outline([HIGH], []), top);
  for (const r of UPPER) tall.box(mats.outside, r, ceiling - 0.02, top);
  tall.box(mats.stone, FIN, ceiling, top);
  tall.upright(mats.cedar, true, 4.598, 11.3, PORCH[1], ceiling - 0.02, top, -1);
  tall.addTo(roof, { solid: false });

  const fittings = new Batch();
  const lamps = new THREE.Group();
  addLamps(lamps, fittings, mats);
  fittings.addTo(lamps, { solid: false });
  walls.add(lamps);
}
