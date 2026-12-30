// What a visitor can place. Sizes are metres: w across, d front to back, h tall.
//   sizes: how far w may be stretched, [min, max]
//   tint:  the main fabric or surface can be recoloured (item.color)
//   wall:  belongs with its back to a wall, so dragging near one turns and snaps it
//   loose: may overlap other furniture and is walked over or under (rugs, wall art, lights)
//   rests: is put on top of the table, shelf or counter it is dropped on (lamps, vases)
//   top:   the height at which this piece carries such things
//   hangs: hangs from the ceiling
//   model: the file in models/ it is drawn from. Without one it is built in src/furniture/
//   tall:  the model's own height, if it hangs on the wall with its top at h
//   turn:  degrees to turn that model so its front faces the right way
// Type ids are saved inside share links: never rename or remove one.
export const CATEGORIES = [
  { id: 'seating', name: 'Seating' },
  { id: 'tables', name: 'Tables' },
  { id: 'bedroom', name: 'Bedroom' },
  { id: 'storage', name: 'Storage' },
  { id: 'lighting', name: 'Lighting' },
  { id: 'decor', name: 'Decor' },
  { id: 'rugs', name: 'Rugs' },
  { id: 'plants', name: 'Plants' },
  { id: 'kitchen', name: 'Kitchen' },
  { id: 'bathroom', name: 'Bathroom' },
  { id: 'outdoor', name: 'Outdoor' },
];

export const CATALOG = {
  sofa: { name: 'Sofa', category: 'seating', w: 2.2, d: 0.9, h: 0.82, sizes: [1.4, 3.4], tint: true, wall: true },
  cornerSofa: { name: 'Corner sofa', category: 'seating', w: 2.7, d: 1.75, h: 0.82, sizes: [2.2, 3.6], tint: true, wall: true },
  salonSeat: { name: 'Moroccan salon seat', category: 'seating', w: 2.4, d: 0.8, h: 0.8, sizes: [1.2, 4.5], tint: true, wall: true },
  classicSofa: { name: 'Classic sofa', category: 'seating', w: 1.75, d: 0.74, h: 0.89, wall: true, model: 'Sofa_01' },
  armchair: { name: 'Armchair', category: 'seating', w: 0.95, d: 0.85, h: 0.78, tint: true },
  classicArmchair: { name: 'Classic armchair', category: 'seating', w: 0.8, d: 0.72, h: 1.0, model: 'ArmChair_01' },
  loungeChair: { name: 'Wooden lounge chair', category: 'seating', w: 0.72, d: 0.86, h: 0.9, model: 'modern_arm_chair_01' },
  readingChair: { name: 'Leather reading chair', category: 'seating', w: 0.88, d: 1.0, h: 1.0, model: 'mid_century_lounge_chair' },
  chair: { name: 'Dining chair', category: 'seating', w: 0.46, d: 0.5, h: 0.86, tint: true },
  stool: { name: 'Wooden stool', category: 'seating', w: 0.38, d: 0.38, h: 0.45 },
  barStool: { name: 'Bar stool', category: 'seating', w: 0.44, d: 0.46, h: 0.92, tint: true },
  officeChair: { name: 'Office chair', category: 'seating', w: 0.6, d: 0.6, h: 0.98, tint: true },
  pouf: { name: 'Bouclé pouf', category: 'seating', w: 0.55, d: 0.55, h: 0.4, tint: true },
  leatherPouf: { name: 'Leather pouf', category: 'seating', w: 0.55, d: 0.55, h: 0.34 },

  coffeeTable: { name: 'Coffee table', category: 'tables', w: 1.2, d: 0.6, h: 0.39, sizes: [0.6, 1.6], top: 0.39, model: 'modern_coffee_table_01' },
  roundCoffeeTable: { name: 'Round coffee table', category: 'tables', w: 0.95, d: 0.95, h: 0.38, top: 0.38, model: 'coffee_table_round_01' },
  blackTable: { name: 'Round black table', category: 'tables', w: 0.95, d: 0.95, h: 0.36, top: 0.36 },
  lowTable: { name: 'Low black table', category: 'tables', w: 1.3, d: 0.7, h: 0.36, sizes: [0.8, 1.7], top: 0.36 },
  teaTable: { name: 'Brass tea table', category: 'tables', w: 0.7, d: 0.7, h: 0.61, top: 0.43 },
  sideTable: { name: 'Side table', category: 'tables', w: 0.5, d: 0.42, h: 0.52, top: 0.52, model: 'side_table_01' },
  diningTable: { name: 'Dining table', category: 'tables', w: 1.0, d: 2.2, h: 0.75, sizes: [0.7, 1.3], top: 0.75 },
  roundTable: { name: 'Round dining table', category: 'tables', w: 1.2, d: 1.2, h: 0.75, top: 0.75 },
  console: { name: 'Console table', category: 'tables', w: 1.2, d: 0.35, h: 0.8, sizes: [0.7, 1.8], wall: true, top: 0.8 },
  desk: { name: 'Desk', category: 'tables', w: 1.2, d: 0.6, h: 0.75, sizes: [0.9, 2], wall: true, top: 0.75 },

  bed: { name: 'Double bed', category: 'bedroom', w: 1.8, d: 2.05, h: 1.05, sizes: [0.9, 2], tint: true, wall: true },
  singleBed: { name: 'Single bed', category: 'bedroom', w: 0.95, d: 2.0, h: 0.95, sizes: [0.8, 1.3], tint: true, wall: true },
  crib: { name: 'Crib', category: 'bedroom', w: 1.25, d: 0.68, h: 0.9, tint: true, wall: true },
  nightstand: { name: 'Nightstand', category: 'bedroom', w: 0.48, d: 0.42, h: 0.5, wall: true, top: 0.5 },
  dresser: { name: 'Dresser', category: 'bedroom', w: 1.2, d: 0.48, h: 0.85, sizes: [0.8, 1.8], wall: true, top: 0.85 },
  wardrobe: { name: 'Wardrobe', category: 'bedroom', w: 2.0, d: 0.6, h: 2.2, sizes: [0.8, 3], wall: true },

  sideboard: { name: 'Sideboard', category: 'storage', w: 1.8, d: 0.45, h: 0.72, sizes: [1, 2.6], wall: true, top: 0.72 },
  bookshelf: { name: 'Bookshelf', category: 'storage', w: 0.95, d: 0.32, h: 2.0, sizes: [0.6, 1.8], wall: true, top: 2.0 },

  floorLamp: { name: 'Floor lamp', category: 'lighting', w: 0.42, d: 0.42, h: 1.6 },
  tableLamp: { name: 'Table lamp', category: 'lighting', w: 0.28, d: 0.28, h: 0.46, loose: true, rests: true },
  pendant: { name: 'Dome pendant', category: 'lighting', w: 0.46, d: 0.46, h: 2.4, loose: true, hangs: true },
  linearLight: { name: 'Slim dining light', category: 'lighting', w: 0.05, d: 1.6, h: 2.4, loose: true, hangs: true },
  lantern: { name: 'Moroccan lantern', category: 'lighting', w: 0.36, d: 0.36, h: 2.4, loose: true, hangs: true },
  wallLight: { name: 'Wall light', category: 'lighting', w: 0.2, d: 0.24, h: 1.85, loose: true, wall: true },

  tvUnit: { name: 'TV unit', category: 'decor', w: 2.2, d: 0.4, h: 1.42, sizes: [1.4, 3], wall: true, top: 0.45 },
  tv: { name: 'Wall TV', category: 'decor', w: 1.4, d: 0.07, h: 1.75, sizes: [0.9, 1.9], loose: true, wall: true },
  wallArt: { name: 'Abstract print', category: 'decor', w: 0.6, d: 0.03, h: 1.95, loose: true, wall: true },
  wallArtWide: { name: 'Desert print', category: 'decor', w: 1.05, d: 0.03, h: 1.95, loose: true, wall: true },
  artLake: { name: 'Large lake photograph', category: 'decor', w: 1.45, d: 0.03, h: 1.98, loose: true, wall: true },
  wallArtPair: { name: 'Pair of star tiles', category: 'decor', w: 1.1, d: 0.03, h: 1.8, loose: true, wall: true },
  painting: { name: 'Framed painting', category: 'decor', w: 1.0, d: 0.05, h: 1.9, tall: 0.68, loose: true, wall: true, model: 'fancy_picture_frame_01' },
  mirror: { name: 'Tall mirror', category: 'decor', w: 0.7, d: 0.05, h: 1.75, wall: true },
  roundMirror: { name: 'Round mirror', category: 'decor', w: 0.7, d: 0.04, h: 1.85, sizes: [0.4, 1], loose: true, wall: true },
  curtain: { name: 'Curtains', category: 'decor', w: 3.0, d: 0.14, h: 2.95, sizes: [1, 4], tint: true, loose: true, wall: true },
  vase: { name: 'White vase', category: 'decor', w: 0.19, d: 0.19, h: 0.36, loose: true, rests: true, model: 'ceramic_vase_01' },
  branchVase: { name: 'Vase with branches', category: 'decor', w: 0.42, d: 0.42, h: 0.68, loose: true, rests: true },
  books: { name: 'Stack of books', category: 'decor', w: 0.3, d: 0.23, h: 0.1, loose: true, rests: true },
  piano: { name: 'Upright piano', category: 'decor', w: 1.5, d: 0.62, h: 1.18, wall: true, top: 1.18 },

  rug: { name: 'Plain rug', category: 'rugs', w: 2, d: 3, h: 0.015, sizes: [1, 4], tint: true, loose: true },
  rugBerber: { name: 'Berber rug', category: 'rugs', w: 2, d: 3, h: 0.018, sizes: [1, 4], tint: true, loose: true },
  rugKilim: { name: 'Kilim rug', category: 'rugs', w: 1.6, d: 2.4, h: 0.012, sizes: [0.8, 3], loose: true },
  rugClassic: { name: 'Classic rug', category: 'rugs', w: 2, d: 3, h: 0.014, sizes: [1, 4], loose: true },
  rugRound: { name: 'Round jute rug', category: 'rugs', w: 2, d: 2, h: 0.014, sizes: [1, 3], tint: true, loose: true },

  plant: { name: 'Leafy plant', category: 'plants', w: 0.6, d: 0.6, h: 1.2 },
  palm: { name: 'Palm', category: 'plants', w: 0.8, d: 0.8, h: 1.9 },
  oliveTree: { name: 'Olive tree', category: 'plants', w: 0.6, d: 0.6, h: 1.8 },
  snakePlant: { name: 'Snake plant', category: 'plants', w: 0.28, d: 0.28, h: 0.85 },
  succulent: { name: 'Succulent', category: 'plants', w: 0.17, d: 0.18, h: 0.26, loose: true, rests: true, model: 'potted_plant_04' },

  counter: { name: 'Kitchen counter', category: 'kitchen', w: 3.0, d: 0.6, h: 1.22, sizes: [1.2, 5], wall: true, top: 0.94 },
  kitchenUnits: { name: 'Kitchen units', category: 'kitchen', w: 1.8, d: 0.6, h: 0.94, sizes: [0.6, 4], wall: true, top: 0.94 },
  splashback: { name: 'Stone splashback', category: 'kitchen', w: 1.8, d: 0.12, h: 1.4, sizes: [0.6, 4], loose: true, wall: true },
  kitchenSet: { name: 'Boards and bottle', category: 'kitchen', w: 0.5, d: 0.26, h: 0.34, loose: true, rests: true },
  island: { name: 'Kitchen island', category: 'kitchen', w: 1.0, d: 1.8, h: 0.95, sizes: [0.7, 1.4], top: 0.95 },
  fridge: { name: 'Fridge', category: 'kitchen', w: 0.85, d: 0.68, h: 1.85, wall: true },
  oven: { name: 'Cooker', category: 'kitchen', w: 0.6, d: 0.6, h: 0.92, wall: true, top: 0.92 },
  washingMachine: { name: 'Washing machine', category: 'kitchen', w: 0.6, d: 0.58, h: 0.85, wall: true, top: 0.85 },

  toilet: { name: 'Toilet', category: 'bathroom', w: 0.38, d: 0.66, h: 0.78, wall: true },
  sink: { name: 'Washbasin', category: 'bathroom', w: 0.55, d: 0.45, h: 1.05, sizes: [0.45, 1.6], wall: true },
  tub: { name: 'Bathtub', category: 'bathroom', w: 1.7, d: 0.75, h: 0.66, sizes: [1.4, 1.9], wall: true },
  shower: { name: 'Walk-in shower', category: 'bathroom', w: 1.0, d: 0.9, h: 2.05, sizes: [0.8, 1.6], wall: true },

  loungeSet: { name: 'Garden lounge set', category: 'outdoor', w: 2.6, d: 2.1, h: 0.78, tint: true },
  bistroSet: { name: 'Bistro table and chairs', category: 'outdoor', w: 0.75, d: 1.75, h: 0.82, model: 'outdoor_table_chair_set_01' },
  planter: { name: 'Planter box', category: 'outdoor', w: 1.1, d: 0.36, h: 0.72, sizes: [0.6, 2], wall: true },
};

for (const [type, entry] of Object.entries(CATALOG)) entry.thumb = `models/thumbs/${type}.webp`;

// How wide each curtain hangs when drawn back. On a rail 1 m wider than the window the
// pair hangs beside the glass, not in front of it.
export const curtainWidth = rail => Math.min(0.46, rail * 0.2);
