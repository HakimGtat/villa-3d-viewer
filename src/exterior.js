// The outside of the house as the architect drew it: white plaster blocks of different
// heights, window niches with beige panels and dark frames, a canopy over the entrance, a
// terrace with steps, wall lamps and lines of light. Other houses can have a pitched roof. All sizes are in `outside` in the
// house's data file. Every part is optional but `ground` and `blocks`. Heights count from the floor indoors.
import * as THREE from '../vendor/three/three.module.js';
import { Batch } from './batch.js';
import { fadeWithLamps, shineAtNight } from './lamps.js';
import { openingHeights, wallFrame } from './walls.js';

const FOOT = 0.1; // how far everything reaches below the ground
const PARAPET = 0.2; // thickness of the walls round the roofs
const DECK = 0.28; // the roof itself, above the ceiling
const COPING = { height: 0.035, reach: 0.02 }; // the dark metal on top of the walls
const FASCIA = 0.16; // the board along the edge of a pitched roof
const EDGE = { width: 0.045, depth: 0.03 }; // the dark frame round a panel
const PLATE = 0.012; // thickness of a coloured panel
const LAMP_HEIGHT = 1.6;

const near = (a, b) => Math.abs(a - b) < 0.01;
const holds = ([x0, x1, y0, y1], x, y) => x > x0 && x < x1 && y > y0 && y < y1;

// Whether a place has its own canopy, which then takes the place of a ceiling.
export const underCanopy = (floor, [x0, x1, y0, y1]) =>
  !!floor.outside?.canopies?.some(c => c.rects.some(r => holds(r, (x0 + x1) / 2, (y0 + y1) / 2)));

// One shape out of many overlapping rectangles: its parts and its rim.
function outline(rects) {
  const cutsOf = i => [...new Set(rects.flatMap(r => [r[i], r[i + 1]]))].sort((a, b) => a - b);
  const [xs, ys] = [cutsOf(0), cutsOf(2)];
  const filled = (i, j) => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= ys.length - 1) return false;
    return rects.some(r => holds(r, (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2));
  };
  const parts = [];
  const rim = [];
  for (let j = 0; j < ys.length - 1; j++) {
    for (let i = 0; i < xs.length - 1; i++) {
      if (!filled(i, j)) continue;
      const [x0, x1, y0, y1] = [xs[i], xs[i + 1], ys[j], ys[j + 1]];
      parts.push([x0, x1, y0, y1]);
      if (!filled(i - 1, j)) rim.push([x0, x0 + PARAPET, y0, y1]);
      if (!filled(i + 1, j)) rim.push([x1 - PARAPET, x1, y0, y1]);
      if (!filled(i, j - 1)) rim.push([x0, x1, y0, y0 + PARAPET]);
      if (!filled(i, j + 1)) rim.push([x0, x1, y1 - PARAPET, y1]);
    }
  }
  return { parts, rim };
}

const pictures = new Map();
// Light on a wall, drawn once: `shape(side, up)` gives its strength, side -1..1, up 0..1.
function lightMaterial(name, most, shape) {
  if (pictures.has(name)) return pictures.get(name);
  const [w, h] = [128, 256];
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const c = canvas.getContext('2d');
  const picture = c.createImageData(w, h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const light = shape((i + 0.5 - w / 2) / (w / 2), 1 - (j + 0.5) / h);
      picture.data.set([255 * light, 214 * light, 158 * light, 255], (j * w + i) * 4);
    }
  }
  c.putImageData(picture, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 });
  fadeWithLamps(material, most);
  pictures.set(name, material);
  return material;
}

// The narrow beams of a lamp, one up and one down.
const beam = (side, up) => {
  const along = Math.abs(up - 0.5) * 2 - 0.05;
  if (along < 0) return 0;
  const spread = 0.05 + along * 0.95;
  return Math.exp(-((side / spread) ** 4) * 1.6) * Math.exp(-along * 2.9) * Math.min(1, along * 22) * (1 - along) ** 0.6;
};
// What a line of light at the top throws down the wall under it.
const wash = (side, up) => Math.min(1, (1 - Math.abs(side)) * 9) * Math.exp(-(1 - up) * 3.6) * Math.min(1, up * 4);

// A sheet of light on a wall. face: the way the wall looks, in plan directions.
function lightSheet(group, material, x, y, [fx, fy], h, wide, tall) {
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), material);
  sheet.position.set(x + fx * 0.02, h, -(y + fy * 0.02));
  sheet.rotation.y = Math.atan2(fx, -fy);
  sheet.raycast = () => {};
  sheet.userData.noAO = true;
  group.add(sheet);
}

let sheers = null;
// The cloth itself, and the lamplight in it.
function sheerMaterials() {
  if (sheers) return sheers;
  const fold = (x, up) => {
    const wave = Math.sin(x * 19 * Math.PI) * 0.5 + Math.sin(x * 34 * Math.PI + 2) * 0.3 + Math.sin(x * 8 * Math.PI + 1) * 0.2;
    return 0.8 + 0.16 * wave - 0.1 * (1 - up);
  };
  const lamp = lightMaterial('sheer', 1.05, fold);
  lamp.map.wrapS = THREE.RepeatWrapping;
  const cloth = new THREE.MeshStandardMaterial({ map: lamp.map, color: '#c9d6ea', roughness: 1 });
  sheers = [cloth, lamp];
  return sheers;
}

let strip = null;
function stripMaterial() {
  if (strip) return strip;
  strip = new THREE.MeshStandardMaterial({ color: '#efe6d6', roughness: 0.5, emissive: '#ffd9a2', emissiveIntensity: 0.6 });
  shineAtNight(strip);
  return strip;
}

// Upright lines of light on a wall, as [x, y, from, to]. They face plan +x.
export function addLines(group, lines) {
  const batch = new Batch();
  const glow = lightMaterial('line', 1.5, (side, up) => Math.exp(-Math.abs(side) * 3.4) * Math.min(1, (1 - Math.abs(side)) * 3) * Math.min(1, up * 8, (1 - up) * 8));
  for (const [x, y, h0, h1] of lines) {
    batch.box(stripMaterial(), [x, x + 0.02, y - 0.02, y + 0.02], h0, h1);
    lightSheet(group, glow, x, y, [1, 0], (h0 + h1) / 2, 2.2, h1 - h0 + 0.5);
  }
  batch.addTo(group, { solid: false, shadow: false });
}

class Outside {
  constructor(floor, params, height, mats, b) {
    Object.assign(this, { floor, params, height, mats, b, plan: floor.outside });
    this.ground = this.plan.ground - FOOT;
    this.shift = params.ceiling - params.drawnCeiling; // everything above the ceiling moves with it
    this.low = new Batch(); // stays when the roof is off
    this.high = new Batch();
    this.lights = new THREE.Group();
    this.highLights = new THREE.Group();
  }

  up(h) { return h > this.params.drawnCeiling - 0.3 ? h + this.shift : h; }

  // A solid from h0 to h1. The bit above the ceiling comes off with the roof.
  put(material, r, h0, h1) {
    this.low.box(material, r, h0, Math.min(h1, this.height));
    if (h1 > this.params.ceiling) this.high.box(material, r, Math.max(h0, this.params.ceiling), h1);
  }

  cope([x0, x1, y0, y1], top) {
    if (this.plan.roof) return; // it lies under the pitched roof
    const { height, reach } = COPING;
    this.high.box(this.mats.coping, [x0 - reach, x1 + reach, y0 - reach, y1 + reach], top, top + height);
  }

  blocks() {
    for (const { rects, top: drawn } of this.plan.blocks) {
      const top = this.up(drawn);
      const { parts, rim } = outline(rects);
      for (const r of rim) {
        this.high.box(this.mats.outside, r, this.params.ceiling, top);
        this.cope(r, top);
      }
      for (const r of parts) {
        if (!this.plan.roof) this.high.level(this.mats.deck, r, this.params.ceiling + DECK, 1);
        // The underside keeps the sun out of the rooms: a sheet that faces the sky casts no shadow.
        this.high.level(this.mats.deck, r, this.params.ceiling + 0.002, -1);
      }
    }
  }

  // A pitched roof: one simple roof over each of `rects`, which run into each other. They
  // all start at one height, so where two meet the higher one hides the other, and the
  // valleys come out by themselves. kind: 'hip' slopes on all four sides, 'gable' on two.
  roof() {
    const { roof } = this.plan;
    if (!roof) return;
    const { kind, pitch, eave, rects } = roof;
    const slope = Math.tan(pitch * Math.PI / 180);
    const [cos, sin] = [Math.cos(pitch * Math.PI / 180), Math.sin(pitch * Math.PI / 180)];
    const low = this.params.ceiling + 0.02;
    const edge = low + FASCIA;
    const { roofing, trim, outside } = this.mats;
    for (const [rx0, rx1, ry0, ry1] of rects) {
      const walls = [rx0, rx1, ry0, ry1];
      const alongX = rx1 - rx0 >= ry1 - ry0;
      // In the roof's own directions: a along the ridge, b across it.
      const [a0, a1, b0, b1] = (alongX ? walls : [ry0, ry1, rx0, rx1]).map((v, i) => v + (i % 2 ? eave : -eave));
      const at = (a, b, h) => (alongX ? [a, b, h] : [b, a, h]);
      const way = (a, b, h) => (alongX ? [a, b, h] : [b, a, h]);
      const half = (b1 - b0) / 2;
      const mid = (b0 + b1) / 2;
      const top = edge + half * slope;
      const [r0, r1] = kind === 'hip' ? [a0 + half, a1 - half] : [a0, a1];
      const face = (material, corners, normal, uv) => this.high.face(material, corners, normal, uv);
      for (const side of [-1, 1]) {
        const b = side < 0 ? b0 : b1;
        const long = half / cos;
        face(roofing, [at(a0, b, edge), at(a1, b, edge), at(r1, mid, top), at(r0, mid, top)], way(0, side * sin, cos), [[a0, 0], [a1, 0], [r1, long], [r0, long]]);
        if (kind !== 'hip') continue;
        const a = side < 0 ? a0 : a1;
        const r = side < 0 ? r0 : r1;
        face(roofing, [at(a, b0, edge), at(a, b1, edge), at(r, mid, top), at(r, mid, top)], way(side * sin, 0, cos), [[b0, 0], [b1, 0], [mid, long], [mid, long]]);
      }
      if (kind === 'hip') {
        this.high.box(trim, alongX ? [a0, a1, b0, b1] : [b0, b1, a0, a1], low, edge - 0.002);
        continue;
      }
      // Gables: the wall goes up to the roof at both ends, and the boards follow the slope.
      this.high.level(trim, alongX ? [a0 + eave, a1 - eave, b0, b1] : [b0, b1, a0 + eave, a1 - eave], low, -1);
      for (const side of [-1, 1]) {
        const a = side < 0 ? a0 : a1;
        const wall = a - side * eave;
        const b = side < 0 ? b0 : b1;
        face(outside, [at(wall, b0, low), at(wall, b1, low), at(wall, mid, top - FASCIA), at(wall, mid, top - FASCIA)], way(side, 0, 0), [[b0, low], [b1, low], [mid, top - FASCIA], [mid, top - FASCIA]]);
        for (const c of [b0, b1]) {
          const rake = [[c, low], [mid, top - FASCIA], [mid, top], [c, edge]];
          face(trim, rake.map(([v, h]) => at(a, v, h)), way(side, 0, 0), rake);
          // The underside of the part that reaches past the wall.
          const under = c === b0 ? -1 : 1;
          face(trim, [at(a, c, low), at(wall, c, low), at(wall, mid, top - FASCIA), at(a, mid, top - FASCIA)], way(0, -under * sin, -cos), [[0, 0], [eave, 0], [eave, half], [0, half]]);
        }
        face(trim, [at(a0, b, low), at(a1, b, low), at(a1, b, edge), at(a0, b, edge)], way(0, side, 0), [[a0, low], [a1, low], [a1, edge], [a0, edge]]);
      }
    }
  }

  // The openings in a wall face, as [from, to, sill, head].
  holesAt(alongX, at) {
    return this.floor.walls.flatMap(wall => {
      const f = wallFrame(wall);
      if (f.alongX !== alongX || !f.c.some(c => near(c, at))) return [];
      return f.openings.map(o => {
        const { sill, head } = openingHeights(o, this.params);
        return [o.from, o.to, sill, head];
      });
    });
  }

  // A plate on a wall face with the windows left open. deep: how far it stands out.
  plate(material, alongX, at, face, [from, to, low, high], deep = PLATE) {
    const across = [at, at + face * deep].sort((a, b) => a - b);
    const box = (a, b, h0, h1) => { if (b - a > 1e-4 && h1 - h0 > 1e-4) this.put(material, alongX ? [a, b, ...across] : [...across, a, b], h0, h1); };
    let cursor = from;
    for (const [a, b, sill, head] of this.holesAt(alongX, at).filter(o => o[1] > from && o[0] < to).sort((p, q) => p[0] - q[0])) {
      box(cursor, a, low, high);
      box(a, b, low, Math.min(high, sill));
      box(a, b, Math.max(low, head), high);
      cursor = b;
    }
    box(cursor, to, low, high);
  }

  // A dark frame, drawn just inside [from, to, low, high].
  edge(alongX, at, face, [from, to, low, high], { width, depth } = EDGE) {
    const across = [at, at + face * depth].sort((a, b) => a - b);
    const box = (a, b, h0, h1) => this.put(this.mats.edge, alongX ? [a, b, ...across] : [...across, a, b], h0, h1);
    box(from, from + width, low, high);
    box(to - width, to, low, high);
    box(from + width, to - width, low, low + width);
    box(from + width, to - width, high - width, high);
  }

  // The parts that stand out from the walls, each with a niche for its window.
  boxes() {
    for (const { r, top: drawn, material = 'outside', niche, back } of this.plan.boxes ?? []) {
      const top = this.up(drawn);
      const alongX = r[1] - r[0] > r[3] - r[2];
      const [a0, a1, c0, c1] = alongX ? r : [r[2], r[3], r[0], r[1]];
      const [from, to, low, high] = [niche[0], niche[1], niche[2], this.up(niche[3])];
      const part = (a, b, h0, h1) => this.put(this.mats[material], alongX ? [a, b, c0, c1] : [c0, c1, a, b], h0, h1);
      part(a0, from, this.ground, top);
      part(to, a1, this.ground, top);
      part(from, to, this.ground, low);
      part(from, to, high, top);
      this.cope(r, top);
      // The wall behind it: whichever side touches the house.
      const behind = this.floor.walls.some(w => wallFrame(w).alongX === alongX && wallFrame(w).c.some(c => near(c, c1))) ? [c1, -1, c0] : [c0, 1, c1];
      this.plate(this.mats[back === 'beige' ? 'beige' : 'outside'], alongX, behind[0], behind[1], [from, to, low, high]);
      if (back === 'beige') this.edge(alongX, behind[2] - behind[1] * 0.06, behind[1], [from, to, low, high], { width: EDGE.width, depth: 0.065 });
      this.surround(alongX, behind[0], behind[1], from, to);
    }
  }

  // A dark frame close round every window between `from` and `to`.
  surround(alongX, at, face, from, to) {
    const w = 0.05;
    for (const [a, b, sill, head] of this.holesAt(alongX, at)) {
      if (b < from || a > to || (a + b) / 2 < from || (a + b) / 2 > to) continue;
      this.edge(alongX, at, face, [a - w, b + w, Math.max(sill - w, 0.005), head + w], { width: w, depth: 0.028 });
      this.sheer(alongX, at - face * 0.16, face, a, b, sill, head);
    }
  }

  // Thin white curtains, drawn shut and lit from inside in the evening. They are part of the
  // view from outside only: indoors the design's own curtains hang here.
  sheer(alongX, at, face, from, to, sill, head) {
    const wide = to - from;
    const sheet = new THREE.PlaneGeometry(wide, head - sill);
    const { uv } = sheet.attributes;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * wide / 1.2); // folds of a real size
    const out = alongX ? [0, face] : [face, 0];
    for (const material of sheerMaterials()) {
      const mesh = new THREE.Mesh(sheet, material);
      const middle = (from + to) / 2;
      mesh.position.set((alongX ? middle : at) + (material.transparent ? out[0] * 0.004 : 0), (sill + head) / 2, -((alongX ? at : middle) + (material.transparent ? out[1] * 0.004 : 0)));
      mesh.rotation.y = Math.atan2(out[0], -out[1]);
      mesh.raycast = () => {};
      mesh.userData.noAO = material.transparent; // the cloth hides what is behind it
      mesh.userData.outsideOnly = true;
      this.highLights.add(mesh);
    }
  }

  panels() {
    for (const { x, y, face, from, to, low, high, plain } of this.plan.panels ?? []) {
      const alongX = y !== undefined;
      const at = alongX ? y : x;
      const span = [from, to, low, this.up(high)];
      // A plain one is only a row of windows with a frame round each.
      if (!plain) {
        this.plate(this.mats.beige, alongX, at, face, span);
        this.edge(alongX, at, face, span);
      }
      this.surround(alongX, at, face, from, to);
    }
    for (const [from, to, y, face] of this.plan.surrounds ?? []) this.surround(true, y, face, from, to);
    for (const [x0, x1, y0, y1, face] of this.plan.beigeWalls ?? []) {
      const alongX = near(y0, y1);
      const top = this.up(this.plan.crown.low);
      this.plate(this.mats.beige, alongX, alongX ? y0 : x0, face, alongX ? [x0, x1, this.ground, top] : [y0, y1 + PLATE, this.ground, top]);
    }
  }

  // Slabs over the entrance and the porches, on posts where they need them, with small
  // lights underneath.
  canopies() {
    for (const { rects, low: drawnLow, high: drawnHigh, spots = [], posts = [] } of this.plan.canopies ?? []) {
      const [low, high] = [this.up(drawnLow), this.up(drawnHigh)];
      for (const r of rects) this.high.box(this.mats.outside, r, low, high);
      this.cope(rects[0], high);
      for (const [x, y, size = 0.1] of posts) this.high.box(this.mats.edge, [x - size / 2, x + size / 2, y - size / 2, y + size / 2], this.ground, low);
      const spot = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 24), stripMaterial());
      for (const [x, y] of spots) {
        const one = spot.clone();
        one.position.set(x, low - 0.004, -y);
        this.highLights.add(one);
      }
    }
  }

  // The raised edge round a corner, as [west side, north side], with a line of light under it.
  crown() {
    const { crown } = this.plan;
    if (!crown) return;
    for (const r of crown.rects) {
      this.high.box(this.mats.outside, r, this.up(crown.low), this.up(crown.high));
      this.cope(r, this.up(crown.high));
    }
    const [west, north] = crown.rects;
    const line = this.up(crown.low);
    this.high.box(stripMaterial(), [west[0] + 0.03, west[0] + 0.055, west[2], north[3] - 0.03], line - 0.02, line);
    this.high.box(stripMaterial(), [north[0] + 0.03, north[1], north[3] - 0.055, north[3] - 0.03], line - 0.02, line);
    const glow = lightMaterial('wash', 1.3, wash);
    lightSheet(this.highLights, glow, west[1] - PLATE, (west[2] + north[2]) / 2, [-1, 0], line - 0.95, north[2] - west[2], 1.9);
    lightSheet(this.highLights, glow, (west[1] + north[1]) / 2, north[2] + PLATE, [0, 1], line - 0.95, north[1] - west[1], 1.9);
  }

  lamps() {
    const glow = lightMaterial('beam', 3.4, beam);
    for (const [x, y, fx, fy] of this.plan.lamps ?? []) {
      for (const side of [-0.065, 0.065]) {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.17, 20), this.mats.edge);
        body.position.set(x + fx * 0.075 + (fy ? side : 0), LAMP_HEIGHT, -(y + fy * 0.075 + (fx ? side : 0)));
        body.castShadow = true;
        body.raycast = () => {};
        this.lights.add(body);
      }
      if (this.height >= this.params.ceiling) lightSheet(this.lights, glow, x, y, [fx, fy], LAMP_HEIGHT, 1.7, 3.4);
    }
  }

  planter({ r, top }) {
    this.low.box(this.mats.outside, r, this.ground, top);
    this.low.level(this.mats.ground, [r[0] + 0.04, r[1] - 0.04, r[2] + 0.04, r[3] - 0.04], top + 0.002, 1);
  }

  build() {
    this.blocks();
    this.roof();
    this.boxes();
    this.panels();
    this.canopies();
    this.crown();
    this.lamps();
    if (this.plan.planter) this.planter(this.plan.planter);
    this.low.addTo(this.b.walls, { solid: false });
    this.high.addTo(this.b.roof, { solid: false });
    this.b.walls.add(this.lights);
    this.b.roof.add(this.highLights);
  }
}

// Everything above the ceiling goes into b.roof, the rest into b.walls.
export function addExterior(floor, params, height, mats, b) {
  if (floor.outside) new Outside(floor, params, height, mats, b).build();
}

// The raised floors and steps outside, which stay whatever else changes.
export function addTerraces(floor, mats, group) {
  if (!floor.outside) return;
  const { floors = [], steps = [], paving = [], ground } = floor.outside;
  const batch = new Batch();
  for (const [x0, x1, y0, y1, h] of floors) {
    batch.box(mats.outside, [x0, x1, y0, y1], ground - FOOT, h - 0.03);
    batch.box(mats.terrace, [x0, x1, y0, y1], h - 0.03, h + 0.004);
  }
  for (const { r, top } of steps) {
    batch.box(mats.step, r, ground - FOOT, top - 0.03);
    // The tread reaches over the riser a little, which draws a shadow line.
    batch.box(mats.step, [r[0], r[1], r[2] - 0.02, r[3] + 0.02], top - 0.03, top);
  }
  for (const r of paving) batch.level(mats.paving, r, ground + 0.012, 1);
  batch.addTo(group);
}

// How high the floor is at a plan point: 0 indoors, lower on the steps of the porch.
export function floorLevel(floor, x, y) {
  return floor.outside?.floors?.find(r => holds(r, x, y))?.[4] ?? 0;
}
