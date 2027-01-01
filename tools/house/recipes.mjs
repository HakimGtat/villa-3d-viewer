// What goes into each kind of room. To furnish differently, change this file only.
//
// A group's pieces stand in front of a wall: `u` runs along it, `v` away from it, both to the
// middle of the piece, and `rot` 0 has its back to the wall. Without a type, a piece is floor
// that must stay free (`near` marks the pieces that may reach into it). `free` groups stand
// in the middle of the floor. `even`: the group looks the same mirrored.
// `together`: steps that must all succeed, by choosing smaller pieces for the first ones.
// likes: what makes a place good; see `score` in arrange.mjs.
import { CATALOG } from './rules.mjs';

const BACK = 0.02; // between a piece and the wall
const back = (type, extra = {}) => ({ type, u: 0, v: (extra.d ?? CATALOG[type].d) / 2 + BACK, ...extra });
const clear = (w, d, u, v) => ({ w, d, u, v });
// Pieces side by side along a wall, as [type, width], with floor to stand on in front.
function row(list, front = 0.8) {
  const total = list.reduce((s, [, w]) => s + w, 0);
  let u = -total / 2;
  const pieces = list.map(([type, w]) => {
    u += w;
    const own = CATALOG[type].w === w ? {} : { w };
    return back(type, { u: u - w / 2, ...own });
  });
  return [...pieces, clear(total - 0.05, front, 0, 0.72 + front / 2)];
}

// Seats around a television, as deep as the room allows.
function sitting({ sofa, far, chairs, lamp }) {
  const table = far - 0.45 - 0.3 - 0.35;
  return {
    likes: { middle: 1, awayFromDoors: 0.6, noWindow: 3, longWall: 0.2 },
    pieces: [
      back('tvUnit', { w: 1.8 }),
      { type: 'sofa', w: sofa, u: 0, v: far, rot: 180, color: '#5f5d5b' },
      { type: 'coffeeTable', w: 1.1, u: 0, v: table },
      { type: 'rugClassic', w: sofa + 0.5, d: 2.1, u: 0, v: far - 0.95 },
      ...(chairs > 0 ? [{ type: 'loungeChair', u: -(sofa / 2 + 0.3), v: table - 0.15, rot: 90 }] : []),
      ...(chairs > 1 ? [{ type: 'loungeChair', u: sofa / 2 + 0.3, v: table - 0.15, rot: 270 }] : []),
      ...(lamp ? [{ type: 'floorLamp', u: sofa / 2 + 0.3, v: far + 0.1 }] : []),
      { type: 'books', u: -0.3, v: table }, { type: 'succulent', u: 0.3, v: table },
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
      ...spots.flatMap(v => [{ type: 'chair', u: -0.62, v, rot: 90 }, { type: 'chair', u: 0.62, v, rot: 270 }]),
      { type: 'linearLight', u: 0, v: 0 }, { type: 'branchVase', u: 0, v: 0 },
      ...(rug ? [{ type: 'rug', w: 2.2, d: long + 0.7, u: 0, v: 0, color: '#cfc8ba' }] : []),
    ],
  };
}
const cmOf = v => Math.round(v * 100) / 100;

function sleeping({ bed, stands, side = 0.62 }) {
  const reach = bed / 2 + 0.28;
  return {
    even: stands !== 1, likes: { centred: 0.5, noWindow: 1.5, awayFromDoors: 0.8 },
    pieces: [
      back(bed < 1.2 ? 'singleBed' : 'bed', { w: bed, color: '#b9b5ae' }),
      ...(stands > 0 ? [back('nightstand', { u: -reach }), { type: 'tableLamp', u: -reach, v: 0.23 }] : []),
      ...(stands > 1 ? [back('nightstand', { u: reach }), { type: 'tableLamp', u: reach, v: 0.23 }] : []),
      { type: 'rugBerber', w: cmOf(Math.min(2.6, bed + 0.8)), d: 1.5, u: 0, v: 1.6 },
      // Room to get in on one side.
      { ...clear(side, 1.4, -(bed / 2 + side / 2), 1.3) },
    ],
  };
}

const plant = type => ({ even: true, likes: { corner: 2, awayFromDoors: 0.5, window: 0.3 }, pieces: [{ type, u: 0, v: CATALOG[type].d / 2 + 0.05 }] });
const one = (type, likes, extra, front = 0.6) => ({ even: true, likes, pieces: [back(type, extra), clear((extra?.w ?? CATALOG[type].w) - 0.05, front, 0, (extra?.d ?? CATALOG[type].d) + BACK + front / 2)] });
// Something as wide as a niche or a stretch of wall allows.
const widest = (type, widths, likes, extra, front) => widths.map(w => one(type, likes, { w, ...extra }, front));
const niche = { awayFromDoors: 0, corner: 2, centred: 1 };

export const RECIPES = {
  living: [
    { groups: [
      sitting({ sofa: 2.4, far: 3.2, chairs: 2, lamp: true }), sitting({ sofa: 2.2, far: 3.0, chairs: 1, lamp: true }),
      sitting({ sofa: 2.2, far: 2.9, chairs: 0, lamp: true }), sitting({ sofa: 1.9, far: 2.7, chairs: 0 }), sitting({ sofa: 1.6, far: 2.5, chairs: 0 }),
    ] },
    { curtains: true },
    { groups: widest('bookshelf', [1.2, 0.95, 0.8], { corner: 1, noWindow: 2, awayFromDoors: 0.2 }, {}, 0.6) },
    { groups: [plant('oliveTree'), plant('plant')] },
    { art: { types: ['artLake', 'wallArt'], over: ['sofa', 'sideboard'] } },
  ],
  dining: [
    // With 60 cm to walk at both ends of the table.
    { groups: ({ main: [x0, x1, y0, y1] }) => [8, 6, 4].filter(seats => TABLES[seats] + 1.2 < Math.max(x1 - x0, y1 - y0)).map(seats => table({ seats, rug: true })).concat(table({ seats: 4 })) },
    { curtains: true },
    { groups: widest('sideboard', [1.8, 1.5, 1.2], { centred: 1 }, {}, 0.5) },
    { groups: [plant('plant'), plant('snakePlant')] },
    { art: { types: ['wallArtWide'], over: ['sideboard'] } },
  ],
  kitchen: [
    // The worktop with the sink goes under a window; the tall things stand across from it.
    { groups: [3.6, 3.0, 2.6, 2.2, 1.8].map(w => ({ even: true, likes: { window: 4, longWall: 0.5 }, pieces: row([['counter', w]]) })) },
    { groups: [
      [['fridge', 0.85], ['kitchenUnits', 1.2], ['oven', 0.6], ['kitchenUnits', 0.6]], [['fridge', 0.85], ['kitchenUnits', 0.9], ['oven', 0.6]],
      [['fridge', 0.85], ['kitchenUnits', 0.6]], [['fridge', 0.85]],
    ].map(list => ({ likes: { noWindow: 2, corner: 0.5, longWall: 0.5 }, pieces: row(list) })) },
    { groups: widest('sideboard', [1.8, 1.5, 1.2], niche, { d: 0.42 }, 0.5) },
    { groups: [{ free: true, even: true, likes: { middle: 1 }, pieces: [{ type: 'roundTable', u: 0, v: 0 }, { type: 'chair', u: -0.85, v: 0, rot: 90 }, { type: 'chair', u: 0.85, v: 0, rot: 270 }, { type: 'pendant', u: 0, v: 0 }] }] },
    { groups: [plant('snakePlant')] },
  ],
  bedroom: [
    { groups: [sleeping({ bed: 1.8, stands: 2 }), sleeping({ bed: 1.6, stands: 2 }), sleeping({ bed: 1.6, stands: 1 }), sleeping({ bed: 1.4, stands: 1 }), sleeping({ bed: 0.95, stands: 1 }), sleeping({ bed: 0.95, stands: 0 })] },
    { groups: [...widest('wardrobe', [2.4, 2.0, 1.6, 1.3, 1.1], niche, { d: 0.42 }, 0.6), ...widest('wardrobe', [0.8], niche, { d: 0.42 }, 0.5)] },
    { curtains: true },
    { groups: widest('dresser', [1.2, 0.9], { centred: 0.5, noWindow: 0.5 }, {}, 0.6) },
    { groups: [plant('plant'), plant('snakePlant')] },
    { art: { types: ['wallArtWide', 'wallArt'], over: ['bed', 'singleBed', 'dresser'] } },
  ],
  // A bath is given up for a shower where the washbasin would not fit beside it.
  bath: [{ together: [
    { groups: [1.7, 1.5, 1.4].map(w => one('tub', { corner: 1 }, { w })).concat([1.2, 1.0, 0.9, 0.8].map(w => one('shower', { corner: 2, noWindow: 1 }, { w }))) },
    { groups: [one('toilet', { noWindow: 0.3 }, {}, 0.5)] },
    { groups: [
      { even: true, likes: { noWindow: 2 }, pieces: [back('sink'), { type: 'roundMirror', w: 0.55, u: 0, v: 0.025 }, clear(0.5, 0.6, 0, 0.78)] },
      one('sink', {}, { w: 0.45 }, 0.5),
    ] },
  ] }],
  utility: [
    { groups: [[['kitchenUnits', 1.8], ['washingMachine', 0.6]], [['kitchenUnits', 1.2], ['washingMachine', 0.6]], [['washingMachine', 0.6]]].map(list => ({ likes: { window: 3 }, pieces: row(list) })) },
    { groups: [one('desk', { centred: 0.3, noWindow: 0.5 }, { w: 1.4 })] },
    { groups: widest('bookshelf', [1.2, 0.95, 0.8], niche, {}, 0.6) },
    { groups: [plant('oliveTree'), plant('snakePlant')] },
    { art: { types: ['wallArtPair'], over: ['desk'] } },
  ],
  store: [{ groups: widest('bookshelf', [1.6, 1.2, 0.95, 0.6], { longWall: 1, noWindow: 1 }, {}, 0.5) }],
  hall: [
    { groups: widest('console', [1.2, 0.9], { centred: 1 }, {}, 0.7) },
    { art: { types: ['wallArt', 'wallArtWide'], over: ['console'] } },
  ],
};
