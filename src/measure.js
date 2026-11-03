// Click two points to measure between them. Points snap to wall faces.
import * as THREE from '../vendor/three/three.module.js';
import { CSS2DObject } from '../vendor/three/jsm/renderers/CSS2DRenderer.js';

const SNAP = 0.12;
const dotGeo = new THREE.SphereGeometry(0.07, 16, 12);
const mat = new THREE.MeshBasicMaterial({ color: '#d1502f', depthTest: false, toneMapped: false });

export class Measure {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.renderOrder = 10;
    scene.add(this.group);
    this.active = false;
    this.start = null;
    this.preview = null;
    this.count = 0;
  }

  snap(p, rects) {
    let x = p.x;
    let y = -p.z;
    let bx = SNAP;
    let by = SNAP;
    for (const r of rects) {
      if (y > r[2] - SNAP && y < r[3] + SNAP) {
        for (const v of [r[0], r[1]]) {
          if (Math.abs(p.x - v) < bx) { bx = Math.abs(p.x - v); x = v; }
        }
      }
      if (p.x > r[0] - SNAP && p.x < r[1] + SNAP) {
        for (const v of [r[2], r[3]]) {
          if (Math.abs(-p.z - v) < by) { by = Math.abs(-p.z - v); y = v; }
        }
      }
    }
    return new THREE.Vector3(x, p.y < 0.1 ? 0.03 : p.y, -y);
  }

  makeLine(a, b) {
    const g = new THREE.Group();
    const d = a.distanceTo(b);
    for (const p of [a, b]) {
      const dot = new THREE.Mesh(dotGeo, mat);
      dot.position.copy(p);
      dot.renderOrder = 10;
      g.add(dot);
    }
    if (d > 0.001) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, d, 8), mat);
      bar.position.lerpVectors(a, b, 0.5);
      bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      bar.renderOrder = 10;
      g.add(bar);
      const el = document.createElement('div');
      el.className = 'measure-label';
      el.textContent = `${d.toFixed(2)} m`;
      const label = new CSS2DObject(el);
      label.position.lerpVectors(a, b, 0.5);
      g.add(label);
    }
    return g;
  }

  discard(g) {
    if (!g) return;
    g.traverse(o => {
      if (o.isCSS2DObject) o.element.remove();
      if (o.geometry && o.geometry !== dotGeo) o.geometry.dispose();
    });
    g.removeFromParent();
  }

  place(point) {
    if (!this.start) {
      this.start = point;
      return null;
    }
    this.discard(this.preview);
    this.preview = null;
    const a = this.start;
    this.group.add(this.makeLine(a, point));
    this.start = null;
    this.count++;
    return a.distanceTo(point);
  }

  hover(point) {
    this.discard(this.preview);
    this.preview = null;
    if (!this.start || !point) return;
    this.preview = this.makeLine(this.start, point);
    this.group.add(this.preview);
  }

  // Drops the point in progress. Returns false if there was nothing to cancel.
  cancel() {
    if (!this.start) return false;
    this.start = null;
    this.discard(this.preview);
    this.preview = null;
    return true;
  }

  clear() {
    this.cancel();
    for (const g of [...this.group.children]) this.discard(g);
    this.count = 0;
  }
}
