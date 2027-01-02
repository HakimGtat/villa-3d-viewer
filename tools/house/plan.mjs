// Turns a traced plan into walls, rooms and thresholds in metres.
//
// A traced plan gives walls by their middle line, rooms by one point inside each, and
// dividers where an open space changes its name. Everything in it is counted in the
// drawing's own unit from the drawing's own corner. What each room is made of is worked
// out here, so walls and rooms can never disagree.
export const OUTER = 0.2; // wall thickness in metres
export const INNER = 0.1;

export const cm = v => Math.round(v * 100) / 100;
export const inside = ([x0, x1, y0, y1], x, y) => x > x0 && x < x1 && y > y0 && y < y1;
export const boundsOf = rects => [
  Math.min(...rects.map(r => r[0])), Math.max(...rects.map(r => r[1])),
  Math.min(...rects.map(r => r[2])), Math.max(...rects.map(r => r[3])),
];
export const areaOf = ([x0, x1, y0, y1]) => (x1 - x0) * (y1 - y0);

export function readPlan(plan) {
  const { unit, origin: [ox, oy] } = plan;
  const px = v => ox + v * unit;
  const py = v => oy + v * unit;
  const lines = plan.walls.map(w => {
    const upright = w.x !== undefined;
    const along = upright ? py : px;
    return {
      upright, at: (upright ? px : py)(upright ? w.x : w.y), from: along(w.from), to: along(w.to),
      half: (w.thick ?? (w.outer ? OUTER : INNER)) / 2, outer: !!w.outer,
      open: (w.open ?? []).map(o => ({ ...o, from: cm(along(o.from)), to: cm(along(o.to)) })),
    };
  });
  const walls = lines.map(line => {
    // Where two walls end together, both run on to the outer face and close the corner.
    const reach = end => Math.max(0, ...lines
      .filter(o => o.upright !== line.upright && Math.abs(o.at - line[end]) < 0.02 && (Math.abs(o.from - line.at) < 0.02 || Math.abs(o.to - line.at) < 0.02))
      .map(o => o.half));
    const run = [cm(line.from - reach('from')), cm(line.to + reach('to'))];
    const across = [cm(line.at - line.half), cm(line.at + line.half)];
    for (const o of line.open) if (o.from < run[0] || o.to > run[1]) throw new Error(`An opening at ${o.from} lies outside its wall`);
    return { r: line.upright ? [...across, ...run] : [...run, ...across], ...(line.open.length ? { open: line.open } : {}) };
  });

  const grid = new Grid(walls.map(w => w.r), (plan.dividers ?? []).map(d => (d.x !== undefined
    ? { x: cm(px(d.x)), from: cm(py(d.from)), to: cm(py(d.to)) } : { y: cm(py(d.y)), from: cm(px(d.from)), to: cm(px(d.to)) })));
  const rooms = plan.rooms.map(room => ({ ...room, rects: grid.fill(px(room.at[0]), py(room.at[1]), room.name ?? room.label) }));
  const porches = (plan.porches ?? []).map(({ name, r: [x0, x1, y0, y1] }) => {
    // From wall to wall where there are walls, and to the edge of the house where it is open.
    const edge = [px(x0) - OUTER / 2, px(x1) + OUTER / 2, py(y0) - OUTER / 2, py(y1) + OUTER / 2].map(cm);
    return { name, r: grid.free(edge) };
  });
  porches.push(...landings(walls, rooms, porches));
  return { walls, rooms, porches, house: boundsOf([...walls.map(w => w.r), ...porches.map(p => p.r)]), at: (x, y) => [cm(px(x)), cm(py(y))] };
}

// Somewhere to stand in front of every outer door that has no porch.
const LANDING = { deep: 1.2, side: 0.35 };
function landings(walls, rooms, porches) {
  const list = [];
  for (const { r, open = [] } of walls) {
    const alongX = r[1] - r[0] > r[3] - r[2];
    for (const o of open.filter(d => d.type === 'door' || d.type === 'double')) {
      const mid = (o.from + o.to) / 2;
      const [from, to] = [cm(o.from - LANDING.side), cm(o.to + LANDING.side)];
      for (const [face, out] of alongX ? [[r[2], -1], [r[3], 1]] : [[r[0], -1], [r[1], 1]]) {
        const [x, y] = alongX ? [mid, face + out * 0.1] : [face + out * 0.1, mid];
        if ([...rooms.flatMap(q => q.rects), ...porches.map(p => p.r)].some(q => inside(q, x, y))) continue;
        const across = [face, cm(face + out * LANDING.deep)].sort((a, b) => a - b);
        list.push({ name: 'landing', r: alongX ? [from, to, ...across] : [...across, from, to] });
      }
    }
  }
  return list;
}

// The plan cut along every wall face, so that each cell is either all wall or all free.
class Grid {
  constructor(walls, dividers) {
    this.walls = walls;
    this.dividers = dividers;
    const cuts = values => [...new Set(values)].sort((a, b) => a - b);
    this.xs = cuts([...walls.flatMap(r => r.slice(0, 2)), ...dividers.filter(d => d.x !== undefined).map(d => d.x)]);
    this.ys = cuts([...walls.flatMap(r => r.slice(2)), ...dividers.filter(d => d.y !== undefined).map(d => d.y)]);
    this.taken = new Map(); // cell -> room that has it
  }

  middle(i, j) { return [(this.xs[i] + this.xs[i + 1]) / 2, (this.ys[j] + this.ys[j + 1]) / 2]; }
  isWall(i, j) { return this.walls.some(r => inside(r, ...this.middle(i, j))); }

  divided(i, j, di, dj) {
    const [x, y] = this.middle(i, j);
    if (di) return this.dividers.some(d => d.x === this.xs[di > 0 ? i + 1 : i] && y > d.from && y < d.to);
    return this.dividers.some(d => d.y === this.ys[dj > 0 ? j + 1 : j] && x > d.from && x < d.to);
  }

  // The space around a point up to the walls, as few rectangles as possible.
  fill(x, y, name) {
    const find = (cuts, v) => cuts.findLastIndex(c => c <= v);
    const stack = [[find(this.xs, x), find(this.ys, y)]];
    const cells = new Set();
    while (stack.length) {
      const [i, j] = stack.pop();
      const key = `${i},${j}`;
      if (cells.has(key)) continue;
      if (i < 0 || j < 0 || i >= this.xs.length - 1 || j >= this.ys.length - 1) throw new Error(`${name} is open to the outside: a wall or divider is missing`);
      if (this.isWall(i, j)) {
        if (!cells.size) throw new Error(`The point for ${name} lies in a wall`);
        continue;
      }
      if (this.taken.has(key)) throw new Error(`${name} runs into ${this.taken.get(key)}: a wall or divider is missing`);
      cells.add(key);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!this.divided(i, j, di, dj)) stack.push([i + di, j + dj]);
    }
    for (const key of cells) this.taken.set(key, name);
    return this.merge(cells);
  }

  // Everything inside the walls of this grid, as few rectangles as possible.
  union() {
    const cells = new Set();
    for (let i = 0; i < this.xs.length - 1; i++) for (let j = 0; j < this.ys.length - 1; j++) if (this.isWall(i, j)) cells.add(`${i},${j}`);
    return this.merge(cells);
  }

  // Every rectangle inside the walls of this grid that cannot grow in any direction.
  largest() {
    const full = (i0, i1, j0, j1) => { for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) if (!this.isWall(i, j)) return false; return true; };
    const [wide, tall] = [this.xs.length - 1, this.ys.length - 1];
    const found = [];
    for (let i0 = 0; i0 < wide; i0++) for (let j0 = 0; j0 < tall; j0++) {
      let most = tall;
      for (let i1 = i0 + 1; i1 <= wide && full(i1 - 1, i1, j0, j0 + 1); i1++) {
        let j1 = j0 + 1;
        while (j1 < most && full(i1 - 1, i1, j1, j1 + 1)) j1++;
        most = j1;
        const grows = (i0 > 0 && full(i0 - 1, i0, j0, j1)) || (i1 < wide && full(i1, i1 + 1, j0, j1)) || (j0 > 0 && full(i0, i1, j0 - 1, j0)) || (j1 < tall && full(i0, i1, j1, j1 + 1));
        if (!grows) found.push([this.xs[i0], this.xs[i1], this.ys[j0], this.ys[j1]]);
      }
    }
    return found;
  }

  merge(cells) {
    const left = new Set(cells);
    const rects = [];
    while (left.size) {
      let best = null;
      for (const key of left) {
        const [i, j] = key.split(',').map(Number);
        let wide = Infinity;
        for (let b = j; left.has(`${i},${b}`); b++) {
          let a = i;
          while (a - i < wide && left.has(`${a},${b}`)) a++;
          wide = a - i;
          const r = [this.xs[i], this.xs[i + wide], this.ys[j], this.ys[b + 1]];
          if (!best || areaOf(r) > best.size + 1e-9) best = { size: areaOf(r), r, i, j, wide, tall: b + 1 - j };
        }
      }
      for (let a = 0; a < best.wide; a++) for (let b = 0; b < best.tall; b++) left.delete(`${best.i + a},${best.j + b}`);
      rects.push(best.r);
    }
    return rects;
  }

  // A rectangle without the walls along its sides.
  free([x0, x1, y0, y1]) {
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const blocked = (x, y) => this.walls.filter(r => inside(r, x, y));
    const probe = 0.02;
    return [
      Math.max(x0, ...blocked(x0 + probe, cy).map(r => r[1])), Math.min(x1, ...blocked(x1 - probe, cy).map(r => r[0])),
      Math.max(y0, ...blocked(cx, y0 + probe).map(r => r[3])), Math.min(y1, ...blocked(cx, y1 - probe).map(r => r[2])),
    ];
  }
}

// Overlapping rectangles as few that do not overlap, with no cuts but at real corners.
export const union = rects => new Grid(rects, []).union();

export const largest = rects => new Grid(rects, []).largest();

// The floor in every doorway and archway.
export const thresholds = walls => walls.flatMap(({ r, open = [] }) => open.filter(o => o.type !== 'window')
  .map(o => (r[1] - r[0] > r[3] - r[2] ? [o.from, o.to, r[2], r[3]] : [r[0], r[1], o.from, o.to])));
