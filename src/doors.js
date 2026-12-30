// Hinged doors. A door is open or closed by `target`; `t` animates between them.
import * as THREE from '../vendor/three/three.module.js';
import { Batch } from './batch.js';

const SWING_TIME = 0.4;
const THICK = 0.04;

// Outer doors are flat boards with a dark strip and a long upright bar.
function decorateOuter(pivot, width, height, h, mats) {
  const batch = new Batch();
  for (const face of [-1, 1]) {
    const box = (x0, x1, h0, h1, near, far) => batch.box(mats.metal, [x0, x1, ...[near * face, far * face].sort((a, b) => a - b)], h0, Math.min(h, h1));
    const front = THICK / 2;
    box(width - 0.17, width - 0.03, 0, height, front, front + 0.004);
    box(width - 0.115, width - 0.09, 0.5, 1.75, front + 0.04, front + 0.062);
    for (const at of [0.62, 1.6]) box(width - 0.11, width - 0.095, at, at + 0.02, front, front + 0.045);
  }
  batch.addTo(pivot, { solid: false });
}

// Raised borders round two panels, and a lever handle, on both faces of a leaf.
// Only the parts below `h` are made, because lowered walls cut doors down too.
function decorate(pivot, width, height, h, mats) {
  const batch = new Batch();
  const edge = 0.13; // from the leaf's edge to a panel
  const bead = 0.018;
  const middle = 0.95; // the rail between the panels
  for (const face of [-1, 1]) {
    const strip = (x0, x1, h0, h1, material = mats.doorEdge, reach = 0.008) => {
      const [near, far] = [THICK / 2, THICK / 2 + reach].map(v => v * face).sort((a, b) => a - b);
      if (h1 <= h) batch.box(material, [x0, x1, near, far], h0, h1);
    };
    for (const [low, high] of [[0.2, middle - 0.08], [middle + 0.12, height - edge]]) {
      strip(edge, width - edge, low, low + bead);
      strip(edge, width - edge, high - bead, high);
      strip(edge, edge + bead, low + bead, high - bead);
      strip(width - edge - bead, width - edge, low + bead, high - bead);
    }
    strip(width - 0.085, width - 0.045, middle - 0.07, middle + 0.09, mats.metal, 0.008); // plate
    strip(width - 0.075, width - 0.055, middle, middle + 0.02, mats.metal, 0.05); // neck
  }
  // The levers stand clear of the leaf, joined to it by the necks.
  for (const y of [-0.075, 0.055]) {
    if (middle + 0.02 <= h) batch.box(mats.metal, [width - 0.17, width - 0.055, y, y + 0.02], middle, middle + 0.02);
  }
  // Rays pass through, so a click always lands on the leaf itself.
  batch.addTo(pivot, { solid: false });
}

function yawOf([dx, dy]) {
  // Yaw that points local +x along a plan direction (plan y is world -z).
  return Math.atan2(dy, dx);
}

export function makeDoor(spec, mats, cutHeight) {
  const { id, hinge, toJamb, swing, width, height, rect, pair } = spec;
  const h = Math.min(height, cutHeight);
  const pivot = new THREE.Group();
  pivot.position.set(hinge[0], 0.01, -hinge[1]);

  const leaf = new THREE.Mesh(new THREE.BoxGeometry(width, h, THICK), mats.door);
  leaf.position.set(width / 2, h / 2, 0);
  leaf.castShadow = leaf.receiveShadow = true;
  pivot.add(leaf);
  (mats.plain ? decorateOuter : decorate)(pivot, width, height, h, mats);

  const closedYaw = yawOf(toJamb);
  let delta = yawOf(swing) - closedYaw;
  delta = Math.atan2(Math.sin(delta), Math.cos(delta));

  // Fills the doorway so an open door can still be aimed at and closed.
  // It stops at the leaf's height so lowered walls leave no invisible targets above them.
  const [x0, x1, y0, y1] = rect;
  const hit = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, y1 - y0));
  hit.position.set((x0 + x1) / 2, h / 2, -(y0 + y1) / 2);
  hit.visible = false;

  const door = { id, pair, rect, hinge, swing, width, pivot, leaf, hit, closedYaw, delta, t: 0, target: 0 };
  leaf.userData.door = hit.userData.door = door;
  return door;
}

export function applyDoor(door) {
  const t = door.t;
  const e = t * t * (3 - 2 * t);
  door.pivot.rotation.y = door.closedYaw + door.delta * e;
}

// The leaves that move together: both halves of a double door, or just this one.
export function leavesOf(door, doors) {
  return door.pair ? doors.filter(d => d.pair === door.pair) : [door];
}

export function setDoor(door, doors, open) {
  for (const d of leavesOf(door, doors)) d.target = open ? 1 : 0;
}

// Advances the swing animation. Returns true if any door changed.
export function updateDoors(doors, dt) {
  let moved = false;
  for (const d of doors) {
    if (d.t === d.target) continue;
    const step = dt / SWING_TIME;
    d.t = d.t < d.target ? Math.min(d.target, d.t + step) : Math.max(d.target, d.t - step);
    applyDoor(d);
    moved = true;
  }
  return moved;
}

// A door is solid unless it is mostly open.
export function solidDoorRects(doors) {
  return doors.filter(d => d.t < 0.8).map(d => d.rect);
}
