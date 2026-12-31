// Rugs, plants, art, screens, the piano and garden furniture.
// See seating.js for how builders work.
import * as THREE from '../../vendor/three/three.module.js';
import { toCreasedNormals } from '../../vendor/three/jsm/utils/BufferGeometryUtils.js';
import { curtainWidth } from '../catalog.js';
import { PI } from './kit.js';
import { books, cabinet } from './tables.js';

// Rugs

const flat = (name, fringe) => (k, { w, d, h }) => {
  const long = fringe ? d - 0.12 : d;
  k.panel(name, w, h, long);
  if (!fringe) return;
  const n = Math.round(w / 0.035);
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) k.panel('paper', 0.012, h / 2, 0.06, -w / 2 + w * (i + 0.5) / n, 0, s * (long / 2 + 0.03));
};

function rugRound(k, { w, d, h }) {
  const g = new THREE.CylinderGeometry(0.5, 0.5, h, 64);
  g.scale(w, 1, d);
  k.raw('tint:rugRound', g, 0, h / 2, 0);
}

// Plants

// One leaf growing from the origin: up along y, then bending over towards +z.
function leaf(length, width, bend, fold = 0.25) {
  const g = new THREE.PlaneGeometry(1, 1, 2, 7);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5;
    const across = p.getX(i) * 2;
    const half = width / 2 * Math.sin(PI * Math.min(1, t * 0.94 + 0.04)) ** 0.75;
    const a = bend * t;
    const lift = Math.abs(across) * half * fold;
    p.setXYZ(i, across * half, length * t * Math.cos(a * 0.6) + lift * Math.sin(a), length * t * Math.sin(a * 0.6) + lift * Math.cos(a));
  }
  g.computeVertexNormals();
  return g;
}

function addLeaf(k, name, shape, x, y, z, turn, lean) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(lean, turn, 0, 'YXZ'));
  k.raw(name, shape.applyMatrix4(m), x, y, z);
}

function pot(k, name, r, tall) {
  k.turned(name, [[0, 0], [r * 0.72, 0], [r * 0.98, tall * 0.92], [r, tall], [r - 0.018, tall], [r * 0.9, tall * 0.86], [0, tall * 0.86]], 0, 0, 0, 32);
  k.cyl('soil', r * 0.9, r * 0.9, 0.01, 0, tall * 0.86, 0);
}

// Leaf tips may lean a little outside the size in the catalogue, as they do in life.
function plantLeaves(k, { w, h }) {
  const tall = Math.min(0.36, h * 0.3);
  pot(k, 'stoneware', w * 0.38, tall);
  const n = 17;
  for (let i = 0; i < n; i++) {
    const turn = i * 2.4;
    const outer = i / n;
    const stem = (h - tall) * (0.86 - outer * 0.5);
    const lean = 0.06 + outer * 0.42;
    const tip = [Math.sin(turn) * Math.sin(lean) * stem, tall * 0.86 + Math.cos(lean) * stem, Math.cos(turn) * Math.sin(lean) * stem];
    k.bar('leafDark', [[0, tall * 0.86, 0], [tip[0] * 0.4, tall * 0.86 + (tip[1] - tall * 0.86) * 0.55, tip[2] * 0.4], tip], 0.006, { sides: 5, bends: 5 });
    addLeaf(k, i % 3 ? 'leaf' : 'leafDark', leaf(h * 0.25, h * 0.16, 1.5), ...tip, turn, lean + 0.3);
  }
}

function snakePlant(k, { w, h }) {
  const tall = h * 0.32;
  pot(k, 'ceramic', w / 2, tall);
  for (let i = 0; i < 13; i++) {
    const turn = i * 2.4;
    const out = w * 0.045 * Math.sqrt(i);
    const long = (h - tall * 0.86) * (1 - (i * 5 % 7) * 0.07);
    addLeaf(k, 'leafStripe', leaf(long, 0.075, 0.25, 0.35), Math.sin(turn) * out, tall * 0.86, Math.cos(turn) * out, turn, 0.03 + out);
  }
}

function palm(k, { w, h }) {
  const tall = 0.34;
  pot(k, 'cane', 0.2, tall);
  for (let i = 0; i < 11; i++) {
    const turn = i * 2.4;
    const reach = w * (0.33 + (i % 4) * 0.05);
    const up = (h - tall) * (1.05 - i * 0.055);
    const at = t => [Math.sin(turn) * reach * t * t, tall * 0.8 + up * Math.sin(t * 2) / Math.sin(PI / 2), Math.cos(turn) * reach * t * t];
    k.bar('leaf', [0, 0.3, 0.6, 1].map(at), 0.007, { sides: 5, bends: 10 });
    for (let j = 4; j <= 14; j++) {
      const t = j / 14;
      for (const side of [-1, 1]) addLeaf(k, 'leaf', leaf(0.25 * (1.15 - t * 0.6), 0.03, 0.7), ...at(t), turn + side * 1.0, 0.9 + t * 0.7);
    }
  }
}

function oliveTree(k, { w, h }) {
  const tall = 0.4;
  pot(k, 'terracotta', w * 0.36, tall);
  const fork = h * 0.5;
  k.bar('bark', [[0, tall * 0.8, 0], [0.03, h * 0.35, 0.01], [-0.01, fork, 0]], 0.022);
  for (let i = 0; i < 9; i++) {
    const turn = i * 2.4;
    const out = 0.1 + (i % 3) * 0.075;
    const top = fork + (h - fork - 0.1) * (0.5 + (i * 4 % 9) / 16);
    const end = [Math.sin(turn) * out, top, Math.cos(turn) * out];
    k.bar('bark', [[0, fork - 0.08, 0], [end[0] * 0.6, (fork + top) / 2, end[2] * 0.6], end], 0.008, { sides: 6, bends: 6 });
    for (let j = 0; j < 30; j++) {
      const t = 0.3 + j / 30 * 0.7;
      const a = j * 2.4;
      const spread = 0.07;
      addLeaf(k, 'leafOlive', leaf(0.1, 0.03, 0.4), end[0] * t + Math.sin(a) * spread * t, fork + (top - fork) * t, end[2] * t + Math.cos(a) * spread * t, a, 0.5 + (j % 5) * 0.25);
    }
  }
}

function planter(k, { w, d, h }) {
  const box = h * 0.55;
  k.box('oak', w, box, d, 0, 0, 0, { r: 0.012 });
  k.box('soil', w - 0.05, 0.01, d - 0.05, 0, box - 0.004, 0);
  const n = Math.round(w / 0.075);
  for (let i = 0; i < n * 3; i++) {
    const x = -w / 2 + 0.07 + (w - 0.14) * ((i % n) + 0.5) / n;
    const z = (Math.floor(i / n) - 1) * (d / 2 - 0.09) * 0.8;
    for (let j = 0; j < 5; j++) addLeaf(k, (i + j) % 3 ? 'leaf' : 'leafOlive', leaf((h - box) * (0.85 + (i * j % 4) * 0.08), 0.03, 0.3), x, box, z, i + j * 1.3, 0.05 + (j % 3) * 0.07);
  }
}

// Things on the wall. They hang at eye level: h is the height of their top edge.

const framed = (art, tall, frame = 'oak') => (k, { w, d, h }) => {
  const y = h - tall;
  k.box(frame, w, tall, d, 0, y, 0, { r: 0.004 });
  k.panel('paper', w - 0.04, tall - 0.04, 0.002, 0, y + 0.02, d / 2);
  k.panel(art, w - 0.14, tall - 0.14, 0.002, 0, y + 0.07, d / 2 + 0.0015);
};

function wallArtPair(k, { w, d, h }) {
  const each = w / 2 - 0.05;
  for (const s of [-1, 1]) {
    const x = s * (w - each) / 2;
    k.box('white', each, each, d, x, h - each, 0, { r: 0.004 });
    k.panel('artStar', each - 0.05, each - 0.05, 0.002, x, h - each + 0.025, d / 2);
  }
}

function mirror(k, { w, d, h }) {
  k.box('oak', w, h, d - 0.01, 0, 0, -0.005, { r: 0.012 });
  k.panel('mirror', w - 0.08, h - 0.08, 0.004, 0, 0.04, d / 2 - 0.006);
}

function roundMirror(k, { w, d, h }) {
  const r = w / 2;
  const facing = { sides: 56, tilt: [PI / 2, 0, 0] };
  k.cyl('brass', r, r, d - 0.006, 0, h - r - (d - 0.006) / 2, -0.003, facing);
  k.cyl('mirror', r - 0.018, r - 0.018, 0.004, 0, h - r - 0.002, d / 2 - 0.004, facing);
}

// A pair of full linen drapes, drawn back to either side of the window on a slim rail, with
// sheer cloth next to each of them that lets the daylight through.
function curtain(k, { w, h }) {
  k.box('black', w - 0.02, 0.022, 0.022, 0, h - 0.022, 0, { r: 0.004 });
  const wide = curtainWidth(w);
  const thin = wide * 0.95;
  for (const s of [-1, 1]) {
    k.box('black', 0.016, 0.016, 0.06, s * (w / 2 - 0.12), h - 0.019, -0.036, { r: 0.003 }); // bracket
    const middle = s * (w / 2 - 0.03 - wide / 2);
    k.raw('tint:drape', drape(wide, h - 0.022, Math.round(wide / 0.066), s), middle, 0.006, 0);
    k.raw('sheer', veil(thin, h - 0.026), middle - s * (wide + thin) / 2, 0.008, -0.022);
  }
}

// Thin cloth in shallow, even waves.
function veil(wide, tall) {
  const waves = Math.round(wide / 0.07);
  const g = new THREE.PlaneGeometry(1, 1, waves * 10, 4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5;
    const t = 0.5 - p.getY(i);
    const turn = (u * waves + 0.3 * Math.sin(u * 9) * t) * 2 * PI;
    p.setXYZ(i, (u - 0.5) * wide, tall * (1 - t), 0.014 * Math.sin(turn));
    g.attributes.uv.setXY(i, u * wide * 4, t * tall * 2);
  }
  g.computeVertexNormals();
  return g;
}

// Heavy cloth hanging from pinched pleats. The folds are tight at the top, open towards the
// floor, wander a little and are darker deep inside, where little light reaches.
function drape(wide, tall, pleats, side) {
  const [across, down] = [pleats * 14, 22];
  const g = new THREE.PlaneGeometry(1, 1, across, down);
  const p = g.attributes.position;
  const shade = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5;
    const t = 0.5 - p.getY(i); // 0 at the top, 1 at the floor
    const n = u * pleats;
    const wander = 0.55 * Math.sin(n * 0.9 + side) * t + 0.25 * Math.sin(n * 2.3 + 2 * t + side * 2) * t;
    const angle = (n + wander * 0.5) * 2 * PI;
    const open = 0.62 + 0.38 * Math.min(1, t * 5);
    const deep = 0.03 * open * (1 + 0.28 * Math.sin(n * 1.7 + side * 4) * t);
    const fold = Math.cos(angle);
    // Cloth curls back behind each fold, like the letter omega.
    const x = (u - 0.5) * wide * (0.93 + 0.07 * t) + Math.sin(angle * 2) * 0.007 * open;
    p.setXYZ(i, x, tall * (1 - t), 0.008 - fold * deep);
    const light = 0.62 + 0.38 * THREE.MathUtils.smoothstep(-fold, -1, 0.7);
    g.attributes.uv.setXY(i, u * wide * 5, t * tall / 0.35); // the weave runs along the folded cloth
    shade.set([light, light * 0.985, light * 0.96], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  g.computeVertexNormals();
  return g;
}

function screen(k, wide, tall, y, z) {
  k.box('black', wide, tall, 0.035, 0, y, z, { r: 0.008 });
  k.box('gloss', wide - 0.02, tall - 0.02, 0.004, 0, y + 0.01, z + 0.0175, { r: 0.0015 });
}

function tv(k, { w, d, h }) {
  screen(k, w, w * 0.575, h - w * 0.575, d / 2 - 0.02);
  k.box('black', 0.3, 0.2, d - 0.03, 0, h - w * 0.29 - 0.1, -0.015);
}

function tvUnit(k, { w, d, h }) {
  k.box('shadow', w - 0.1, 0.06, d - 0.08, 0, 0, -0.02);
  cabinet(k, 'oak', 'oak', { w, d, h: 0.4 }, { cols: Math.max(2, Math.round(w / 0.55)), rows: [1], y: 0.05, handles: 'black' });
  const wide = Math.min(1.42, w - 0.2);
  const tall = Math.min(wide * 0.575, h - 0.52);
  k.box('black', 0.5, 0.012, 0.2, 0, 0.45, -0.04, { r: 0.004 });
  k.box('black', 0.08, 0.1, 0.03, 0, 0.45, -0.06);
  screen(k, wide, tall, h - tall, -0.04);
  if (w > 1.9) books(k, -w / 2 + 0.06, -w / 2 + 0.24, 0.45, 0.02, 0.2);
}

// Three books lying on top of each other, with their pages showing on three sides.
function bookPile(k, { w, d, h }) {
  const covers = ['bookSand', 'bookBlue', 'bookRed'];
  const t = h / 3;
  covers.forEach((c, i) => {
    const s = 0.93 - i * 0.084;
    const [bw, bd] = [w * s, d * s];
    const turn = [0.05, -0.07, 0.03][i];
    const tilt = [0, turn, 0];
    const y = i * t;
    for (const at of [y, y + t - 0.005]) k.box(c, bw, 0.003, bd, 0, at, 0, { r: 0.001, tilt });
    k.box('paper', bw - 0.012, t - 0.007, bd - 0.008, 0.002 * Math.cos(turn), y + 0.003, 0, { r: 0.001, tilt });
    k.box(c, 0.003, t - 0.002, bd, -(bw / 2 - 0.0015) * Math.cos(turn), y, (bw / 2 - 0.0015) * Math.sin(turn), { r: 0.001, tilt });
  });
}

// Leafy olive-like branches in a white jug.
function branchVase(k, { h }) {
  const jug = h * 0.42;
  k.turned('ceramic', [[0, 0], [0.05, 0], [0.085, jug * 0.3], [0.08, jug * 0.55], [0.036, jug * 0.8], [0.034, jug * 0.93], [0.045, jug], [0.036, jug * 0.98], [0.028, jug * 0.85]], 0, 0, 0, { smooth: true, sides: 32 });
  const mouth = jug * 0.95;
  for (let i = 0; i < 9; i++) {
    const turn = i * 2.4 + 0.4;
    const out = 0.09 + (i * 5 % 9) * 0.013;
    const top = h - 0.03 - (i * 4 % 7) * 0.035;
    const at = t => [Math.sin(turn) * (0.012 + out * t ** 1.4), mouth + (top - mouth) * t, Math.cos(turn) * (0.012 + out * t ** 1.4)];
    k.bar('bark', [0, 0.35, 0.7, 1].map(at), 0.0026, { sides: 5, bends: 8 });
    for (let j = 0; j < 15; j++) {
      const t = 0.2 + j / 15 * 0.8;
      addLeaf(k, (i + j) % 3 ? 'leafOlive' : 'leaf', leaf(0.052, 0.024, 0.5, 0.3), ...at(t), j * 2.4 + i, 0.75 + (j % 4) * 0.22);
    }
  }
}

function piano(k, { w, d, h }) {
  const deep = 0.34;
  const back = -d / 2;
  k.box('piano', w, h - 0.03, deep, 0, 0, back + deep / 2, { r: 0.01 });
  k.box('piano', w, 0.03, deep + 0.03, 0, h - 0.03, back + deep / 2 + 0.015, { r: 0.008 });
  k.box('piano', w, 0.1, d - deep, 0, 0.6, d / 2 - (d - deep) / 2, { r: 0.008 });
  for (const s of [-1, 1]) {
    k.box('piano', 0.05, 0.14, d - deep, s * (w / 2 - 0.025), 0.68, d / 2 - (d - deep) / 2, { r: 0.01 });
    k.box('piano', 0.05, 0.62, 0.05, s * (w / 2 - 0.05), 0, d / 2 - 0.05, { r: 0.008 });
  }
  const keys = 52;
  const span = w - 0.14;
  k.box('ceramic', span, 0.02, 0.15, 0, 0.7, d / 2 - 0.1, { r: 0.002 });
  for (let i = 1; i < keys; i++) {
    const x = -span / 2 + span * i / keys;
    k.panel('shadow', 0.0015, 0.001, 0.15, x, 0.7205, d / 2 - 0.1);
    if (![2, 6].includes(i % 7)) k.box('piano', 0.012, 0.014, 0.09, x, 0.718, d / 2 - 0.13, { r: 0.002 });
  }
  k.box('piano', 0.6, 0.24, 0.015, 0, 0.88, back + deep + 0.02, { r: 0.004, tilt: [-0.2, 0, 0] });
  k.panel('paper', 0.36, 0.22, 0.002, 0, 0.905, back + deep + 0.035, [-0.2, 0, 0]);
  for (const x of [-0.07, 0, 0.07]) k.box('brass', 0.022, 0.012, 0.08, x, 0.05, back + deep + 0.035, { r: 0.004 });
}

// Garden furniture

// The woven shell of a garden seat: a wide band that runs under the seat and curls up into both
// arms, closed at the back. The arms fall away towards the front.
function wovenShell(width, deep, tall) {
  const thick = 0.075;
  const outline = (inset, bend) => {
    const [x, y] = [width / 2 - inset, inset];
    const path = new THREE.Path();
    path.moveTo(-x, tall);
    path.lineTo(-x + 0.015, y + bend);
    path.quadraticCurveTo(-x + 0.02, y, -x + bend, y);
    path.lineTo(x - bend, y);
    path.quadraticCurveTo(x - 0.02, y, x - 0.015, y + bend);
    path.lineTo(x, tall);
    return path.getPoints(9);
  };
  const outer = outline(0, 0.3);
  const band = new THREE.Shape([...outer, ...outline(thick, 0.24).reverse()]);
  const soft = { curveSegments: 1, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.012, bevelOffset: -0.012, bevelSegments: 2 };
  const parts = [
    new THREE.ExtrudeGeometry(band, { ...soft, depth: deep - 0.032 }),
    new THREE.ExtrudeGeometry(new THREE.Shape(outer), { ...soft, depth: thick - 0.032 }),
  ];
  return parts.map((g, i) => {
    g.translate(0, 0, -deep / 2 + 0.016 - (i ? 0.002 : 0));
    const p = g.attributes.position;
    for (let n = 0; n < p.count; n++) {
      const up = p.getY(n) / tall;
      const front = (p.getZ(n) + deep / 2) / deep;
      p.setY(n, p.getY(n) * (1 - 0.24 * up * front * front) + (i ? 0.012 * up : 0));
      if (up < 0.25) p.setZ(n, p.getZ(n) * (0.9 + 0.4 * up)); // tucked in underneath
    }
    g.deleteAttribute('uv');
    return toCreasedNormals(g, 0.7);
  });
}

// A woven sofa, two woven armchairs and a slatted table, as in the architect's pictures of the
// terrace. All one set, facing +z.
function loungeSet(k, { w, d }) {
  const tall = 0.72;
  const deep = 0.8;
  const seat = (width, places, x, z, turn, seed) => {
    const at = (px, pz) => [x + px * Math.cos(turn) + pz * Math.sin(turn), z - px * Math.sin(turn) + pz * Math.cos(turn)];
    for (const g of wovenShell(width, deep, tall)) k.raw('wicker', g, x, 0, z, [0, turn, 0]);
    const wide = (width - 0.17) / places;
    for (let i = 0; i < places; i++) {
      const px = (i - (places - 1) / 2) * wide;
      let [cx, cz] = at(px, 0.05);
      k.cushion('tint:linenLight', wide - 0.008, 0.17, 0.66, cx, 0.2, cz, { fat: 0.03, seed: seed + i, tilt: [0, turn, 0] });
      [cx, cz] = at(px, -0.235);
      const lean = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.16, 0, 0))));
      k.cushion('tint:linenLight', wide - 0.012, 0.4, 0.16, cx, 0.36, cz, { fat: 0.035, seed: seed + i + 5, tilt: [lean.x, lean.y, lean.z] });
    }
    const loose = (px, pz, name, size, roll, n) => {
      const [cx, cz] = at(px, pz);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(1.18, roll, 0, 'YXZ')));
      const e = new THREE.Euler().setFromQuaternion(q);
      k.scatter(name, size, 0.13, size, cx, 0.51, cz, [e.x, e.y, e.z], n);
    };
    const side = width / 2 - 0.27;
    loose(-side, -0.08, 'teal', 0.4, 0.16, seed + 1);
    if (places > 1) {
      loose(side, -0.08, 'teal', 0.4, -0.14, seed + 2);
      loose(side - 0.3, -0.05, 'teal', 0.34, 0.1, seed + 3);
    }
  };
  const long = Math.min(1.95, w - 0.4);
  seat(long, long > 1.6 ? 3 : 2, 0, -d / 2 + deep / 2, 0, 1);
  for (const s of [-1, 1]) seat(0.84, 1, s * (w / 2 - deep / 2), d / 2 - 0.42, -s * PI / 2, 4 + s);
  // The table: slats on a frame, with a pot of green on it.
  const z = d / 2 - 0.42;
  const size = Math.min(0.68, w - 2 * deep - 0.2);
  for (let i = 0; i < 6; i++) k.box('teakDark', size, 0.028, size / 6 - 0.008, 0, 0.352, z + (i - 2.5) * size / 6, { r: 0.004 });
  for (const s of [-1, 1]) {
    k.box('teakDark', 0.05, 0.05, size - 0.06, s * (size / 2 - 0.07), 0.302, z, { r: 0.004 });
    for (const t of [-1, 1]) k.box('teakDark', 0.06, 0.302, 0.06, s * (size / 2 - 0.07), 0, z + t * (size / 2 - 0.07), { r: 0.006 });
  }
  k.turned('ceramic', [[0, 0], [0.045, 0], [0.075, 0.06], [0.06, 0.13], [0.04, 0.17], [0.046, 0.19], [0.036, 0.19], [0, 0.15]], 0.1, 0.38, z - 0.08, { smooth: true });
  for (let i = 0; i < 16; i++) {
    const turn = i * 2.4;
    addLeaf(k, i % 3 ? 'leaf' : 'leafDark', leaf(0.13 + 0.05 * Math.sin(i * 5), 0.045, 0.9), 0.1 + 0.02 * Math.sin(turn), 0.54 + 0.05 * (i % 4) / 3, z - 0.08 + 0.02 * Math.cos(turn), turn, 0.25 + 0.6 * (i / 16));
  }
}

export const decor = {
  rug: flat('tint:rugPlain'), rugBerber: flat('tint:rugBerber', true), rugKilim: flat('rugKilim', true), rugClassic: flat('rugClassic', true), rugRound,
  plant: plantLeaves, snakePlant, palm, oliveTree, planter,
  wallArt: framed('artAbstract', 0.8), wallArtWide: framed('artDunes', 0.75), wallArtPair, artLake: framed('artLake', 0.98, 'black'), branchVase, mirror, roundMirror, curtain,
  tv, tvUnit, books: bookPile, piano, loungeSet,
};
