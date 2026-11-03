// Layout checks: every room reachable, door paths and windows kept clear.
const overlaps = (a, b) => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3];
const grow = (r, d) => [r[0] - d, r[1] + d, r[2] - d, r[3] + d];
const CELL = 0.05;
const CLEAR = 0.3; // half of the 0.6 m minimum passage
const APPROACH = 0.6;
const TUCKED = new Set(['chair+diningTable', 'diningTable+chair']);

function reachable(rects, start, site) {
  const w = Math.ceil(site.width / CELL) + 1;
  const h = Math.ceil(site.depth / CELL) + 1;
  const seen = new Uint8Array(w * h);
  const grown = rects.map(r => grow(r, CLEAR));
  const free = (i, j) => !grown.some(r => i * CELL > r[0] && i * CELL < r[1] && j * CELL > r[2] && j * CELL < r[3]);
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

export function validate(floor, built, site, params) {
  const problems = [];
  const items = built.footprints;
  const solid = [...built.colliders, ...items.map(i => i.rect)];
  const reach = reachable(solid, floor.start, site);

  for (const room of floor.rooms) {
    const name = room.name ?? room.label;
    let ok = false;
    for (const r of room.rects) {
      for (let x = r[0]; x <= r[1] && !ok; x += CELL) {
        for (let y = r[2]; y <= r[3] && !ok; y += CELL) ok = reach(x, y);
      }
    }
    if (!ok) problems.push(`${name}: not reachable with 0.6 m clear width`);
  }

  for (const wall of floor.walls) {
    for (const o of openingsOf(wall)) {
      if (o.type === 'window') {
        const sill = o.small ? params.smallSill : params.windowSill;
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
      if (!TUCKED.has(`${a.type}+${b.type}`) && overlaps(a.rect, b.rect)) problems.push(`${a.type} overlaps ${b.type}`);
    }
  });
  return problems;
}
