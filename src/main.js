import * as THREE from '../vendor/three/three.module.js';
import { CSS2DRenderer } from '../vendor/three/jsm/renderers/CSS2DRenderer.js';
import { EffectComposer } from '../vendor/three/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from '../vendor/three/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from '../vendor/three/jsm/postprocessing/OutputPass.js';
import { buildFloor, buildShell } from './building.js';
import { Views } from './controls.js';
import { leavesOf, setDoor, solidDoorRects, updateDoors } from './doors.js';
import { Measure } from './measure.js';
import { Minimap } from './minimap.js';
import { Settings } from './settings.js';
import { initUI } from './ui.js';
import { validate } from './validate.js';

const REACH = 2.5;
const REMOVE_REACH = 6;
const DOUBLE_PRESS = 600;
const furnitureName = type => type.replace(/[A-Z]/g, c => ` ${c.toLowerCase()}`);
const inRects = (rects, x, y) => rects.some(r => x >= r[0] && x <= r[1] && y >= r[2] && y <= r[3]);

class App extends EventTarget {
  constructor(house) {
    super();
    this.house = house;
    this.settings = new Settings(house.defaults);
    this.floorIndex = 0;
    this.labelsOn = true;
    this.overlayOn = false;
    this.cut = Infinity;
    this.cinematic = false;
    this.aimed = null;
    this.currentRoom = null;
    this.ray = new THREE.Raycaster();

    const stage = document.getElementById('stage');
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    stage.append(renderer.domElement);
    this.renderer = renderer;

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.domElement.className = 'labels-layer';
    stage.append(this.labelRenderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#eceae5');
    const { width, depth } = house.site;
    this.center = new THREE.Vector3(width / 2, 0, -depth / 2);

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#cfc8bb', 1.5));
    const sun = new THREE.DirectionalLight('#fff4e4', 2.4);
    sun.position.copy(this.center).add(new THREE.Vector3(-14, 26, 12));
    sun.target.position.copy(this.center);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 70 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 4;
    this.scene.add(sun, sun.target);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    const dom = this.labelRenderer.domElement;
    this.views = new Views(this.camera, dom, this.center, this.settings.fov);

    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.gtao = new GTAOPass(this.scene, this.camera, 1, 1);
    this.gtao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.4, thickness: 1, scale: 1.1, samples: 16 });
    this.gtao.blendIntensity = 0.85;
    this.composer.addPass(this.gtao);
    this.composer.addPass(new OutputPass());

    const params = this.settings.resolved();
    this.built = house.floors.map(f => buildFloor(f, house.site, params));
    for (const b of this.built) {
      b.group.visible = false;
      this.scene.add(b.group);
    }
    this.overlays = house.floors.map((f, i) => this.buildOverlay(f, i));
    this.highlight = new THREE.Group();
    this.scene.add(this.highlight);
    this.measure = new Measure(this.scene);
    this.minimap = new Minimap(document.getElementById('minimap'), (x, y) => this.goTo(x, y));

    this.views.addEventListener('modechange', () => this.onModeChange());
    this.views.addEventListener('tap', e => this.onTap(e.detail));
    this.views.addEventListener('escape', () => this.onEscape());
    dom.addEventListener('dblclick', e => this.walkIntoRoom(e));
    dom.addEventListener('pointermove', e => this.onPointerMove(e));
    dom.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.setHover(null);
    });
    addEventListener('keydown', e => {
      if (e.repeat || e.target.matches?.('input')) return;
      if (e.code === 'KeyE' && this.views.mode === 'walk' && this.aimed) this.toggleDoor(this.aimed);
      if (e.code === 'KeyF') this.onRemoveKey();
      if (e.code === 'KeyC') this.setCinematic(!this.cinematic);
    });
    addEventListener('resize', () => this.resize());
    this.resize();
    // The start position depends on the screen shape, known only after the first resize.
    this.camera.position.copy(this.views.homePosition());
    this.camera.lookAt(this.center);
    this.showFloor(0);
    this.applyRemoved();
    initUI(this);
    this.reportLayout();
    document.body.classList.add('ready');

    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      this.tick(Math.min(clock.getDelta(), 0.05));
      this.composer.render();
      this.labelRenderer.render(this.scene, this.camera);
    });
  }

  get floor() {
    return this.house.floors[this.floorIndex];
  }

  get current() {
    return this.built[this.floorIndex];
  }

  notify() {
    this.dispatchEvent(new Event('change'));
  }

  tick(dt) {
    this.views.update(dt);
    if (updateDoors(this.current.doors, dt)) this.refreshSolids();
    const walking = this.views.mode === 'walk';
    if (walking) {
      this.camera.updateMatrixWorld();
      this.updateAim();
      const p = this.camera.position;
      this.setCurrentRoom(this.roomAt(p.x, -p.z));
    }
    this.minimap.draw(this.views.viewer(), this.currentRoom);
  }

  buildOverlay(floor, i) {
    const { width, depth } = this.house.site;
    const tex = new THREE.TextureLoader().load(floor.plan.image);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    // The sheet is drawn rotated: its long edge runs along plan y.
    const m = new THREE.Mesh(new THREE.PlaneGeometry(depth, width), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    m.rotation.set(-Math.PI / 2, 0, Math.PI / 2, 'YXZ');
    m.position.set(width / 2, 0.05, -depth / 2);
    m.visible = false;
    this.built[i].group.add(m);
    return m;
  }

  refreshSolids() {
    const b = this.current;
    this.views.colliders = [...b.colliders, ...b.footprints.map(f => f.rect), ...solidDoorRects(b.doors)];
  }

  rebuildShell() {
    const walking = this.views.mode === 'walk';
    this.built.forEach((b, i) => buildShell(b, this.house.floors[i], this.settings.resolved(), walking ? Infinity : this.cut));
    this.applyVisibility();
    this.refreshSolids();
  }

  applySettings() {
    this.rebuildShell();
    this.notify();
    this.reportLayout();
  }

  setCut(v) {
    this.cut = v >= this.settings.resolved().ceiling ? Infinity : v;
    this.rebuildShell();
  }

  onModeChange() {
    if (this.cut !== Infinity) this.rebuildShell();
    else this.applyVisibility();
    this.setHover(null);
    if (this.views.mode !== 'walk') {
      this.setPrompt(null);
      this.setCurrentRoom(null);
    }
    this.notify();
  }

  applyVisibility() {
    const walking = this.views.mode === 'walk';
    this.built.forEach((b, i) => {
      const active = i === this.floorIndex;
      b.group.visible = active;
      b.ceilings.visible = walking;
      b.furniture.visible = !this.overlayOn;
      b.floors.visible = !this.overlayOn;
      this.overlays[i].visible = this.overlayOn;
      for (const l of b.labels) l.visible = active && this.labelsOn && !walking;
      const see = this.overlayOn;
      for (const mat of [b.mats.wall, b.mats.wallCut, b.mats.door, b.mats.frame]) {
        mat.transparent = see;
        mat.opacity = see ? 0.28 : 1;
        mat.depthWrite = !see;
        // Opaque materials compile without alpha, so switching needs a recompile.
        mat.needsUpdate = true;
      }
    });
    this.gtao.enabled = !this.overlayOn;
  }

  showFloor(i) {
    this.floorIndex = i;
    this.minimap.setFloor(this.floor, this.current);
    this.refreshSolids();
    this.applyVisibility();
    this.notify();
  }

  setLabels(on) {
    this.labelsOn = on;
    this.applyVisibility();
    this.notify();
  }

  setOverlay(on) {
    this.overlayOn = on;
    this.applyVisibility();
    this.notify();
  }

  setMeasure(on) {
    this.measure.active = on;
    if (!on) this.measure.cancel();
    this.setHover(null);
    this.notify();
  }

  setCinematic(on) {
    this.cinematic = on;
    document.body.classList.toggle('cinematic', on);
    this.measure.group.visible = !on;
    if (on) {
      this.setMeasure(false);
      this.setOverlay(false);
      this.setHover(null);
    }
    this.notify();
  }

  onEscape() {
    if (this.cinematic) {
      this.setCinematic(false);
      return;
    }
    if (this.measure.active) {
      if (!this.measure.cancel()) this.setMeasure(false);
      return;
    }
    if (this.views.mode === 'walk') this.views.exitWalk();
  }

  // Doors

  aimRay(ndc) {
    this.ray.setFromCamera(ndc, this.camera);
    this.ray.far = this.views.mode === 'walk' ? REACH : Infinity;
    const b = this.current;
    const hits = this.ray.intersectObjects([...b.walls.children, ...b.doorGroup.children], true);
    const first = hits.find(h => h.object.material !== b.mats.glass);
    return first?.object.userData.door ?? null;
  }

  updateAim() {
    const door = this.views.tween ? null : this.aimRay(new THREE.Vector2(0, 0));
    this.aimed = door;
    if (!door) return this.setPrompt(null);
    if (door.target && this.blocksClosing(door)) return this.setPrompt('Step out of the doorway');
    this.setPrompt(door.target ? 'Close door (E)' : 'Open door (E)');
  }

  viewerIn(door) {
    const [x0, x1, y0, y1] = door.rect;
    const p = this.camera.position;
    return this.views.mode === 'walk' && p.x > x0 - 0.3 && p.x < x1 + 0.3 && -p.z > y0 - 0.3 && -p.z < y1 + 0.3;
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

  toggleAllDoors() {
    const doors = this.current.doors;
    const open = !doors.some(d => d.target);
    for (const d of doors) if (open || !this.blocksClosing(d)) d.target = open ? 1 : 0;
    this.notify();
  }

  // Furniture removal

  applyRemoved() {
    const gone = new Set(this.settings.removed);
    for (const b of this.built) {
      for (const m of b.furniture.children) {
        if (m.userData.furniture) m.visible = !gone.has(m.userData.furniture.key);
      }
      b.footprints = b.allFootprints.filter(f => !gone.has(f.key));
    }
    this.refreshSolids();
    this.notify();
  }

  pickFurniture() {
    const walking = this.views.mode === 'walk';
    const ndc = walking ? new THREE.Vector2(0, 0) : this.pointer;
    if (!ndc || this.overlayOn) return null;
    this.ray.setFromCamera(ndc, this.camera);
    this.ray.far = walking ? REMOVE_REACH : Infinity;
    const b = this.current;
    const items = b.furniture.children.filter(m => m.visible && m.userData.furniture);
    const hit = this.ray.intersectObjects([...b.walls.children, ...items], true).find(h => h.object.material !== b.mats.glass);
    let o = hit?.object;
    while (o && !o.userData.furniture) o = o.parent;
    return o?.userData.furniture ?? null;
  }

  onRemoveKey() {
    const item = this.pickFurniture();
    if (!item) return;
    const now = performance.now();
    const armed = this.armed;
    if (armed?.key === item.key && now - armed.time < DOUBLE_PRESS) {
      this.armed = null;
      this.settings.removed.push(item.key);
      this.settings.save();
      this.applyRemoved();
      this.setNotice(`Removed ${furnitureName(item.type)}`);
      return;
    }
    this.armed = { key: item.key, time: now };
    this.setNotice(`Press F again to remove ${furnitureName(item.type)}`);
  }

  restoreFurniture() {
    this.settings.removed = [];
    this.settings.save();
    this.applyRemoved();
  }

  setNotice(text) {
    const el = document.getElementById('notice');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => { el.hidden = true; }, 1600);
  }

  setPrompt(text) {
    const el = document.getElementById('prompt');
    el.hidden = !text;
    if (text) el.textContent = text;
  }

  // Pointer

  ndcOf(e) {
    const r = this.labelRenderer.domElement.getBoundingClientRect();
    return new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  }

  pickSurface(ndc) {
    this.ray.setFromCamera(ndc, this.camera);
    this.ray.far = Infinity;
    const b = this.current;
    const hit = this.ray.intersectObjects([...b.walls.children, ...b.floors.children], true)[0];
    return hit ? this.measure.snap(hit.point, b.colliders) : null;
  }

  onTap(e) {
    if (e.target !== this.labelRenderer.domElement) return;
    // Touch screens have no C or Esc key, so a tap brings the controls back.
    if (this.cinematic && e.pointerType === 'touch') {
      this.setCinematic(false);
      return;
    }
    const ndc = this.ndcOf(e);
    if (this.measure.active) {
      const p = this.pickSurface(ndc);
      if (p) {
        this.measure.place(p);
        this.notify();
      }
      return;
    }
    const door = this.aimRay(ndc);
    if (door) this.toggleDoor(door);
  }

  onPointerMove(e) {
    const ndc = this.ndcOf(e);
    this.pointer = ndc;
    if (e.buttons || this.cinematic) return;
    if (this.measure.active) {
      this.measure.hover(this.pickSurface(ndc));
      return;
    }
    if (this.views.mode !== 'orbit' || this.overlayOn || this.views.tween) return this.setHover(null);
    this.ray.setFromCamera(ndc, this.camera);
    this.ray.far = Infinity;
    const hit = this.ray.intersectObjects(this.current.pickables)[0];
    this.setHover(hit ? hit.object.userData.room : null, e);
  }

  roomGroup(room) {
    return room.open ? this.floor.rooms.filter(r => r.open === room.open) : [room];
  }

  setHover(room, e) {
    const card = document.getElementById('room-card');
    if (room !== this.hoverRoom) {
      this.hoverRoom = room;
      for (const m of [...this.highlight.children]) {
        m.geometry.dispose();
        m.removeFromParent();
      }
      this.highlight.visible = !!room;
      if (room) {
        const mat = new THREE.MeshBasicMaterial({ color: '#7fa3c9', transparent: true, opacity: 0.28, depthWrite: false });
        for (const r2 of this.roomGroup(room)) {
          for (const r of r2.rects) {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(r[1] - r[0], r[3] - r[2]), mat);
            m.rotation.x = -Math.PI / 2;
            m.position.set((r[0] + r[1]) / 2, 0.04, -(r[2] + r[3]) / 2);
            this.highlight.add(m);
          }
        }
        card.innerHTML = '';
        const [title, detail] = this.roomInfo(room);
        const t = document.createElement('strong');
        t.textContent = title;
        const d = document.createElement('span');
        d.textContent = detail;
        card.append(t, d);
      }
    }
    card.hidden = !room;
    if (room && e) {
      card.style.left = `${Math.min(e.clientX + 14, innerWidth - 240)}px`;
      card.style.top = `${e.clientY + 14}px`;
    }
  }

  roomInfo(room) {
    const group = this.roomGroup(room);
    const rects = group.flatMap(r => r.rects);
    const area = rects.reduce((s, r) => s + (r[1] - r[0]) * (r[3] - r[2]), 0);
    if (room.open) {
      return [room.open, `Open plan, ${area.toFixed(1)} m²`];
    }
    const name = room.name ?? room.label;
    if (rects.length > 1) return [name, `${area.toFixed(1)} m²`];
    const [a, b] = [rects[0][1] - rects[0][0], rects[0][3] - rects[0][2]].sort((p, q) => p - q);
    return [name, `${a.toFixed(2)} × ${b.toFixed(2)} m, ${area.toFixed(1)} m²`];
  }

  // Navigation

  roomAt(x, y) {
    return this.floor.rooms.find(r => inRects(r.rects, x, y)) ?? null;
  }

  setCurrentRoom(room) {
    if (room === this.currentRoom) return;
    this.currentRoom = room;
    const el = document.getElementById('room-now');
    el.hidden = !room;
    if (room) el.textContent = room.name ?? room.label;
    this.dispatchEvent(new CustomEvent('room', { detail: room }));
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

  goTo(x, y, within) {
    const spot = this.clearSpot(x, y, within);
    if (!spot) return;
    if (this.views.mode === 'walk') this.views.moveTo(...spot);
    else {
      this.setOverlay(false);
      this.views.enterWalk(...spot);
    }
  }

  goToRoom(room) {
    const b = room.rects.reduce((s, r) => [Math.min(s[0], r[0]), Math.max(s[1], r[1]), Math.min(s[2], r[2]), Math.max(s[3], r[3])],
      [Infinity, -Infinity, Infinity, -Infinity]);
    const biggest = [...room.rects].sort((p, q) => (q[1] - q[0]) * (q[3] - q[2]) - (p[1] - p[0]) * (p[3] - p[2]))[0];
    const [cx, cy] = [(biggest[0] + biggest[1]) / 2, (biggest[2] + biggest[3]) / 2];
    if (this.views.mode === 'walk') {
      this.goTo(cx, cy, room.rects);
      return;
    }
    const span = Math.max(b[1] - b[0], b[3] - b[2]);
    const target = new THREE.Vector3((b[0] + b[1]) / 2, 0, -(b[2] + b[3]) / 2);
    this.views.flyOrbit(target.clone().add(new THREE.Vector3(span * 0.5, span * 2.1 + 3, span * 0.9 + 1)), target);
    this.setCurrentRoom(room);
  }

  enterWalkDefault() {
    const s = this.floor.start;
    this.setOverlay(false);
    this.views.enterWalk(s.x, s.y, s.facing);
  }

  walkIntoRoom(e) {
    if (this.views.mode !== 'orbit' || this.measure.active) return;
    this.ray.setFromCamera(this.ndcOf(e), this.camera);
    this.ray.far = Infinity;
    const hit = this.ray.intersectObjects(this.current.pickables)[0];
    if (hit) this.goTo(hit.point.x, -hit.point.z);
  }

  validate() {
    return this.house.floors.flatMap((f, i) => validate(f, this.built[i], this.house.site, this.settings.resolved()));
  }

  reportLayout() {
    const problems = this.validate();
    if (problems.length) console.warn(`Layout check found ${problems.length} problem(s):\n${problems.join('\n')}`);
  }

  resize() {
    const w = document.documentElement.clientWidth;
    const h = document.documentElement.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.labelRenderer.setSize(w, h);
  }
}

const house = await fetch('data/house.json').then(r => r.json());
window.app = new App(house);
