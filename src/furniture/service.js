// Kitchen and bathroom pieces. See seating.js for how builders work.
import * as THREE from '../../vendor/three/three.module.js';
import { PI } from './kit.js';
import { cabinet } from './tables.js';

const WORKTOP = 0.94;

// A bent tap whose spout points towards +z.
function tap(k, name, x, y, z, tall = 0.24, reach = 0.16) {
  k.cyl(name, 0.022, 0.025, 0.02, x, y, z);
  k.bar(name, [[x, y, z], [x, y + tall * 0.8, z], [x, y + tall, z + reach * 0.45], [x, y + tall * 0.75, z + reach]], 0.011, { bends: 18 });
  k.bar(name, [[x + 0.02, y + 0.035, z], [x + 0.07, y + 0.05, z]], 0.007);
}

// A shallow basin seen from above: a rim with a darker inside.
function basin(k, rim, x, y, z, w, d) {
  k.box(rim, w, 0.012, d, x, y - 0.004, z, { r: 0.004 });
  k.box('shadow', w - 0.05, 0.003, d - 0.05, x, y + 0.0075, z, { r: 0.001 });
  k.box(rim, w - 0.09, 0.003, d - 0.09, x, y + 0.0085, z, { r: 0.001 });
}

// Plain base units with a worktop, to continue a counter.
function kitchenUnits(k, { w, d }) {
  const cols = Math.max(1, Math.round(w / 0.6));
  k.box('black', w - 0.02, 0.1, d - 0.1, 0, 0, -0.03);
  cabinet(k, 'cabinet', 'cabinet', { w, d: d - 0.02, h: 0.8 }, { cols, rows: [0.28, 1], y: 0.1 });
  k.box('marble', w, 0.04, d, 0, 0.9, 0, { r: 0.006 });
}

function counter(k, { w, d }) {
  kitchenUnits(k, { w, d });
  // Hob on the left, sink on the right, as far apart as the length allows.
  const hob = Math.min(0.58, w * 0.4);
  const hx = -w * 0.2;
  k.box('gloss', hob, 0.008, Math.min(0.5, d - 0.08), hx, WORKTOP, 0, { r: 0.003 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.turned('steel', [[0.055, 0], [0.06, 0.002], [0.065, 0]].map(([r, y]) => [r * hob / 0.58, y]), hx + sx * hob / 4, WORKTOP + 0.008, sz * 0.11);
  const sx = w * 0.24;
  basin(k, 'steel', sx, WORKTOP, 0.02, Math.min(0.62, w * 0.35), Math.min(0.4, d - 0.18));
  tap(k, 'steel', sx, WORKTOP, -d / 2 + 0.07, 0.28, 0.18);
}

// A stone back panel with a narrow shelf, for the wall above a worktop.
function splashback(k, { w, d, h }) {
  const y = 0.94;
  k.box('marble', w, h - y - 0.02, 0.018, 0, y, -d / 2 + 0.009, { r: 0.002 });
  k.box('marble', w, 0.02, d, 0, h - 0.02, 0, { r: 0.003 });
}

// Two wooden boards leaning back, a dark bottle and a small bowl.
function kitchenSet(k, { w, d }) {
  const back = -d / 2;
  k.box('oak', 0.2, 0.32, 0.018, -w / 2 + 0.12, 0.004, back + 0.05, { r: 0.008, tilt: [-0.2, 0, 0] });
  k.box('walnutBoard', 0.15, 0.25, 0.018, -w / 2 + 0.2, 0.004, back + 0.085, { r: 0.008, tilt: [-0.2, 0, 0] });
  k.turned('gloss', [[0, 0], [0.032, 0], [0.034, 0.02], [0.034, 0.13], [0.014, 0.17], [0.013, 0.225], [0.016, 0.23], [0, 0.232]], w / 2 - 0.13, 0, back + 0.09, { sides: 24 });
  k.turned('black', [[0, 0], [0.035, 0], [0.075, 0.035], [0.08, 0.05], [0.073, 0.045], [0.03, 0.01], [0, 0.008]], w / 2 - 0.085, 0, d / 2 - 0.085, { smooth: true });
}

function island(k, { w, d, h }) {
  k.box('islandWood', w - 0.2, h - 0.1, d - 0.12, 0, 0.06, 0, { r: 0.006 });
  k.box('shadow', w - 0.26, 0.06, d - 0.18, 0, 0, 0);
  // Upright grooves down both long sides.
  const n = Math.round((d - 0.14) / 0.06);
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) k.box('islandWood', 0.014, h - 0.12, 0.044, s * (w / 2 - 0.095), 0.07, -d / 2 + 0.07 + (d - 0.14) * (i + 0.5) / n, { r: 0.004 });
  k.box('marble', w, 0.045, d, 0, h - 0.045, 0, { r: 0.008 });
}

function fridge(k, { w, d, h }) {
  k.box('fridgeDoor', w, h - 0.03, d - 0.04, 0, 0.03, -0.02, { r: 0.012 });
  k.box('black', w - 0.06, 0.03, d - 0.1, 0, 0, -0.02);
  const split = h * 0.36;
  for (const s of [-1, 1]) {
    k.box('fridgeDoor', w / 2 - 0.004, h - split - 0.012, 0.03, s * w / 4, split, d / 2 - 0.027, { r: 0.01 });
    k.box('black', 0.014, (h - split) * 0.5, 0.012, s * 0.028, split + 0.2, d / 2 - 0.008, { r: 0.005 });
  }
  k.box('fridgeDoor', w - 0.004, split - 0.05, 0.03, 0, 0.04, d / 2 - 0.027, { r: 0.01 });
  k.box('black', w * 0.6, 0.014, 0.012, 0, split - 0.07, d / 2 - 0.008, { r: 0.005 });
}

function oven(k, { w, d, h }) {
  k.box('steel', w, h - 0.1, d - 0.03, 0, 0.08, -0.015, { r: 0.008 });
  k.box('black', w - 0.06, 0.08, d - 0.1, 0, 0, -0.03);
  k.box('gloss', w - 0.02, 0.012, d - 0.05, 0, h - 0.022, -0.01, { r: 0.004 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.turned('steel', [[0.07, 0], [0.076, 0.008], [0.082, 0]], sx * w * 0.23, h - 0.01, sz * 0.13);
  k.box('gloss', w - 0.07, h * 0.42, 0.012, 0, 0.23, d / 2 - 0.013, { r: 0.01 });
  k.bar('steel', [[-w / 2 + 0.06, h * 0.72, d / 2 - 0.012], [w / 2 - 0.06, h * 0.72, d / 2 - 0.012]], 0.01);
  for (let i = 0; i < 5; i++) k.cyl('black', 0.018, 0.02, 0.022, w * (i - 2) * 0.17, h - 0.09, d / 2 - 0.013, { tilt: [PI / 2, 0, 0] });
}

function washingMachine(k, { w, d, h }) {
  k.box('white', w, h, d - 0.04, 0, 0, -0.02, { r: 0.015 });
  const ring = { tilt: [PI / 2, 0, 0], sides: 36 };
  k.cyl('steel', 0.18, 0.19, 0.03, 0, h * 0.44 - 0.015, d / 2 - 0.03, ring);
  k.cyl('gloss', 0.14, 0.15, 0.012, 0, h * 0.44 - 0.006, d / 2 - 0.008, ring);
  k.box('cabinet', w - 0.04, 0.1, 0.008, 0, h - 0.13, d / 2 - 0.041, { r: 0.003 });
  k.cyl('steel', 0.028, 0.03, 0.022, 0, h - 0.09, d / 2 - 0.03, { tilt: [PI / 2, 0, 0] });
  k.box('gloss', 0.12, 0.05, 0.006, w * 0.28, h - 0.105, d / 2 - 0.037, { r: 0.002 });
}

function toilet(k, { w, d, h }) {
  k.box('ceramic', w, h - 0.4, 0.17, 0, 0.38, -d / 2 + 0.085, { r: 0.03 });
  k.box('ceramic', w, 0.025, 0.175, 0, h - 0.025, -d / 2 + 0.0875, { r: 0.01 });
  k.cyl('steel', 0.02, 0.02, 0.006, 0, h - 0.003, -d / 2 + 0.09);
  // The bowl is an oval: a turned shape stretched towards the front.
  const long = (d - 0.1) / 2;
  k.raw('ceramic', oval([[0.13, 0], [0.12, 0.12], [0.15, 0.26], [w / 2, 0.37], [w / 2, 0.4], [0, 0.4]], w / 2, long), 0, 0, d / 2 - long);
  k.raw('white', oval([[0, 0.402], [w / 2 - 0.004, 0.402], [w / 2, 0.415], [w / 2 - 0.02, 0.428], [0, 0.432]], w / 2, long), 0, 0, d / 2 - long);
}

function oval(profile, r, long) {
  const g = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 36);
  g.scale(1, 1, long / r);
  g.computeVertexNormals();
  return g;
}

// A floating cabinet with a bowl on it, or two bowls if it is wide enough.
function sink(k, { w, d, h }) {
  const bowls = w >= 1.1 ? 2 : 1;
  const top = h - 0.24;
  cabinet(k, 'oak', 'oak', { w: w - 0.02, d: d - 0.01, h: 0.4 }, { cols: bowls, rows: [1, 1], y: top - 0.43, handles: 'black' });
  k.box('marble', w, 0.03, d, 0, top - 0.03, 0, { r: 0.006 });
  const r = Math.min(0.19, d * 0.4, w / bowls * 0.4);
  for (let i = 0; i < bowls; i++) {
    const x = (i + 0.5) / bowls * w - w / 2;
    k.turned('ceramic', [[0, 0], [r * 0.6, 0], [r * 0.95, 0.07], [r, 0.115], [r - 0.012, 0.115], [r * 0.85, 0.06], [r * 0.5, 0.02], [0, 0.015]], x, top, 0.03, { sides: 36, smooth: true });
    tap(k, 'brass', x, top, -d / 2 + 0.03, 0.225, r * 0.8);
  }
}

function tub(k, { w, d, h }) {
  const rim = h - 0.1; // the tap stands 10 cm above the rim
  const x = -w / 2;
  k.raw('ceramic', tubShell(w, d, rim));
  k.raw('water', tubWater(w / 2 - 0.075, d / 2 - 0.075), 0, rim * 0.66, 0);
  k.bar('brass', [[x + 0.03, rim - 0.01, 0], [x + 0.03, rim + 0.06, 0], [x + 0.1, rim + 0.085, 0], [x + 0.15, rim + 0.04, 0]], 0.012, { bends: 16 });
}

// A point on a rounded rectangle, `a` being the angle around its middle.
function tubEdge(a, halfW, halfD) {
  const round = v => Math.sign(v) * Math.abs(v) ** 0.45;
  return [round(Math.cos(a)) * halfW, round(Math.sin(a)) * halfD];
}

function tubWater(halfW, halfD) {
  const edge = new THREE.Shape();
  for (let i = 0; i < 48; i++) edge.lineTo(...tubEdge(i / 48 * PI * 2, halfW, halfD));
  return new THREE.ShapeGeometry(edge).rotateX(-PI / 2);
}

// Rounded-rectangle rings going up the outside, over the rim and down the inside.
function tubShell(w, d, h) {
  const rings = [[0.09, 0], [0.05, h * 0.3], [0.012, h * 0.9], [0, h - 0.015], [0.006, h], [0.05, h], [0.06, h - 0.015], [0.09, h * 0.5], [0.16, 0.13], [0.3, 0.11]];
  const sides = 48;
  const points = [];
  for (const [inset, y] of rings) {
    for (let i = 0; i <= sides; i++) {
      const [x, z] = tubEdge(i / sides * PI * 2, w / 2 - inset, d / 2 - inset);
      points.push(x, y, z);
    }
  }
  const index = [];
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < sides; i++) {
      const a = r * (sides + 1) + i;
      const b = a + sides + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  // Close the bottom of the inside.
  const last = (rings.length - 1) * (sides + 1);
  points.push(0, 0.11, 0);
  for (let i = 0; i < sides; i++) index.push(last + i, points.length / 3 - 1, last + i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// A walk-in corner: tray, two glass sides, rain head and mixer on the back wall.
function shower(k, { w, d, h }) {
  k.box('white', w, 0.05, d, 0, 0, 0, { r: 0.012 });
  k.cyl('steel', 0.05, 0.05, 0.004, 0, 0.05, 0);
  k.box('glass', 0.01, h - 0.05, d - 0.02, -w / 2 + 0.01, 0.05, 0, { r: 0.002 });
  k.box('glass', w * 0.55, h - 0.05, 0.01, -w / 2 + w * 0.275 + 0.005, 0.05, d / 2 - 0.01, { r: 0.002 });
  for (const [x, z] of [[-w / 2 + 0.01, d / 2 - 0.01], [-w / 2 + 0.01, -d / 2 + 0.01], [-w / 2 + w * 0.55, d / 2 - 0.01]]) k.box('black', 0.018, h - 0.05, 0.018, x, 0.05, z, { r: 0.003 });
  k.bar('brass', [[0, 1, -d / 2 + 0.03], [0, h - 0.06, -d / 2 + 0.03], [0, h - 0.03, -d / 2 + 0.1], [0, h - 0.03, -0.02]], 0.011, { bends: 20 });
  k.cyl('brass', 0.03, 0.12, 0.02, 0, h - 0.06, -0.02, { sides: 32 });
  k.box('brass', 0.24, 0.04, 0.04, 0, 0.98, -d / 2 + 0.03, { r: 0.015 });
}

export const service = { counter, kitchenUnits, splashback, kitchenSet, island, fridge, oven, washingMachine, toilet, sink, tub, shower };
