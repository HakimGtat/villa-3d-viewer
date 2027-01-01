// The coordinator: owns the current state of the view and connects the modules.
// It never touches page elements; ui/ listens to its events and draws the controls.
//
// Events: change (anything the controls show), room (detail: room | null),
//         hover (detail: { title, text, x, y } | null), prompt (detail: text | null),
//         notice (detail: text)
import * as THREE from '../vendor/three/three.module.js';
import { applyFinishes, buildFloor, buildShell } from './building.js';
import { CATALOG } from './catalog.js';
import { Views } from './controls.js';
import { encodeDesign, roomId } from './design.js';
import { leavesOf, setDoor, solidDoorRects, updateDoors } from './doors.js';
import { Editor } from './editor.js';
import { Engine } from './engine.js';
import { Environment } from './environment.js';
import { inTheWay, syncFurniture } from './furnish.js';
import { addressOf } from './houses.js';
import { Materials } from './materials.js';
import { Measure } from './measure.js';
import { Tour, viewOfRoom } from './tour.js';
import { validate } from './validate.js';

const REACH = 2.5;
const REMOVE_REACH = 6;
const DOUBLE_PRESS = 600;
const inRects = (rects, x, y) => rects.some(r => x >= r[0] && x <= r[1] && y >= r[2] && y <= r[3]);
const areaOf = rects => rects.reduce((s, r) => s + (r[1] - r[0]) * (r[3] - r[2]), 0);
const biggest = rects => [...rects].sort((a, b) => areaOf([b]) - areaOf([a]))[0];
const extentOf = rects => ({
  x0: Math.min(...rects.map(r => r[0])), x1: Math.max(...rects.map(r => r[1])),
  y0: Math.min(...rects.map(r => r[2])), y1: Math.max(...rects.map(r => r[3])),
});
const middle = r => [(r[0] + r[1]) / 2, (r[2] + r[3]) / 2];

export class App extends EventTarget {
  constructor(house, design, stage) {
    super();
    this.house = house;
    this.design = design;
    this.floorIndex = 0;
    this.tool = 'look'; // 'look' | 'design' | 'measure'
    this.designView = 'above'; // how the design tool shows the house: 'above' | '3d' | 'walk'
    this.labelsOn = true;
    this.overlayOn = false;
    this.roofOn = false; // the finished house from outside, instead of the open one
    this.cinematic = false;
    this.cut = Infinity;
    this.fov = 68;
    this.aimed = null;
    this.currentRoom = null;
    this.hoverRoom = null;
    this.ray = new THREE.Raycaster();

    this.engine = new Engine(stage);
    this.scene = this.engine.scene;
    this.camera = this.engine.camera;
    this.surface = this.engine.surface;
    const { x0, x1, y0, y1 } = extentOf(house.floors[0].walls.map(w => w.r));
    this.center = new THREE.Vector3((x0 + x1) / 2, 0, -(y0 + y1) / 2);
    const half = new THREE.Vector2((x1 - x0) / 2, (y1 - y0) / 2);
    this.env = new Environment(this.scene, this.engine.renderer, house);
    this.views = new Views(this.camera, this.surface, this.center, half, this.fov);

    this.mats = new Materials(design);
    this.built = house.floors.map(f => buildFloor(f, house.site, design.heights(), this.mats));
    for (const b of this.built) this.scene.add(b.group);
    this.overlays = house.floors.map((f, i) => this.buildOverlay(f, i));
    this.highlight = new THREE.Group();
    this.scene.add(this.highlight);

    this.measure = new Measure(this.scene);
    this.editor = new Editor(this);
    this.tour = new Tour(this);

    this.views.addEventListener('modechange', () => this.onModeChange());
    this.views.addEventListener('tap', e => this.onTap(e.detail));
    this.surface.addEventListener('dblclick', e => this.walkIntoRoom(e));
    this.surface.addEventListener('pointermove', e => this.onPointerMove(e));
    this.surface.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.setHover(null);
    });
    addEventListener('keydown', e => this.onKey(e));
    design.addEventListener('change', e => this.onDesign(e.detail.kind));

    this.onDesign('all');
    this.showFloor(0);
    this.reportLayout();
  }

  get floor() { return this.house.floors[this.floorIndex]; }
  get current() { return this.built[this.floorIndex]; }
  get walking() { return this.views.mode === 'walk'; }

  notify() { this.dispatchEvent(new Event('change')); }
  send(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  notice(text) { this.send('notice', text); }

  setPrompt(text) {
    if (text === this.promptText) return;
    this.promptText = text;
    this.send('prompt', text);
  }

  // The frame loop

  start() {
    const clock = new THREE.Clock();
    this.engine.renderer.setAnimationLoop(() => {
      this.tick(Math.min(clock.getDelta(), 0.05));
      this.engine.render();
    });
  }

  tick(dt) {
    this.tour.update(dt);
    this.views.update(dt);
    this.env.update(dt);
    if (updateDoors(this.current.doors, dt)) this.refreshSolids();
    if (this.walking) {
      this.camera.updateMatrixWorld();
      this.updateAim();
      const p = this.camera.position;
      this.setCurrentRoom(this.roomAt(p.x, -p.z));
    }
    this.dispatchEvent(new Event('frame'));
  }

  // Redrawing after the design changes

  onDesign(kind) {
    const all = kind === 'all';
    if (all || ['heights', 'style', 'finishes'].includes(kind)) this.rebuildShell();
    if (all || kind === 'style' || kind === 'finishes') this.built.forEach(applyFinishes);
    // Ceiling lights hang from the ceiling, so furniture follows the heights too.
    if (all || kind === 'items' || kind === 'heights') {
      this.built.forEach((b, i) => syncFurniture(b, this.design.items.filter(item => item.floor === i)));
      this.refreshSolids();
    }
    if (all || kind === 'time') this.env.setTime(this.design.state.time);
    this.notify();
  }

  rebuildShell() {
    const cut = this.walking || this.roofOn ? Infinity : this.cut;
    this.built.forEach((b, i) => buildShell(b, this.house.floors[i], this.design.heights(), cut));
    this.applyVisibility();
    this.refreshSolids();
  }

  refreshSolids() {
    const b = this.current;
    this.views.colliders = [...b.colliders, ...b.footprints.filter(inTheWay).map(f => f.rect), ...solidDoorRects(b.doors)];
  }

  // Null for a house without a picture of its plan; the View menu then leaves the switch out.
  buildOverlay(floor, i) {
    if (!floor.plan) return null;
    const { width, depth } = this.house.site;
    // `area` is the part of the plot the picture covers. `turned`: the sheet is drawn
    // rotated, so its long edge runs along plan y.
    const { area: [x0, x1, y0, y1] = [0, width, 0, depth], turned } = floor.plan;
    const [wide, tall] = turned ? [y1 - y0, x1 - x0] : [x1 - x0, y1 - y0];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), new THREE.MeshBasicMaterial({ toneMapped: false }));
    m.material.color.setScalar(1.8); // the camera look dims everything; more than this washes out the lines
    m.rotation.set(-Math.PI / 2, 0, turned ? Math.PI / 2 : 0, 'YXZ');
    m.position.set((x0 + x1) / 2, 0.05, -(y0 + y1) / 2);
    m.visible = false;
    this.built[i].group.add(m);
    return m;
  }

  // The drawing is a big picture that most visitors never open, so it waits until it is wanted.
  loadOverlay(i) {
    const { material } = this.overlays[i];
    if (material.map) return;
    material.map = new THREE.TextureLoader().load(this.house.floors[i].plan.image);
    material.map.colorSpace = THREE.SRGBColorSpace;
    material.map.anisotropy = 8;
    material.needsUpdate = true;
  }

  applyVisibility() {
    const { walking, overlayOn, roofOn } = this;
    this.built.forEach((b, i) => {
      const active = i === this.floorIndex;
      b.group.visible = active;
      b.ceilings.visible = b.roof.visible = walking || roofOn;
      b.roof.traverse(m => { if (m.userData.outsideOnly) m.visible = roofOn; });
      b.furniture.visible = b.scenery.visible = b.floors.visible = !overlayOn;
      if (this.overlays?.[i]) this.overlays[i].visible = overlayOn;
      for (const l of b.labels) l.visible = active && this.labelsOn && !walking && !roofOn && !this.cinematic && this.tool !== 'design';
    });
    this.mats.setGhost(overlayOn);
    this.engine.setAO(!overlayOn);
  }

  // View state

  showFloor(i) {
    this.floorIndex = i;
    this.refreshSolids();
    this.applyVisibility();
    this.notify();
  }

  setTool(tool) {
    if (tool === this.tool) return;
    if (this.tool === 'measure') this.measure.cancel();
    if (tool !== 'look') this.tour.stop();
    if (tool !== 'look') this.setRoof(false, false);
    const wasDesigning = this.tool === 'design';
    this.tool = tool;
    if (tool === 'design') {
      // Whoever is walking keeps walking, and can move things around them.
      if (this.walking) this.designView = 'walk';
      else if (this.designView === 'walk') this.designView = 'above';
      this.showDesignView(this.currentRoom);
    } else if (wasDesigning && !this.walking) {
      this.views.setPlan(false);
      this.views.flyHome();
    }
    this.measure.active = tool === 'measure';
    this.applyVisibility(); // labels would cover the furniture while designing
    if (tool !== 'look') this.setOverlay(false);
    this.setHover(null);
    this.editor.select(null);
    this.editor.refresh();
    this.notify();
  }

  setDesignView(view) {
    if (view === this.designView) return;
    // Stay at the same room, whichever way it is shown.
    const { x, z } = this.views.orbit.target;
    const room = this.walking ? this.currentRoom : (this.views.atHome ? null : this.roomAt(x, -z));
    this.designView = view;
    if (this.tool === 'design') this.showDesignView(room);
    this.notify();
  }

  showDesignView(room) {
    if (this.designView === 'walk') {
      if (this.walking) return;
      this.views.setPlan(false);
      const spot = room && this.clearSpot(...middle(biggest(room.rects)), room.rects);
      if (spot) this.views.enterWalk(...spot);
      else this.enterWalkDefault();
      return;
    }
    this.views.setPlan(this.designView === 'above', true);
    this.views.toOrbit();
    if (room) this.goToRoom(room);
    else this.views.flyHome();
  }

  setCut(v) {
    this.cut = v >= this.design.heights().ceiling ? Infinity : v;
    this.rebuildShell();
    this.notify();
  }

  setFov(v) {
    this.fov = v;
    this.views.setFov(v);
    this.notify();
  }

  setLabels(on) {
    this.labelsOn = on;
    this.applyVisibility();
    this.notify();
  }

  get hasDrawing() { return this.overlays.some(Boolean); }

  setOverlay(on) {
    if (on === this.overlayOn || !this.hasDrawing) return;
    if (on) this.setRoof(false);
    this.overlayOn = on;
    if (on) this.overlays.forEach((overlay, i) => overlay && this.loadOverlay(i));
    this.applyVisibility();
    this.notify();
  }

  // Puts the roof on and stands in front of the house, or takes it off again. Anything
  // that needs to look into the rooms takes it off too.
  setRoof(on, fly = true) {
    if (on === this.roofOn) return;
    if (on) {
      this.tour.stop();
      this.setTool('look');
      this.setOverlay(false);
      this.setHover(null);
      this.views.toOrbit();
    }
    this.roofOn = on;
    if (this.cut !== Infinity) this.rebuildShell();
    else this.applyVisibility();
    this.env.setRoofed(on);
    if (on) this.views.flyOutside();
    else if (fly && !this.walking) this.views.flyHome();
    this.notify();
  }

  // Hides every control for a clean picture.
  setCinematic(on) {
    if (on) {
      this.setTool('look');
      this.setOverlay(false);
      this.setHover(null);
    }
    this.cinematic = on;
    this.measure.group.visible = !on;
    this.applyVisibility();
    this.notify();
  }

  onModeChange() {
    this.setRoof(false, false);
    if (this.cut !== Infinity) this.rebuildShell();
    else this.applyVisibility();
    this.env.setWalking(this.walking);
    this.setHover(null);
    if (!this.walking) {
      this.setPrompt(null);
      this.setCurrentRoom(null);
    }
    this.notify();
  }

  // Sharing

  async shareLink() {
    const url = new URL(location.href);
    url.search = addressOf(this.house.id);
    url.hash = `d=${await encodeDesign(this.design.pack())}`;
    return url.href;
  }

  // Keyboard

  onKey(e) {
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (document.querySelector('dialog[open]')) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const redo = e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey);
      if (redo) this.design.redo();
      else if (e.code === 'KeyZ') this.design.undo();
      else if (e.code === 'KeyD' && this.editor.item) this.editor.duplicate();
      else return;
      e.preventDefault();
      return;
    }
    if (e.code === 'Escape') return this.onEscape();
    if (this.editor.onKey(e)) return e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'KeyE' && this.walking && this.aimed) this.toggleDoor(this.aimed);
    if (e.code === 'KeyF') this.onRemoveKey();
    if (e.code === 'KeyC') this.setCinematic(!this.cinematic);
  }

  // Backs out one step at a time.
  onEscape() {
    if (this.cinematic) return this.setCinematic(false);
    if (this.editor.abort()) return;
    if (this.tour.playing) return this.tour.stop();
    if (this.editor.selected) return this.editor.select(null);
    if (this.tool === 'measure' && this.measure.cancel()) return;
    if (this.tool !== 'look') return this.setTool('look');
    if (this.walking) this.views.exitWalk();
  }

  // Doors

  // The first solid thing a ray meets among the walls and `others`.
  firstHit(ndc, far, others) {
    this.ray.setFromCamera(ndc, this.camera);
    this.ray.far = far;
    const b = this.current;
    return this.ray.intersectObjects([...b.walls.children, ...others], true).find(h => h.object.material !== this.mats.glass) ?? null;
  }

  aimDoor(ndc) {
    return this.firstHit(ndc, this.walking ? REACH : Infinity, this.current.doorGroup.children)?.object.userData.door ?? null;
  }

  updateAim() {
    const door = this.views.tween || this.tour.playing ? null : this.aimDoor(new THREE.Vector2(0, 0));
    this.aimed = door;
    if (!door) return this.setPrompt(null);
    if (door.target && this.blocksClosing(door)) return this.setPrompt('Step out of the doorway');
    this.setPrompt(door.target ? 'Close door' : 'Open door');
  }

  viewerIn(door) {
    const [x0, x1, y0, y1] = door.rect;
    const p = this.camera.position;
    return this.walking && p.x > x0 - 0.3 && p.x < x1 + 0.3 && -p.z > y0 - 0.3 && -p.z < y1 + 0.3;
  }

  // A door closes with its pair, so it must not shut while the viewer stands in either leaf.
  blocksClosing(door) {
    return leavesOf(door, this.current.doors).some(d => this.viewerIn(d));
  }

  toggleDoor(door) {
    const open = !door.target;
    if (!open && this.blocksClosing(door)) return;
    setDoor(door, this.current.doors, open);
    this.notify();
  }

  get anyDoorOpen() { return this.current.doors.some(d => d.target); }

  setAllDoors(open) {
    for (const d of this.current.doors) if (open || !this.blocksClosing(d)) d.target = open ? 1 : 0;
    this.notify();
  }

  // Furniture

  // The id of the furniture under a screen point, unless a wall is in front of it.
  pickItem(ndc, far) { return this.pickItemHit(ndc, far)?.id ?? null; }

  // The same with the exact point that was hit: { id, point }.
  pickItemHit(ndc, far = Infinity) {
    if (this.overlayOn) return null;
    const hit = this.firstHit(ndc, far, this.current.furniture.children);
    let o = hit?.object;
    while (o && !o.userData.itemId) o = o.parent;
    return o ? { id: o.userData.itemId, point: hit.point } : null;
  }

  onRemoveKey() {
    const ndc = this.walking ? new THREE.Vector2(0, 0) : this.pointer;
    const id = ndc && this.pickItem(ndc, this.walking ? REMOVE_REACH : Infinity);
    if (!id) return;
    const name = CATALOG[this.design.item(id).type].name.toLowerCase();
    const now = performance.now();
    if (this.armed?.id === id && now - this.armed.time < DOUBLE_PRESS) {
      this.armed = null;
      this.design.removeItem(id);
      this.notice(`Removed ${name}. Ctrl+Z brings it back.`);
      return;
    }
    this.armed = { id, time: now };
    this.notice(`Press F again to remove the ${name}`);
  }

  // Pointer

  ndcOf(e) {
    const r = this.surface.getBoundingClientRect();
    return new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  }

  pickSurface(ndc) {
    this.ray.setFromCamera(ndc, this.camera);
    this.ray.far = Infinity;
    const b = this.current;
    const hit = this.ray.intersectObjects([...b.walls.children, ...b.floors.children], true)[0];
    return hit ? this.measure.snap(hit.point, b.colliders) : null;
  }

  pickRoom(ndc) {
    this.ray.setFromCamera(ndc, this.camera);
    this.ray.far = Infinity;
    const hit = this.ray.intersectObjects(this.current.pickables)[0];
    return hit ? { room: hit.object.userData.room, x: hit.point.x, y: -hit.point.z } : null;
  }

  onTap(e) {
    if (e.target !== this.surface) return;
    // Touch screens have no C or Esc key, so a tap brings the controls back.
    if (this.cinematic) {
      if (e.pointerType === 'touch') this.setCinematic(false);
      return;
    }
    const ndc = this.ndcOf(e);
    if (this.tool === 'measure') {
      const p = this.pickSurface(ndc);
      if (p) {
        this.measure.place(p);
        this.notify();
      }
      return;
    }
    if (this.tool === 'design') {
      const id = this.editor.pick(ndc)?.id ?? null;
      const had = this.editor.selected;
      this.editor.select(id);
      if (id || (had && this.walking)) return; // the first tap elsewhere only lets go of the piece
    }
    const door = this.aimDoor(ndc);
    if (door) return this.toggleDoor(door);
    const spot = this.walking && this.pickRoom(ndc);
    if (spot) this.send('groundtap', spot);
  }

  onPointerMove(e) {
    const ndc = this.ndcOf(e);
    this.pointer = ndc;
    if (e.buttons || this.cinematic) return;
    if (this.tool === 'measure') {
      this.measure.hover(this.pickSurface(ndc));
      return;
    }
    if (this.tool === 'design' || this.walking || this.overlayOn || this.roofOn || this.views.tween || this.tour.playing || e.pointerType === 'touch') return this.setHover(null);
    this.setHover(this.pickRoom(ndc)?.room ?? null, e);
  }

  // Rooms drawn as one open-plan space count as one.
  roomGroup(room) {
    return room.open ? this.floor.rooms.filter(r => r.open === room.open) : [room];
  }

  setHover(room, e) {
    if (room !== this.hoverRoom) {
      this.hoverRoom = room;
      for (const m of [...this.highlight.children]) {
        m.geometry.dispose();
        m.material.dispose();
        m.removeFromParent();
      }
      const rects = room ? this.roomGroup(room).flatMap(r => r.rects) : [];
      for (const r of rects) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(r[1] - r[0], r[3] - r[2]),
          new THREE.MeshBasicMaterial({ color: '#7fa3c9', transparent: true, opacity: 0.22, depthWrite: false }));
        m.rotation.x = -Math.PI / 2;
        m.position.set((r[0] + r[1]) / 2, 0.04, -(r[2] + r[3]) / 2);
        this.highlight.add(m);
      }
    }
    this.send('hover', room && e ? { ...this.roomInfo(room), x: e.clientX, y: e.clientY } : null);
  }

  // { title, text, area } for a room or the open-plan space it belongs to.
  roomInfo(room) {
    const rects = this.roomGroup(room).flatMap(r => r.rects);
    const area = areaOf(rects);
    if (room.open) return { title: room.open, text: `Open plan, ${area.toFixed(1)} m²`, area };
    if (rects.length > 1) return { title: roomId(room), text: `${area.toFixed(1)} m²`, area };
    const [a, b] = [rects[0][1] - rects[0][0], rects[0][3] - rects[0][2]].sort((p, q) => p - q);
    return { title: roomId(room), text: `${a.toFixed(2)} × ${b.toFixed(2)} m, ${area.toFixed(1)} m²`, area };
  }

  // Navigation

  roomAt(x, y) {
    return this.floor.rooms.find(r => inRects(r.rects, x, y)) ?? null;
  }

  // The porch and the planted courts, where only garden furniture and plants belong.
  outdoorsAt(x, y) {
    const { porch, courts = [] } = this.floor;
    const inCourt = courts.some(c => inRects(c.rects, x, y) && Math.hypot(x - c.plant[0], y - c.plant[1]) > 0.6);
    return inCourt || inRects(porch?.rects ?? [], x, y);
  }

  setCurrentRoom(room) {
    if (room === this.currentRoom) return;
    this.currentRoom = room;
    this.send('room', room);
  }

  // The plan point the visitor is looking at, kept inside the house.
  focusPoint() {
    if (this.walking) {
      const f = this.camera.getWorldDirection(new THREE.Vector3());
      const p = this.camera.position;
      const len = Math.hypot(f.x, f.z) || 1;
      return { x: p.x + f.x / len * 2, y: -(p.z + f.z / len * 2) };
    }
    const t = this.views.orbit.target;
    if (this.roomAt(t.x, -t.z)) return { x: t.x, y: -t.z };
    const [x, y] = middle(biggest(this.floor.rooms.flatMap(r => r.rects)));
    return { x, y };
  }

  // Nearest spot the viewer can stand, searching outward in rings.
  clearSpot(x, y, within) {
    const free = (px, py) => !this.views.blocked(px, -py, 0.3) && (!within || inRects(within, px, py)) && this.roomAt(px, py);
    for (let d = 0; d < 8; d += 0.1) {
      const steps = Math.max(1, Math.round(d * 12));
      for (let i = 0; i < steps; i++) {
        const a = i / steps * Math.PI * 2;
        const px = x + Math.cos(a) * d;
        const py = y + Math.sin(a) * d;
        if (free(px, py)) return [px, py];
      }
    }
    return null;
  }

  // Walks there if there is a way, otherwise flies.
  goTo(x, y, within) {
    if (this.tool === 'design' && !this.walking) return this.goToRoom(this.roomAt(x, y) ?? this.currentRoom);
    if (this.walking && this.views.walkTo(x, y, { within })) return;
    const spot = this.clearSpot(x, y, within);
    if (!spot) return;
    if (this.walking) this.views.moveTo(...spot);
    else {
      this.setOverlay(false);
      this.views.enterWalk(...spot);
    }
  }

  // Walking: moves into the room. Dollhouse: flies above it.
  goToRoom(room) {
    if (!room) return;
    const [cx, cy] = middle(biggest(room.rects));
    if (this.walking) {
      const view = viewOfRoom(this, room);
      if (view && this.views.walkTo(view.x, view.y, { within: room.rects, facing: view.yaw })) return;
      return this.goTo(cx, cy, room.rects);
    }
    this.setRoof(false, false);
    const { x0, x1, y0, y1 } = extentOf(room.rects);
    if (this.views.plan) {
      this.views.flyToPart({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, halfX: (x1 - x0) / 2 + 0.8, halfY: (y1 - y0) / 2 + 0.8 });
      return this.setCurrentRoom(room);
    }
    const span = Math.max(x1 - x0, y1 - y0);
    const target = new THREE.Vector3((x0 + x1) / 2, 0, -(y0 + y1) / 2);
    this.views.flyOrbit(target.clone().add(new THREE.Vector3(span * 0.5, span * 2.1 + 3, span * 0.9 + 1)), target);
    this.setCurrentRoom(room);
  }

  enterWalkDefault() {
    const s = this.floor.start;
    this.setOverlay(false);
    this.views.enterWalk(s.x, s.y, s.facing);
  }

  walkIntoRoom(e) {
    if (this.walking || this.tool === 'measure' || this.cinematic) return;
    const spot = this.pickRoom(this.ndcOf(e));
    if (this.tool === 'design') {
      // Double-clicking a sofa is about the sofa, but a rug counts as floor.
      const hit = this.editor.pick(this.ndcOf(e));
      if (hit && !CATALOG[this.design.item(hit.id).type].loose) return;
    }
    if (spot) this.goTo(spot.x, spot.y);
  }

  // Checks

  validate() {
    return this.house.floors.flatMap((f, i) => validate(f, this.built[i], this.house.site, this.design.heights()));
  }

  reportLayout() {
    const problems = this.validate();
    if (problems.length) console.warn(`Layout check found ${problems.length} problem(s):\n${problems.join('\n')}`);
  }
}
