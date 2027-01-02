// Builds the walls of one floor: painted faces, openings, trims, windows and doors.
//
// Two rooms can share one wall, so a wall has no single colour. Each long face is cut
// wherever the room beside it changes, and every bit is painted for the room it faces.
import { makeDoor } from './doors.js';

const PROBE = 0.05; // how far beside a face to look for the room it belongs to
const FOOT = -0.55; // outer faces reach below the garden, which lies 45 cm under the floors
const SKIRT = { height: 0.09, depth: 0.012 };
const CASING = { width: 0.07, depth: 0.02 };
const FRAME = { width: 0.045, depth: 0.07 };
const SILL = { height: 0.03, reach: 0.04 };
const PANE = 0.9; // window panes are at most this wide
const CORNICE = [{ height: 0.05, depth: 0.09 }, { height: 0.05, depth: 0.045 }];

const inside = ([x0, x1, y0, y1], x, y) => x > x0 && x < x1 && y > y0 && y < y1;

function distance([x0, x1, y0, y1], x, y) {
  return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));
}

// A wall described along its own length, whichever way it runs on the plan.
//   a0..a1: start and end of the run.  c: its two faces, lower then higher.
export function wallFrame(wall) {
  const [x0, x1, y0, y1] = wall.r;
  const alongX = x1 - x0 > y1 - y0;
  return {
    alongX,
    a0: alongX ? x0 : y0,
    a1: alongX ? x1 : y1,
    c: alongX ? [y0, y1] : [x0, x1],
    openings: [...(wall.open ?? [])].sort((p, q) => p.from - q.from),
    point: (along, across) => (alongX ? [along, across] : [across, along]),
    rect: (from, to, c0, c1) => (alongX ? [from, to, c0, c1] : [c0, c1, from, to]),
  };
}

// From where to where an opening reaches. Most follow the general heights in `params`; the
// ones the architect drew differently have a `sill` or `head` of their own in the data.
export function openingHeights(o, params) {
  const top = params.ceiling - 0.05;
  if (o.type !== 'window') return { sill: 0, head: Math.min(o.head ?? params.doorHead, top) };
  const head = Math.min(o.head === undefined ? params.windowHead : o.head + params.raisedHead, top);
  const sill = o.sill === undefined ? (o.small ? params.smallSill : params.windowSill) : o.sill + params.raisedSill;
  return { sill: Math.max(0, Math.min(sill, head - 0.3)), head: Math.max(head, 0.4) };
}

// Stretches of the wall between its openings, as [from, to].
export function solidStretches(frame) {
  const stretches = [];
  let cursor = frame.a0;
  for (const o of frame.openings) {
    if (o.from > cursor) stretches.push([cursor, o.from]);
    cursor = o.to;
  }
  if (cursor < frame.a1) stretches.push([cursor, frame.a1]);
  return stretches;
}

// What lies at a plan point: a room, 'wall' (buried, never seen) or null for outdoors.
function zoneAt(floor, x, y) {
  const room = floor.rooms.find(r => r.rects.some(rect => inside(rect, x, y)));
  if (room) return room;
  let inDoorway = false;
  for (const wall of floor.walls) {
    if (!inside(wall.r, x, y)) continue;
    const { alongX, openings } = wallFrame(wall);
    const along = alongX ? x : y;
    if (!openings.some(o => along > o.from && along < o.to)) return 'wall';
    inDoorway = true;
  }
  // Doorways and thresholds belong to no room, so they borrow the nearest one.
  const threshold = inDoorway || (floor.patches ?? []).some(p => p.rects.some(rect => inside(rect, x, y)));
  const far = r => Math.min(...r.rects.map(rect => distance(rect, x, y)));
  // A point on the line where two rectangles of a room meet is inside neither of them.
  if (!threshold) return floor.rooms.find(r => far(r) < 0.001) ?? null;
  return floor.rooms.reduce((best, r) => (far(r) < far(best) ? r : best));
}

// Cuts one long face into spans that each look onto a single zone.
function spansBeside(floor, frame, side) {
  const across = frame.c[side] + (side ? PROBE : -PROBE);
  const rects = [...floor.rooms, ...(floor.patches ?? [])].flatMap(r => r.rects).concat(floor.walls.map(w => w.r));
  const cuts = new Set([frame.a0, frame.a1]);
  for (const [x0, x1, y0, y1] of rects) {
    const [from, to, low, high] = frame.alongX ? [x0, x1, y0, y1] : [y0, y1, x0, x1];
    if (across < low || across > high) continue;
    for (const v of [from, to]) if (v > frame.a0 && v < frame.a1) cuts.add(v);
  }
  const sorted = [...cuts].sort((a, b) => a - b);
  return sorted.slice(1).map((to, i) => {
    const from = sorted[i];
    return { from, to, zone: zoneAt(floor, ...frame.point((from + to) / 2, across)) };
  });
}

// Whether a room has a side with no wall towards the porch. Moulding would stick out there.
function openToPorch(floor, room) {
  const touches = ([a0, a1, b0, b1], [c0, c1, d0, d1]) => a0 < c1 && a1 > c0 && b0 <= d1 && b1 >= d0;
  return (floor.porch?.rects ?? []).some(p => room.rects.some(r => touches(r, p)));
}

// Everything the steps below share while one wall is being built.
class WallBuilder {
  constructor(floor, wall, params, height, b, batches) {
    this.floor = floor;
    this.frame = wallFrame(wall);
    this.params = params;
    this.height = height; // where the wall stops: the ceiling, or lower in a cut view
    this.b = b;
    this.mats = b.mats;
    this.solid = batches.solid;
    this.trim = batches.trim;
    this.cornice = batches.cornice;
    this.sides = [0, 1].map(side => spansBeside(floor, this.frame, side));
  }

  paint(zone) {
    return this.mats.wall(zone ? this.mats.finishOf(zone).wall : null);
  }

  // Runs `use(from, to, zone, side)` for each visible bit of both long faces.
  eachFace(from, to, use) {
    this.sides.forEach((spans, side) => {
      for (const s of spans) {
        const a = Math.max(from, s.from);
        const b = Math.min(to, s.to);
        if (b > a && s.zone !== 'wall') use(a, b, s.zone, side);
      }
    });
  }

  zoneBeside(along, side) {
    const span = this.sides[side].find(s => along >= s.from && along <= s.to);
    return !span || span.zone === 'wall' ? null : span.zone;
  }

  // A thin strip fixed to a long face, such as a skirting board.
  strip(batch, material, from, to, side, depth, h0, h1) {
    const top = Math.min(h1, this.height);
    const face = this.frame.c[side];
    const [c0, c1] = side ? [face, face + depth] : [face - depth, face];
    batch.box(material, this.frame.rect(from, to, c0, c1), h0, top);
  }

  // A block of wall: both long faces, plus a dark top where the wall ends.
  block(from, to, h0, h1) {
    const top = Math.min(h1, this.height);
    if (top <= h0) return;
    const { alongX, c, rect } = this.frame;
    this.eachFace(from, to, (p, q, zone, side) => {
      this.solid.upright(this.paint(zone), alongX, c[side], p, q, !zone && h0 === 0 ? FOOT : h0, top, side ? 1 : -1);
      if (!zone) return;
      if (h0 === 0) this.strip(this.trim, this.mats.trim, p, q, side, SKIRT.depth, 0, SKIRT.height);
      if (h1 === this.params.ceiling && this.mats.style.cornice !== false && !openToPorch(this.floor, zone)) this.addCornice(p, q, side);
    });
    if (h1 >= this.height) this.solid.level(this.mats.wallCut, rect(from, to, c[0], c[1]), top, 1);
  }

  addCornice(from, to, side) {
    let top = this.params.ceiling;
    const face = this.frame.c[side];
    for (const { height, depth } of CORNICE) {
      const [c0, c1] = side ? [face, face + depth] : [face - depth, face];
      this.cornice.box(this.mats.ceiling, this.frame.rect(from, to, c0, c1), top - height, top);
      top -= height;
    }
  }

  // The bare end of a wall, painted for whatever it looks at.
  end(along, facing) {
    const { alongX, c, point } = this.frame;
    const zone = zoneAt(this.floor, ...point(along + facing * PROBE, (c[0] + c[1]) / 2));
    if (zone === 'wall') return;
    this.solid.upright(this.paint(zone), !alongX, along, c[0], c[1], zone ? 0 : FOOT, this.height, facing);
  }

  // The inner sides of an opening. Each half takes the colour of the room it is nearer to.
  reveal(o, h0, h1, material) {
    const { alongX, c, rect } = this.frame;
    const middle = (c[0] + c[1]) / 2;
    const top = Math.min(h1, this.height);
    [[c[0], middle], [middle, c[1]]].forEach(([c0, c1], side) => {
      const paint = material ?? this.paint(this.zoneBeside((o.from + o.to) / 2, side));
      if (top > h0) {
        this.solid.upright(paint, !alongX, o.from, c0, c1, h0, top, 1);
        this.solid.upright(paint, !alongX, o.to, c0, c1, h0, top, -1);
      }
      if (h1 < this.height) this.solid.level(paint, rect(o.from, o.to, c0, c1), h1, -1);
      if (h0 > 0 && h0 <= this.height) this.solid.level(paint, rect(o.from, o.to, c0, c1), Math.min(h0, this.height), 1);
    });
  }

  window(o) {
    const { params, height, mats } = this;
    const { sill, head } = openingHeights(o, params);
    const { c, rect } = this.frame;
    this.block(o.from, o.to, 0, sill);
    this.block(o.from, o.to, head, params.ceiling);
    this.reveal(o, sill, head);
    this.b.colliders.push(rect(o.from, o.to, c[0], c[1]));
    const top = Math.min(head, height);
    if (top <= sill) return;

    const middle = (c[0] + c[1]) / 2;
    const bar = (from, to, h0, h1) => this.trim.box(mats.frame,
      rect(from, to, middle - FRAME.depth / 2, middle + FRAME.depth / 2), h0, Math.min(h1, height));
    const w = FRAME.width;
    this.solid.box(mats.glass, rect(o.from, o.to, middle - 0.01, middle + 0.01), sill, top);
    bar(o.from, o.from + w, sill, head);
    bar(o.to - w, o.to, sill, head);
    bar(o.from + w, o.to - w, sill, sill + w);
    bar(o.from + w, o.to - w, head - w, head);
    const panes = Math.ceil((o.to - o.from) / PANE);
    for (let i = 1; i < panes; i++) {
      const at = o.from + (o.to - o.from) * i / panes;
      bar(at - w / 2, at + w / 2, sill + w, head - w);
    }
    this.trim.box(mats.trim, rect(o.from - SILL.reach, o.to + SILL.reach, c[0] - SILL.reach, c[1] + SILL.reach),
      sill - SILL.height, Math.min(sill + 0.004, height));
  }

  // The flat surround on both sides of a doorway.
  casing(o, head) {
    const { width, depth } = CASING;
    for (const side of [0, 1]) {
      const add = (from, to, h0, h1) => this.strip(this.trim, this.mats.trim, from, to, side, depth, h0, h1);
      add(o.from - width, o.from, 0, head + width);
      add(o.to, o.to + width, 0, head + width);
      add(o.from, o.to, head, head + width);
    }
  }

  door(o, id, head) {
    const { c, point, rect } = this.frame;
    const sign = o.swing ?? 1;
    const edge = sign > 0 ? c[1] : c[0];
    const add = (leafId, hingeAt, jamb, from, to, pair) => {
      const door = makeDoor({
        id: leafId, pair,
        swing: point(0, sign),
        hinge: point(hingeAt, edge),
        toJamb: point(jamb, 0),
        width: to - from,
        height: head - 0.02,
        rect: rect(from, to, c[0], c[1]),
      }, o.front ? this.mats.front : this.mats, this.height);
      this.b.doorGroup.add(door.pivot, door.hit);
      this.b.doors.push(door);
    };
    if (o.type === 'double') {
      const middle = (o.from + o.to) / 2;
      add(`${id}:a`, o.from, 1, o.from, middle, id);
      add(`${id}:b`, o.to, -1, middle, o.to, id);
    } else if (o.hinge === 'to') {
      add(id, o.to, -1, o.from, o.to);
    } else {
      add(id, o.from, 1, o.from, o.to);
    }
  }

  build(index) {
    const { frame, params, b } = this;
    for (const [from, to] of solidStretches(frame)) {
      this.block(from, to, 0, params.ceiling);
      b.colliders.push(frame.rect(from, to, frame.c[0], frame.c[1]));
    }
    this.end(frame.a0, -1);
    this.end(frame.a1, 1);
    frame.openings.forEach((o, i) => {
      if (o.type === 'window') return this.window(o);
      const { head } = openingHeights(o, params);
      const isDoor = o.type !== 'arch';
      this.block(o.from, o.to, head, params.ceiling);
      this.reveal(o, 0, head, isDoor ? this.mats.trim : null);
      if (!isDoor) return;
      this.casing(o, head);
      this.door(o, `${index}:${i}`, head);
    });
  }
}

// batches: { solid, trim, cornice }. Doors and colliders go straight into `b`.
export function buildWalls(floor, params, height, b, batches) {
  floor.walls.forEach((wall, i) => new WallBuilder(floor, wall, params, height, b, batches).build(i));
}
