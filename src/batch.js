// Collects many flat faces and turns them into one mesh per material.
// Drawing a few big meshes is much faster than drawing hundreds of small ones.
//
// Positions are plan metres: x, y on the drawing and h for height. The 3D world
// is (x, h, -y). Texture coordinates are metres too, so a texture sets its own
// real size with `repeat`.
import * as THREE from '../vendor/three/three.module.js';

export class Batch {
  constructor() {
    this.parts = new Map(); // material -> { position, normal, uv, index }
  }

  partFor(material) {
    if (!this.parts.has(material)) this.parts.set(material, { position: [], normal: [], uv: [], index: [] });
    return this.parts.get(material);
  }

  // corners: four [x, y, h], going round the face anticlockwise as seen from its front.
  // normal: [x, y, h], the direction the face looks.
  quad(material, corners, normal) {
    const part = this.partFor(material);
    const first = part.position.length / 3;
    const [nx, ny, nh] = normal;
    for (const [x, y, h] of corners) {
      part.position.push(x, h, -y);
      part.normal.push(nx, nh, -ny);
      if (nh) part.uv.push(x, y);
      else part.uv.push(nx ? y : x, h);
    }
    part.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  // A face in any direction, with its own texture coordinates in metres. The corners may go
  // round either way. A triangle repeats its last corner.
  face(material, corners, normal, uv) {
    const [a, b, c] = corners;
    const [u, v] = [b, c].map(p => p.map((n, i) => n - a[i]));
    const turn = (u[1] * v[2] - u[2] * v[1]) * normal[0] + (u[2] * v[0] - u[0] * v[2]) * normal[1] + (u[0] * v[1] - u[1] * v[0]) * normal[2];
    const order = turn < 0 ? [3, 2, 1, 0] : [0, 1, 2, 3];
    this.quad(material, order.map(i => corners[i]), normal);
    this.parts.get(material).uv.splice(-8, 8, ...order.flatMap(i => uv[i]));
  }

  // An upright face on the line `at`. alongX says whether it runs along plan x or y;
  // facing is 1 or -1, the side it looks towards.
  upright(material, alongX, at, from, to, h0, h1, facing) {
    const point = (along, h) => (alongX ? [along, at, h] : [at, along, h]);
    const corners = [point(from, h0), point(to, h0), point(to, h1), point(from, h1)];
    // Seen from the front, a face must go round anticlockwise or it is invisible.
    if (alongX === (facing > 0)) corners.reverse();
    this.quad(material, corners, alongX ? [0, facing, 0] : [facing, 0, 0]);
  }

  // A level face at height h. facing: 1 looks up, -1 looks down.
  level(material, [x0, x1, y0, y1], h, facing) {
    const corners = [[x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h]];
    if (facing < 0) corners.reverse();
    this.quad(material, corners, [0, 0, facing]);
  }

  box(material, [x0, x1, y0, y1], h0, h1) {
    if (h1 <= h0) return;
    this.upright(material, true, y0, x0, x1, h0, h1, -1);
    this.upright(material, true, y1, x0, x1, h0, h1, 1);
    this.upright(material, false, x0, y0, y1, h0, h1, -1);
    this.upright(material, false, x1, y0, y1, h0, h1, 1);
    this.level(material, [x0, x1, y0, y1], h0, -1);
    this.level(material, [x0, x1, y0, y1], h1, 1);
  }

  // solid: false makes decoration that pointer rays pass straight through.
  addTo(group, { solid = true, shadow = true } = {}) {
    for (const [material, part] of this.parts) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(part.position, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(part.normal, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(part.uv, 2));
      geometry.setIndex(part.index);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      if (!solid) mesh.raycast = () => {};
      group.add(mesh);
    }
  }
}
