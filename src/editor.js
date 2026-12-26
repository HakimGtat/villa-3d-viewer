// Selecting, moving, turning and adding furniture.
//
// A dragged piece is always somewhere it fits: it follows the pointer, but slides along
// walls and around other furniture instead of going through them, and never leaves the house.
//
// On foot the floor is seen almost edge-on, so a drag there never reaches further than the
// first wall in sight. Pieces can also be lifted, with the arrows above them or the toolbar.
import * as THREE from '../vendor/three/three.module.js';
import { CATALOG } from './catalog.js';
import { boundsOf, footprintOf } from './furniture.js';
import { inTheWay } from './furnish.js';
import { LiftHandle } from './lift-handle.js';
import { blockedRooms } from './validate.js';

const SNAP = 0.2;
const WALL_PULL = 0.45;
const NUDGE = 0.05;
const TOUCH = 0.005; // overlapping by less than this is only touching
const TURN_AFTER = 1; // metres a piece is taken before it turns to face away from a new wall
const TUCK = new Set(['chair', 'stool', 'barStool', 'officeChair', 'pouf', 'leatherPouf']);
const OUTDOOR = new Set(['outdoor', 'plants']);
const TABLES = 'tables';
const OK = '#3f8f6b';
const BAD = '#d1502f';
const LIFT_STEP = 0.05; // metres per key press
const LEVEL = 0.05; // lifting snaps back to where the piece rests within this distance
const FAR = 9; // metres a piece can be dragged away from someone on foot
const BODY = 0.28; // half the width of the person walking

const overlaps = (a, b) => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3];
const { clamp } = THREE.MathUtils;
const halfSizes = item => {
  const { rect } = footprintOf(item);
  return [(rect[1] - rect[0]) / 2, (rect[3] - rect[2]) / 2];
};
const shrink = (r, d) => [r[0] + d, r[1] - d, r[2] + d, r[3] - d];
// How far along a ray over the plan it enters a rectangle, or Infinity.
function reachOf([x0, x1, y0, y1], from, dx, dy) {
  let [enter, leave] = [0, Infinity];
  for (const [p, d, lo, hi] of [[from.x, dx, x0, x1], [from.y, dy, y0, y1]]) {
    if (Math.abs(d) < 1e-6) {
      if (p < lo || p > hi) return Infinity;
      continue;
    }
    const [a, b] = [(lo - p) / d, (hi - p) / d];
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter <= leave ? enter : Infinity;
}
// The floor a door leaf sweeps over: a square in front of its doorway, on the side it opens to.
function sweepOf({ rect: [x0, x1, y0, y1], swing: [dx, dy], width }) {
  return [x0 + Math.min(0, dx * width), x1 + Math.max(0, dx * width), y0 + Math.min(0, dy * width), y1 + Math.max(0, dy * width)];
}
const tucks = (a, b) => TUCK.has(a) && (CATALOG[b].category === TABLES || b === 'island');

export class Editor extends EventTarget {
  constructor(app) {
    super();
    this.app = app;
    this.selected = null;
    this.drag = null;
    this.outline = this.makeOutline();
    this.handle = new LiftHandle();
    app.scene.add(this.outline, this.handle);
    app.addEventListener('frame', () => this.onFrame());

    const dom = app.surface;
    this.fingers = new Set();
    dom.addEventListener('pointerdown', e => {
      this.fingers.add(e.pointerId);
      // A second finger means a pinch, not a drag.
      if (this.fingers.size > 1) this.abort();
      else this.onDown(e);
    });
    addEventListener('pointermove', e => this.onMove(e));
    addEventListener('pointerup', e => {
      this.fingers.delete(e.pointerId);
      this.onUp(e);
    });
    addEventListener('pointercancel', e => {
      this.fingers.delete(e.pointerId);
      this.abort();
    });
    // Letting go outside the window is never reported, so leaving it ends the drag.
    addEventListener('blur', () => {
      this.fingers.clear();
      this.abort();
    });
    app.design.addEventListener('change', () => this.refresh());
  }

  get active() { return this.app.tool === 'design'; }
  get item() { return this.selected ? this.app.design.item(this.selected) : null; }

  makeOutline() {
    const g = new THREE.Group();
    this.fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }));
    this.fill.rotation.x = -Math.PI / 2;
    this.edge = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, z]) => new THREE.Vector3(x, 0, z))),
      new THREE.LineBasicMaterial({ toneMapped: false, depthTest: false }));
    this.edge.renderOrder = 9;
    // Shows which way is the front.
    this.nose = new THREE.Mesh(new THREE.CircleGeometry(0.09, 3, Math.PI / 6 - Math.PI / 3 * 2), new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false }));
    this.nose.rotation.x = -Math.PI / 2;
    this.nose.renderOrder = 9;
    g.add(this.fill, this.edge, this.nose);
    g.visible = false;
    return g;
  }

  setColor(hex) {
    for (const m of [this.fill, this.edge, this.nose]) m.material.color.set(hex);
  }

  select(id) {
    if (this.selected === id) return;
    this.selected = id;
    this.refresh();
  }

  refresh() {
    const item = this.active ? this.item : null;
    if (this.selected && !this.item) this.selected = null;
    this.outline.visible = !!item && !this.app.cinematic;
    if (item) {
      const b = boundsOf(item);
      const pad = 0.05;
      const [w, d] = [b.x1 - b.x0 + pad * 2, b.z1 - b.z0 + pad * 2];
      const [cx, cz] = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
      this.outline.position.set(item.x, 0.035 + Math.max(0, this.levelOf(item)), -item.y);
      this.outline.rotation.y = THREE.MathUtils.degToRad(item.rot);
      this.fill.position.set(cx, 0, cz);
      this.fill.scale.set(w, d, 1);
      this.edge.position.set(cx, 0, cz);
      this.edge.scale.set(w, 1, d);
      this.nose.position.set(cx, 0, cz + d / 2 + 0.12);
      this.setColor(this.fits(item) ? OK : BAD);
    }
    this.placeHandle();
    this.dispatchEvent(new Event('change'));
  }

  // Fitting

  // Whether a piece passes over or under another one that stands in the same place.
  clears(item, footprint) {
    const low = item.lift ?? 0;
    return low >= footprint.height - 0.01 || low + boundsOf(item).h <= footprint.low + 0.01;
  }

  // The space the person walking takes up, so furniture is not put on top of them.
  get body() {
    const { walking, views } = this.app;
    if (!walking || views.tween) return null;
    const { x, y } = views.position;
    return [x - BODY, x + BODY, y - BODY, y + BODY];
  }

  // True if the item is inside a room and overlaps no wall, door sweep or other piece.
  fits(item) {
    const { app } = this;
    const b = app.current;
    const rect = shrink(footprintOf(item).rect, 0.012);
    const outdoors = OUTDOOR.has(CATALOG[item.type].category) && app.outdoorsAt(item.x, item.y);
    if (!app.roomAt(item.x, item.y) && !outdoors) return false;
    if (b.colliders.some(c => overlaps(rect, c))) return false;
    if (CATALOG[item.type].loose) return true;
    if (inTheWay({ low: item.lift ?? 0 })) {
      if (b.doors.some(d => overlaps(rect, sweepOf(d)))) return false;
      if (this.body && overlaps(rect, this.body)) return false;
    }
    return !b.footprints.some(f => f.id !== item.id && overlaps(rect, f.rect) && !this.clears(item, f) && !tucks(item.type, f.type) && !tucks(f.type, item.type));
  }

  // Finding a place for a dragged piece

  // The nearest place to where the pointer asks for where the piece really fits, so it slides
  // along walls and around furniture. Null if there is none close by.
  settle(item, { turn, snap }) {
    let next = { ...item, ...this.nearestIndoors(item) };
    if (turn) next = this.backToWall(next);
    const reach = Math.hypot(...halfSizes(next)) + 0.5;
    const pushed = this.pushOut(next);
    if (Math.hypot(pushed.x - next.x, pushed.y - next.y) > reach) return null;
    const flush = snap ? this.pullToWalls(pushed) : pushed;
    return [flush, pushed, this.makeRoom(pushed)].find(p => this.fits(p)) ?? null;
  }

  // The closest point to stand furniture on: the spot itself if it is in a room already.
  nearestIndoors({ x, y, type }) {
    const { rooms, porch, courts = [] } = this.app.floor;
    const parts = OUTDOOR.has(CATALOG[type].category) ? [...rooms, ...courts, ...(porch ? [porch] : [])] : rooms;
    let best = { x, y };
    let bestDistance = Infinity;
    for (const [x0, x1, y0, y1] of parts.flatMap(p => p.rects)) {
      const px = clamp(x, x0 + 0.01, x1 - 0.01);
      const py = clamp(y, y0 + 0.01, y1 - 0.01);
      const distance = Math.hypot(px - x, py - y);
      if (distance < bestDistance) [best, bestDistance] = [{ x: px, y: py }, distance];
    }
    return best;
  }

  // Everything this piece may not overlap.
  obstacles(item) {
    const b = this.app.current;
    if (CATALOG[item.type].loose) return b.colliders;
    const others = b.footprints.filter(f => f.id !== item.id && !this.clears(item, f) && !tucks(item.type, f.type) && !tucks(f.type, item.type));
    const low = inTheWay({ low: item.lift ?? 0 }) ? [...b.doors.map(sweepOf), ...(this.body ? [this.body] : [])] : [];
    return [...b.colliders, ...low, ...others.map(f => f.rect)];
  }

  // Moves a piece out of whatever it overlaps, each time by the shortest way.
  pushOut(item) {
    const next = { ...item };
    const [hx, hy] = halfSizes(item);
    const { rect } = footprintOf(item);
    const [ox, oy] = [(rect[0] + rect[1]) / 2 - item.x, (rect[2] + rect[3]) / 2 - item.y];
    const obstacles = this.obstacles(item);
    // Several rounds, because leaving one thing can mean touching the next.
    for (let round = 0; round < 8; round++) {
      let touched = false;
      for (const o of obstacles) {
        const [cx, cy] = [next.x + ox, next.y + oy];
        const [left, right] = [o[0] - (cx + hx), o[1] - (cx - hx)];
        const [down, up] = [o[2] - (cy + hy), o[3] - (cy - hy)];
        if (left > -TOUCH || right < TOUCH || down > -TOUCH || up < TOUCH) continue;
        const [mx, my] = [-left < right ? left : right, -down < up ? down : up];
        if (Math.abs(mx) < Math.abs(my)) next.x += mx;
        else next.y += my;
        touched = true;
      }
      if (!touched) break;
    }
    return next;
  }

  // Turns a piece that belongs against a wall so its back faces the wall beside it.
  backToWall(item) {
    if (!CATALOG[item.type].wall) return item;
    const near = this.nearestWall(item, this.app.current.colliders);
    return near && near.distance < boundsOf(item).z1 + WALL_PULL ? { ...item, rot: near.rot } : item;
  }

  // Closes a small gap between a piece and the walls next to it.
  pullToWalls(item) {
    const { rect } = footprintOf(item);
    let [dx, dy] = [SNAP, SNAP];
    let [mx, my] = [0, 0];
    for (const c of this.app.current.colliders) {
      if (rect[2] < c[3] && rect[3] > c[2]) {
        for (const gap of [c[1] - rect[0], c[0] - rect[1]]) if (Math.abs(gap) < dx) { dx = Math.abs(gap); mx = gap; }
      }
      if (rect[0] < c[1] && rect[1] > c[0]) {
        for (const gap of [c[3] - rect[2], c[2] - rect[3]]) if (Math.abs(gap) < dy) { dy = Math.abs(gap); my = gap; }
      }
    }
    return { ...item, x: item.x + mx, y: item.y + my };
  }

  // The closest wall face to an item's centre, and the turn that puts its back there.
  nearestWall({ x, y }, walls) {
    let best = null;
    const consider = (distance, rot) => {
      if (distance >= 0 && (!best || distance < best.distance)) best = { distance, rot };
    };
    for (const [x0, x1, y0, y1] of walls) {
      // Reaching a little past each end, so a doorway beside the piece does not hide the wall.
      if (y > y0 - 0.5 && y < y1 + 0.5) {
        consider(x - x1, 90);
        consider(x0 - x, 270);
      }
      if (x > x0 - 0.5 && x < x1 + 0.5) {
        consider(y - y1, 180);
        consider(y0 - y, 0);
      }
    }
    return best;
  }

  // Dragging

  // Where the pointer meets the level `height` above the floor. Following the height at which
  // a piece was grabbed keeps that exact spot under the pointer.
  floorPoint(e, height = 0) {
    const { ray, camera } = this.app;
    ray.setFromCamera(this.app.ndcOf(e), camera);
    const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), new THREE.Vector3());
    return p && { x: p.x, y: -p.z };
  }

  // Where a drag on foot points to. The spot under the middle of the piece follows the
  // pointer over the floor, but no further than the wall behind it. Things that hang on a
  // wall follow the pointer over the wall instead, up and down as well.
  pointAhead(e, drag, item) {
    const { app } = this;
    const { camera } = app;
    app.ray.setFromCamera(app.ndcOf({ clientX: e.clientX + drag.shift.x, clientY: e.clientY + drag.shift.y }), camera);
    const { direction } = app.ray.ray;
    const flat = Math.hypot(direction.x, direction.z) || 1e-6;
    const [dx, dy] = [direction.x / flat, -direction.z / flat];
    const from = { x: camera.position.x, y: -camera.position.z };
    const wall = Math.min(FAR, ...app.current.colliders.map(c => reachOf(c, from, dx, dy)));
    const slope = direction.y / flat;
    if (drag.hung) {
      const reach = Math.max(0, wall - 0.05);
      const high = camera.position.y + slope * wall;
      return { x: from.x + dx * reach, y: from.y + dy * reach, lift: this.liftWithin(item, high - drag.middle) };
    }
    const floor = slope < -0.01 ? camera.position.y / -slope : Infinity;
    const reach = Math.min(floor, wall - 0.05);
    return { x: from.x + dx * reach, y: from.y + dy * reach };
  }

  // The screen distance from the pointer to the point of a piece that the drag moves.
  shiftTo(e, { x, y, z }) {
    const { camera } = this.app;
    const p = new THREE.Vector3(x, y, z).project(camera);
    if (p.z > 1) return { x: 0, y: 0 }; // behind the viewer
    const box = this.app.surface.getBoundingClientRect();
    return { x: box.left + (p.x + 1) / 2 * box.width - e.clientX, y: box.top + (1 - p.y) / 2 * box.height - e.clientY };
  }

  // The piece under a screen point: { id, point }. Aiming between the legs of a chair counts
  // as aiming at the chair.
  pick(ndc) {
    const { app } = this;
    const hit = app.pickItemHit(ndc);
    if (hit && !CATALOG[app.design.item(hit.id).type].loose) return hit;
    const spot = app.pickRoom(ndc);
    const near = spot && app.current.footprints.find(f => spot.x > f.rect[0] && spot.x < f.rect[1] && spot.y > f.rect[2] && spot.y < f.rect[3]);
    return near ? { id: near.id, point: new THREE.Vector3(spot.x, 0, -spot.y) } : hit;
  }

  // A rug fills most of a room, so it moves only once selected; otherwise the drag moves the view.
  // On foot only rugs need that, as they are what most of the floor is made of.
  canGrab(id) {
    const { loose, category } = CATALOG[this.app.design.item(id).type];
    return id === this.selected || !loose || (this.app.walking && category !== 'rugs');
  }

  showCursor(e) {
    const { app } = this;
    let cursor = '';
    if (this.drag) cursor = this.drag.lifting ? 'ns-resize' : 'grabbing';
    else if (this.active && !e.buttons && e.target === app.surface) {
      const hit = this.pick(app.ndcOf(e));
      if (this.overHandle(e)) cursor = 'ns-resize';
      else if (hit && this.canGrab(hit.id)) cursor = 'grab';
    } else if (this.active) return;
    app.surface.style.cursor = cursor;
  }

  onDown(e) {
    if (!this.active || e.button || this.drag || this.app.views.tween) return;
    if (this.overHandle(e)) return this.startLift(e);
    const hit = this.pick(this.app.ndcOf(e));
    if (!hit || !this.canGrab(hit.id)) return;
    const item = this.app.design.item(hit.id);
    const { x, y, z } = hit.point;
    this.startDrag(hit.id, e, { x: item.x - x, y: item.y + z }, y);
  }

  // `offset` is from the grabbed spot to the middle of the piece, `height` how high it is.
  startDrag(id, e, offset, height = 0) {
    this.app.views.setLocked(true);
    this.app.design.begin();
    this.blockedBefore = new Set(this.blockedWith(null));
    this.drag = { id, pointer: e.pointerId, offset, height, x: e.clientX, y: e.clientY, from: { ...this.app.design.item(id) }, moved: false, isNew: false };
    if (this.app.walking) this.aimOnFoot(e);
  }

  aimOnFoot(e) {
    const { drag } = this;
    const item = this.app.design.item(drag.id);
    const { loose, wall } = CATALOG[item.type];
    drag.hung = !!(loose && wall);
    const box = this.boxOf(item);
    drag.middle = drag.hung ? box.rest + (box.low + box.high) / 2 : 0;
    drag.shift = drag.isNew ? { x: 0, y: 0 } : this.shiftTo(e, { x: item.x, y: drag.hung ? drag.middle + (item.lift ?? 0) : 0, z: -item.y });
  }

  // Lifting

  // What a piece takes up in height: where it `rest`s and how far it reaches below and above.
  boxOf(item) {
    const mesh = this.app.current.items.get(item.id);
    if (!mesh) return { rest: 0, low: 0, high: boundsOf(item).h };
    const box = new THREE.Box3().setFromObject(mesh);
    return { rest: mesh.userData.rest, low: box.min.y - mesh.position.y, high: box.max.y - mesh.position.y };
  }

  // How high the lowest part of a piece is above the floor.
  levelOf(item) {
    const { rest, low } = this.boxOf(item);
    return rest + low + (item.lift ?? 0);
  }

  // How far a piece can go down and up from where it rests: to the floor or whatever is
  // under it, and to the ceiling or whatever is above it. Null if it hangs from the ceiling.
  liftRange(item) {
    const { hangs, rests, loose } = CATALOG[item.type];
    if (hangs) return null;
    const { rest, low, high } = this.boxOf(item);
    let min = rests || !loose ? 0 : Math.min(0, -(rest + low));
    let max = Math.max(0, this.app.design.heights().ceiling - rest - high);
    if (loose) return { min, max };
    const now = item.lift ?? 0;
    const rect = shrink(footprintOf(item).rect, 0.012);
    for (const f of this.app.current.footprints) {
      if (f.id === item.id || !overlaps(rect, f.rect) || !this.clears(item, f)) continue;
      if (f.height <= now + 0.011) min = Math.max(min, f.height);
      else max = Math.min(max, f.low - boundsOf(item).h);
    }
    return { min, max: Math.max(min, max) };
  }

  liftWithin(item, lift) {
    const range = this.liftRange(item);
    if (!range) return 0;
    const near = Math.abs(lift) < LEVEL ? 0 : lift;
    return Math.round(clamp(near, range.min, range.max) * 100) / 100;
  }

  setLift(lift) {
    const { item } = this;
    if (item) this.app.design.updateItem(item.id, { lift: this.liftWithin(item, lift) || undefined });
  }

  placeHandle() {
    const { handle, item, app } = this;
    const range = this.active && item && !app.cinematic && !(app.views.plan && !app.walking) ? this.liftRange(item) : null;
    handle.visible = !!range && range.max - range.min > 0.01 && (!this.drag?.moved || !!this.drag.lifting);
    if (!handle.visible) return;
    const { rest, high } = this.boxOf(item);
    const top = rest + high + (item.lift ?? 0);
    const mesh = app.current.items.get(item.id);
    const middle = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
    handle.place(middle.x, top, middle.z, app.camera);
  }

  overHandle(e) {
    if (!this.handle.visible) return false;
    const { x, y } = this.shiftTo(e, this.handle.position);
    return Math.hypot(x, y) < (e.pointerType === 'touch' ? 34 : 24);
  }

  startLift(e) {
    this.startDrag(this.selected, e, { x: 0, y: 0 });
    const { drag, handle } = this;
    drag.lifting = { from: this.app.design.item(drag.id).lift ?? 0, start: this.heightAt(e, handle.position), at: handle.position.clone() };
    drag.moved = true;
  }

  // The height the pointer shows on an upright sheet through `at` that faces the viewer.
  heightAt(e, at) {
    const { ray, camera } = this.app;
    ray.setFromCamera(this.app.ndcOf(e), camera);
    const facing = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const p = ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(facing, at), new THREE.Vector3());
    return p?.y ?? at.y;
  }

  // The arrows keep their size on screen, and a piece held while walking comes along.
  onFrame() {
    if (this.selected) this.placeHandle();
    const { drag, app } = this;
    if (!drag?.moved || drag.lifting || !app.walking || !drag.last) return;
    const { x, y } = app.views.position;
    if (Math.hypot(x - drag.at.x, y - drag.at.y) > 0.01) this.dragTo(drag.last);
  }

  onMove(e) {
    const drag = this.drag;
    if (!drag || e.pointerId !== drag.pointer) return this.showCursor(e);
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.moved = true;
    this.selected = drag.id;
    this.showCursor(e);
    if (drag.lifting) this.setLift(drag.lifting.from + this.heightAt(e, drag.lifting.at) - drag.lifting.start);
    else this.dragTo(e);
  }

  dragTo(e) {
    const { drag } = this;
    const item = this.app.design.item(drag.id);
    if (!item) return;
    let wanted;
    if (this.app.walking) {
      drag.last = { clientX: e.clientX, clientY: e.clientY, altKey: e.altKey };
      drag.at = this.app.views.position;
      wanted = { ...item, ...this.pointAhead(e, drag, item) };
    } else {
      const p = this.floorPoint(e, drag.height);
      if (!p) return;
      wanted = { ...item, x: p.x + drag.offset.x, y: p.y + drag.offset.y };
    }
    // A small adjustment keeps the way a piece faces. Taking it to another wall turns it.
    const far = drag.isNew || Math.hypot(wanted.x - drag.from.x, wanted.y - drag.from.y) > TURN_AFTER;
    const next = this.settle({ ...wanted, rot: drag.from.rot }, { turn: far && !e.altKey, snap: !e.altKey });
    // With nowhere to go, it waits where it last fitted until the pointer reaches a free spot.
    if (next) this.app.design.updateItem(drag.id, { x: next.x, y: next.y, rot: next.rot, lift: next.lift || undefined });
  }

  onUp(e) {
    const drag = this.drag;
    if (!drag || e.pointerId !== drag.pointer) return;
    this.drag = null;
    this.app.views.setLocked(false);
    const { design } = this.app;
    if (drag.isNew && !this.fits(design.item(drag.id))) {
      design.cancel();
      this.app.notice('Drop it on a free spot inside a room');
      return;
    }
    design.commit();
    this.selected = drag.id;
    if (drag.moved) this.warnIfBlocked();
    this.refresh();
  }

  // Allowed, because it is the visitor's house, but worth saying.
  warnIfBlocked() {
    const [room] = this.blockedWith(null).filter(name => !this.blockedBefore.has(name));
    if (room) this.app.notice(`That blocks the way to ${room}`);
  }

  // Puts everything back as it was before the drag.
  abort() {
    if (!this.drag) return false;
    this.drag = null;
    this.app.views.setLocked(false);
    this.app.design.cancel();
    return true;
  }

  // Adding

  // Adds a piece near the middle of what the visitor is looking at and selects it.
  add(type) {
    const { app } = this;
    app.setTool('design');
    const spot = this.freeSpot(type, app.focusPoint());
    if (!spot) {
      app.notice(`No free space for ${CATALOG[type].name.toLowerCase()} here`);
      return null;
    }
    const id = app.design.addItem({ type, ...spot, floor: app.floorIndex });
    if (id) this.select(id);
    else app.notice('That is as much furniture as one design can hold');
    return id;
  }

  // Starts dragging a new piece in from the catalogue. The pointer must be down.
  dragIn(type, e) {
    const { app } = this;
    if (this.drag) return;
    app.setTool('design');
    const p = (app.walking ? null : this.floorPoint(e)) ?? app.focusPoint();
    app.design.begin();
    const id = app.design.addItem({ type, x: p.x, y: p.y, floor: app.floorIndex });
    if (!id) return app.design.cancel();
    this.selected = id;
    this.startDrag(id, e, { x: 0, y: 0 });
    this.drag.moved = this.drag.isNew = true;
    if (app.walking) this.aimOnFoot(e);
    this.onMove(e);
  }

  // Rooms that would be cut off with this extra piece in the way.
  blockedWith(item) {
    const { app } = this;
    const extra = item && !CATALOG[item.type].loose && inTheWay({ low: item.lift ?? 0 }) ? footprintOf(item).rect : null;
    return blockedRooms(app.floor, app.current, app.house.site, extra);
  }

  // The nearest spot where a new piece fits and leaves every way through open.
  // If the first few spots all block something, the nearest one will do.
  freeSpot(type, { x, y }, rots = [0, 90, 180, 270]) {
    const before = this.blockedWith(null).length;
    let first = null;
    let tries = 0;
    for (let d = 0; d < 12; d += 0.25) {
      const steps = Math.max(1, Math.round(d * 10));
      for (let i = 0; i < steps; i++) {
        const a = i / steps * Math.PI * 2;
        for (const rot of rots) {
          const spot = { x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, rot };
          if (!this.fits({ type, ...spot })) continue;
          if (this.blockedWith({ type, ...spot }).length <= before) return spot;
          first ??= spot;
          if (++tries >= 40) return first;
        }
      }
    }
    return first;
  }

  // Changing the selected piece

  rotate(degrees) {
    const { item } = this;
    if (!item) return;
    const next = { ...item, rot: ((item.rot + degrees) % 360 + 360) % 360 };
    const { x, y, rot } = this.makeRoom(next);
    this.app.design.updateItem(item.id, { x, y, rot });
  }

  // Shifts a piece that no longer fits (turned or widened by a wall) to the nearest place
  // where it does. If there is none it stays put, outlined in red.
  makeRoom(item) {
    if (this.fits(item)) return item;
    for (let d = 0.05; d <= 1.2; d += 0.05) {
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2;
        const next = { ...item, x: item.x + Math.cos(a) * d, y: item.y + Math.sin(a) * d };
        if (this.fits(next)) return next;
      }
    }
    return item;
  }

  // patch: { w?, d?, color? }
  restyle(patch) {
    const { item } = this;
    if (!item) return;
    const { x, y } = this.makeRoom({ ...item, ...patch });
    this.app.design.updateItem(item.id, { ...patch, x, y });
  }

  nudge(dx, dy) {
    const { item } = this;
    if (!item) return;
    // The arrow keys follow the screen, whichever way the house is turned.
    const quarter = Math.round(this.app.views.orbit.getAzimuthalAngle() / (Math.PI / 2));
    for (let i = 0; i < ((quarter % 4) + 4) % 4; i++) [dx, dy] = [-dy, dx];
    const next = { ...item, x: item.x + dx * NUDGE, y: item.y + dy * NUDGE };
    if (this.fits(next) || !this.fits(item)) this.app.design.updateItem(item.id, { x: next.x, y: next.y });
  }

  duplicate() {
    const { item } = this;
    if (!item) return;
    const { id, ...copy } = item;
    const { w, d, lift } = item;
    const spot = this.freeSpotFor({ type: item.type, w, d, lift }, item);
    if (!spot) return this.app.notice('No free space for a copy nearby');
    const made = this.app.design.addItem({ ...copy, ...spot });
    if (made) this.select(made);
  }

  freeSpotFor(shape, from) {
    for (let d = 0.25; d < 8; d += 0.25) {
      for (let i = 0; i < 24; i++) {
        const a = i / 24 * Math.PI * 2;
        const spot = { x: from.x + Math.cos(a) * d, y: from.y + Math.sin(a) * d, rot: from.rot };
        const probe = { ...shape, ...spot };
        const clear = !CATALOG[shape.type].loose || !this.app.design.items.some(i2 => i2.type === shape.type && Math.hypot(i2.x - spot.x, i2.y - spot.y) < 0.5);
        if (clear && this.fits(probe)) return spot;
      }
    }
    return null;
  }

  remove() {
    const { item } = this;
    if (!item) return;
    this.app.design.removeItem(item.id);
    this.app.notice(`Removed ${CATALOG[item.type].name.toLowerCase()}. Ctrl+Z brings it back.`);
  }

  // Returns true if the key was used.
  onKey(e) {
    if (!this.active || !this.item || e.ctrlKey || e.metaKey) return false;
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (e.code === 'KeyR') this.rotate(e.shiftKey ? 15 : 90);
    else if (e.code === 'PageUp') this.setLift((this.item.lift ?? 0) + LIFT_STEP);
    else if (e.code === 'PageDown') this.setLift((this.item.lift ?? 0) - LIFT_STEP);
    else if (e.code === 'Delete' || e.code === 'Backspace') this.remove();
    else if (arrows[e.code] && this.app.views.mode === 'orbit') this.nudge(...arrows[e.code]);
    else return false;
    return true;
  }
}
