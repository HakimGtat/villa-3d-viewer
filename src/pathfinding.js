// Finding a way through the house on foot. Everything here is in plan metres.
//
// The floor is covered with a grid of small squares. A square is free when it lies
// on the floor and is far enough from anything solid. A* search then finds the
// shortest chain of free squares, and the zigzag chain is tidied into straight
// lines with rounded corners.

const EPS = 1e-6;

// How much space to keep on each side, tried in order. The first keeps the same
// 0.6 m passage as the layout check and also walks around open door leaves. The
// last squeezes through gaps that a visitor could only just fit through.
const ATTEMPTS = [
  { clearance: 0.3, cell: 0.1, avoidLeaves: true },
  { clearance: 0.3, cell: 0.1, avoidLeaves: false },
  { clearance: 0.23, cell: 0.05, avoidLeaves: false },
];
const CLOSE_ENOUGH = 0.6; // an end this near the goal needs no tighter attempt
const BODY = 0.225;       // never cut a corner closer than this
const ROUNDING = 0.6;     // how far before a corner the turn begins

const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const gapBetween = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Distance from a point to a rectangle [x0, x1, y0, y1]; 0 when inside it.
export function distanceTo([x0, x1, y0, y1], x, y) {
  return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));
}

export function inside([x0, x1, y0, y1], x, y, margin = 0.01) {
  return x > x0 - margin && x < x1 + margin && y > y0 - margin && y < y1 + margin;
}

// True if the straight line from a to b passes through the rectangle.
export function lineHits([x0, x1, y0, y1], a, b) {
  let enter = 0;
  let leave = 1;
  for (const [from, to, low, high] of [[a.x, b.x, x0, x1], [a.y, b.y, y0, y1]]) {
    const d = to - from;
    if (Math.abs(d) < EPS) {
      if (from <= low || from >= high) return false;
      continue;
    }
    const t0 = (low - from) / d;
    const t1 = (high - from) / d;
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
  }
  return enter < leave;
}

// Where a door's leaf stands when it is open.
export function openLeafRect({ hinge: [hx, hy], swing: [sx, sy], width }) {
  const [ex, ey] = [hx + sx * width, hy + sy * width];
  const t = 0.03;
  return [Math.min(hx, ex) - t, Math.max(hx, ex) + t, Math.min(hy, ey) - t, Math.max(hy, ey) + t];
}

// A list that always gives back its cheapest entry first (a binary heap).
class Queue {
  constructor() { this.heap = []; }

  get size() { return this.heap.length; }

  push(id, cost) {
    const h = this.heap;
    let i = h.push({ id, cost }) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (h[parent].cost <= h[i].cost) break;
      [h[parent], h[i]] = [h[i], h[parent]];
      i = parent;
    }
  }

  pop() {
    const h = this.heap;
    const top = h[0];
    const last = h.pop();
    if (h.length) {
      h[0] = last;
      let i = 0;
      for (;;) {
        let least = i;
        for (const child of [2 * i + 1, 2 * i + 2]) {
          if (child < h.length && h[child].cost < h[least].cost) least = child;
        }
        if (least === i) break;
        [h[least], h[i]] = [h[i], h[least]];
        i = least;
      }
    }
    return top.id;
  }
}

// The grid. `floors` are the rectangles that may be walked on, `solids` the ones in the way.
export class WalkMap {
  constructor(floors, solids, clearance = 0.3, cell = 0.1) {
    this.cell = cell;
    this.solids = solids;
    this.grown = solids.map(([x0, x1, y0, y1]) => [x0 - clearance + EPS, x1 + clearance - EPS, y0 - clearance + EPS, y1 + clearance - EPS]);
    this.width = Math.ceil(Math.max(...floors.map(r => r[1])) / cell) + 1;
    this.height = Math.ceil(Math.max(...floors.map(r => r[3])) / cell) + 1;
    this.free = new Uint8Array(this.width * this.height);
    for (const r of floors) this.fill(r, 1);
    for (const r of this.grown) this.fill(r, 0);
  }

  fill([x0, x1, y0, y1], value) {
    const { cell, width, height } = this;
    const right = Math.min(width - 1, Math.floor(x1 / cell + EPS));
    const top = Math.min(height - 1, Math.floor(y1 / cell + EPS));
    for (let j = Math.max(0, Math.ceil(y0 / cell - EPS)); j <= top; j++) {
      for (let i = Math.max(0, Math.ceil(x0 / cell - EPS)); i <= right; i++) this.free[j * width + i] = value;
    }
  }

  point(id) {
    return { x: (id % this.width) * this.cell, y: Math.floor(id / this.width) * this.cell };
  }

  // The free square to set off from. It must be reachable in a straight line, so a
  // walk never begins by stepping through a wall.
  startSquare(from, reach = 0.7) {
    const { cell, width, height } = this;
    let best = -1;
    let bestGap = Infinity;
    for (let j = Math.max(0, Math.round((from.y - reach) / cell)); j <= Math.min(height - 1, (from.y + reach) / cell); j++) {
      for (let i = Math.max(0, Math.round((from.x - reach) / cell)); i <= Math.min(width - 1, (from.x + reach) / cell); i++) {
        const id = j * width + i;
        if (!this.free[id]) continue;
        const gap = gapBetween(from, this.point(id));
        if (gap < bestGap && !this.solids.some(r => lineHits(r, from, this.point(id)))) {
          best = id;
          bestGap = gap;
        }
      }
    }
    return best;
  }

  // Spreads out from `from`. With a goal it stops on arrival; without one it visits
  // every square that can be reached. `cameFrom` is -1 for squares never visited.
  search(from, goal = null) {
    const { width, height, free, cell } = this;
    const cameFrom = new Int32Array(free.length).fill(-1);
    const start = this.startSquare(from);
    if (start < 0) return { start, end: -1, cameFrom };
    const cost = new Float32Array(free.length).fill(Infinity);
    const goalId = goal ? Math.round(goal.y / cell) * width + Math.round(goal.x / cell) : -1;
    const guess = id => (goal ? gapBetween(this.point(id), goal) : 0);
    const queue = new Queue();
    const done = new Uint8Array(free.length);
    cost[start] = 0;
    cameFrom[start] = start;
    queue.push(start, guess(start));
    while (queue.size) {
      const id = queue.pop();
      if (id === goalId) return { start, end: id, cameFrom };
      if (done[id]) continue;
      done[id] = 1;
      const i = id % width;
      const j = Math.floor(id / width);
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const [ni, nj] = [i + di, j + dj];
          if (ni < 0 || nj < 0 || ni >= width || nj >= height) continue;
          const next = nj * width + ni;
          // A diagonal step needs both neighbours free, so it cannot clip a corner.
          if (!free[next] || !free[j * width + ni] || !free[nj * width + i]) continue;
          const total = cost[id] + Math.hypot(di, dj) * cell;
          if (total >= cost[next]) continue;
          cost[next] = total;
          cameFrom[next] = id;
          queue.push(next, total + guess(next));
        }
      }
    }
    return { start, end: -1, cameFrom };
  }

  // Every point there is a way to.
  reachable(from) {
    const points = [];
    this.search(from).cameFrom.forEach((before, id) => { if (before >= 0) points.push(this.point(id)); });
    return points;
  }

  // Every point with room to stand, whether or not there is a way to it.
  freePoints() {
    const points = [];
    this.free.forEach((free, id) => { if (free) points.push(this.point(id)); });
    return points;
  }

  // The points to walk through to get to `goal`, or as near to it as possible while
  // staying inside `within`. Null when there is no way.
  route(from, goal, within) {
    const { start, end, cameFrom } = this.search(from, goal);
    const last = end >= 0 ? end : this.nearestVisited(cameFrom, goal, within);
    if (last < 0) return null;
    const chain = [];
    for (let id = last; id !== start; id = cameFrom[id]) chain.push(this.point(id));
    chain.push(this.point(start));
    chain.reverse();
    if (this.clearLine(chain[chain.length - 1], goal)) chain.push(goal);
    const corners = this.straighten(chain);
    return this.roundCorners([from, ...corners.filter(p => gapBetween(p, from) > EPS)]);
  }

  nearestVisited(cameFrom, goal, within) {
    let best = -1;
    let bestGap = Infinity;
    cameFrom.forEach((before, id) => {
      if (before < 0) return;
      const p = this.point(id);
      const gap = gapBetween(p, goal);
      if (gap < bestGap && (!within || within.some(r => inside(r, p.x, p.y)))) {
        best = id;
        bestGap = gap;
      }
    });
    return best;
  }

  clearLine(a, b) { return !this.grown.some(r => lineHits(r, a, b)); }

  roomFor(p) { return !this.solids.some(r => distanceTo(r, p.x, p.y) < BODY); }

  // Skips every point that can be passed by walking straight to a later one.
  straighten(points) {
    const kept = [points[0]];
    let i = 0;
    while (i < points.length - 1) {
      let j = points.length - 1;
      while (j > i + 1 && !this.clearLine(points[i], points[j])) j--;
      kept.push(points[j]);
      i = j;
    }
    return kept;
  }

  // Replaces each corner with a curve, as wide as the space allows.
  roundCorners(points) {
    const out = [points[0]];
    for (let i = 1; i < points.length - 1; i++) {
      const [before, corner, after] = [points[i - 1], points[i], points[i + 1]];
      const toBefore = gapBetween(corner, before);
      const toAfter = gapBetween(corner, after);
      let curve = [corner];
      for (let cut = Math.min(ROUNDING, toBefore / 2, toAfter / 2); cut > 0.05; cut /= 1.5) {
        const a = mix(corner, before, cut / toBefore);
        const b = mix(corner, after, cut / toAfter);
        const arc = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1].map(t => mix(mix(a, corner, t), mix(corner, b, t), t));
        if (arc.every(p => this.roomFor(p))) {
          curve = arc;
          break;
        }
      }
      out.push(...curve);
    }
    if (points.length > 1) out.push(points[points.length - 1]);
    return out;
  }
}

// A line to walk along, addressed by the distance walked so far.
export class Path {
  constructor(points) {
    this.points = points;
    this.starts = [0];
    for (let i = 1; i < points.length; i++) this.starts.push(this.starts[i - 1] + gapBetween(points[i - 1], points[i]));
    this.length = this.starts[points.length - 1];
  }

  at(distance) {
    const { points, starts } = this;
    if (distance <= 0) return points[0];
    for (let i = 1; i < points.length; i++) {
      if (distance <= starts[i]) return mix(points[i - 1], points[i], (distance - starts[i - 1]) / (starts[i] - starts[i - 1]));
    }
    return points[points.length - 1];
  }
}

// Plans a walk. `leaves` are the rectangles of open door leaves, avoided if possible.
// `within` limits where the walk may end when the goal itself is covered.
export function findPath({ floors, solids, leaves = [] }, from, goal, within = null) {
  let best = null;
  let bestGap = Infinity;
  for (const { clearance, cell, avoidLeaves } of ATTEMPTS) {
    const map = new WalkMap(floors, avoidLeaves ? [...solids, ...leaves] : solids, clearance, cell);
    const points = map.route(from, goal, within);
    if (!points) continue;
    const gap = gapBetween(points[points.length - 1], goal);
    // Only squeeze if it brings the visitor clearly closer.
    if (gap < bestGap - 0.3) {
      best = points;
      bestGap = gap;
    }
    if (bestGap < CLOSE_ENOUGH) break;
  }
  return best && new Path(best);
}
