// A small box of building blocks for furniture made in code.
//
// A builder calls k.box, k.cyl and so on; the kit collects the parts and finally
// joins everything made of the same surface into one mesh, which draws much faster.
// Sizes are metres. x runs left to right, y up, z towards the front of the piece.
// Positions give the centre in x and z and the BOTTOM in y, so things stack easily.
import * as THREE from '../../vendor/three/three.module.js';
import { mergeGeometries, mergeVertices } from '../../vendor/three/jsm/utils/BufferGeometryUtils.js';
import { recipeOf } from './surfaces.js';

const { sin, cos, PI, abs, sign, max, min } = Math;

// Cuts one side of a box into steps that are fine at the rounded edges and coarse in between.
function steps(size, r, atEdge, between) {
  const half = size / 2;
  const list = [];
  for (let i = 0; i < atEdge; i++) list.push(-half + r * i / atEdge);
  for (let i = 0; i <= between; i++) list.push(-half + r + (size - 2 * r) * i / between);
  for (let i = 1; i <= atEdge; i++) list.push(half - r + r * i / atEdge);
  return list;
}

// A box with rounded edges. `puff` swells the big faces like a cushion, `wrinkle`
// adds the soft unevenness of cloth.
function roundedBox(w, h, d, { r = 0.01, puff = 0, wrinkle = 0 }) {
  const radius = min(r, w / 2.01, h / 2.01, d / 2.01);
  const soft = puff || wrinkle;
  const atEdge = radius < 0.012 ? 1 : radius < 0.03 ? 2 : 3;
  const between = soft ? 7 : 1;
  const sides = [w, h, d].map(s => steps(s, radius, atEdge, soft && s > 0.25 ? between : 1));
  const g = new THREE.BoxGeometry(1, 1, 1, ...sides.map(s => s.length - 1));
  const p = g.attributes.position;
  const core = [w / 2 - radius, h / 2 - radius, d / 2 - radius];
  const v = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    for (let a = 0; a < 3; a++) {
      const list = sides[a];
      v[a] = list[Math.round((p.getComponent(i, a) + 0.5) * (list.length - 1))];
    }
    // Pull the point onto a ball of the wanted radius around the nearest core point.
    const near = v.map((c, a) => max(-core[a], min(core[a], c)));
    const out = v.map((c, a) => c - near[a]);
    const len = Math.hypot(...out) || 1;
    const q = near.map((c, a) => c + out[a] / len * radius);
    if (soft) swell(q, [w, h, d], puff, wrinkle);
    p.setXYZ(i, ...q);
  }
  // Joining the six faces lets the light run smoothly around the edges.
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const joined = mergeVertices(g);
  joined.computeVertexNormals();
  g.dispose();
  return joined;
}

// Swells along the thinnest direction, most in the middle and not at all at the rim.
function swell(q, size, puff, wrinkle) {
  const thin = size.indexOf(min(...size));
  const [a, b] = [0, 1, 2].filter(i => i !== thin);
  const [s, t] = [q[a] / size[a] * 2, q[b] / size[b] * 2];
  const middle = (1 - s ** 4) * (1 - t ** 4);
  const cloth = sin(q[a] * 13 + q[b] * 5) * sin(q[b] * 11 - q[a] * 4 + 1);
  q[thin] += sign(q[thin]) * middle * (puff + wrinkle * cloth);
}

// A sewn seat or back cushion: full in the middle, thin at the corners, with creases that
// run in from the seams. `fat` says how much the big faces bulge, in metres.
function cushion(w, h, d, { fat = 0.03, crease = 0.004, seed = 0 }) {
  const size = [w, h, d];
  const thin = size.indexOf(min(...size));
  const [a, b] = [0, 1, 2].filter(i => i !== thin);
  const radius = min(0.045, size[thin] * 0.42);
  const cuts = size.map((s, i) => steps(s, radius, 3, i === thin ? 1 : max(5, Math.round((s - 2 * radius) / 0.055))));
  const g = new THREE.BoxGeometry(1, 1, 1, ...cuts.map(s => s.length - 1));
  const p = g.attributes.position;
  const core = size.map(s => s / 2 - radius);
  const v = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    for (let k = 0; k < 3; k++) v[k] = cuts[k][Math.round((p.getComponent(i, k) + 0.5) * (cuts[k].length - 1))];
    const near = v.map((c, k) => max(-core[k], min(core[k], c)));
    const out = v.map((c, k) => c - near[k]);
    const len = Math.hypot(...out) || 1;
    const q = near.map((c, k) => c + out[k] / len * radius);
    const [s, t] = [q[a] / size[a] * 2, q[b] / size[b] * 2];
    const middle = max(0, (1 - s * s) * (1 - t * t)) ** 0.55;
    // Creases are strongest near the seams and fade towards the full middle.
    const rim = (1 - middle) * middle * 4;
    const fold = sin(q[a] * 31 + 4 * sin(q[b] * 9 + seed) + seed) * abs(t) ** 2 + sin(q[b] * 29 + 4 * sin(q[a] * 8 - seed) + seed * 2) * abs(s) ** 2;
    const soft = sin(q[a] * 9 + seed * 3) * sin(q[b] * 11 - seed) * 0.7;
    q[thin] += sign(q[thin]) * (middle - 0.55) * fat + sign(q[thin]) * crease * (fold * rim + soft * middle);
    // The sides sink in a little between the corners, where the filling pulls the cloth.
    q[a] *= 1 - 0.012 * (1 - t * t);
    q[b] *= 1 - 0.012 * (1 - s * s);
    p.setXYZ(i, ...q);
  }
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const joined = mergeVertices(g);
  joined.computeVertexNormals();
  g.dispose();
  return joined;
}

// A loose cushion sewn from two flat squares: pointed corners, thin edges, a full middle and
// creases running out to the corners. Lies flat: w by d, and h thick.
function scatter(w, h, d, seed) {
  const n = 20;
  const parts = [1, -1].map(side => {
    const g = new THREE.PlaneGeometry(2, 2, n, n);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [s, t] = [p.getX(i), p.getY(i)];
      const full = max(0, (1 - s ** 4) * (1 - t ** 4)) ** 0.62 * (1 - 0.32 * s * s * t * t);
      const pull = v => 1 - 0.11 * (1 - v * v); // edges curve in between the corners
      const round = Math.atan2(t, s);
      const far = min(1, Math.hypot(s, t));
      const crease = 0.055 * far * far * sin(round * 9 + seed * 2 + side) * full + 0.05 * sin(s * 5 + seed) * sin(t * 4 - seed + side) * full;
      p.setXYZ(i, s * w / 2 * pull(t), side * h / 2 * max(0.02, full * 0.93 + crease), -t * d / 2 * pull(s) * side);
    }
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    const soft = mergeVertices(g, 1e-5);
    soft.computeVertexNormals();
    g.dispose();
    return soft.toNonIndexed();
  });
  return mergeGeometries(parts);
}

// A cloth lying over a block and hanging down both sides and the front. `wide` and `long` are
// the size of the top, `drop` how far it hangs. Its origin is the middle of its back edge.
// Cloths on one bed share a `seed`, and `back` says where each begins, so their creases
// follow each other and none pokes through the next.
function blanket(wide, long, drop, { front = drop, bulge = 0.03, crease = 0.006, seed = 0, thick = 0.02, back = 0 }) {
  const [across, down] = [64, 40];
  const g = new THREE.PlaneGeometry(1, 1, across, down);
  const p = g.attributes.position;
  const bend = 0.055;
  // How far out and down a point is that lies `over` metres past the edge.
  const fall = over => {
    if (over <= 0) return [0, 0];
    const a = min(over / bend, PI / 2);
    return [bend * sin(a), bend * (1 - cos(a)) + max(0, over - bend * PI / 2)];
  };
  for (let i = 0; i < p.count; i++) {
    const s = p.getX(i) * (wide + 2 * drop);
    const t = (0.5 - p.getY(i)) * (long + front);
    const [ox, dx] = fall(abs(s) - wide / 2 + bend);
    const [oz, dz] = fall(t - long + bend);
    const low = Math.hypot(dx, dz);
    const hang = min(1, low / max(0.05, drop));
    const at = t + back;
    const along = abs(s) > wide / 2 ? at : s;
    const folds = hang * bulge * (0.5 + 0.32 * sin(along * 13 + seed) + 0.18 * sin(along * 29 + seed * 3));
    const x = sign(s) * (min(abs(s), wide / 2 - bend) + ox + (dx > 0.01 ? folds : 0));
    const z = min(t, long - bend) + oz + (dz > 0.01 ? folds : 0);
    const flat = 1 - min(1, low * 8);
    const wave = sin(s * 7 + 2.5 * sin(at * 5 + seed)) * sin(at * 6 + 2 * sin(s * 4 - seed)) + 0.6 * sin(s * 17 + at * 11 + 3 * sin(at * 7));
    // The hem is never level.
    const hem = hang > 0.85 ? 0.012 * sin(along * 8 + seed) : 0;
    p.setXYZ(i, x, thick - low + hem + flat * crease * wave, z);
  }
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

// A pillow: a ball squeezed towards a box. Corners stay a little pointed.
function pillow(w, h, d) {
  const g = new THREE.SphereGeometry(1, 28, 14);
  const p = g.attributes.position;
  const square = (c, e) => sign(c) * abs(c) ** e;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const ring = Math.hypot(x, z) || 1;
    const flat = ring ** 0.55;
    p.setXYZ(i, square(x / ring, 0.45) * flat * w / 2, y * h / 2, square(z / ring, 0.45) * flat * d / 2);
  }
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const joined = mergeVertices(g, 1e-5);
  joined.computeVertexNormals();
  g.dispose();
  return joined;
}

// Lays the surface's picture over a shape at its real size. Every triangle is
// painted from the side it faces, and wood grain follows the longest direction.
function paint(geometry, name) {
  const { size = 1, fit } = recipeOf(name);
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (fit && g.attributes.uv) return g;
  g.computeBoundingBox();
  const box = g.boundingBox.getSize(new THREE.Vector3()).toArray();
  const long = box.indexOf(max(...box));
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  for (let i = 0; i < p.count; i += 3) {
    [a, b, c].forEach((v, n) => v.fromBufferAttribute(p, i + n));
    const face = b.clone().sub(a).cross(c.clone().sub(a)).toArray().map(abs);
    const faces = face.indexOf(max(...face));
    const others = [0, 1, 2].filter(n => n !== faces);
    const along = others.includes(long) ? long : others[1];
    const across = others.find(n => n !== along);
    [a, b, c].forEach((v, n) => {
      uv[(i + n) * 2] = v.getComponent(across) / size;
      uv[(i + n) * 2 + 1] = v.getComponent(along) / size;
    });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export class Kit {
  constructor() {
    this.bySurface = new Map();
  }

  // Adds any shape. `tilt` is [x, y, z] in radians, around the shape's own centre.
  raw(name, geometry, x = 0, y = 0, z = 0, tilt) {
    if (tilt) geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...tilt)));
    const g = paint(geometry, name);
    g.translate(x, y, z);
    if (!this.bySurface.has(name)) this.bySurface.set(name, []);
    this.bySurface.get(name).push(g);
    return this;
  }

  // options: { r: edge radius, puff, wrinkle, tilt }
  box(name, w, h, d, x = 0, y = 0, z = 0, options = {}) {
    return this.raw(name, roundedBox(w, h, d, options), x, y + h / 2, z, options.tilt);
  }

  // A flat panel for surfaces whose picture must cover it exactly once (art, rugs).
  panel(name, w, h, d, x = 0, y = 0, z = 0, tilt) {
    return this.raw(name, new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, tilt);
  }

  // options: { fat, crease, seed, tilt }
  cushion(name, w, h, d, x = 0, y = 0, z = 0, options = {}) {
    return this.raw(name, cushion(w, h, d, options), x, y + h / 2, z, options.tilt);
  }

  // A loose cushion. `seed` gives each its own creases.
  scatter(name, w, h, d, x, y, z, tilt, seed = 0) {
    return this.raw(name, scatter(w, h, d, seed), x, y + h / 2, z, tilt);
  }

  // y is the height of the top it lies on, and z its back edge.
  blanket(name, wide, long, drop, x, y, z, options = {}) {
    return this.raw(name, blanket(wide, long, drop, options), x, y, z);
  }

  // A flat bar bent in plan, such as the back rail of a chair: `tall` high, `t` thick,
  // its ends at z and its middle `deep` further back.
  rail(name, w, tall, t, deep, y, z) {
    const n = 14;
    const g = new THREE.BoxGeometry(w, tall, t, n, 2, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const s = p.getX(i) / w * 2;
      p.setZ(i, p.getZ(i) * (1 - 0.25 * abs(p.getY(i) / tall * 2)) - deep * (1 - s * s));
    }
    g.deleteAttribute('uv');
    g.computeVertexNormals();
    return this.raw(name, g, 0, y + tall / 2, z);
  }

  pillow(name, w, h, d, x, y, z, tilt) {
    return this.raw(name, pillow(w, h, d), x, y + h / 2, z, tilt);
  }

  cyl(name, top, bottom, h, x = 0, y = 0, z = 0, { sides = 24, tilt, open = false } = {}) {
    return this.raw(name, new THREE.CylinderGeometry(top, bottom, h, sides, 1, open), x, y + h / 2, z, tilt);
  }

  // Spins a side profile [[radius, height], ...] around, like a potter's wheel.
  // `smooth` rounds the profile between the points.
  turned(name, profile, x = 0, y = 0, z = 0, { sides = 28, smooth = false } = {}) {
    let points = profile.map(([r, h]) => new THREE.Vector2(r, h));
    if (smooth) points = new THREE.SplineCurve(points).getPoints(profile.length * 4).map(p => new THREE.Vector2(max(0, p.x), p.y));
    return this.raw(name, new THREE.LatheGeometry(points, sides), x, y, z);
  }

  // A round bar bent through the given points [[x, y, z], ...]. `caps` rounds off its ends.
  bar(name, points, radius, { sides = 8, bends = points.length * 5, caps = false } = {}) {
    if (caps) for (const [x, y, z] of [points[0], points.at(-1)]) this.raw(name, new THREE.SphereGeometry(radius, 10, 8), x, y, z);
    const path = new THREE.CatmullRomCurve3(points.map(q => new THREE.Vector3(...q)), false, 'catmullrom', 0.35);
    return this.raw(name, new THREE.TubeGeometry(path, points.length === 2 ? 1 : bends, radius, sides));
  }

  ball(name, r, x, y, z, squash = 1) {
    const g = new THREE.SphereGeometry(r, 20, 14);
    g.scale(1, squash, 1);
    return this.raw(name, g, x, y + r * squash, z);
  }

  // Four legs standing inside a w by d rectangle. `round` ones taper towards the floor.
  legs(name, w, d, h, t, { round = false, y = 0 } = {}) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const [x, z] = [sx * (w - t) / 2, sz * (d - t) / 2];
        if (round) this.cyl(name, t / 2, t / 3, h, x, y, z, { sides: 12 });
        else this.box(name, t, h, t, x, y, z, { r: 0.004 });
      }
    }
    return this;
  }

  // One geometry per surface: [{ name, geometry }].
  finish() {
    return [...this.bySurface].map(([name, list]) => {
      const geometry = mergeGeometries(list);
      list.forEach(g => g.dispose());
      return { name, geometry };
    });
  }
}

export { sin, cos, PI };
