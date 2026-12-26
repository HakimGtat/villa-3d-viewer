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
