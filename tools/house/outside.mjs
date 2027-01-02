// Draws up the outside of a house from its walls, rooms and porches: roofs, porch slabs,
// steps, a path to the street, planting, trees and the places to take pictures from.
// The street always runs along plan y < 0. See `outside` in docs/architecture.md.
import { OUTER, areaOf, cm, inside, largest, union } from './plan.mjs';

const PARAPET = 0.5; // how high the walls reach above the ceiling
const TREAD = 0.32;
const RISE = 0.15;
const BED = 0.75;
const EAVE = 0.3; // how far a porch slab reaches past the porch
const PITCHED = { pitch: 30, eave: 0.45 }; // degrees, and how far the roof reaches past the walls

const round = r => r.map(cm);
const touches = (a, b, by = 0) => a[0] < b[1] + by && b[0] < a[1] + by && a[2] < b[3] + by && b[2] < a[3] + by;

// The four sides of a rectangle as [name, strip of the given depth outside it].
const around = ([x0, x1, y0, y1], deep) => ({
  south: [x0, x1, y0 - deep, y0], north: [x0, x1, y1, y1 + deep], west: [x0 - deep, x0, y0, y1], east: [x1, x1 + deep, y0, y1],
});
const walled = (strip, walls) => walls.some(w => areaOf([Math.max(w.r[0], strip[0]), Math.min(w.r[1], strip[1]), Math.max(w.r[2], strip[2]), Math.min(w.r[3], strip[3])].map((v, i, r) => (i % 2 ? Math.max(v, r[i - 1]) : v))) > 0.3 * areaOf(strip));

export function drawOutside(plan, { walls, rooms, porches, house }) {
  const { ground, site, defaults: { ceiling } } = plan;
  const open = porches.map(p => Object.entries(around(p.r, 0.1)).filter(([, strip]) => !walled(strip, walls)).map(([side]) => side));

  const grow = (r, by) => [r[0] - by, r[1] + by, r[2] - by, r[3] + by];
  const skin = walls.map(w => w.r);
  const low = [...rooms.filter(r => !r.tall || pitchedRoof(plan)).flatMap(r => r.rects.map(q => grow(q, OUTER))), ...skin];
  // A pitched roof covers the porches too, and starts at one height everywhere.
  const { kind = 'flat', pitch = PITCHED.pitch, eave = PITCHED.eave } = plan.roof ?? {};
  const pitched = kind !== 'flat';
  const roof = pitched ? { roof: { pitch, eave, ...roofs(kind, [...low, ...rooms.flatMap(r => r.rects.map(q => grow(q, OUTER))), ...porches.map(p => p.r)].map(round)) } } : {};
  const blocks = [{ name: 'house', top: cm(ceiling + (pitched ? 0.05 : PARAPET)), rects: union(low.map(round)) }];
  for (const room of rooms.filter(r => r.tall && !pitched)) {
    // The tall part is one plain box: niches and bays stay under the lower roof.
    const main = [...room.rects].sort((a, b) => areaOf(b) - areaOf(a))[0];
    blocks.push({ name: room.name ?? room.label, top: cm(ceiling + PARAPET + room.tall), rects: [round(grow(main, OUTER))] });
  }

  const canopies = porches.map(({ r }, i) => {
    const sides = open[i];
    const reach = pitched ? [0, 0, 0, 0] : [sides.includes('west') ? -EAVE : 0, sides.includes('east') ? EAVE : 0, sides.includes('south') ? -EAVE : 0, sides.includes('north') ? EAVE : 0];
    const posts = [];
    // A large slab that hangs free at a corner stands on a post there.
    for (const [a, x] of [['west', r[0] + 0.15], ['east', r[1] - 0.15]]) for (const [b, y] of [['south', r[2] + 0.15], ['north', r[3] - 0.15]]) if (areaOf(r) > 3 && sides.includes(a) && sides.includes(b)) posts.push([cm(x), cm(y)]);
    const along = r[1] - r[0] > r[3] - r[2];
    const spots = [0.3, 0.7].map(t => (along ? [cm(r[0] + t * (r[1] - r[0])), cm((r[2] + r[3]) / 2)] : [cm((r[0] + r[1]) / 2), cm(r[2] + t * (r[3] - r[2]))]));
    return { rects: [round(r.map((v, k) => v + reach[k]))], low: cm(ceiling - 0.2), high: cm(ceiling + (pitched ? 0.02 : 0.05)), spots, posts };
  });

  // One step all round a porch, which also closes the corner between two open sides.
  const steps = porches.flatMap(({ r }, i) => open[i].map(side => {
    const strip = around(r, TREAD)[side];
    if (side === 'south' || side === 'north') {
      if (open[i].includes('west')) strip[0] -= TREAD;
      if (open[i].includes('east')) strip[1] += TREAD;
    }
    return { r: round(strip), top: cm(ground + RISE) };
  }));

  const doors = walls.flatMap(w => (w.open ?? []).filter(o => o.front).map(o => ({ w, o })));
  const front = porches.find(p => doors.some(({ w }) => touches(w.r, p.r, 0.05))) ?? null;
  const paving = [];
  const bare = [];
  let crossing = cm(site.width / 2);
  if (front) {
    const mid = (front.r[0] + front.r[1]) / 2;
    crossing = cm(mid);
    const path = round([mid - 0.8, mid + 0.8, 0, front.r[2] - TREAD]);
    paving.push(path);
    bare.push(path);
  }

  // Beds along the outer walls, between the porches, doors and paths.
  const beds = [];
  const busy = [...porches.map(p => grow(p.r, TREAD + 0.05)), ...paving];
  for (const { r } of walls) {
    if (Math.min(r[1] - r[0], r[3] - r[2]) < OUTER - 0.01) continue;
    const alongX = r[1] - r[0] > r[3] - r[2];
    const sides = around(r, BED);
    for (const strip of alongX ? [sides.south, sides.north] : [sides.west, sides.east]) {
      if (rooms.some(q => q.rects.some(s => touches(s, strip)))) continue; // the inside of the wall
      const [from, to] = alongX ? [0, 1] : [2, 3];
      const [c0, c1] = alongX ? [strip[2] + 0.04, strip[3] - 0.04] : [strip[0] + 0.04, strip[1] - 0.04];
      let at = strip[from];
      const add = end => {
        const bed = alongX ? [at, end, c0, c1] : [c0, c1, at, end];
        if (end - at > 1.5) beds.push(round(bed));
      };
      for (const b of [...busy, ...beds].filter(q => touches(q, strip)).sort((p, q) => p[from] - q[from])) {
        add(b[from]);
        at = Math.max(at, b[to]);
      }
      add(strip[to]);
    }
  }

  const [hx0, hx1, hy0, hy1] = house;
  const { width, depth } = site;
  return {
    ground, ...(plan.scene ? { scene: plan.scene } : {}), ...(plan.look ? { look: plan.look } : {}), ...roof, blocks, canopies, ...frames(walls, rooms, plan.look),
    floors: porches.map(p => [...round(p.r), -0.02]), steps, paving, bare, beds, lamps: wallLamps(walls, rooms),
    trees: [[-5.5, -12.6, 6.4], [width + 2.5, -12.8, 6.6], [-9, depth + 7, 7.2], [width + 9, depth - 3, 7], [width - 2, depth + 7.5, 6.6], [4, depth + 7, 6]],
    crossing,
    pictures: pictures(house, front?.r ?? [hx0, hx1, hy0, hy1], plan.scene),
  };
}

const pitchedRoof = plan => (plan.roof?.kind ?? 'flat') !== 'flat';

// The simple roofs that make up the whole one. Hip roofs need every largest rectangle that
// fits in the outline, for the corners to come out right. Gables take the biggest first, until
// all is covered; an outline that needs more than two gets a hip roof, because many gables that
// cut into each other look like a mistake.
function roofs(kind, rects) {
  const all = largest(rects).sort((a, b) => areaOf(b) - areaOf(a));
  const hip = { kind: 'hip', rects: all };
  if (kind === 'hip') return hip;
  const chosen = [];
  for (const r of all) {
    if (!covered(r, chosen)) chosen.push(r);
  }
  return chosen.length > 2 ? hip : { kind: 'gable', rects: chosen };
}

function covered([x0, x1, y0, y1], others) {
  for (let x = x0 + 0.1; x < x1; x += 0.2) for (let y = y0 + 0.1; y < y1; y += 0.2) if (!others.some(r => inside(r, x, y))) return false;
  return true;
}

// A beige panel with a dark edge behind a row of windows, a thin dark frame round single ones.
function frames(walls, rooms, look) {
  const plain = look ? { plain: true } : {}; // the panels belong to the plaster houses
  const panels = [];
  const surrounds = [];
  for (const { r, open = [] } of walls) {
    if (Math.min(r[1] - r[0], r[3] - r[2]) < OUTER - 0.01) continue;
    const alongX = r[1] - r[0] > r[3] - r[2];
    const windows = open.filter(o => o.type === 'window').sort((a, b) => a.from - b.from);
    const rows = [];
    for (const w of windows) {
      if (rows.length && w.from - rows.at(-1).to < 0.3) { rows.at(-1).to = w.to; rows.at(-1).count++; } else rows.push({ from: w.from, to: w.to, count: 1, sill: w.sill });
    }
    for (const row of rows) {
      const mid = (row.from + row.to) / 2;
      const faces = alongX ? [[r[2], -1], [r[3], 1]] : [[r[0], -1], [r[1], 1]];
      for (const [at, face] of faces) {
        const [x, y] = alongX ? [mid, at + face * 0.1] : [at + face * 0.1, mid];
        if (rooms.some(q => q.rects.some(s => inside(s, x, y)))) continue; // the inside face
        if (row.count > 1) panels.push({ [alongX ? 'y' : 'x']: at, face, from: cm(row.from - 0.12), to: cm(row.to + 0.12), low: row.sill ? 0.2 : 0.7, high: 2.42, ...plain });
        else if (alongX) surrounds.push([cm(row.from - 0.1), cm(row.to + 0.1), at, face]);
        else panels.push({ x: at, face, from: cm(row.from - 0.12), to: cm(row.to + 0.12), low: 0.7, high: 2.42, ...plain });
      }
    }
  }
  return { panels, surrounds };
}

// A lamp in the middle of each bare stretch of outer wall, two at most on one wall. They light the
// walls in the evening.
function wallLamps(walls, rooms) {
  const lamps = [];
  for (const { r, open = [] } of walls) {
    if (Math.min(r[1] - r[0], r[3] - r[2]) < OUTER - 0.01) continue;
    const alongX = r[1] - r[0] > r[3] - r[2];
    const [from, to, low, high] = alongX ? r : [r[2], r[3], r[0], r[1]];
    for (const [at, face] of [[low, -1], [high, 1]]) {
      const spot = (along, off) => (alongX ? [cm(along), cm(at + face * off)] : [cm(at + face * off), cm(along)]);
      const gaps = [];
      let start = from;
      for (const { from: a, to: b } of [...open].sort((p, q) => p.from - q.from).concat({ from: to, to })) {
        if (a - start > 0.7) gaps.push({ size: a - start, mid: (a + start) / 2 });
        start = b;
      }
      const outside = ({ mid }) => {
        return [-0.12, 0.12].every(by => {
          const [x, y] = spot(mid + by, 0.1);
          return !rooms.some(q => q.rects.some(s => inside(s, x, y))) && !walls.some(w => inside(w.r, x, y));
        });
      };
      for (const { mid } of gaps.filter(outside).sort((p, q) => q.size - p.size).slice(0, 2)) lamps.push([...spot(mid, 0), ...(alongX ? [0, face] : [face, 0])]);
    }
  }
  return lamps;
}

// Two chairs and a small tree on the front porch, along a closed side and away from the door.
export function porchSeats({ walls, porches }) {
  const door = walls.flatMap(w => (w.open ?? []).filter(o => o.front).map(o => ({ r: w.r, o })))[0];
  const porch = door && porches.find(p => touches(door.r, p.r, 0.05));
  if (!porch) return [];
  const { r } = porch;
  const side = Object.entries(around(r, 0.1)).filter(([, strip]) => walled(strip, walls)).map(([name]) => name)
    .find(name => !doorOn(name, r, door));
  const alongX = side === 'north' || side === 'south';
  const [from, to] = alongX ? [r[0], r[1]] : [r[2], r[3]];
  const deep = alongX ? r[3] - r[2] : r[1] - r[0];
  if (!side || deep < 1.7 || to - from < 2.8) return [];
  const doorAt = alongX ? (door.r[0] + door.r[1]) / 2 : (door.r[2] + door.r[3]) / 2;
  const [start, way] = doorAt > (from + to) / 2 ? [from, 1] : [to, -1];
  const put = (type, along, off) => {
    const a = cm(start + way * along);
    const [x, y] = { north: [a, r[3] - off], south: [a, r[2] + off], west: [r[0] + off, a], east: [r[1] - off, a] }[side];
    return { type, x: cm(x), y: cm(y), rot: { north: 0, south: 180, west: 90, east: 270 }[side] };
  };
  return [put('loungeChair', 0.62, 0.6), put('loungeChair', 1.55, 0.6), put('oliveTree', to - from - 0.42, 0.42)];
}

// Whether the front door is in the wall on this side of the porch.
const doorOn = (side, r, door) => {
  const alongX = door.r[1] - door.r[0] > door.r[3] - door.r[2];
  const mid = alongX ? [(door.o.from + door.o.to) / 2, (door.r[2] + door.r[3]) / 2] : [(door.r[0] + door.r[1]) / 2, (door.o.from + door.o.to) / 2];
  return inside(around(r, 0.3)[side], ...mid);
};

// Where tools/render/outside.py stands: across the street, at both front corners, at the
// front door and behind the house. Cameras are at eye height and far enough to fit it all.
function pictures([x0, x1, y0, y1], [px0, px1, py0], scene) {
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const wide = Math.max(x1 - x0, y1 - y0);
  const far = wide * 1.05;
  const way = (px0 + px1) / 2 < cx ? -1 : 1; // the side of the front door
  const view = (x, y, tx, ty, { leafy = [], ...extra } = {}) => {
    const shot = { at: [cm(x), cm(y), 1.3], to: [cm(tx), cm(ty)], lens: 31, shift: 0.07, sun: [235, 40], ...extra };
    // Trees whose crowns hang into the picture: [metres ahead, side]. They stand just outside it.
    const turn = Math.atan2(ty - y, tx - x);
    const trees = leafy.map(([ahead, hand]) => {
      const aside = hand * (ahead * 18 / shot.lens + 3); // half the picture’s width there, and most of the crown
      return [cm(x + Math.cos(turn) * ahead - Math.sin(turn) * aside), cm(y + Math.sin(turn) * ahead + Math.cos(turn) * aside), 7.2, hand > 0 ? 20 : 0]; // turned so that no bare branch shows
    });
    return { ...shot, ...(trees.length ? { trees } : {}) };
  };
  if (scene === 'country') {
    // From the meadow across the lane, from low by the porch, and from far down the garden, with
    // one large tree beside the house instead of branches that hang into the picture.
    const tree = [[x0 - 4.5, y1 + 1.5, 9, 0]].map(round);
    return {
      front: view(cx - way * wide * 0.4, -10.3, cx - way * wide * 0.02, y0, { lens: 31, shift: 0.06, sun: [way > 0 ? 226 : 314, 12], trees: tree }),
      corner: view((way > 0 ? x1 : x0) + way * far * 0.42, y0 - far * 0.55, cx + way * wide * 0.06, cy - wide * 0.1, { lens: 28, shift: 0.07, sun: [way > 0 ? 318 : 222, 44], trees: tree }),
      porch: view((px0 + px1) / 2 + way * 0.4, py0 - 4.3, (px0 + px1) / 2 - way * 0.5, py0 + 1.6, { lens: 29, shift: 0.03 }),
      garden: view(cx - way * far * 0.5, y1 + far * 1.0, cx - way * wide * 0.05, cy, { lens: 32, sun: [way > 0 ? 38 : 142, 13], trees: tree }),
    };
  }
  return {
    // Straight on from across the street, between two trees, with the house in the wet road.
    front: view(cx, Math.min(y0 - wide * 1.7, -13.5), cx, y0, { lens: 36, shift: 0.05, leafy: [[7, 1], [6.5, -1]], bushes: [[x0 - 1.6, 1.2, 1.1], [x1 + 1.4, 0.9, 1.3], [x1 + 2.2, 1.6, 0.9]].map(round) }),
    corner: view(x0 + (way > 0 ? x1 - x0 : 0) + way * far * 0.4, y0 - far * 0.72, cx + way * wide * 0.08, cy - wide * 0.1, { lens: 32, shift: 0.06, leafy: [[9, way]] }),
    side: view(x0 + (way < 0 ? x1 - x0 : 0) - way * far * 0.45, y0 - far * 0.78, cx, cy - wide * 0.1),
    porch: view((px0 + px1) / 2 + way * 1.5, py0 - 5.2, (px0 + px1) / 2 - way * 0.8, py0 + 2, { lens: 27 }),
    garden: view(cx + way * far * 0.45, y1 + far * 0.95, cx, cy, { sun: [140, 38], leafy: [[10, -way]] }),
  };
}
