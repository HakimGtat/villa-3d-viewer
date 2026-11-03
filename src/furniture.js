// Low-detail placeholder furniture built from simple shapes.
// Each builder faces local +Z, sits on y = 0 and takes width (x) and depth (z).
import * as THREE from '../vendor/three/three.module.js';
import { RoundedBoxGeometry } from '../vendor/three/jsm/geometries/RoundedBoxGeometry.js';

const std = (color, roughness = 0.75) => new THREE.MeshStandardMaterial({ color, roughness });
const M = {
  fabric: std('#c9c5bc', 0.95),
  cushion: std('#dcd8cf', 0.95),
  linen: std('#f1eee8', 0.95),
  blanket: std('#a8b4bd', 0.95),
  wood: std('#b08d67', 0.6),
  woodDark: std('#7c6248', 0.6),
  white: std('#f4f3f0', 0.45),
  steel: std('#c6c9cc', 0.35),
  stone: std('#dedbd5', 0.4),
  black: std('#2d2e30', 0.4),
  leaf: std('#5f8c5a', 0.8),
  pot: std('#b9a48c', 0.8),
};

function add(g, w, h, d, x, y, z, mat, radius = 0) {
  const geo = radius ? new RoundedBoxGeometry(w, h, d, 3, radius) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}

function legs(g, w, d, h, t, mat) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add(g, t, h, t, sx * (w - t) / 2, 0, sz * (d - t) / 2, mat);
  }
}

function sofa(g, w = 2.2, d = 0.9) {
  add(g, w, 0.28, d, 0, 0.08, 0, M.fabric, 0.05);
  add(g, w, 0.45, 0.22, 0, 0.3, -(d - 0.22) / 2, M.fabric, 0.07);
  for (const s of [-1, 1]) add(g, 0.2, 0.32, d, s * (w - 0.2) / 2, 0.3, 0, M.fabric, 0.06);
  const seats = Math.max(2, Math.round((w - 0.4) / 0.75));
  const sw = (w - 0.4) / seats;
  for (let i = 0; i < seats; i++) {
    add(g, sw - 0.02, 0.12, d - 0.26, -(w - 0.4) / 2 + sw * (i + 0.5), 0.34, 0.1, M.cushion, 0.04);
  }
}

function armchair(g, w = 0.85, d = 0.85) { sofa(g, w + 0.15, d); }

function coffeeTable(g, w = 1.2, d = 0.6) {
  add(g, w, 0.04, d, 0, 0.36, 0, M.wood);
  legs(g, w - 0.06, d - 0.06, 0.36, 0.04, M.woodDark);
}

function diningTable(g, w = 1.0, d = 2.2) {
  add(g, w, 0.05, d, 0, 0.7, 0, M.wood);
  legs(g, w - 0.08, d - 0.08, 0.7, 0.07, M.woodDark);
}

function chair(g) {
  add(g, 0.44, 0.05, 0.44, 0, 0.44, 0, M.cushion, 0.015);
  add(g, 0.44, 0.45, 0.04, 0, 0.47, -0.2, M.woodDark);
  legs(g, 0.42, 0.42, 0.44, 0.04, M.woodDark);
}

function bed(g, w = 1.8, d = 2.05) {
  add(g, w, 0.28, d, 0, 0.04, 0, M.wood);
  add(g, w - 0.04, 0.22, d - 0.08, 0, 0.32, 0.02, M.linen, 0.07);
  add(g, w, 0.95, 0.07, 0, 0, -(d - 0.07) / 2, M.woodDark);
  add(g, w - 0.02, 0.05, d * 0.42, 0, 0.52, d * 0.27, M.blanket, 0.02);
  const n = w > 1.5 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? 0 : (i ? 1 : -1) * w / 4;
    add(g, w / n - 0.14, 0.13, 0.42, x, 0.54, -d / 2 + 0.34, M.white, 0.06);
  }
}

function nightstand(g) {
  add(g, 0.48, 0.5, 0.42, 0, 0, 0, M.wood);
  add(g, 0.4, 0.015, 0.01, 0, 0.3, 0.215, M.woodDark);
}

function wardrobe(g, w = 2.0, d = 0.6) {
  add(g, w, 2.2, d, 0, 0, 0, M.white);
  const n = Math.round(w / 0.6);
  for (let i = 1; i < n; i++) add(g, 0.01, 2.1, 0.01, -w / 2 + i * w / n, 0.05, d / 2 + 0.002, M.woodDark);
}

function desk(g, w = 1.2, d = 0.6) {
  add(g, w, 0.04, d, 0, 0.72, 0, M.wood);
  legs(g, w - 0.04, d - 0.04, 0.72, 0.04, M.woodDark);
  add(g, 0.42, 0.05, 0.42, 0, 0.44, d / 2 + 0.2, M.black, 0.015);
  add(g, 0.05, 0.44, 0.05, 0, 0, d / 2 + 0.2, M.steel);
}

function counter(g, w = 3.0, d = 0.6) {
  add(g, w, 0.82, d - 0.03, 0, 0.08, -0.015, M.white);
  add(g, w + 0.02, 0.04, d + 0.02, 0, 0.9, 0, M.stone);
  const hob = add(g, 0.6, 0.012, 0.5, -w * 0.12, 0.94, 0, M.black);
  hob.castShadow = false;
  add(g, 0.7, 0.012, 0.42, w * 0.2, 0.94, 0, M.steel);
  const n = Math.round(w / 0.6);
  for (let i = 1; i < n; i++) add(g, 0.008, 0.78, 0.008, -w / 2 + i * w / n, 0.1, d / 2 - 0.028, M.steel);
}

function island(g, w = 1.0, d = 1.8) {
  add(g, w - 0.14, 0.86, d - 0.14, 0, 0.04, 0, M.white);
  add(g, w, 0.05, d, 0, 0.9, 0, M.stone);
}

function fridge(g) {
  add(g, 0.8, 1.9, 0.68, 0, 0, 0, M.steel, 0.02);
  add(g, 0.8, 0.012, 0.012, 0, 1.25, 0.342, M.black);
}

function tvUnit(g, w = 2.2, d = 0.4) {
  add(g, w, 0.42, d, 0, 0.08, 0, M.white);
  add(g, 1.4, 0.8, 0.05, 0, 0.62, 0, M.black);
}

function toilet(g) {
  add(g, 0.38, 0.75, 0.16, 0, 0, -0.26, M.white, 0.03);
  add(g, 0.36, 0.4, 0.46, 0, 0, 0.05, M.white, 0.1);
}

function sink(g) {
  add(g, 0.5, 0.74, 0.42, 0, 0, 0, M.white, 0.02);
  add(g, 0.36, 0.01, 0.26, 0, 0.74, 0.02, M.steel);
  add(g, 0.03, 0.1, 0.03, 0, 0.74, -0.15, M.steel);
}

function tub(g, w = 1.7, d = 0.75) {
  add(g, w, 0.55, d, 0, 0, 0, M.white, 0.04);
  add(g, w - 0.16, 0.01, d - 0.16, 0, 0.55, 0, M.stone);
}

function rug(g, w = 2, d = 3, color = '#b5a78f') {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), std(color, 1));
  m.position.y = 0.006;
  m.receiveShadow = true;
  g.add(m);
}

export function plant(g, scale = 1) {
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * scale, 0.15 * scale, 0.36 * scale, 18), M.pot);
  pot.position.y = 0.18 * scale;
  pot.castShadow = true;
  g.add(pot);
  const count = 11;
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2;
    const tilt = 0.35 + (i % 3) * 0.28;
    const len = (0.75 + (i % 2) * 0.25) * scale;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M.leaf);
    leaf.scale.set(0.08 * scale, len / 2, 0.025 * scale);
    leaf.position.set(Math.sin(a) * Math.sin(tilt) * len / 2, 0.34 * scale + Math.cos(tilt) * len / 2, Math.cos(a) * Math.sin(tilt) * len / 2);
    leaf.rotation.set(0, a, 0, 'YXZ');
    leaf.rotateX(tilt);
    leaf.castShadow = true;
    g.add(leaf);
  }
}

const BUILDERS = {
  sofa, armchair, coffeeTable, diningTable, chair, bed, nightstand, wardrobe, desk,
  counter, island, fridge, tvUnit, toilet, sink, tub, rug, plant: g => plant(g),
};

export function buildFurniture(item) {
  const g = new THREE.Group();
  const build = BUILDERS[item.type];
  if (!build) throw new Error(`Unknown furniture type: ${item.type}`);
  build(g, item.w, item.d, item.color);
  g.position.set(item.x, 0, -item.y);
  g.rotation.y = THREE.MathUtils.degToRad(item.rot ?? 0);
  return g;
}
