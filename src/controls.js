// Dollhouse orbit view and first-person walkthrough, with animated hand-over.
import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/jsm/controls/OrbitControls.js';

const EYE = 1.6;
const RADIUS = 0.22;
const SPEED = 2.4;
const ORBIT_FOV = 38;
const TAP_SLOP = 5;

export class Views extends EventTarget {
  constructor(camera, dom, center, fov) {
    super();
    this.camera = camera;
    this.dom = dom;
    this.center = center;
    this.fov = fov;
    this.mode = 'orbit';
    this.colliders = [];
    this.keys = new Set();
    this.yaw = 0;
    this.pitch = 0;
    this.tween = null;
    this.orbit = new OrbitControls(camera, dom);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;
    this.orbit.maxPolarAngle = THREE.MathUtils.degToRad(82);
    this.orbit.minDistance = 4;
    this.orbit.maxDistance = 100;
    this.orbit.target.copy(center);
    this.camera.position.copy(this.homePosition());
    this.camera.lookAt(center);

    addEventListener('keydown', e => {
      if (e.target.matches?.('input')) return;
      if (e.code === 'Escape') {
        this.dispatchEvent(new Event('escape'));
        return;
      }
      if (this.mode === 'walk') this.keys.add(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    let press = null;
    dom.addEventListener('pointerdown', e => {
      press = { x: e.clientX, y: e.clientY, moved: false };
    });
    addEventListener('pointerup', e => {
      if (press && !press.moved) this.dispatchEvent(new CustomEvent('tap', { detail: e }));
      press = null;
    });
    addEventListener('pointermove', e => {
      if (!press) return;
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP_SLOP) press.moved = true;
      if (this.mode === 'walk' && press.moved) {
        this.yaw -= e.movementX * 0.0035;
        this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.0035, -1.3, 1.3);
      }
    });
  }

  homePosition() {
    // Pull back on tall screens so the whole house fits across the narrow width.
    const fit = Math.max(1, 1.05 / this.camera.aspect);
    return this.center.clone().add(new THREE.Vector3(9, 36, 15).multiplyScalar(fit));
  }

  blocked(x, z, radius = RADIUS) {
    const y = -z;
    return this.colliders.some(([x0, x1, y0, y1]) =>
      x > x0 - radius && x < x1 + radius && y > y0 - radius && y < y1 + radius);
  }

  animateTo(position, quaternion, fov, done) {
    this.tween = {
      t: 0,
      p0: this.camera.position.clone(), p1: position,
      q0: this.camera.quaternion.clone(), q1: quaternion,
      f0: this.camera.fov, f1: fov,
      done,
    };
  }

  flyOrbit(position, target) {
    this.orbit.enabled = false;
    const m = new THREE.Matrix4().lookAt(position, target, new THREE.Vector3(0, 1, 0));
    this.animateTo(position, new THREE.Quaternion().setFromRotationMatrix(m), ORBIT_FOV, () => {
      this.orbit.target.copy(target);
      this.orbit.enabled = true;
    });
  }

  resetView() {
    this.flyOrbit(this.homePosition(), this.center);
  }

  walkQuaternion() {
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
  }

  enterWalk(x, y, facing = 90) {
    this.orbit.enabled = false;
    this.mode = 'walk';
    this.yaw = THREE.MathUtils.degToRad(facing - 90);
    this.pitch = 0;
    this.dispatchEvent(new Event('modechange'));
    this.animateTo(new THREE.Vector3(x, EYE, -y), this.walkQuaternion(), this.fov);
  }

  moveTo(x, y) {
    this.animateTo(new THREE.Vector3(x, EYE, -y), this.walkQuaternion(), this.fov);
  }

  exitWalk() {
    this.mode = 'orbit';
    this.keys.clear();
    this.dispatchEvent(new Event('modechange'));
    this.resetView();
  }

  setFov(fov) {
    this.fov = fov;
    if (this.mode === 'walk' && !this.tween) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  // Position and heading on the plan, for the mini-map. Heading is a canvas angle.
  viewer() {
    if (this.mode !== 'walk') return null;
    const p = this.camera.position;
    return { x: p.x, y: -p.z, fov: this.camera.fov, heading: -Math.PI / 2 - this.yaw };
  }

  update(dt) {
    const cam = this.camera;
    if (this.tween) {
      const w = this.tween;
      w.t = Math.min(1, w.t + dt / 1.1);
      const e = w.t * w.t * (3 - 2 * w.t);
      cam.position.lerpVectors(w.p0, w.p1, e);
      cam.quaternion.slerpQuaternions(w.q0, w.q1, e);
      cam.fov = THREE.MathUtils.lerp(w.f0, w.f1, e);
      cam.updateProjectionMatrix();
      if (w.t >= 1) {
        this.tween = null;
        w.done?.();
      }
      return;
    }
    if (this.mode === 'orbit') {
      this.orbit.update();
      return;
    }
    cam.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const k = this.keys;
    const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const side = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    if (!fwd && !side) return;
    const len = Math.hypot(fwd, side);
    const s = SPEED * dt / len;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const dx = (-sin * fwd + cos * side) * s;
    const dz = (-cos * fwd - sin * side) * s;
    if (!this.blocked(cam.position.x + dx, cam.position.z)) cam.position.x += dx;
    if (!this.blocked(cam.position.x, cam.position.z + dz)) cam.position.z += dz;
  }
}
