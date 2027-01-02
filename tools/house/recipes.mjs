// What goes into each kind of room. To furnish differently, change this file only.
//
// Less is more: a room holds what it is for, and the floor between stays open. SPACE has
// the distances designers work with; `fill` is the most of a room's floor that furniture may
// cover. arrange.mjs also keeps a walkway between all the doors of a room.
//
// A group's pieces stand in front of a wall: `u` runs along it, `v` away from it, both to the
// middle of the piece, and `rot` 0 has its back to the wall. Without a type, a piece is floor
// that must stay free (`own`: but for the pieces of its own group). `free` groups stand
// in the middle of the floor. `even`: the group looks the same mirrored.
// `closet`: only in a niche beside the main part of the room.
// `from`: the size in m2 a room needs before a step is worth it.
// `together`: steps that must all succeed, by choosing smaller pieces for the first ones.
// likes: what makes a place good; see `score` in arrange.mjs.
import { CATALOG } from './rules.mjs';

// In metres. Walkway, sofa to table, and beside a bed: Houzz, "How Much Space You Need", and
// Livingetc, "How Much Space Between Furniture for Walking". Kitchen aisle and the space behind
// a chair: NKBA Kitchen Planning Guidelines.
export const SPACE = { walkway: 0.9, toTable: 0.45, besideBed: 0.6, aisle: 1.07, behindChair: 0.81 };
export const FILL = { living: 0.3, dining: 0.35, kitchen: 0.35, bedroom: 0.42, bath: 0.5, utility: 0.2, store: 0.25, hall: 0.1 };

const BACK = 0.02; // between a piece and the wall
const cmOf = v => Math.round(v * 100) / 100;
const back = (type, extra = {}) => ({ type, u: 0, v: (extra.d ?? CATALOG[type].d) / 2 + BACK, ...extra });
const clear = (w, d, u, v, extra) => ({ w, d, u, v, ...extra });
// Pieces side by side along a wall, as [type, width], with floor to stand on in front.
function row(list, front = SPACE.aisle) {
  const total = list.reduce((s, [, w]) => s + w, 0);
  let u = -total / 2;
  const pieces = list.map(([type, w]) => {
    u += w;
    const own = CATALOG[type].w === w ? {} : { w };
    return back(type, { u: u - w / 2, ...own });
  });
  return [...pieces, clear(total - 0.05, front, 0, 0.72 + front / 2)];
}

// A sofa across from a television, with the table within reach.
function sitting({ sofa, far, chair, lamp }) {
  const table = far - CATALOG.sofa.d / 2 - SPACE.toTable - CATALOG.coffeeTable.d / 2;
  return {
    likes: { middle: 1, awayFromDoors: 0.6, noWindow: 3, longWall: 0.2 },
    pieces: [
      back('tvUnit', { w: 1.8 }),
      { type: 'sofa', w: sofa, u: 0, v: far, rot: 180, color: '#5f5d5b' },
      { type: 'coffeeTable', w: 1.1, u: 0, v: cmOf(table) },
      { type: 'rugClassic', w: cmOf(sofa + 0.3), d: 1.9, u: 0, v: cmOf(far - 0.85) },
      clear(1.8, SPACE.walkway, 0, 0.44 + SPACE.walkway / 2, { own: true }),
      ...(chair ? [{ type: 'loungeChair', u: -(sofa / 2 + 0.25), v: cmOf(table), rot: 90 }] : []),
      ...(lamp ? [{ type: 'floorLamp', u: sofa / 2 + 0.25, v: cmOf(far + 0.1) }] : []),
      { type: 'books', u: -0.3, v: cmOf(table) }, { type: 'succulent', u: 0.3, v: cmOf(table) },
    ],
  };
}

const TABLES = { 8: 2.4, 6: 1.9, 4: 1.3 }; // seats: length

function table({ seats, rug }) {
  const long = TABLES[seats];
  const spots = Array.from({ length: seats / 2 }, (_, i) => cmOf(long * ((i + 0.5) / (seats / 2) - 0.5)));
  return {
    free: true, even: true, likes: { middle: 2, awayFromDoors: 0 },
    pieces: [
      { type: 'diningTable', w: 0.9, d: long, u: 0, v: 0 },
      // Space to pull back a chair on both sides.
      clear(cmOf(0.9 + 2 * SPACE.behindChair), long, 0, 0, { own: true }),
      ...spots.flatMap(v => [{ type: 'chair', u: -0.62, v, rot: 90 }, { type: 'chair', u: 0.62, v, rot: 270 }]),
      { type: 'linearLight', u: 0, v: 0 }, { type: 'branchVase', u: 0, v: 0 },
      ...(rug ? [{ type: 'rug', w: 2.2, d: long + 0.7, u: 0, v: 0, color: '#cfc8ba' }] : []),
    ],
  };
}

// A double bed is free on both sides; a single bed on one.
function sleeping({ bed, stands }) {
  const double = bed >= 1.4;
  const reach = bed / 2 + 0.28;
  const side = double ? SPACE.besideBed : 0.8;
  const way = (s, from) => clear(side, 2.1 - from, s * (bed / 2 + side / 2 + 0.01), (2.1 + from) / 2, { own: true });
  return {
    even: double, likes: { centred: 0.5, noWindow: 1.5, awayFromDoors: 0.8, ...(double ? {} : { corner: 1, centred: 0 }) },
    pieces: [
      back(double ? 'bed' : 'singleBed', { w: bed, color: '#b9b5ae' }),
      ...(stands > 0 ? [back('nightstand', { u: -reach }), { type: 'tableLamp', u: -reach, v: 0.23 }] : []),
      ...(stands > 1 ? [back('nightstand', { u: reach }), { type: 'tableLamp', u: reach, v: 0.23 }] : []),
      ...(double ? [{ type: 'rugBerber', w: cmOf(bed + 0.8), d: 1.4, u: 0, v: 1.6 }] : []),
      way(-1, 0.5), ...(double ? [way(1, 0.5)] : []),
      clear(bed, 0.6, 0, 2.38), // past the foot
    ],
  };
}

const plant = type => ({ even: true, likes: { corner: 2, awayFromDoors: 0.5, window: 0.3 }, pieces: [{ type, u: 0, v: CATALOG[type].d / 2 + 0.05 }] });
const one = (type, likes, extra, front = 0.75) => ({ even: true, likes, pieces: [back(type, extra), clear((extra?.w ?? CATALOG[type].w) - 0.05, front, 0, (extra?.d ?? CATALOG[type].d) + BACK + front / 2)] });
// Something as wide as a niche or a stretch of wall allows.
const widest = (type, widths, likes, extra, front) => widths.map(w => one(type, likes, { w, ...extra }, front));
const niche = { awayFromDoors: 0, corner: 2, centred: 1 };

export const RECIPES = {
  living: [
    { groups: ({ size }) => [
      ...(size > 24 ? [sitting({ sofa: 2.4, far: 3.3, chair: true, lamp: true })] : []),
      sitting({ sofa: 2.2, far: 3.0, lamp: true }), sitting({ sofa: 2.2, far: 2.8 }), sitting({ sofa: 1.9, far: 2.8 }), sitting({ sofa: 1.6, far: 2.7 }),
    ] },
    { curtains: true },
    { groups: [plant('oliveTree')] },
    { from: 26, groups: widest('bookshelf', [1.2, 0.95], { corner: 1, noWindow: 2, awayFromDoors: 0.2 }) },
    { art: { types: ['artLake'], over: ['sofa'] } },
  ],
  dining: [
    // With 60 cm to walk at both ends of the table.
    { groups: ({ main: [x0, x1, y0, y1] }) => [8, 6, 4].filter(seats => TABLES[seats] + 1.2 < Math.max(x1 - x0, y1 - y0)).map(seats => table({ seats, rug: true })).concat(table({ seats: 4 })) },
    { curtains: true },
    { from: 14, groups: widest('sideboard', [1.8, 1.5, 1.2], { centred: 1 }) },
    { from: 14, groups: [plant('plant')] },
    { art: { types: ['wallArtWide'], over: ['sideboard'] } },
  ],
  kitchen: [
    // The worktop with the sink goes under a window; the tall things stand across from it.
    { groups: [3.0, 2.6, 2.2, 1.8].map(w => ({ even: true, likes: { window: 4, longWall: 0.5 }, pieces: row([['counter', w]]) })) },
    { groups: [
      [['fridge', 0.85], ['kitchenUnits', 0.9], ['oven', 0.6]], [['fridge', 0.85], ['kitchenUnits', 0.6]], [['fridge', 0.85]],
    ].map(list => ({ likes: { noWindow: 2, corner: 0.5, longWall: 0.5 }, pieces: row(list) })) },
    { from: 18, groups: [{ free: true, even: true, likes: { middle: 1 }, pieces: [{ type: 'roundTable', u: 0, v: 0 }, clear(2.4, 1.2, 0, 0, { own: true }), { type: 'chair', u: -0.85, v: 0, rot: 90 }, { type: 'chair', u: 0.85, v: 0, rot: 270 }, { type: 'pendant', u: 0, v: 0 }] }] },
  ],
  bedroom: [
    { groups: [sleeping({ bed: 1.8, stands: 2 }), sleeping({ bed: 1.6, stands: 2 }), sleeping({ bed: 1.4, stands: 2 }), sleeping({ bed: 1.4, stands: 1 }), sleeping({ bed: 0.95, stands: 1 }), sleeping({ bed: 0.95, stands: 0 })] },
    // In the room's own closet if it has one, which takes nothing from the floor.
    { groups: [...widest('wardrobe', [2.0, 1.6, 1.3, 1.1, 0.8], niche, { d: 0.42 }).map(g => ({ ...g, closet: true })), ...widest('wardrobe', [1.6, 1.3, 1.1, 0.8], niche, { d: 0.42 })] },
    { curtains: true },
    { from: 14, groups: widest('dresser', [1.2, 0.9], { centred: 0.5, noWindow: 0.5 }) },
    { from: 12, groups: [plant('plant')] },
    { art: { types: ['wallArtWide'], over: ['bed', 'singleBed'], small: 'wallArt' } },
  ],
  // A bath is given up for a shower where the washbasin would not fit beside it.
  bath: [{ together: [
    { groups: [1.7, 1.5, 1.4].map(w => one('tub', { corner: 1 }, { w }, 0.55)).concat([1.2, 1.0, 0.9, 0.8].map(w => one('shower', { corner: 2, noWindow: 1 }, { w }, 0.55))) },
    { groups: [one('toilet', { noWindow: 0.3 }, {}, 0.5)] },
    { groups: [
      { even: true, likes: { noWindow: 2 }, pieces: [back('sink'), { type: 'roundMirror', w: 0.55, u: 0, v: 0.025 }, clear(0.5, 0.6, 0, 0.78)] },
      one('sink', {}, { w: 0.45 }, 0.5),
    ] },
  ] }],
  utility: [
    { groups: [[['kitchenUnits', 1.8], ['washingMachine', 0.6]], [['kitchenUnits', 1.2], ['washingMachine', 0.6]], [['washingMachine', 0.6]]].map(list => ({ likes: { window: 3 }, pieces: row(list, 0.9) })) },
    { groups: [plant('snakePlant')] },
  ],
  store: [{ groups: widest('bookshelf', [1.2, 0.95, 0.6], { longWall: 1, noWindow: 1 }) }],
  hall: [
    { groups: widest('console', [1.2, 0.9], { centred: 1 }, {}, SPACE.walkway) },
    { art: { types: ['wallArt'], over: ['console'] } },
  ],
};
