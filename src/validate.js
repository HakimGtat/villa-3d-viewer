// Layout checks: every room reachable, door paths and windows kept clear.
import { curtainWidth } from './catalog.js';
import { inTheWay } from './furnish.js';
import { openingHeights } from './walls.js';

const overlaps = (a, b) => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3];
const grow = (r, d) => [r[0] - d, r[1] + d, r[2] - d, r[3] + d];
const CELL = 0.05;
const CLEAR = 0.3; // half of the 0.6 m minimum passage
const APPROACH = 0.6;
const TUCKED = new Set(['chair+diningTable', 'diningTable+chair']);

// Returns a test for whether a plan point can be walked to from `start`.
function reachable(rects, start, site) {
  const w = Math.ceil(site.width / CELL) + 1;
  const h = Math.ceil(site.depth / CELL) + 1;
  const seen = new Uint8Array(w * h);
  // Mark what each solid covers once, instead of testing every solid at every cell.
  const taken = new Uint8Array(w * h);
  for (const [x0, x1, y0, y1] of rects.map(r => grow(r, CLEAR))) {
    for (let j = Math.max(0, Math.floor(y0 / CELL) + 1); j < h && j * CELL < y1; j++) {
      for (let i = Math.max(0, Math.floor(x0 / CELL) + 1); i < w && i * CELL < x1; i++) taken[j * w + i] = 1;
    }
  }
  const free = (i, j) => !taken[j * w + i];
  const si = Math.round(start.x / CELL);
  const sj = Math.round(start.y / CELL);
  const stack = [[si, sj]];
  seen[sj * w + si] = 1;
  while (stack.length) {
    const [i, j] = stack.pop();
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = i + a;
      const m = j + b;
      if (n < 0 || m < 0 || n >= w || m >= h || seen[m * w + n] || !free(n, m)) continue;
      seen[m * w + n] = 1;
      stack.push([n, m]);
    }
  }
  return (x, y) => !!seen[Math.round(y / CELL) * w + Math.round(x / CELL)];
}

function openingsOf(wall) {
  const [x0, x1, y0, y1] = wall.r;
  const alongX = x1 - x0 > y1 - y0;
  return (wall.open ?? []).map(o => ({
    ...o,
    rect: alongX ? [o.from, o.to, y0, y1] : [x0, x1, o.from, o.to],
    alongX,
  }));
}

// The names of the rooms nobody can walk into, with an optional extra solid in the way.
export function blockedRooms(floor, built, site, extra = null) {
  const solid = [...built.colliders, ...built.footprints.filter(inTheWay).map(i => i.rect), ...(extra ? [extra] : [])];
  const reach = reachable(solid, floor.start, site);
  const canEnter = room => room.rects.some(r => {
    for (let x = r[0]; x <= r[1]; x += CELL) {
      for (let y = r[2]; y <= r[3]; y += CELL) if (reach(x, y)) return true;
    }
    return false;
  });
  return floor.rooms.filter(room => !canEnter(room)).map(room => room.name ?? room.label);
}

// How much of an opening, in metres, a piece hanging on the wall hides.
function hiddenBy({ type, rect }, o) {
  const near = grow(o.rect, 0.15);
  if (!overlaps(near, rect)) return 0;
  const [from, to] = o.alongX ? rect.slice(0, 2) : rect.slice(2);
  const cover = (a, b) => Math.max(0, Math.min(b, o.to) - Math.max(a, o.from));
  if (type !== 'curtain') return cover(from, to);
  const drawn = 0.05 + curtainWidth(to - from); // the ends of the rail, with the cloth
  return cover(from, from + drawn) + cover(to - drawn, to);
}

export function validate(floor, built, site, params) {
  return [...blockedRooms(floor, built, site).map(name => `${name}: not reachable with 0.6 m clear width`), ...crowding(floor, built, params)];
}

// Everything that stands in the way of a door, a window, a wall or another piece.
export function crowding(floor, built, params) {
  const items = built.footprints.filter(inTheWay);
  const problems = [];

  for (const wall of floor.walls) {
    for (const o of openingsOf(wall)) {
      for (const i of built.hung) if (hiddenBy(i, o) > 0.05) problems.push(`${i.type} covers part of the ${o.type} at ${o.from}`);
      if (o.type === 'window') {
        const { sill } = openingHeights(o, params);
        const zone = o.alongX ? [o.rect[0], o.rect[1], o.rect[2] - 0.15, o.rect[3] + 0.15] : [o.rect[0] - 0.15, o.rect[1] + 0.15, o.rect[2], o.rect[3]];
        for (const i of items) {
          if (i.type !== 'counter' && i.height > sill && overlaps(zone, i.rect)) problems.push(`${i.type} blocks a window at ${o.from}`);
        }
        continue;
      }
      const reachZone = o.alongX
        ? [o.rect[0], o.rect[1], o.rect[2] - APPROACH, o.rect[3] + APPROACH]
        : [o.rect[0] - APPROACH, o.rect[1] + APPROACH, o.rect[2], o.rect[3]];
      for (const i of items) if (overlaps(reachZone, i.rect)) problems.push(`${i.type} crowds the ${o.type} at ${o.from}`);
      if (o.type === 'arch') continue;
      const w = o.to - o.from;
      const s = o.swing ?? 1;
      const face = s > 0 ? (o.alongX ? o.rect[3] : o.rect[1]) : (o.alongX ? o.rect[2] : o.rect[0]);
      const [c0, c1] = s > 0 ? [face, face + w] : [face - w, face];
      const arc = o.alongX ? [o.from, o.to, c0, c1] : [c0, c1, o.from, o.to];
      for (const i of items) if (overlaps(arc, i.rect)) problems.push(`${i.type} is inside the swing of the door at ${o.from}`);
    }
  }

  for (const zone of floor.keepClear ?? []) {
    for (const i of items) if (overlaps(zone, i.rect)) problems.push(`${i.type} blocks a kept-clear passage`);
  }

  items.forEach((a, n) => {
    for (const c of built.colliders) if (overlaps(grow(a.rect, -0.012), c)) problems.push(`${a.type} at ${a.rect[0].toFixed(1)},${a.rect[2].toFixed(1)} overlaps a wall`);
    for (const b of items.slice(n + 1)) {
      if (!TUCKED.has(`${a.type}+${b.type}`) && a.low < b.height - 0.01 && b.low < a.height - 0.01 && overlaps(a.rect, b.rect)) problems.push(`${a.type} overlaps ${b.type}`);
    }
  });
  return problems;
}
