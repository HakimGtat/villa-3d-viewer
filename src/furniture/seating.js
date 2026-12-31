// Sofas, chairs, stools and poufs. Every builder gets the kit and the wanted
// size { w, d, h }, and must stay inside that size. The front faces +z.
import * as THREE from '../../vendor/three/three.module.js';
import { PI } from './kit.js';

const count = (length, each, least = 1) => Math.max(least, Math.round(length / each));

// A row of seat cushions between x0 and x1.
function seatCushions(k, name, x0, x1, y, z, depth, each = 0.85) {
  const n = count(x1 - x0, each);
  const cw = (x1 - x0) / n;
  for (let i = 0; i < n; i++) k.cushion(name, cw - 0.008, 0.16, depth, x0 + cw * (i + 0.5), y, z, { fat: 0.035, seed: i * 2.3 + x0 });
}

function backCushions(k, name, x0, x1, y, z, height, each = 0.85, thick = 0.17) {
  const n = count(x1 - x0, each);
  const cw = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    k.cushion(name, cw - 0.012, height, thick, x0 + cw * (i + 0.5), y, z, { fat: 0.055, crease: 0.007, seed: i * 1.7 + 1, tilt: [-0.2, 0, 0] });
  }
}

function sofa(k, { w, d, h }) {
  const arm = Math.min(0.15, w * 0.12);
  const inside = w / 2 - arm;
  const back = -d / 2;
  k.legs('darkWood', w - 0.1, d - 0.1, 0.12, 0.05);
  k.box('tint:linen', w - 0.02, 0.17, d - 0.03, 0, 0.11, 0, { r: 0.018 });
  k.box('tint:linen', w - 0.02, h - 0.24, 0.17, 0, 0.2, back + 0.095, { r: 0.04, puff: 0.004 });
  for (const s of [-1, 1]) k.box('tint:linen', arm, 0.47, d - 0.02, s * (w - arm) / 2, 0.11, 0, { r: 0.035, puff: 0.004, wrinkle: 0.003 });
  seatCushions(k, 'tint:linen', -inside, inside, 0.28, 0.08, d - 0.24);
  backCushions(k, 'tint:linen', -inside, inside, 0.38, back + 0.27, h - 0.42);
  if (w < 1.3) return;
  k.scatter('sage', 0.46, 0.17, 0.46, -inside + 0.27, 0.5, back + 0.42, [1.25, 0, 0.14], 1);
  k.scatter('clay', 0.4, 0.15, 0.4, -inside + 0.6, 0.49, back + 0.47, [1.18, 0, -0.1], 2);
  k.scatter('sage', 0.45, 0.17, 0.45, inside - 0.26, 0.5, back + 0.42, [1.25, 0, -0.12], 3);
}

// An L: the long part along the back, the chaise coming forward on the right.
function cornerSofa(k, { w, d, h }) {
  const arm = 0.15;
  const deep = Math.min(0.92, d * 0.5);
  const chaise = Math.min(1.0, w * 0.45);
  const back = -d / 2;
  const split = w / 2 - chaise;
  k.box('tint:linen', w - 0.02, 0.19, deep, 0, 0.1, back + deep / 2 + 0.01, { r: 0.018 });
  k.box('tint:linen', chaise, 0.19, d - 0.02, w / 2 - chaise / 2, 0.1, 0, { r: 0.018 });
  k.box('black', w - 0.2, 0.1, deep - 0.15, 0, 0, back + deep / 2);
  k.box('black', chaise - 0.15, 0.1, d - 0.2, w / 2 - chaise / 2, 0, 0);
  k.box('tint:linen', w, h - 0.14, 0.17, 0, 0.12, back + 0.085, { r: 0.04, puff: 0.004 });
  k.box('tint:linen', arm, 0.48, deep, -(w - arm) / 2, 0.1, back + deep / 2, { r: 0.035 });
  k.box('tint:linen', arm, 0.48, deep, (w - arm) / 2, 0.1, back + deep / 2, { r: 0.035 });
  seatCushions(k, 'tint:linen', -w / 2 + arm, split, 0.28, back + deep / 2 + 0.09, deep - 0.2);
  k.cushion('tint:linen', chaise - arm - 0.01, 0.16, deep - 0.2, w / 2 - arm - (chaise - arm) / 2, 0.28, back + deep / 2 + 0.09, { fat: 0.035, seed: 4 });
  k.cushion('tint:linen', chaise - 0.02, 0.16, d - deep - 0.03, w / 2 - chaise / 2, 0.28, d / 2 - (d - deep) / 2, { fat: 0.035, seed: 6 });
  backCushions(k, 'tint:linen', -w / 2 + arm, w / 2 - arm, 0.38, back + 0.26, h - 0.42);
  k.scatter('sage', 0.45, 0.17, 0.45, -w / 2 + 0.42, 0.5, back + 0.42, [1.25, 0, 0.14], 1);
  k.scatter('clay', 0.4, 0.15, 0.4, w / 2 - 0.42, 0.49, back + 0.43, [1.2, 0, -0.1], 2);
}

// A low Moroccan salon bench: a wooden base, firm mattresses and a row of loose
// cushions. Several of them set around a room make a traditional salon.
function salonSeat(k, { w, d, h }) {
  k.box('darkWood', w, 0.22, d - 0.05, 0, 0, -0.025, { r: 0.006 });
  const mats = count(w, 1.1);
  const mw = w / mats;
  for (let i = 0; i < mats; i++) k.cushion('tint:linen', mw - 0.008, 0.2, d - 0.02, -w / 2 + mw * (i + 0.5), 0.22, 0, { fat: 0.03, crease: 0.005, seed: i * 1.9 });
  const n = count(w, 0.68);
  const cw = w / n;
  for (let i = 0; i < n; i++) {
    k.cushion('salonCushion', cw - 0.02, h - 0.43, 0.17, -w / 2 + cw * (i + 0.5), 0.41, -d / 2 + 0.14, { fat: 0.05, crease: 0.007, seed: i * 2.7, tilt: [-0.14, 0, 0] });
  }
  if (w < 1.6) return;
  const looks = ['clay', 'ochre'];
  for (const s of [-1, 1]) {
    k.scatter(looks[s < 0 ? 0 : 1], 0.44, 0.16, 0.44, s * (w / 2 - 0.42), 0.46, -d / 2 + 0.33, [1.18, 0, -s * 0.13], 3 + s);
    k.scatter('sage', 0.48, 0.17, 0.48, s * (w / 2 - 0.82), 0.45, -d / 2 + 0.32, [1.2, 0, s * 0.1], 7 + s);
  }
}

function armchair(k, { w, d, h }) {
  k.legs('darkWood', w - 0.12, d - 0.12, 0.13, 0.045);
  k.box('tint:boucle', w - 0.02, 0.19, d - 0.04, 0, 0.12, 0, { r: 0.03 });
  k.box('tint:boucle', w - 0.04, h - 0.2, 0.18, 0, 0.18, -d / 2 + 0.095, { r: 0.05, puff: 0.004 });
  for (const s of [-1, 1]) k.box('tint:boucle', 0.16, 0.45, d - 0.02, s * (w - 0.16) / 2, 0.12, 0.01, { r: 0.045, puff: 0.004 });
  k.cushion('tint:boucle', w - 0.33, 0.17, d - 0.24, 0, 0.29, 0.09, { fat: 0.04, seed: 2 });
  k.cushion('tint:boucle', w - 0.34, h - 0.4, 0.16, 0, 0.41, -d / 2 + 0.25, { fat: 0.05, seed: 5, tilt: [-0.17, 0, 0] });
}

// A light wooden chair with a bent back rail and a woven seat.
function chair(k, { w, d, h }) {
  const out = w / 2 - 0.03;
  for (const s of [-1, 1]) {
    k.bar('seatWood', [[s * out, 0, d / 2 - 0.035], [s * (out - 0.012), 0.43, d / 2 - 0.05]], 0.0135, { sides: 12 });
    k.bar('seatWood', [[s * out, 0, -d / 2 + 0.03], [s * (out - 0.01), 0.44, -d / 2 + 0.06], [s * out, h - 0.06, -d / 2 + 0.045]], 0.0135, { sides: 12 });
    k.bar('seatWood', [[s * out, 0.2, d / 2 - 0.04], [s * out, 0.22, -d / 2 + 0.045]], 0.008);
    k.bar('seatWood', [[s * (out - 0.01), 0.405, d / 2 - 0.05], [s * (out - 0.01), 0.405, -d / 2 + 0.055]], 0.012);
  }
  for (const [y, z] of [[0.405, d / 2 - 0.05], [0.405, -d / 2 + 0.06], [0.26, d / 2 - 0.045]]) k.bar('seatWood', [[-out, y, z], [out, y, z]], 0.01);
  k.box('tint:cordSeat', w - 0.05, 0.035, d - 0.08, 0, 0.405, 0.005, { r: 0.016, puff: -0.006 });
  k.rail('seatWood', w - 0.03, 0.105, 0.018, 0.025, h - 0.105, -d / 2 + 0.05);
  k.rail('seatWood', w - 0.07, 0.03, 0.014, 0.012, h - 0.245, -d / 2 + 0.054);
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
  const r = Math.min(w, d) / 2;
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]];
  for (const [sx, sz] of legs) k.bar('seatWood', [[sx * (w / 2 - 0.02), 0, sz * (d / 2 - 0.02)], [sx * (w / 2 - 0.085), seat - 0.03, sz * (d / 2 - 0.09)]], 0.0135, { sides: 12 });
  const ring = new THREE.TorusGeometry(r - 0.045, 0.007, 8, 40).rotateX(PI / 2);
  k.raw('black', ring, 0, 0.25, 0);
  k.turned('tint:tan', [[0, seat - 0.045], [r * 0.8, seat - 0.04], [r * 0.9, seat - 0.018], [r * 0.87, seat + 0.004], [r * 0.6, seat - 0.002], [0, seat - 0.006]], 0, 0, 0, { sides: 40, smooth: true });
  for (const s of [-1, 1]) k.bar('seatWood', [[s * (r - 0.075), seat - 0.02, -d / 2 + 0.085], [s * (r - 0.06), h - 0.05, -d / 2 + 0.055]], 0.011);
  k.rail('seatWood', w - 0.09, 0.1, 0.02, 0.03, h - 0.1, -d / 2 + 0.06);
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
