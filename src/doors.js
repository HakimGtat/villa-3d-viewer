// Hinged doors. A door is open or closed by `target`; `t` animates between them.
import * as THREE from '../vendor/three/three.module.js';

const SWING_TIME = 0.4;

function yawOf([dx, dy]) {
  // Yaw that points local +x along a plan direction (plan y is world -z).
  return Math.atan2(dy, dx);
}

export function makeDoor(spec, mats, cutHeight) {
  const { id, hinge, toJamb, swing, width, height, rect, pair } = spec;
  const h = Math.min(height, cutHeight);
  const pivot = new THREE.Group();
  pivot.position.set(hinge[0], 0.01, -hinge[1]);

  const leaf = new THREE.Mesh(new THREE.BoxGeometry(width, h, 0.04), mats.door);
  leaf.position.set(width / 2, h / 2, 0);
  leaf.castShadow = leaf.receiveShadow = true;
  pivot.add(leaf);
  if (h > 1.05) {
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.1), mats.frame);
    handle.position.set(width - 0.1, 1.0, 0);
    pivot.add(handle);
  }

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
