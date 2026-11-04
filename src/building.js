// Turns one floor of house.json into meshes. Plan coordinates are metres:
// plan x maps to world x, plan y maps to world -z, height is world y.
import * as THREE from '../vendor/three/three.module.js';
import { CSS2DObject } from '../vendor/three/jsm/renderers/CSS2DRenderer.js';
import { buildFurniture, plant } from './furniture.js';
import { makeDoor, applyDoor } from './doors.js';

function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Textures repeat once per world unit given by `scale` in floorMesh's UVs.
function woodTexture() {
  return canvasTexture(1024, (x, s) => {
    const planks = 8;
    const h = s / planks;
    for (let i = 0; i < planks; i++) {
      const l = 74 + ((i * 37) % 7);
      x.fillStyle = `hsl(33, 34%, ${l}%)`;
      x.fillRect(0, i * h, s, h);
      x.fillStyle = 'rgba(95,70,45,.22)';
      x.fillRect(0, i * h, s, 2);
      x.fillRect(((i * 397) % s), i * h, 2, h);
    }
  });
}

function tileTexture() {
  return canvasTexture(512, (x, s) => {
    x.fillStyle = '#e9e8e4';
    x.fillRect(0, 0, s, s);
    x.strokeStyle = '#c8c6c0';
    x.lineWidth = 6;
    x.strokeRect(0, 0, s, s);
  });
}

function stoneTexture() {
  return canvasTexture(512, (x, s) => {
    x.fillStyle = '#e4e0d8';
    x.fillRect(0, 0, s, s);
    x.strokeStyle = '#d2cdc3';
    x.lineWidth = 3;
    x.strokeRect(0, 0, s, s);
  });
}

function gravelTexture() {
  return canvasTexture(512, (x, s) => {
    x.fillStyle = '#d3cfc6';
    x.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      x.fillStyle = `hsl(${40 + (i % 90)}, 8%, ${58 + (i * 13) % 34}%)`;
      x.beginPath();
      x.arc((i * 193) % s, (i * 317) % s, 2 + (i % 4), 0, 7);
      x.fill();
    }
  });
}

function materials() {
  const floorMat = (map) => new THREE.MeshStandardMaterial({ map, roughness: 0.7 });
  return {
    wall: new THREE.MeshStandardMaterial({ color: '#f5f3ef', roughness: 0.9 }),
    wallCut: new THREE.MeshStandardMaterial({ color: '#4c5560', roughness: 0.9 }),
    // Single-sided and facing down, so a camera above the house (flying into the walkthrough) sees through it.
    ceiling: new THREE.MeshStandardMaterial({ color: '#fbfaf8', emissive: '#a8a59f', roughness: 0.95 }),
    frame: new THREE.MeshStandardMaterial({ color: '#6f6a63', roughness: 0.5 }),
    door: new THREE.MeshStandardMaterial({ color: '#c8a980', roughness: 0.6 }),
    glass: new THREE.MeshStandardMaterial({ color: '#a9d2e6', roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false }),
    floors: {
      wood: { mat: floorMat(woodTexture()), scale: 2.4 },
      tile: { mat: floorMat(tileTexture()), scale: 0.6 },
      stone: { mat: floorMat(stoneTexture()), scale: 1.2 },
      gravel: { mat: floorMat(gravelTexture()), scale: 1.5 },
    },
  };
}

function box(x0, x1, y0, y1, h0, h1, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h1 - h0, y1 - y0), mat);
  m.position.set((x0 + x1) / 2, (h0 + h1) / 2, -(y0 + y1) / 2);
  m.castShadow = m.receiveShadow = true;
  return m;
}

function floorMesh(r, h, spec) {
  const [x0, x1, y0, y1] = r;
  const geo = new THREE.PlaneGeometry(x1 - x0, y1 - y0);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + (x0 + x1) / 2) / spec.scale, (pos.getY(i) + (y0 + y1) / 2) / spec.scale);
  }
  const m = new THREE.Mesh(geo, spec.mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set((x0 + x1) / 2, h, -(y0 + y1) / 2);
  m.receiveShadow = true;
  return m;
}

function buildWall(wall, index, params, height, mats, b) {
  const [x0, x1, y0, y1] = wall.r;
  const alongX = x1 - x0 > y1 - y0;
  const [a0, a1] = alongX ? [x0, x1] : [y0, y1];
  const [c0, c1] = alongX ? [y0, y1] : [x0, x1];
  const rect = (p, q) => (alongX ? [p, q, c0, c1] : [c0, c1, p, q]);
  const capped = [mats.wall, mats.wall, mats.wallCut, mats.wall, mats.wall, mats.wall];
  const piece = (p, q, h0, h1, mat) => {
    const top = Math.min(h1, height);
    if (top <= h0) return;
    const [px0, px1, py0, py1] = rect(p, q);
    b.walls.add(box(px0, px1, py0, py1, h0, top, mat ?? (top >= height ? capped : mats.wall)));
  };

  let cursor = a0;
  const openings = [...(wall.open ?? [])].sort((p, q) => p.from - q.from);
  openings.forEach((o, i) => {
    if (o.from > cursor) {
      piece(cursor, o.from, 0, height);
      b.colliders.push(rect(cursor, o.from));
    }
    cursor = o.to;
    if (o.type === 'window') {
      const sill = o.small ? params.smallSill : params.windowSill;
      const head = params.windowHead;
      piece(o.from, o.to, 0, sill);
      piece(o.from, o.to, head, height);
      const c = (c0 + c1) / 2;
      const [gx0, gx1, gy0, gy1] = alongX ? [o.from, o.to, c - 0.02, c + 0.02] : [c - 0.02, c + 0.02, o.from, o.to];
      if (Math.min(head, height) > sill) {
        const glass = box(gx0, gx1, gy0, gy1, sill, Math.min(head, height), mats.glass);
        glass.castShadow = false;
        b.walls.add(glass);
      }
      const t = 0.04;
      for (const p of [o.from, o.to - t]) piece(p, p + t, sill, head, mats.frame);
      piece(o.from, o.to, sill, sill + t, mats.frame);
      piece(o.from, o.to, head - t, head, mats.frame);
      b.colliders.push(rect(o.from, o.to));
      return;
    }

    const head = params.doorHead;
    piece(o.from, o.to, head, height);
    if (o.type === 'arch') return;

    const sign = o.swing ?? 1;
    const edge = sign > 0 ? c1 : c0;
    const plan = (along, cross) => (alongX ? [along, cross] : [cross, along]);
    const swing = plan(0, sign);
    const addDoor = (id, hingeAt, jamb, from, to, pair) => {
      const door = makeDoor({
        id, pair, swing,
        hinge: plan(hingeAt, edge),
        toJamb: plan(jamb, 0),
        width: to - from,
        height: head - 0.02,
        rect: rect(from, to),
      }, mats, height);
      b.doorGroup.add(door.pivot, door.hit);
      b.doors.push(door);
    };
    if (o.type === 'double') {
      const mid = (o.from + o.to) / 2;
      addDoor(`${index}:${i}:a`, o.from, 1, o.from, mid, `${index}:${i}`);
      addDoor(`${index}:${i}:b`, o.to, -1, mid, o.to, `${index}:${i}`);
    } else if (o.hinge === 'to') {
      addDoor(`${index}:${i}`, o.to, -1, o.from, o.to);
    } else {
      addDoor(`${index}:${i}`, o.from, 1, o.from, o.to);
    }
  });
  if (cursor < a1) {
    piece(cursor, a1, 0, height);
    b.colliders.push(rect(cursor, a1));
  }
}

function clearGroup(group) {
  group.traverse(o => o.geometry?.dispose());
  group.clear();
}

// Builds everything that depends on heights. `cut` lowers walls in dollhouse view.
export function buildShell(b, floor, params, cut = Infinity) {
  const previous = new Map(b.doors.map(d => [d.id, d]));
  clearGroup(b.walls);
  clearGroup(b.ceilings);
  clearGroup(b.doorGroup);
  b.doors = [];
  b.colliders = [];
  const height = Math.min(params.ceiling, cut);
  const { mats } = b;

  floor.walls.forEach((wall, i) => buildWall(wall, i, params, height, mats, b));
  for (const old of b.doors) {
    const was = previous.get(old.id);
    if (was) {
      old.t = was.t;
      old.target = was.target;
    }
    applyDoor(old);
  }
  for (const g of floor.glass ?? []) {
    const [x0, x1, y0, y1] = g.r;
    const pane = box(x0, x1, y0, y1, 0, height, mats.glass);
    pane.castShadow = false;
    b.walls.add(pane);
    b.colliders.push(g.r);
  }

  const addCeiling = r => {
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(r[1] - r[0], r[3] - r[2]), mats.ceiling);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set((r[0] + r[1]) / 2, params.ceiling, -(r[2] + r[3]) / 2);
    b.ceilings.add(ceil);
  };
  for (const room of floor.rooms) room.rects.forEach(addCeiling);
  for (const p of floor.patches ?? []) p.rects.forEach(addCeiling);
}

function rectsBounds(rects) {
  return rects.reduce((b, r) => [Math.min(b[0], r[0]), Math.max(b[1], r[1]), Math.min(b[2], r[2]), Math.max(b[3], r[3])],
    [Infinity, -Infinity, Infinity, -Infinity]);
}

export function buildFloor(floor, site, params) {
  const mats = materials();
  const group = new THREE.Group();
  const walls = new THREE.Group();
  const floors = new THREE.Group();
  const furniture = new THREE.Group();
  const ceilings = new THREE.Group();
  const doorGroup = new THREE.Group();
  const labels = [];
  const pickables = [];
  group.add(walls, floors, furniture, ceilings, doorGroup);

  const slab = new THREE.Mesh(new THREE.PlaneGeometry(site.width, site.depth), new THREE.MeshStandardMaterial({ color: '#dcdcd3', roughness: 1 }));
  slab.rotation.x = -Math.PI / 2;
  slab.position.set(site.width / 2, -0.02, -site.depth / 2);
  slab.receiveShadow = true;
  floors.add(slab);

  for (const room of floor.rooms) {
    const spec = mats.floors[room.floor];
    for (const r of room.rects) {
      const m = floorMesh(r, 0.01, spec);
      m.userData.room = room;
      floors.add(m);
      pickables.push(m);
    }
    if (room.label) {
      const b = rectsBounds(room.rects);
      const [lx, ly] = room.labelAt ?? [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2];
      const el = document.createElement('div');
      el.className = 'room-label';
      el.textContent = room.label;
      const label = new CSS2DObject(el);
      label.position.set(lx, 0.6, -ly);
      group.add(label);
      labels.push(label);
    }
  }
  for (const p of floor.patches ?? []) {
    for (const r of p.rects) {
      floors.add(floorMesh(r, 0.008, mats.floors[p.floor]));
    }
  }

  const curb = new THREE.MeshStandardMaterial({ color: '#c9c6bf', roughness: 0.9 });
  for (const court of floor.courts ?? []) {
    for (const r of court.rects) {
      floors.add(floorMesh(r, 0.03, mats.floors.gravel));
      if (court.curb) {
        const [x0, x1, y0, y1] = r;
        const t = 0.06;
        for (const c of [[x0, x1, y0, y0 + t], [x0, x1, y1 - t, y1], [x0, x0 + t, y0, y1], [x1 - t, x1, y0, y1]]) {
          floors.add(box(c[0], c[1], c[2], c[3], 0, 0.15, curb));
        }
      }
    }
    const g = new THREE.Group();
    plant(g, 1.7);
    g.position.set(court.plant[0], 0.03, -court.plant[1]);
    furniture.add(g);
  }

  if (floor.porch) {
    const p = floor.porch;
    const stone = new THREE.MeshStandardMaterial({ color: '#d9d4ca', roughness: 0.9 });
    for (const r of p.rects) floors.add(box(r[0], r[1], r[2], r[3], -0.02, 0.005, stone));
  }

  group.position.y = floor.elevation;
  group.updateMatrixWorld(true);
  const footprints = [];
  for (const item of floor.furniture) {
    const m = buildFurniture(item);
    const key = `${item.type}@${item.x},${item.y}`;
    m.userData.furniture = { key, type: item.type };
    furniture.add(m);
    if (item.type === 'rug') continue;
    m.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(m);
    let rect = [bb.min.x, bb.max.x, -bb.max.z, -bb.min.z];
    if (item.type === 'plant') rect = [item.x - 0.22, item.x + 0.22, item.y - 0.22, item.y + 0.22];
    footprints.push({ key, type: item.type, rect, height: bb.max.y });
  }

  const b = { group, walls, floors, furniture, ceilings, doorGroup, doors: [], colliders: [], labels, pickables, footprints, allFootprints: footprints, mats };
  buildShell(b, floor, params);
  return b;
}
