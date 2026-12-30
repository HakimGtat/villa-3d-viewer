// Moving through the villa: the dollhouse orbit, walking, and the flights between them.
//
// Walking has three ways to move, and the visitor always wins:
//   1. keys, the joystick and dragging the view;
//   2. a `route`: an automatic walk along a path, opening doors on the way;
//   3. a `tween`: a short camera flight, during which nothing else moves the camera.
//
// Plan metres are used throughout. Plan y is world -z.
//
// Events: tap (detail: the pointer event), modechange,
//         interrupt (the visitor took over from a route or the tour),
//         dooropened (detail: door id, opened by a route)
import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/jsm/controls/OrbitControls.js';
import { setDoor } from './doors.js';
import { floorLevel } from './exterior.js';
import { Joystick } from './joystick.js';
import { WalkMap, distanceTo, findPath, inside, openLeafRect } from './pathfinding.js';

const { clamp, damp, degToRad } = THREE.MathUtils;

const EYE = 1.6;         // eye height
const RADIUS = 0.22;     // half a visitor's width
const WALK_SPEED = 2.4;  // metres per second
const HURRY = 1.8;       // Shift multiplies the speed by this
const EASE = 9;          // how quickly walking reaches full speed or stops; higher is quicker
const LOOK_EASE = 22;    // the same for turning the view
const STEP = 0.1;        // longest move checked at once, shorter than a wall is thick

const ORBIT_FOV = 38;
const LOWEST = 82; // degrees from straight up, so the camera never goes below the ground
const HOME_ANGLE = new THREE.Vector3(9, 36, 15).normalize(); // from the house to the camera
const ABOVE = new THREE.Vector3(0, 1, 0.001).normalize(); // straight down, with plan +y at the top
const PLAN_FOV = 20;      // a long lens, so walls hardly lean over the furniture
const DESIGN_TILT = 55;   // degrees; any lower and a small drag would cross the whole house
const HOME_FILL = { width: 0.92, height: 0.82 }; // share of the screen the house may take, leaving room for the bars
const HOUSE_HEIGHT = 2.6;

const TAP_SLOP = 5;       // pixels a finger may slip and still count as a tap
const TAKEOVER_DRAG = 20; // pixels of dragging that end an automatic walk

const ROUTE_SPEED = 2.2;
const ROUTE_ACCEL = 3.5;
const TURN_RATE = 2;      // radians per second when the view turns by itself
const LOOK_AHEAD = 1.2;   // look this far along the path while walking it
const DOOR_NOTICE = 2.2;  // open doors from this far away
const DOOR_WAIT = 3;      // seconds to wait at a door that stays shut

const FORWARD = ['KeyW', 'ArrowUp'];
const BACK = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const MOVE_KEYS = new Set([...FORWARD, ...BACK, ...LEFT, ...RIGHT]);
const SHIFT_KEYS = ['ShiftLeft', 'ShiftRight'];

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const touchScreen = matchMedia('(pointer: coarse)');

const smooth = t => t * t * (3 - 2 * t);
// The shortest turn that is the same as this angle, between -180 and 180 degrees.
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
// The yaw that looks along a plan direction. Yaw 0 looks towards plan +y.
export const yawTowards = (dx, dy) => Math.atan2(-dx, dy);

export class Views extends EventTarget {
  // `half` is half the size of the house: x across the plan, y along it.
  constructor(camera, dom, center, half, fov) {
    super();
    this.half = half;
    this.camera = camera;
    this.dom = dom;
    this.center = center;
    this.fov = fov;
    this.app = null;
    this.mode = 'orbit';
    this.colliders = [];
    this.tween = null;
    this.locked = false;
    this.free = HOME_FILL; // share of the screen the controls leave free while designing
    this.part = null; // what the plan view is framed on, until the visitor moves it
    this.plan = false; // looking straight down, for arranging furniture

    this.keys = new Set();
    this.presses = new Map(); // fingers or mouse buttons down on the view
    this.velocity = { x: 0, y: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.look = { yaw: 0, pitch: 0 }; // where the view is easing towards
    this.route = null;
    this.headMovement = true; // still off when the visitor asked for reduced motion
    this.stride = 0;
    this.sway = 0;

    this.setUpOrbit();
    this.joystick = new Joystick(dom.parentElement, () => this.takeOver());
    this.touching = touchScreen.matches;
    this.listenToKeys();
    this.listenToPointers();
  }

  // Doors, rooms and the tour belong to App, which is still being built when Views is
  // made. The tour, made last, calls this.
  connect(app) {
    this.app = app;
    app.addEventListener('groundtap', e => {
      const { room, x, y } = e.detail;
      if (!this.walkTo(x, y, { within: room.rects })) app.goTo(x, y, room.rects);
    });
  }

  get reduced() { return reducedMotion.matches; }
  get touring() { return !!this.app?.tour?.playing; }
  get position() { return { x: this.camera.position.x, y: -this.camera.position.z }; }

  // Input

  listenToKeys() {
    addEventListener('keydown', e => {
      if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      if (document.querySelector('dialog[open]')) return;
      // Browsers do not report keys released while Cmd is down, so forget them all.
      if (e.ctrlKey || e.metaKey || e.altKey) return this.keys.clear();
      if (this.mode !== 'walk') return;
      if (MOVE_KEYS.has(e.code)) {
        this.keys.add(e.code);
        this.takeOver();
        e.preventDefault();
      }
      if (SHIFT_KEYS.includes(e.code)) this.keys.add(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });
  }

  listenToPointers() {
    this.dom.addEventListener('pointerdown', e => this.onPress(e));
    addEventListener('pointermove', e => this.onDrag(e));
    addEventListener('pointerup', e => this.onRelease(e));
    addEventListener('pointercancel', e => this.presses.delete(e.pointerId));
    this.dom.addEventListener('wheel', () => { if (this.mode === 'orbit') this.takeOver(); }, { passive: true });
    // Safari zooms the whole page on a pinch unless told not to.
    this.dom.parentElement.addEventListener('gesturestart', e => e.preventDefault());
  }

  onPress(e) {
    this.touching = e.pointerType === 'touch';
    // Two fingers in the dollhouse are a pinch, never a tap.
    const pinch = this.mode === 'orbit' && this.presses.size > 0;
    if (pinch) for (const p of this.presses.values()) p.moved = true;
    this.presses.set(e.pointerId, { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: pinch || e.button !== 0 });
  }

  onDrag(e) {
    const press = this.presses.get(e.pointerId);
    if (!press) return;
    const dx = e.clientX - press.lastX;
    const dy = e.clientY - press.lastY;
    press.lastX = e.clientX;
    press.lastY = e.clientY;
    const travel = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    if (travel > TAP_SLOP) press.moved = true;
    if (!press.moved || this.locked) return;
    if (this.route || this.touring) {
      if (travel < TAKEOVER_DRAG) return;
      this.takeOver();
    }
    if (this.mode === 'walk' && !this.tween) this.turnBy(dx, dy, e.pointerType);
  }

  turnBy(dx, dy, pointerType) {
    const rate = pointerType === 'touch' ? 0.0055 : 0.0035;
    this.look.yaw -= dx * rate;
    this.look.pitch = clamp(this.look.pitch - dy * rate, -1.3, 1.3);
  }

  onRelease(e) {
    const press = this.presses.get(e.pointerId);
    this.presses.delete(e.pointerId);
    if (!press || press.moved) return;
    // In a clean picture a tap only brings the controls back.
    if (!this.app?.cinematic) this.takeOver();
    this.dispatchEvent(new CustomEvent('tap', { detail: e }));
  }

  // The visitor did something, so stop moving the camera for them.
  takeOver() {
    if (!this.route && !this.touring) return;
    this.halt();
    this.dispatchEvent(new Event('interrupt'));
  }

  releaseAll() {
    this.keys.clear();
    this.presses.clear();
    this.joystick.release();
  }

  // Stops drags from turning the view, while something else is being dragged.
  setLocked(on) {
    this.locked = on;
    this.orbit.enabled = !on && this.mode === 'orbit' && !this.tween;
  }

  // The dollhouse

  setUpOrbit() {
    const orbit = new OrbitControls(this.camera, this.dom);
    this.orbit = orbit;
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.09;
    orbit.rotateSpeed = 0.8;
    orbit.zoomToCursor = true;
    orbit.screenSpacePanning = false; // pan along the ground, not up into the air
    orbit.maxPolarAngle = degToRad(LOWEST);
    orbit.minDistance = 4;
    orbit.cursor.copy(this.center);
    orbit.maxTargetRadius = 15; // keeps the house in reach
    orbit.target.copy(this.center);
    this.goHome();

    // Refit the house when the window changes, unless the visitor chose their own view.
    this.atHome = true;
    orbit.addEventListener('start', () => {
      this.atHome = false;
      this.part = null;
    });
    addEventListener('resize', () => {
      if (this.atHome && this.mode === 'orbit' && !this.tween) this.goHome();
    });
  }

  goHome() {
    this.camera.position.copy(this.homePosition());
    this.camera.lookAt(this.center);
    this.camera.fov = this.orbitFov;
    this.camera.updateProjectionMatrix();
    this.orbit.target.copy(this.center);
    this.orbit.maxDistance = this.camera.position.distanceTo(this.center) * 1.5;
  }

  get orbitFov() { return this.plan ? PLAN_FOV : ORBIT_FOV; }

  // Chooses between the view from straight above, which slides, and the tilted one, which
  // turns. `steep` keeps the tilted view high enough to drag furniture in.
  setPlan(on, steep = on) {
    const { MOUSE, TOUCH } = THREE;
    const { orbit } = this;
    this.plan = on;
    orbit.enableRotate = !on;
    orbit.mouseButtons.LEFT = on ? MOUSE.PAN : MOUSE.ROTATE;
    orbit.touches.ONE = on ? TOUCH.PAN : TOUCH.ROTATE;
    orbit.touches.TWO = on ? TOUCH.DOLLY_PAN : TOUCH.DOLLY_ROTATE;
    orbit.maxPolarAngle = degToRad(steep ? DESIGN_TILT : LOWEST);
    orbit.minDistance = on ? 9 : 4;
  }

  // Leaves walking, if need be, without flying anywhere yet.
  toOrbit() {
    if (this.mode === 'orbit') return;
    this.mode = 'orbit';
    this.releaseAll();
    this.route = null;
    this.dispatchEvent(new Event('modechange'));
  }

  // Frames part of the plan: { x, y, halfX, halfY }.
  flyToPart({ x, y, halfX, halfY }) {
    const target = new THREE.Vector3(x, 0, -y);
    const position = this.fitPosition(target, new THREE.Vector2(halfX, halfY));
    this.orbit.maxDistance = this.homePosition().distanceTo(this.center) * 1.5;
    this.flyOrbit(position, target);
    this.part = { x, y, halfX, halfY };
  }

  // The controls grew or shrank, so the plan is framed again, unless the visitor chose the view.
  setFree(width, height) {
    if (Math.abs(width - this.free.width) + Math.abs(height - this.free.height) < 0.02) return;
    this.free = { width, height };
    if (!this.plan || this.mode !== 'orbit') return;
    if (this.part) this.flyToPart(this.part);
    else if (this.atHome) this.flyHome();
  }

  // Far enough back that every corner of the house is on screen, whatever its shape.
  homePosition() { return this.fitPosition(this.center, this.half); }

  fitPosition(center, half) {
    const away = this.plan ? ABOVE : HOME_ANGLE;
    const right = new THREE.Vector3(0, 1, 0).cross(away).normalize();
    const up = away.clone().cross(right);
    const halfHeight = Math.tan(degToRad(this.orbitFov / 2)); // of the picture, one metre away
    const fill = this.plan ? this.free : HOME_FILL;
    const tanUp = halfHeight * fill.height;
    const tanRight = halfHeight * this.camera.aspect * fill.width;
    let distance = 0;
    for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0, HOUSE_HEIGHT]) {
      const corner = new THREE.Vector3(x * half.x, y, z * half.y);
      const spread = Math.max(Math.abs(corner.dot(right)) / tanRight, Math.abs(corner.dot(up)) / tanUp);
      distance = Math.max(distance, spread + corner.dot(away));
    }
    return center.clone().addScaledVector(away, distance);
  }

  // Flights

  // Flies the camera somewhere. Options:
  //   time:   seconds
  //   via:    two points that bend the way there (a Bezier curve)
  //   turn:   [from, to], the part of the flight during which the view turns
  animateTo(position, quaternion, fov, done, { time = 1.1, via = null, turn = [0, 1] } = {}) {
    const from = this.camera.position.clone();
    const [a, b] = via ?? [from.clone().lerp(position, 1 / 3), from.clone().lerp(position, 2 / 3)];
    this.velocity = { x: 0, y: 0 };
    this.route = null;
    this.tween = {
      t: 0, time, turn, done,
      curve: new THREE.CubicBezierCurve3(from, a, b, position),
      q0: this.camera.quaternion.clone(), q1: quaternion,
      f0: this.camera.fov, f1: fov,
    };
    if (this.reduced) this.updateTween(time); // straight to the end: a cut
  }

  updateTween(dt) {
    const w = this.tween;
    const cam = this.camera;
    w.t = Math.min(1, w.t + dt / w.time);
    const [turnFrom, turnTo] = w.turn;
    cam.position.copy(w.curve.getPoint(smooth(w.t)));
    cam.quaternion.slerpQuaternions(w.q0, w.q1, smooth(clamp((w.t - turnFrom) / (turnTo - turnFrom), 0, 1)));
    cam.fov = THREE.MathUtils.lerp(w.f0, w.f1, smooth(w.t));
    cam.updateProjectionMatrix();
    if (w.t < 1) return;
    this.tween = null;
    w.done?.();
  }

  flyOrbit(position, target, options) {
    this.orbit.enabled = false;
    this.orbit.autoRotate = false;
    this.atHome = false;
    this.part = null;
    const m = new THREE.Matrix4().lookAt(position, target, new THREE.Vector3(0, 1, 0));
    this.animateTo(position, new THREE.Quaternion().setFromRotationMatrix(m), this.orbitFov, () => {
      this.orbit.target.copy(target);
      this.orbit.enabled = this.mode === 'orbit' && !this.locked;
    }, options);
  }

  resetView() {
    if (this.mode === 'walk') return this.exitWalk();
    this.flyHome();
  }

  // Across the street at eye height, far enough back to see the whole front.
  flyOutside() {
    const target = this.center.clone().add(new THREE.Vector3(this.camera.aspect < 1 ? -0.3 : 1.2, 1.9, this.half.y - 3));
    const away = new THREE.Vector3(-4.2, 0, 15.5).normalize();
    const wide = this.half.x * 1.35 / (Math.tan(degToRad(ORBIT_FOV / 2)) * Math.min(1.7, this.camera.aspect));
    // A tall phone screen would need to be too far away to show all of it at once.
    const far = Math.min(44, Math.max(15, wide + 3));
    this.orbit.maxPolarAngle = Math.PI / 2; // as low as the target, which is above the ground
    this.flyOrbit(target.clone().addScaledVector(away, far).setY(1.5 + far * 0.03), target);
  }

  flyHome(options) {
    const home = this.homePosition();
    this.orbit.maxDistance = home.distanceTo(this.center) * 1.5;
    if (!this.plan) this.orbit.maxPolarAngle = degToRad(LOWEST);
    this.flyOrbit(home, this.center, options);
    this.atHome = true;
  }

  walkQuaternion() {
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
  }

  setHeading(yaw, pitch = 0) {
    this.yaw = this.look.yaw = yaw;
    this.pitch = this.look.pitch = pitch;
  }

  // Swoops down from above. The last part is straight down, so it meets no walls.
  // `facing` is in degrees; 90 looks towards plan +y. Without it, the longest view wins.
  enterWalk(x, y, facing) {
    const spot = this.blocked(x, -y) ? this.safeSpot(x, y) ?? { x, y } : { x, y };
    this.orbit.enabled = false;
    this.orbit.autoRotate = false;
    this.mode = 'walk';
    this.keys.clear();
    this.setHeading(facing === undefined ? this.openYaw(spot) : degToRad(facing - 90));
    this.dispatchEvent(new Event('modechange'));
    const above = new THREE.Vector3(spot.x, 7, -spot.y);
    this.animateTo(new THREE.Vector3(spot.x, this.eyeAt(spot.x, spot.y), -spot.y), this.walkQuaternion(), this.fov, null, {
      time: 1.4,
      via: [this.camera.position.clone().lerp(above, 0.4), above],
      turn: [0.3, 1],
    });
  }

  // The way back up: straight up first, then out to where the whole house shows.
  exitWalk() {
    this.toOrbit();
    const above = this.camera.position.clone().setY(9);
    this.flyHome({ time: 1.3, via: [above, above.clone().lerp(this.homePosition(), 0.6)], turn: [0, 0.75] });
  }

  // Goes to a spot without walking there. Glides if nothing is in between, otherwise
  // hops over the walls. `facing` is the final yaw.
  moveTo(x, y, facing = this.yaw) {
    const from = this.camera.position;
    const to = new THREE.Vector3(x, this.eyeAt(x, y), -y);
    const options = { time: 0.5 };
    // A short step aside is always a glide, even if it starts inside a sofa.
    const isStep = Math.hypot(to.x - from.x, to.z - from.z) < 1;
    if (!isStep && !this.clearBetween(this.position, { x, y })) {
      options.time = 1.2;
      options.via = [from.clone().setY(8), to.clone().setY(8)];
    }
    this.setHeading(facing, this.pitch);
    this.animateTo(to, this.walkQuaternion(), this.fov, null, options);
  }

  setFov(fov) {
    this.fov = fov;
    if (this.mode !== 'walk') return;
    if (this.tween) {
      this.tween.f1 = fov;
      return;
    }
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  // Position and heading on the plan, for the mini-map. Heading is a canvas angle.
  viewer() {
    if (this.mode !== 'walk') return null;
    return { ...this.position, fov: this.camera.fov, heading: -Math.PI / 2 - this.yaw };
  }

  // Where a visitor can stand

  // The rectangles that make up the floor: rooms, doorways and the porch.
  walkable() {
    const { rooms, patches = [], porch } = this.app.floor;
    return [...rooms, ...patches, ...(porch ? [porch] : [])].flatMap(part => part.rects);
  }

  // Everything in the way except doors, since those can be opened.
  solidsWithoutDoors() {
    const doors = new Set(this.app.current.doors.map(d => d.rect));
    return this.colliders.filter(r => !doors.has(r));
  }

  // True if someone standing here would touch something or be off the floor.
  // Takes world x and z.
  blocked(x, z, radius = RADIUS) {
    const y = -z;
    if (this.colliders.some(r => distanceTo(r, x, y) < radius - 1e-6)) return true;
    return !!this.app && !this.walkable().some(r => inside(r, x, y));
  }

  clearBetween(a, b) {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.1);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (this.blocked(a.x + (b.x - a.x) * t, -(a.y + (b.y - a.y) * t), 0.1)) return false;
    }
    return true;
  }

  // The nearest place to stand, preferring the same room and somewhere with a way out.
  safeSpot(x, y) {
    const map = new WalkMap(this.walkable(), this.solidsWithoutDoors(), 0.24);
    const wayOut = new Set(map.reachable(this.app.floor.start).map(p => `${p.x},${p.y}`));
    const room = this.app.roomAt(x, y);
    let best = null;
    let bestScore = Infinity;
    for (const p of map.freePoints()) {
      let score = Math.hypot(p.x - x, p.y - y);
      if (score > bestScore) continue;
      if (!wayOut.has(`${p.x},${p.y}`)) score += 100;
      if (room && this.app.roomAt(p.x, p.y) !== room) score += 10;
      if (score < bestScore && !this.blocked(p.x, -p.y)) {
        best = p;
        bestScore = score;
      }
    }
    return best;
  }

  // The direction with the longest clear view.
  openYaw({ x, y }) {
    let best = 0;
    let bestLength = 0;
    for (let i = 0; i < 16; i++) {
      const yaw = i / 16 * Math.PI * 2;
      const [dx, dy] = [-Math.sin(yaw), Math.cos(yaw)];
      let length = 0.2;
      while (length < 10 && !this.blocked(x + dx * length, -(y + dy * length), 0.05)) length += 0.2;
      if (length > bestLength) {
        best = yaw;
        bestLength = length;
      }
    }
    return best;
  }

  // Furniture was dropped on the visitor, or a door closed on them: step aside.
  stepAside() {
    const { x, y } = this.position;
    if (this.locked || !this.blocked(x, -y)) return false;
    const spot = this.safeSpot(x, y);
    if (spot) this.moveTo(spot.x, spot.y);
    return !!spot;
  }

  // Walking along a path

  planPath(x, y, within) {
    const leaves = this.app.current.doors.map(openLeafRect);
    return findPath({ floors: this.walkable(), solids: this.solidsWithoutDoors(), leaves }, this.position, { x, y }, within);
  }

  // Walks to a spot, or as near as possible, opening doors on the way.
  // Returns false if there is no way there or nobody is walking.
  // Options: `within`, rectangles to end up inside; `speed`; `facing`, the final yaw.
  walkTo(x, y, { within = null, speed = 0, facing = null } = {}) {
    if (this.mode !== 'walk' || !this.app) return false;
    if (this.tween) {
      // Still landing. Set off as soon as that is done.
      this.tween.done = () => this.walkTo(x, y, { within, speed, facing });
      return true;
    }
    const path = this.planPath(x, y, within);
    if (!path) return false;
    if (this.reduced) {
      this.cutTo(path, facing);
      return true;
    }
    // Long walks go a little faster, so crossing the house does not drag.
    const pace = speed || clamp(path.length / 5, ROUTE_SPEED, 3.6);
    this.route = { path, doors: this.doorsOn(path), walked: 0, speed: 0, pace, facing, within, goal: { x, y }, waited: 0, replans: 0 };
    return true;
  }

  cutTo(path, facing) {
    for (const { id } of this.doorsOn(path)) this.openDoor(id);
    const end = path.at(path.length);
    const before = path.at(path.length - 0.5);
    this.camera.position.set(end.x, this.eyeAt(end.x, end.y), -end.y);
    this.setHeading(facing ?? yawTowards(end.x - before.x, end.y - before.y));
  }

  halt() { this.route = null; }

  // The doors a path passes through, with the distance at which it meets each one.
  doorsOn(path) {
    const met = [];
    for (const door of this.app.current.doors) {
      for (let at = 0; at <= path.length; at += 0.1) {
        const p = path.at(at);
        if (distanceTo(door.rect, p.x, p.y) > RADIUS + 0.02) continue;
        met.push({ id: door.id, at });
        break;
      }
    }
    return met;
  }

  // Doors are looked up by id because changing a height rebuilds them.
  findDoor(id) { return this.app.current.doors.find(d => d.id === id); }

  openDoor(id) {
    const door = this.findDoor(id);
    if (!door || door.target) return;
    setDoor(door, this.app.current.doors, true);
    this.dispatchEvent(new CustomEvent('dooropened', { detail: id }));
    this.app.notify();
  }

  // How far the visitor may walk now: to the end, or up to a door that is still shut.
  routeLimit(route) {
    let limit = route.path.length;
    for (const { id, at } of route.doors) {
      const passed = route.walked > at + 0.7;
      if (passed || at - route.walked > DOOR_NOTICE) continue;
      this.openDoor(id);
      if ((this.findDoor(id)?.t ?? 1) < 0.8) limit = Math.min(limit, at - 0.1);
    }
    return limit;
  }

  followRoute(dt) {
    const { route } = this;
    const { path } = route;
    const limit = this.routeLimit(route);
    const left = Math.max(0, limit - route.walked);
    const ahead = this.lookAlong(route, dt);

    // Slow down in time to stop, and while still turning towards the path.
    const turned = clamp((Math.cos(wrap(ahead - this.yaw)) + 0.2) / 1.1, 0, 1);
    const wanted = Math.min(route.pace * turned, Math.sqrt(2 * ROUTE_ACCEL * left) + 0.05);
    route.speed = Math.min(wanted, route.speed + ROUTE_ACCEL * dt);
    const step = Math.min(left, route.speed * dt);
    const next = path.at(route.walked + step);

    if (step && this.blocked(next.x, -next.y)) return this.replan();
    route.walked += step;
    this.camera.position.x = next.x;
    this.camera.position.z = -next.y;
    this.countStride(step, dt);

    if (path.length - route.walked < 0.02) this.route = null;
    else if (left > 0.02) route.waited = 0;
    else if ((route.waited += dt) > DOOR_WAIT) this.route = null;
  }

  // Turns the view along the path, or towards the final view near the end.
  // Returns the direction the walk is heading in.
  lookAlong(route, dt) {
    const { path, walked, facing } = route;
    const here = this.position;
    const target = path.at(walked + LOOK_AHEAD);
    const near = path.length - walked < LOOK_AHEAD;
    const heading = Math.hypot(target.x - here.x, target.y - here.y) > 0.3
      ? yawTowards(target.x - here.x, target.y - here.y) : this.yaw;
    if (near && facing !== null) {
      this.turnTowards(facing, 0, dt);
      return this.yaw; // the last steps may be taken sideways
    }
    this.turnTowards(heading, 0, dt);
    return heading;
  }

  // Something new is in the way, so find another way round.
  replan() {
    const { route } = this;
    const path = route.replans < 5 && this.planPath(route.goal.x, route.goal.y, route.within);
    if (!path) {
      this.route = null;
      return;
    }
    Object.assign(route, { path, doors: this.doorsOn(path), walked: 0, speed: 0, replans: route.replans + 1 });
  }

  // Turns the view by itself, never faster than is comfortable.
  turnTowards(yaw, pitch, dt, rate = TURN_RATE) {
    const step = rate * dt;
    this.look.yaw += clamp(wrap(yaw - this.look.yaw) * 4 * dt, -step, step);
    this.look.pitch += clamp((pitch - this.look.pitch) * 3 * dt, -step, step);
  }

  // Walking with keys or the joystick

  // The wanted velocity, in plan metres per second.
  wantedVelocity() {
    const held = codes => (codes.some(c => this.keys.has(c)) ? 1 : 0);
    let ahead = held(FORWARD) - held(BACK) - this.joystick.y;
    let side = held(RIGHT) - held(LEFT) + this.joystick.x;
    const length = Math.hypot(ahead, side);
    if (length > 1) {
      ahead /= length;
      side /= length;
    }
    const speed = WALK_SPEED * (held(SHIFT_KEYS) ? HURRY : 1);
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    return { x: (cos * side - sin * ahead) * speed, y: (cos * ahead + sin * side) * speed };
  }

  walkFreely(dt) {
    const wanted = this.wantedVelocity();
    const v = this.velocity;
    v.x = damp(v.x, wanted.x, EASE, dt);
    v.y = damp(v.y, wanted.y, EASE, dt);
    const speed = Math.hypot(v.x, v.y);
    if (speed < 0.01) {
      this.countStride(0, dt);
      return;
    }
    const before = this.position;
    const steps = Math.ceil(speed * dt / STEP);
    for (let i = 0; i < steps; i++) this.stepBy(v.x * dt / steps, v.y * dt / steps);
    const now = this.position;
    // Keep only the speed that was really possible, so walls do not store up a push.
    v.x = (now.x - before.x) / dt;
    v.y = (now.y - before.y) / dt;
    this.countStride(Math.hypot(now.x - before.x, now.y - before.y), dt);
  }

  // Moves a little, then pushes the visitor back out of anything they touch. The push
  // is at right angles to the surface, which is what makes them slide along it.
  stepBy(dx, dy) {
    const { x, y } = this.position;
    const pushed = this.pushOut(x + dx, y + dy);
    const options = [pushed, { x: x + dx, y }, { x, y: y + dy }];
    const spot = options.find(p => !this.blocked(p.x, -p.y));
    if (!spot) return;
    this.camera.position.x = spot.x;
    this.camera.position.z = -spot.y;
  }

  pushOut(x, y) {
    // A few rounds, because leaving one wall can mean touching the next.
    for (let round = 0; round < 3; round++) {
      for (const r of this.colliders) {
        const gap = distanceTo(r, x, y);
        if (gap >= RADIUS || gap === 0) continue;
        const nearX = clamp(x, r[0], r[1]);
        const nearY = clamp(y, r[2], r[3]);
        x = nearX + (x - nearX) * RADIUS / gap;
        y = nearY + (y - nearY) * RADIUS / gap;
      }
    }
    return { x, y };
  }

  // Eye height above the floor at a plan point.
  eyeAt(x, y) { return EYE + (this.app ? floorLevel(this.app.floor, x, y) : 0); }

  // A slight rise and fall with each step. It fades in and out with the walking speed.
  countStride(distance, dt) {
    const moving = this.headMovement && !this.reduced ? Math.min(1, distance / dt / WALK_SPEED) : 0;
    this.sway = damp(this.sway, moving, 6, dt);
    this.stride += distance * 5;
    const { x, z } = this.camera.position;
    this.eye = damp(this.eye ?? EYE, this.eyeAt(x, -z), 9, dt); // stepping down onto the porch
    this.camera.position.y = this.eye + Math.sin(this.stride) * 0.012 * this.sway;
  }

  // Every frame

  update(dt) {
    this.joystick.show(this.touching && this.mode === 'walk' && !this.app?.cinematic && !this.touring);
    if (!dt) return;
    if (this.tween) this.updateTween(dt);
    else if (this.mode === 'orbit') this.orbit.update(dt);
    else this.updateWalk(dt);
  }

  updateWalk(dt) {
    if (this.stepAside()) return;
    if (this.route) this.followRoute(dt);
    else this.walkFreely(dt);
    const ease = this.reduced ? 1000 : LOOK_EASE;
    this.yaw = damp(this.yaw, this.look.yaw, ease, dt);
    this.pitch = damp(this.pitch, this.look.pitch, ease, dt);
    this.camera.quaternion.copy(this.walkQuaternion());
  }
}
