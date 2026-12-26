// Click two points to measure between them. Points snap to wall faces.
import * as THREE from '../vendor/three/three.module.js';
import { CSS2DObject } from '../vendor/three/jsm/renderers/CSS2DRenderer.js';

const SNAP = 0.12;

// Sizes in metres up close. Further away they grow, so lines never fade to nothing.
const LINE = 0.008;
const TICK = 0.11;
const DOT = 0.02;
const GROW_FROM = 4; // metres from the camera

// Shared by every line, so adding and removing lines leaves nothing to clean up.
const mat = new THREE.MeshBasicMaterial({ color: '#d1502f', depthTest: false, toneMapped: false });
const rod = new THREE.CylinderGeometry(1, 1, 1, 8);
const ball = new THREE.SphereGeometry(1, 16, 12);
const UP = new THREE.Vector3(0, 1, 0);

const spot = new THREE.Vector3();
const eye = new THREE.Vector3();

// A mesh whose size is set just before it is drawn, from its distance to the camera.
function steadyMesh(geometry, resize) {
  const m = new THREE.Mesh(geometry, mat);
  m.renderOrder = 10;
  m.frustumCulled = false;
  m.onBeforeRender = (renderer, scene, camera) => {
    const distance = spot.setFromMatrixPosition(m.matrixWorld).distanceTo(eye.setFromMatrixPosition(camera.matrixWorld));
    resize(m, Math.max(1, distance / GROW_FROM));
    m.updateMatrixWorld();
  };
  return m;
}

// One measurement: a line with a tick and a dot at each end, and its length.
class Ruler extends THREE.Group {
  constructor(start) {
    super();
    this.from = start.clone();
    this.length = 0;
    this.bar = steadyMesh(rod, (m, s) => m.scale.set(LINE * s, this.length, LINE * s));
    this.ticks = [0, 1].map(() => steadyMesh(rod, (m, s) => m.scale.set(LINE * s, TICK * s, LINE * s)));
    this.dots = [0, 1].map(() => steadyMesh(ball, (m, s) => m.scale.setScalar(DOT * s)));
    const el = document.createElement('div');
    el.className = 'measure-label';
    this.label = new CSS2DObject(el);
    this.add(this.bar, ...this.ticks, ...this.dots, this.label);
    this.stretchTo(start);
  }

  stretchTo(end) {
    const along = end.clone().sub(this.from);
    this.length = along.length();
    const drawn = this.length > 0.001;
    for (const part of [this.bar, this.label, ...this.ticks]) part.visible = drawn;
    this.dots[0].position.copy(this.from);
    this.dots[1].position.copy(end);
    if (!drawn) return;
    along.normalize();
    this.bar.position.lerpVectors(this.from, end, 0.5);
    this.bar.quaternion.setFromUnitVectors(UP, along);
    // Ticks lie flat and cross the line. A vertical line has no "across", so use x.
    const across = new THREE.Vector3().crossVectors(along, UP);
    if (across.length() < 0.01) across.set(1, 0, 0);
    across.normalize();
    this.ticks.forEach((tick, i) => {
      tick.position.copy(i ? end : this.from);
      tick.quaternion.setFromUnitVectors(UP, across);
    });
    this.label.position.copy(this.bar.position);
    this.label.element.textContent = `${this.length.toFixed(2)} m`;
  }

  discard() {
    this.label.element.remove();
    this.removeFromParent();
  }
}

export class Measure {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.active = false;
    this.start = null;
    this.preview = null; // the line being drawn
    this.count = 0;
  }

  // Pulls a point onto a wall face when it is close to one.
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

  // The first point starts a line, the second finishes it and returns its length.
  place(point) {
    if (!this.start) {
      this.start = point;
      this.preview = new Ruler(point);
      this.group.add(this.preview);
      return null;
    }
    const { length } = this.finish(point);
    return length;
  }

  finish(point) {
    const line = this.preview;
    line.stretchTo(point);
    this.start = null;
    this.preview = null;
    this.count++;
    return line;
  }

  // Shows the live length to the pointer. With no point, only the first dot stays.
  hover(point) {
    this.preview?.stretchTo(point ?? this.start);
  }

  // Drops the point in progress. Returns false if there was nothing to cancel.
  cancel() {
    if (!this.start) return false;
    this.start = null;
    this.preview.discard();
    this.preview = null;
    return true;
  }

  clear() {
    this.cancel();
    for (const line of [...this.group.children]) line.discard();
    this.count = 0;
  }
}
