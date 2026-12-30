// Turns one floor of house.json into meshes. Plan coordinates are metres:
// plan x maps to world x, plan y maps to world -z, height is world y.
import * as THREE from '../vendor/three/three.module.js';
import { CSS2DObject } from '../vendor/three/jsm/renderers/CSS2DRenderer.js';
import { Batch } from './batch.js';
import { daylight } from './daylight.js';
import { applyDoor } from './doors.js';
import { ENTRANCE, addExterior } from './exterior.js';
import { plant } from './furniture.js';
import { addBeds } from './garden.js';
import { lampFitting, lampsOf } from './lamps.js';
import { buildWalls } from './walls.js';

const ROOF = 0.2; // thickness of the slab above the ceilings
const APRON = [8.3, 13.7, 0.35, 2.9]; // paving in front of the porch
const MULLION = 1.3; // widest pane in a glass wall

// Low planting at the foot of the outer walls, clear of every door.
const BEDS = [
  [3.4, 8.3, 1.15, 2.35], [13.7, 18.9, 2.1, 3.35], [3.4, 4.5, 2.35, 11.3],
  [4.05, 4.85, 17.8, 22.9], [5, 13.3, 23.05, 23.8], [17.95, 18.7, 3.5, 12.9],
];

// Texture coordinates are metres; each floor material knows its own real size.
function floorMesh(r, h, material) {
  const batch = new Batch();
  batch.level(material, r, h, 1);
  const holder = new THREE.Group();
  batch.addTo(holder, { shadow: false });
  return holder.children[0];
}

function clearGroup(group) {
  group.traverse(o => o.geometry?.dispose());
  group.clear();
}

// A glass wall with slim posts and rails.
function addGlassWall(r, height, mats, batches) {
  const [x0, x1, y0, y1] = r;
  const alongX = x1 - x0 > y1 - y0;
  const [from, to] = alongX ? [x0, x1] : [y0, y1];
  const bar = (p, q, h0, h1) => batches.trim.box(mats.frame, alongX ? [p, q, y0, y1] : [x0, x1, p, q], h0, h1);
  const t = 0.05;
  batches.solid.box(mats.glass, alongX ? [x0, x1, y0 + 0.03, y1 - 0.03] : [x0 + 0.03, x1 - 0.03, y0, y1], 0, height);
  bar(from, to, 0, t);
  bar(from, to, height - t, height);
  const panes = Math.ceil((to - from) / MULLION);
  for (let i = 0; i <= panes; i++) {
    const at = from + (to - from - t) * i / panes;
    bar(at, at + t, t, height - t);
  }
}

// Ceilings, and a roof above them so that sunlight only enters through the windows.
function addCeilings(floor, params, b) {
  const { mats } = b;
  const ceilings = new Batch();
  const roof = new Batch(); // starts a hair above the ceiling, leaving no gap for the sun
  const tall = mats.style.clad ? ENTRANCE : null; // that room looks up at the taller roof instead
  const rects = [...floor.rooms.filter(r => r.label !== tall), ...(floor.patches ?? [])].flatMap(r => r.rects);
  for (const [x0, x1, y0, y1] of rects) {
    ceilings.level(mats.ceiling, [x0, x1, y0, y1], params.ceiling - 0.004, -1);
    roof.box(mats.outside, [x0 - ROOF, x1 + ROOF, y0 - ROOF, y1 + ROOF], params.ceiling - 0.002, params.ceiling + ROOF);
  }
  ceilings.addTo(b.ceilings, { solid: false, shadow: false });
  const slab = new THREE.Group();
  slab.userData.slab = true;
  roof.addTo(slab, { solid: false });
  b.ceilings.add(slab);
  for (const lamp of lampsOf(floor)) if (lamp.room.label !== tall) b.ceilings.add(lampFitting(lamp, params.ceiling));
}

// Builds everything that depends on heights. `cut` lowers walls in dollhouse view.
export function buildShell(b, floor, params, cut = Infinity) {
  const previous = new Map(b.doors.map(d => [d.id, d]));
  clearGroup(b.walls);
  clearGroup(b.ceilings);
  clearGroup(b.roof);
  clearGroup(b.doorGroup);
  b.doors = [];
  b.colliders = [];
  b.mats.applyStyle();
  daylight.setHeights(params);
  daylight.setFinishes(room => b.mats.finishOf(room));
  const height = Math.min(params.ceiling, cut);

  const batches = { solid: new Batch(), trim: new Batch(), cornice: new Batch() };
  buildWalls(floor, params, height, b, batches);
  for (const door of b.doors) {
    const was = previous.get(door.id);
    if (was) {
      door.t = was.t;
      door.target = was.target;
    }
    applyDoor(door);
  }
  for (const g of floor.glass ?? []) {
    addGlassWall(g.r, height, b.mats, batches);
    b.colliders.push(g.r);
  }
  batches.solid.addTo(b.walls);
  // Decoration lets pointer rays through, so it never gets in the way of a door.
  batches.trim.addTo(b.walls, { solid: false });
  batches.cornice.addTo(b.ceilings, { solid: false, shadow: false });
  for (const m of b.walls.children) if (m.material === b.mats.glass) m.castShadow = false;
  addCeilings(floor, params, b);
  if (b.mats.style.clad) addExterior(floor, params.ceiling, b.mats, b);
}

function rectsBounds(rects) {
  return rects.reduce((b, r) => [Math.min(b[0], r[0]), Math.max(b[1], r[1]), Math.min(b[2], r[2]), Math.max(b[3], r[3])],
    [Infinity, -Infinity, Infinity, -Infinity]);
}

// Swaps floor finishes in place, without rebuilding the house.
export function applyFinishes(b) {
  for (const m of b.pickables) m.material = b.mats.floor(b.mats.finishOf(m.userData.room).floor);
  // Thresholds and the porch belong to no room, so they always follow the style.
  for (const { mesh, kind } of b.patches) mesh.material = b.mats.floor(b.mats.floorOf(kind));
}

export function buildFloor(floor, site, params, mats) {
  const group = new THREE.Group();
  const walls = new THREE.Group();
  const floors = new THREE.Group();
  const furniture = new THREE.Group();
  const scenery = new THREE.Group();
  furniture.userData.standsOnFloor = true; // see contact.js
  const ceilings = new THREE.Group();
  const roof = new THREE.Group();
  const doorGroup = new THREE.Group();
  const labels = [];
  const pickables = [];
  const patches = [];
  group.add(walls, floors, scenery, furniture, ceilings, roof, doorGroup);

  // Nothing to see: the lawn shows here. It only lets the pointer find the ground.
  const lot = floorMesh([0, site.width, 0, site.depth], -0.02, new THREE.MeshBasicMaterial({ visible: false }));
  floors.add(lot);
  floors.add(floorMesh(APRON, -0.012, mats.ground));

  for (const room of floor.rooms) {
    const finish = mats.floor(mats.finishOf(room).floor);
    for (const r of room.rects) {
      const m = floorMesh(r, 0.01, finish);
      m.userData.room = room;
      floors.add(m);
      pickables.push(m);
    }
    if (room.label) {
      const b = rectsBounds(room.rects);
      const [lx, ly] = room.labelAt ?? [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2];
      const el = document.createElement('div');
      const size = room.rects.reduce((sum, [x0, x1, y0, y1]) => sum + (x1 - x0) * (y1 - y0), 0);
      // Small rooms lose their label on phones, where the names would overlap.
      el.className = size < 8 ? 'room-label minor' : 'room-label';
      el.textContent = room.label;
      const label = new CSS2DObject(el);
      label.position.set(lx, 0.6, -ly);
      group.add(label);
      labels.push(label);
    }
  }
  const addPatch = (r, h, kind) => {
    const mesh = floorMesh(r, h, mats.floor(mats.floorOf(kind)));
    floors.add(mesh);
    patches.push({ mesh, kind });
  };
  for (const p of floor.patches ?? []) p.rects.forEach(r => addPatch(r, 0.008, p.floor));
  for (const r of floor.porch?.rects ?? []) addPatch(r, 0.006, 'stone');

  const edging = new Batch();
  for (const court of floor.courts ?? []) {
    for (const r of court.rects) {
      floors.add(floorMesh(r, 0.03, mats.floor('gravel')));
      if (court.curb) {
        const [x0, x1, y0, y1] = r;
        const t = 0.06;
        for (const c of [[x0, x1, y0, y0 + t], [x0, x1, y1 - t, y1], [x0, x0 + t, y0, y1], [x1 - t, x1, y0, y1]]) {
          edging.box(mats.curb, c, 0, 0.15);
        }
      }
    }
    const g = new THREE.Group();
    plant(g, 1.7);
    g.position.set(court.plant[0], 0.03, -court.plant[1]);
    scenery.add(g);
  }

  edging.addTo(floors);
  addBeds(scenery, BEDS, { seed: 9, gap: 0.2, scale: 0.8, balls: 0.16 });

  group.position.y = floor.elevation;
  group.updateMatrixWorld(true);
  // Furniture is added by furnish.js, from the design.
  const b = { group, walls, floors, scenery, furniture, ceilings, roof, doorGroup, doors: [], colliders: [], labels, pickables, patches, footprints: [], items: new Map(), mats };
  buildShell(b, floor, params);
  return b;
}
