// Furnishes a house: picks pieces for every room by its use and finds them a place.
//
// A room's recipe is a list of steps. Each step names groups of pieces, the best one first,
// such as a bed with two nightstands. A group is laid out as if the wall behind it ran from
// left to right; here it is tried along every wall, or anywhere on the floor, and the best
// place is kept that breaks no rule of the page's layout check, leaves a walkway between all the
// doors of the room and does not fill the floor.
import { CATALOG, blockedRooms, collidersOf, crowding, curtainWidth, footprintOf, footprintsOf } from './rules.mjs';
import { areaOf, boundsOf, cm } from './plan.mjs';
import { FILL, RECIPES, SPACE } from './recipes.mjs';

const STEP = 0.1; // metres between the places that are tried
const TRIES = 40; // places per group that get the slow check for a free passage
const PROBE = 0.06;
const overlap = (a, b, by = 0.005) => a[0] < b[1] - by && b[0] < a[1] - by && a[2] < b[3] - by && b[2] < a[3] - by;
const shared = (a, b) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[2], b[2]));
const gap = (r, [x, y]) => Math.hypot(Math.max(r[0] - x, 0, x - r[1]), Math.max(r[2] - y, 0, y - r[3]));
const TALL = 1.3;
const CELL = 0.05; // the grid on which walkways are looked for

export function furnish(floor, site, params) {
  const home = { floor, site, params, colliders: collidersOf(floor.walls), items: [], zones: [] };
  for (const room of floor.rooms) {
    const arranger = new Arranger(home, room);
    for (const step of RECIPES[room.use] ?? []) arranger.step(step);
  }
  return home.items;
}

class Arranger {
  constructor(home, room) {
    // An open-plan space is one space to walk through.
    const joined = room.open ? home.floor.rooms.filter(r => r.open === room.open) : [room];
    Object.assign(this, { home, room, space: joined.flatMap(r => r.rects), rects: room.rects, size: room.rects.reduce((s, r) => s + areaOf(r), 0) });
    const [x0, x1, y0, y1] = boundsOf(this.space);
    const near = ([a0, a1, b0, b1]) => a0 < x1 + 1 && a1 > x0 - 1 && b0 < y1 + 1 && b1 > y0 - 1;
    // Only the walls around this room matter, which keeps the many tries fast.
    this.floor = { walls: home.floor.walls.filter(w => near(w.r)), keepClear: home.floor.keepClear };
    this.colliders = home.colliders.filter(near);
    const main = [...room.rects].sort((a, b) => areaOf(b) - areaOf(a))[0];
    this.main = main;
    this.middle = [(main[0] + main[1]) / 2, (main[2] + main[3]) / 2];
    this.openings = this.floor.walls.flatMap(({ r, open = [] }) => {
      const alongX = r[1] - r[0] > r[3] - r[2];
      return open.map(o => ({ type: o.type, small: o.small, alongX, rect: alongX ? [o.from, o.to, r[2], r[3]] : [r[0], r[1], o.from, o.to] }));
    }).filter(o => room.rects.some(q => overlap(q, [o.rect[0] - PROBE, o.rect[1] + PROBE, o.rect[2] - PROBE, o.rect[3] + PROBE], 0)));
    this.doors = this.openings.filter(o => o.type !== 'window');
    this.windows = this.openings.filter(o => o.type === 'window');
    this.sides = this.sidesOf();
    this.items = []; // what this room has so far
    this.walk = new Walkway(this.space, this.colliders, this.floor.walls);
  }

  // The stretches of wall a piece can have its back to. angle: the way such a piece is turned.
  sidesOf() {
    const sides = [];
    for (const rect of this.rects) {
      const [x0, x1, y0, y1] = rect;
      const closet = rect !== this.main;
      for (const [angle, at, from, to] of [[0, y1, x0, x1], [180, y0, x0, x1], [90, x0, y0, y1], [270, x1, y0, y1]]) {
        const alongX = angle % 180 === 0;
        const out = angle === 0 || angle === 270 ? PROBE / 2 : -PROBE / 2;
        const walled = v => this.floor.walls.some(({ r }) => {
          const [x, y] = alongX ? [v, at + out] : [at + out, v];
          return x > r[0] && x < r[1] && y > r[2] && y < r[3];
        });
        let start = null;
        for (let v = from + 0.01; v < to + 0.02; v += 0.02) {
          const on = v < to && walled(v);
          if (on && start === null) start = Math.max(from, v - 0.01);
          if (!on && start !== null) {
            const end = Math.min(to, v - 0.01);
            if (end - start > 0.3) sides.push({ angle, at, from: start, to: end, closet });
            start = null;
          }
        }
      }
    }
    return sides;
  }

  // One step of the recipe: the first of its groups that fits anywhere.
  step({ groups, curtains, art, together, from = 0 }) {
    if (this.size < from) return;
    if (curtains) return this.curtains();
    if (art) return this.art(art);
    // Without a way to do all of them, each step does what it can.
    if (together) return this.all(together) || together.forEach(step => this.step(step));
    (typeof groups === 'function' ? groups(this) : groups).some(group => this.place(group));
  }

  all([step, ...rest]) {
    if (!step) return true;
    const { home } = this;
    const before = [this.items.length, home.items.length, home.zones.length];
    return step.groups.some(group => {
      if (this.place(group) && this.all(rest)) return true;
      [this.items.length, home.items.length, home.zones.length] = before;
      return false;
    });
  }

  // The pieces of a group at a point of a wall (or of the floor), in plan metres.
  lay(group, angle, x, y, mirrored) {
    const a = angle * Math.PI / 180;
    const [cos, sin] = [Math.round(Math.cos(a)), Math.round(Math.sin(a))];
    return group.pieces.map(p => {
      const u = mirrored ? -p.u : p.u;
      const turn = mirrored ? -(p.rot ?? 0) : p.rot ?? 0;
      const { u: _, v, rot, ...rest } = p;
      return { ...rest, x: cm(x + u * cos + v * sin), y: cm(y + u * sin - v * cos), rot: ((angle + turn) % 360 + 360) % 360 };
    });
  }

  place(group) {
    const options = [];
    const wide = Math.max(...group.pieces.map(p => p.u + across(p) / 2)) - Math.min(...group.pieces.map(p => p.u - across(p) / 2));
    const add = (angle, x, y, extra) => {
      for (const mirrored of group.even ? [false] : [false, true]) {
        const pieces = this.lay(group, angle, x, y, mirrored);
        if (!this.fits(pieces)) continue;
        options.push({ pieces, score: this.score(group, pieces, { angle, ...extra }) });
      }
    };
    if (group.free) {
      const [x0, x1, y0, y1] = this.main;
      for (const angle of [0, 90]) {
        for (let x = this.middle[0] % STEP + Math.floor(x0 / STEP) * STEP; x < x1; x += STEP) {
          for (let y = this.middle[1] % STEP + Math.floor(y0 / STEP) * STEP; y < y1; y += STEP) add(angle, x, y, {});
        }
      }
    } else {
      for (const side of this.sides) {
        if (side.to - side.from < wide - 0.02 || (group.closet && !side.closet)) continue;
        const alongX = side.angle % 180 === 0;
        const spots = new Set([cm((side.from + side.to) / 2)]);
        const low = side.from;
        for (let v = low; v <= side.to; v += STEP) spots.add(cm(v));
        // Exactly into both corners, too.
        for (const s of [-1, 1]) for (const end of [low, side.to]) spots.add(cm(end + s * wide / 2));
        for (const v of spots) add(side.angle, alongX ? v : side.at, alongX ? side.at : v, { side, v });
      }
    }
    options.sort((a, b) => b.score - a.score);
    for (const { pieces } of options.slice(0, TRIES)) {
      if (!this.passable(pieces)) continue;
      const real = pieces.filter(p => p.type);
      this.items.push(...real);
      this.home.items.push(...real);
      this.home.zones.push(...pieces.filter(p => !p.type).map(rectOf));
      return true;
    }
    return false;
  }

  // Whether these pieces break no rule. `{ zone: true }` is floor that must stay free.
  fits(pieces) {
    const { home } = this;
    for (const p of pieces) {
      const rect = rectOf(p);
      const held = this.rects.reduce((s, r) => s + shared(r, rect), 0);
      if (held < areaOf(rect) - 0.004) return false;
      if (p.type && CATALOG[p.type].loose) continue;
      const clash = q => q.type && !CATALOG[q.type].loose && overlap(rect, rectOf(q));
      if (!p.type && (home.items.some(clash) || (!p.own && pieces.some(q => q !== p && clash(q))))) return false;
      if (p.type && home.zones.some(z => overlap(z, rect))) return false;
      // Nothing tall in front of curtains or pictures, nor a picture behind something tall.
      if (p.type && CATALOG[p.type].h > TALL && this.items.some(q => CATALOG[q.type].loose && CATALOG[q.type].wall && overlap(rect, rectOf(q), 0))) return false;
    }
    const real = pieces.filter(p => p.type);
    const taken = [...this.items, ...real].filter(p => !CATALOG[p.type].loose).reduce((s, p) => s + areaOf(rectOf(p)), 0);
    if (taken > this.size * (FILL[this.room.use] ?? 0.3)) return false;
    return !crowding(this.floor, { ...footprintsOf([...this.items, ...real]), colliders: this.colliders }, home.params).length;
  }

  passable(pieces) {
    const { floor, site, items, colliders } = this.home;
    const standing = footprintsOf([...items, ...pieces.filter(p => p.type)]).footprints.filter(f => this.space.some(r => shared(r, f.rect) > 0.01));
    if (!this.walk.open(standing.map(f => f.rect))) return false;
    const built = { ...footprintsOf([...items, ...pieces.filter(p => p.type)]), colliders };
    return !blockedRooms(floor, built, site).length;
  }

  // Better places score higher. The weights come from the group's `likes`.
  score({ likes = {} }, pieces, { side, v }) {
    const first = rectOf(pieces.find(p => p.type && !CATALOG[p.type].loose) ?? pieces[0]);
    const centre = [(first[0] + first[1]) / 2, (first[2] + first[3]) / 2];
    const all = boundsOf(pieces.filter(p => p.type).map(rectOf));
    const middle = [(all[0] + all[1]) / 2, (all[2] + all[3]) / 2];
    let score = 0;
    const fromDoor = Math.min(3, ...this.doors.map(d => gap(d.rect, centre)));
    score += (likes.awayFromDoors ?? 0.3) * fromDoor;
    if (likes.middle) score -= likes.middle * Math.hypot(middle[0] - this.middle[0], middle[1] - this.middle[1]);
    if (!side) return score;
    const long = side.to - side.from;
    if (likes.centred) score -= likes.centred * Math.abs(v - (side.from + side.to) / 2);
    if (likes.corner) score -= likes.corner * Math.min(...[side.from, side.to].map(end => Math.abs(end - v)));
    if (likes.longWall) score += likes.longWall * long;
    const window = this.windows.find(w => w.alongX === (side.angle % 180 === 0) && gap(w.rect, side.angle % 180 === 0 ? [(w.rect[0] + w.rect[1]) / 2, side.at] : [side.at, (w.rect[2] + w.rect[3]) / 2]) < 0.05);
    if (likes.window) {
      const [a, b] = window ? (side.angle % 180 === 0 ? window.rect.slice(0, 2) : window.rect.slice(2)) : [0, 0];
      score += window ? likes.window * (1 - Math.min(1, Math.abs((a + b) / 2 - v))) : 0;
    }
    if (likes.noWindow && window) score -= likes.noWindow;
    if (likes.beside) {
      const others = this.items.filter(i => likes.beside.includes(i.type)).map(rectOf);
      if (others.length) score -= 2 * Math.min(...others.map(r => gap(r, centre)));
    }
    return score;
  }

  // A pair of curtains at every window, or one rail for a row of windows, where they fit.
  curtains() {
    for (const side of this.sides) {
      const alongX = side.angle % 180 === 0;
      const beside = this.windows.filter(w => !w.small && w.alongX === alongX && gap(w.rect, alongX ? [(w.rect[0] + w.rect[1]) / 2, side.at] : [side.at, (w.rect[2] + w.rect[3]) / 2]) < 0.05)
        .map(w => (alongX ? w.rect.slice(0, 2) : w.rect.slice(2))).filter(([a, b]) => a > side.from && b < side.to).sort((a, b) => a[0] - b[0]);
      const rows = [];
      for (const [a, b] of beside) {
        if (rows.length && a - rows.at(-1)[1] < 0.9) rows.at(-1)[1] = b;
        else rows.push([a, b]);
      }
      const [least, most] = CATALOG.curtain.sizes;
      for (const [a, b] of rows) {
        // As wide as it takes for the cloth to hang beside the glass.
        for (let w = Math.max(least, Math.ceil((b - a) * 10) / 10); w <= most; w = cm(w + 0.1)) {
          if (w / 2 - curtainWidth(w) - 0.05 < (b - a) / 2 - 0.02) continue;
          const v = Math.min(Math.max((a + b) / 2, side.from + w / 2 + 0.02), side.to - w / 2 - 0.02);
          if (side.to - side.from < w + 0.04) break;
          const [x, y] = alongX ? [v, side.at] : [side.at, v];
          const [piece] = this.lay({ pieces: [{ type: 'curtain', w, u: 0, v: 0.08 }] }, side.angle, x, y);
          const blocked = this.items.some(i => !CATALOG[i.type].loose && CATALOG[i.type].h > TALL && overlap(rectOf(i), rectOf(piece), 0));
          if (blocked || !this.fits([piece])) continue;
          this.items.push(piece);
          this.home.items.push(piece);
          break;
        }
      }
    }
  }

  // Pictures: over the middle of low furniture first, then on the longest bare walls.
  // `small` takes the place of a picture wider than the piece it hangs over.
  art({ types, over = [], most = 2, small }) {
    const spots = [];
    for (const i of this.items.filter(p => over.includes(p.type))) {
      const side = this.sides.find(s => s.angle === i.rot && Math.abs((s.angle % 180 ? i.x : i.y) - s.at) < depthOf(i) / 2 + 0.25 && (s.angle % 180 ? i.y : i.x) > s.from && (s.angle % 180 ? i.y : i.x) < s.to);
      if (side) spots.push({ side, v: side.angle % 180 ? i.y : i.x, worth: 10, wide: i.w ?? CATALOG[i.type].w });
    }
    for (const side of this.sides) {
      for (let v = side.from + 0.3; v < side.to - 0.3; v += STEP) spots.push({ side, v, worth: Math.min(v - side.from, side.to - v, 1.5) + 0.2 * (side.to - side.from) });
    }
    spots.sort((a, b) => b.worth - a.worth);
    let hung = 0;
    for (const { side, v, wide } of spots) {
      if (hung >= Math.min(most, types.length)) return;
      const type = small && wide < CATALOG[types[hung]].w ? small : types[hung];
      const [x, y] = side.angle % 180 ? [side.at, v] : [v, side.at];
      const [piece] = this.lay({ pieces: [{ type, u: 0, v: CATALOG[type].d / 2 + 0.005 }] }, side.angle, x, y);
      const rect = rectOf(piece);
      const room = [rect[0] - 0.25, rect[1] + 0.25, rect[2] - 0.25, rect[3] + 0.25];
      const taken = this.items.some(i => (CATALOG[i.type].wall && CATALOG[i.type].loose ? overlap(room, rectOf(i), 0) : CATALOG[i.type].h > TALL && overlap(rect, grown(rectOf(i), 0.1))));
      const sameWall = this.items.some(i => (types.includes(i.type) || i.type === small) && i.rot === piece.rot);
      if (taken || sameWall || this.openings.some(o => overlap(grown(o.rect, 0.12), rect, 0)) || !this.fits([piece])) continue;
      this.items.push(piece);
      this.home.items.push(piece);
      hung++;
    }
  }
}

// Whether a room's doors are joined by a walkway: a band of free floor, as wide as
// designers ask for, or as wide as the empty room has where its own walls are closer.
class Walkway {
  constructor(rects, colliders, walls) {
    this.cells = [];
    const index = new Map();
    const solids = colliders.filter(r => rects.some(q => overlap(grown(q, 1), r)));
    for (const [x0, x1, y0, y1] of rects) {
      for (let i = Math.ceil(x0 / CELL); i * CELL <= x1; i++) {
        for (let j = Math.ceil(y0 / CELL); j * CELL <= y1; j++) {
          const key = `${i},${j}`;
          if (index.has(key)) continue;
          index.set(key, this.cells.length);
          const at = [i * CELL, j * CELL];
          this.cells.push({ at, i, j, room: Math.min(...solids.map(r => gap(r, at))) });
        }
      }
    }
    for (const c of this.cells) c.next = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => index.get(`${c.i + a},${c.j + b}`)).filter(n => n !== undefined);
    // The floor just inside each door.
    this.doors = walls.flatMap(({ r, open = [] }) => {
      const alongX = r[1] - r[0] > r[3] - r[2];
      return open.filter(o => o.type !== 'window').flatMap(o => {
        const mid = (o.from + o.to) / 2;
        return (alongX ? [[mid, r[2] - 0.45], [mid, r[3] + 0.45]] : [[r[0] - 0.45, mid], [r[1] + 0.45, mid]])
          .map(p => this.cells.flatMap((c, n) => (gap([c.at[0], c.at[0], c.at[1], c.at[1]], p) < 0.25 ? [n] : []))).filter(list => list.length);
      });
    });
    this.width = [SPACE.walkway, 0.85, 0.8, 0.75, 0.7, 0.65].find(w => this.joined([], w)) ?? 0.6;
  }

  open(rects) { return this.joined(rects, this.width); }

  joined(rects, width) {
    if (this.doors.length === 0) return true;
    const free = c => c.room >= width / 2 - 0.01 && rects.every(r => gap(r, c.at) >= width / 2 - 0.01);
    const seen = new Uint8Array(this.cells.length);
    const stack = this.doors[0].filter(n => free(this.cells[n]));
    for (const n of stack) seen[n] = 1;
    while (stack.length) for (const n of this.cells[stack.pop()].next) if (!seen[n] && free(this.cells[n])) { seen[n] = 1; stack.push(n); }
    return this.doors.every(list => list.some(n => seen[n]));
  }
}

const grown = (r, by) => [r[0] - by, r[1] + by, r[2] - by, r[3] + by];
const depthOf = p => p.d ?? CATALOG[p.type].d;
// How much room a piece takes along the wall, before the group is turned.
const across = p => {
  const [w, d] = p.type ? [p.w ?? CATALOG[p.type].w, depthOf(p)] : [p.w, p.d];
  return (p.rot ?? 0) % 180 ? d : w;
};

export function rectOf(p) {
  if (p.type) return footprintOf(p).rect;
  const [w, d] = p.rot % 180 ? [p.d, p.w] : [p.w, p.d];
  return [p.x - w / 2, p.x + w / 2, p.y - d / 2, p.y + d / 2];
}
