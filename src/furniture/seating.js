// Sofas, chairs, stools and poufs. Every builder gets the kit and the wanted
// size { w, d, h }, and must stay inside that size. The front faces +z.
import * as THREE from '../../vendor/three/three.module.js';
import { PI } from './kit.js';

const count = (length, each, least = 1) => Math.max(least, Math.round(length / each));

// A row of loose cushions between x0 and x1.
function seatCushions(k, name, x0, x1, y, z, depth, each = 0.78) {
  const n = count(x1 - x0, each);
  const cw = (x1 - x0) / n;
  for (let i = 0; i < n; i++) k.box(name, cw - 0.012, 0.15, depth, x0 + cw * (i + 0.5), y, z, { r: 0.05, puff: 0.02 });
}

function backCushions(k, name, x0, x1, y, z, height, each = 0.78) {
  const n = count(x1 - x0, each);
  const cw = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    k.box(name, cw - 0.02, height, 0.15, x0 + cw * (i + 0.5), y, z, { r: 0.06, puff: 0.025, tilt: [-0.2, 0, 0] });
  }
}

function sofa(k, { w, d, h }) {
  const arm = Math.min(0.17, w * 0.14);
  const inside = w / 2 - arm;
  k.legs('oak', w - 0.12, d - 0.12, 0.12, 0.045, { round: true });
  k.box('tint:linen', w - 0.02, 0.2, d - 0.02, 0, 0.11, 0, { r: 0.03 });
  k.box('tint:linen', w - 0.02, h - 0.2, 0.2, 0, 0.2, -d / 2 + 0.1, { r: 0.07 });
  for (const s of [-1, 1]) k.box('tint:linen', arm, 0.48, d, s * (w - arm) / 2, 0.11, 0, { r: 0.06 });
  seatCushions(k, 'tint:linen', -inside, inside, 0.3, 0.09, d - 0.23);
  backCushions(k, 'tint:linen', -inside, inside, 0.36, -d / 2 + 0.26, h - 0.4);
  if (w < 1.3) return;
  k.pillow('sage', 0.42, 0.16, 0.42, -inside + 0.24, 0.52, -d / 2 + 0.4, [1.2, 0, 0.12]);
  k.pillow('clay', 0.38, 0.15, 0.38, inside - 0.22, 0.51, -d / 2 + 0.41, [1.2, 0, -0.1]);
}

// An L: the long part along the back, the chaise coming forward on the right.
function cornerSofa(k, { w, d, h }) {
  const arm = 0.17;
  const deep = Math.min(0.92, d * 0.5);
  const chaise = Math.min(1.0, w * 0.45);
  const back = -d / 2;
  const split = w / 2 - chaise;
  k.box('tint:linen', w - 0.02, 0.2, deep, 0, 0.1, back + deep / 2 + 0.01, { r: 0.03 });
  k.box('tint:linen', chaise, 0.2, d - 0.02, w / 2 - chaise / 2, 0.1, 0, { r: 0.03 });
  k.box('black', w - 0.2, 0.1, deep - 0.15, 0, 0, back + deep / 2);
  k.box('black', chaise - 0.15, 0.1, d - 0.2, w / 2 - chaise / 2, 0, 0);
  k.box('tint:linen', w, h - 0.12, 0.2, 0, 0.12, back + 0.1, { r: 0.07 });
  k.box('tint:linen', arm, 0.48, deep, -(w - arm) / 2, 0.1, back + deep / 2, { r: 0.06 });
  k.box('tint:linen', arm, 0.48, deep, (w - arm) / 2, 0.1, back + deep / 2, { r: 0.06 });
  seatCushions(k, 'tint:linen', -w / 2 + arm, split, 0.29, back + deep / 2 + 0.1, deep - 0.2);
  k.box('tint:linen', chaise - arm - 0.01, 0.15, deep - 0.2, w / 2 - arm - (chaise - arm) / 2, 0.29, back + deep / 2 + 0.1, { r: 0.05, puff: 0.02 });
  k.box('tint:linen', chaise - 0.02, 0.15, d - deep - 0.03, w / 2 - chaise / 2, 0.29, d / 2 - (d - deep) / 2, { r: 0.05, puff: 0.02 });
  backCushions(k, 'tint:linen', -w / 2 + arm, w / 2 - arm, 0.36, back + 0.26, h - 0.4);
  k.pillow('ochre', 0.42, 0.16, 0.42, -w / 2 + 0.42, 0.52, back + 0.42, [1.2, 0, 0.12]);
  k.pillow('sage', 0.4, 0.15, 0.4, w / 2 - 0.42, 0.52, back + 0.42, [1.2, 0, -0.1]);
}

// A low Moroccan salon bench: a wooden base, a firm mattress and a row of brocade
// cushions. Several of them set around a room make a traditional salon.
function salonSeat(k, { w, d, h }) {
  k.box('walnut', w, 0.2, d - 0.04, 0, 0, -0.02, { r: 0.01 });
  k.box('brass', w - 0.06, 0.02, 0.01, 0, 0.14, d / 2 - 0.041, { r: 0.003 });
  k.box('tint:linen', w, 0.22, d, 0, 0.2, 0, { r: 0.05, puff: 0.012 });
  const n = count(w, 0.62);
  const cw = w / n;
  for (let i = 0; i < n; i++) {
    k.box('brocade', cw - 0.02, h - 0.44, 0.15, -w / 2 + cw * (i + 0.5), 0.42, -d / 2 + 0.13, { r: 0.05, puff: 0.018, tilt: [-0.12, 0, 0] });
  }
  if (w < 1) return;
  for (const s of [-1, 1]) k.cyl('brocade', 0.1, 0.1, d * 0.62, s * (w / 2 - 0.12), 0.41 - d * 0.31 + 0.1, 0.06, { tilt: [PI / 2, 0, 0] });
}

function armchair(k, { w, d, h }) {
  k.legs('oak', w - 0.14, d - 0.14, 0.14, 0.045, { round: true });
  k.box('tint:boucle', w - 0.02, 0.2, d - 0.04, 0, 0.13, 0, { r: 0.05 });
  k.box('tint:boucle', w - 0.04, h - 0.2, 0.2, 0, 0.2, -d / 2 + 0.1, { r: 0.09 });
  for (const s of [-1, 1]) k.box('tint:boucle', 0.19, 0.44, d - 0.02, s * (w - 0.19) / 2, 0.13, 0.01, { r: 0.085 });
  k.box('tint:boucle', w - 0.39, 0.15, d - 0.25, 0, 0.31, 0.09, { r: 0.055, puff: 0.02 });
  k.pillow('clay', 0.4, 0.15, 0.36, 0, 0.45, -d / 2 + 0.31, [1.2, 0, 0]);
}

function chair(k, { w, d, h }) {
  const post = 0.032;
  for (const s of [-1, 1]) {
    k.cyl('oak', post / 2, 0.011, 0.44, s * (w / 2 - 0.03), 0, d / 2 - 0.035, { sides: 12 });
    k.bar('oak', [[s * (w / 2 - 0.03), 0, -d / 2 + 0.05], [s * (w / 2 - 0.03), 0.45, -d / 2 + 0.06], [s * (w / 2 - 0.035), h - 0.03, -d / 2 + 0.02]], post / 2);
  }
  k.box('oak', w - 0.05, 0.035, d - 0.06, 0, 0.415, 0, { r: 0.01 });
  k.box('tint:linen', w - 0.01, 0.05, d - 0.05, 0, 0.445, 0.02, { r: 0.022, puff: 0.008 });
  k.box('tint:linen', w - 0.05, 0.2, 0.035, 0, h - 0.21, -d / 2 + 0.035, { r: 0.015, puff: 0.006, tilt: [-0.08, 0, 0] });
}

function stool(k, { w, d, h }) {
  const r = Math.min(w, d) / 2;
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + i * PI / 2;
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    k.bar('oak', [[cx * (r - 0.02), 0.016, cz * (r - 0.02)], [cx * r * 0.62, h - 0.04, cz * r * 0.62]], 0.016, { sides: 12, caps: true });
  }
  k.turned('oak', [[0, h - 0.045], [r * 0.9, h - 0.045], [r, h - 0.03], [r, h - 0.012], [r * 0.94, h], [0, h - 0.004]]);
}

function barStool(k, { w, d, h }) {
  const seat = h - 0.24;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) k.bar('black', [[sx * (w / 2 - 0.012), 0.011, sz * (d / 2 - 0.012)], [sx * (w / 2 - 0.07), seat - 0.05, sz * (d / 2 - 0.08)]], 0.011, { caps: true });
  }
  const [rx, rz, y] = [w / 2 - 0.035, d / 2 - 0.035, 0.25];
  k.bar('brass', [[-rx, y, rz], [rx, y, rz]], 0.01);
  for (const s of [-1, 1]) k.bar('black', [[s * rx, y, -rz], [s * rx, y, rz]], 0.008);
  k.box('tint:tan', w - 0.04, 0.07, d - 0.06, 0, seat - 0.05, 0.01, { r: 0.03, puff: 0.01 });
  k.box('tint:tan', w - 0.04, 0.2, 0.05, 0, h - 0.2, -d / 2 + 0.035, { r: 0.022, puff: 0.006, tilt: [-0.08, 0, 0] });
  for (const s of [-1, 1]) k.bar('black', [[s * (w / 2 - 0.09), seat - 0.04, -d / 2 + 0.07], [s * (w / 2 - 0.09), h - 0.08, -d / 2 + 0.03]], 0.009);
}

function officeChair(k, { w, d, h }) {
  const reach = Math.min(w, d) / 2 - 0.035;
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * PI * 2 + PI / 2;
    const [cx, cz] = [Math.cos(a) * reach, Math.sin(a) * reach];
    k.bar('steel', [[0, 0.12, 0], [cx, 0.075, cz]], 0.015);
    k.ball('black', 0.032, cx, 0, cz);
  }
  k.cyl('steel', 0.025, 0.03, 0.32, 0, 0.1, 0);
  k.box('black', 0.24, 0.04, 0.24, 0, 0.4, 0, { r: 0.015 });
  k.box('tint:linen', w - 0.12, 0.09, d - 0.12, 0, 0.42, 0.03, { r: 0.04, puff: 0.012 });
  k.box('tint:linen', w - 0.16, h - 0.58, 0.07, 0, 0.57, -d / 2 + 0.1, { r: 0.032, puff: 0.012, tilt: [-0.1, 0, 0] });
  k.bar('black', [[0, 0.42, -0.08], [0, 0.45, -d / 2 + 0.07], [0, 0.72, -d / 2 + 0.05]], 0.018);
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.03);
    k.bar('black', [[x * 0.75, 0.43, 0], [x, 0.48, 0], [x, 0.64, 0]], 0.012);
    k.box('black', 0.055, 0.03, 0.26, x, 0.64, 0.02, { r: 0.013 });
  }
}

function pouf(k, { w, d, h }) {
  k.raw('tint:knit', roundPouf(w, d, h - 0.004, 16));
  k.cyl('tint:knit', 0.025, 0.03, 0.014, 0, h - 0.014, 0);
}

// A leather pouf in eight stitched wedges, as sold in every medina.
function leatherPouf(k, { w, d, h }) {
  k.raw('leather', roundPouf(w, d, h - 0.004, 8));
  const r = Math.min(w, d) / 2;
  const star = [];
  for (let i = 0; i < 8; i++) star.push(i / 8 * PI * 2);
  for (const a of star) {
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    k.box('ochre', r * 0.42, 0.006, 0.03, cx * r * 0.24, h - 0.008, cz * r * 0.24, { r: 0.002, tilt: [0, -a, 0] });
  }
}

// A flattened ball standing on y = 0, optionally pinched into wedges.
function roundPouf(w, d, h, wedges = 0) {
  const g = new THREE.SphereGeometry(1, 48, 18);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const ring = Math.hypot(x, z) || 1;
    const pinch = wedges ? 1 - 0.05 * (1 - Math.abs(Math.sin(Math.atan2(z, x) * wedges / 2)) ** 0.5) : 1;
    const out = ring ** 0.45 / ring * pinch;
    p.setXYZ(i, x * out * w / 2, Math.sign(y) * Math.abs(y) ** 0.8 * h / 2 + h / 2, z * out * d / 2);
  }
  g.computeVertexNormals();
  return g;
}


export const seating = { sofa, cornerSofa, salonSeat, armchair, chair, stool, barStool, officeChair, pouf, leatherPouf };
