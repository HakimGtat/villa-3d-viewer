// Surfaces of the house: floors, wall paints and the styles that combine them.
import * as THREE from '../vendor/three/three.module.js';
import { roomId } from './design.js';
import { dressFurniture } from './furniture/surfaces.js';
import { addLampLight } from './lamps.js';
import { wetShader } from './wet.js';

const photo = (id, color) => `${color} url("textures/${id}/swatch.webp") center / cover`;
const floor = (name, folder, color, scale, more) => ({ name, swatch: photo(folder, color), folder, color, scale, ...more });

// `scale` is the size in metres that one copy of the texture covers. `color` is the
// average colour, shown until the pictures have loaded. `flat` floors have no bumps,
// and `rough` floors are equally dull everywhere, so neither needs that extra file.
export const FLOORS = {
  oak: floor('Oak planks', 'oak', '#cdab7f', 2.4),
  ash: floor('Pale ash', 'ash', '#dccbb0', 2.4),
  walnut: floor('Walnut', 'walnut', '#6d4c37', 2.4),
  herringbone: floor('Herringbone', 'herringbone', '#b48f68', 2),
  tile: floor('White tile', 'tile', '#f1f1ef', 2.4),
  stone: floor('Pale stone', 'stone', '#ddd7cb', 3),
  marble: floor('Veined marble', 'marble', '#dedfe1', 2.6, { flat: true }),
  travertine: floor('Travertine', 'travertine', '#e2d4bb', 2, { flat: true }),
  terracotta: floor('Terracotta', 'terracotta', '#b9714f', 1.8),
  startile: floor('Moroccan star', 'star', '#997d57', 1.1),
  bluetile: floor('Blue painted tile', 'blue', '#bbbade', 1),
  slate: floor('Dark slate', 'slate', '#4d5054', 2.4),
  terrazzo: floor('Terrazzo', 'terrazzo', '#cbc2b7', 1.4, { flat: true }),
  concrete: floor('Polished concrete', 'concrete', '#b5b3af', 3),
  naturaloak: floor('Wide natural oak', 'naturaloak', '#baa080', 2.4),
  limestone: floor('Limestone slabs', 'limestone', '#c3bdb2', 3),
  carpet: floor('Wool carpet', 'carpet', '#cfc6b6', 1.7, { rough: 0.95 }),
  gravel: floor('Gravel', 'gravel', '#cfcac0', 1.5, { rough: 0.95, outdoor: true }),
};

export const PAINTS = {
  white: { name: 'Soft white', color: '#f5f3ef' },
  snow: { name: 'Snow', color: '#fbfbfa' },
  chalk: { name: 'Warm chalk', color: '#eeeae2' },
  oat: { name: 'Oat', color: '#e8dfd0' },
  sand: { name: 'Sand', color: '#e6d9c3' },
  greige: { name: 'Greige', color: '#c9c0b3' },
  clay: { name: 'Clay', color: '#c99b7c' },
  terracotta: { name: 'Terracotta', color: '#b8684a' },
  blush: { name: 'Blush', color: '#e6c8bd' },
  ochre: { name: 'Ochre', color: '#cf9f4f' },
  sage: { name: 'Sage', color: '#b9c4ae' },
  olive: { name: 'Olive', color: '#7c7f5c' },
  forest: { name: 'Forest', color: '#3f5a4c' },
  mist: { name: 'Sea mist', color: '#cfdde1' },
  denim: { name: 'Denim', color: '#6c8aa0' },
  navy: { name: 'Navy', color: '#2f4058' },
  charcoal: { name: 'Charcoal', color: '#606367' },
};

// Turns the warm oak picture into pale, almost grey oak.
const PALE_OAK = { color: '#d7e5ff', bright: 2.1 };

// `floors` maps the plan's floor kinds (house.json) to a finish. `outside` is the
// house's outer colour, `trim` skirting and door surrounds, `frame` the window frames,
// `metal` door handles, `top` the cut top of the walls seen from above.
// Optional: `cornice: false` leaves out the moulding under the ceilings, and `furniture` gives furniture
// surfaces another colour or picture (see surfaces.js). A visitor's own colours stay.
export const STYLES = {
  mono: {
    name: 'Black and white', blurb: 'Warm white, black, pale oak and stone', swatch: ['#eeeae2', '#baa080', '#2a2928'],
    wall: 'chalk', floors: { wood: 'naturaloak', tile: 'limestone', stone: 'limestone' },
    outside: '#efece4', trim: '#e9e5dc', door: '#e4e0d7', frame: '#2a2928', metal: '#232221', top: '#3a3835',
    cornice: false,
    furniture: {
      linen: '#eae5da', linenLight: '#efeae0', drape: '#ddd6c8', bedding: '#efebe3', boucle: '#e8e3d9', knit: '#e2dccf',
      sage: '#e2dbce', clay: '#4f4d4b', ochre: '#a79e90', throw: '#6a6865', cordSeat: '#d8ccb6',
      salonCushion: { color: '#e9e4d9', art: null },
      oak: PALE_OAK, tableWood: PALE_OAK, headboard: PALE_OAK, seatWood: '#5b6d8c', islandWood: '#5b6d8c', darkWood: '#667a90', walnut: '#667a90',
      tan: '#3f3d3b', leather: '#8d8f96', cabinet: '#e6e2d9', pendantShade: '#3a3937', cane: '#d3c4a8', brass: '#a88b55',
      pull: { color: '#262524', roughness: 0.45, metalness: 0.2 }, fridgeDoor: { color: '#e6e2d9', roughness: 0.5, metalness: 0 },
      bookRed: '#33312f', bookBlue: '#8c8880', bookGreen: '#d9d3c7', bookSand: '#b7a68c', terracotta: '#45423f', stoneware: '#d9d4ca',
      artAbstract: { art: 'brush' }, artDunes: { art: 'lake' }, artStar: { art: 'carved' },
      models: { side_table_01: '#5b6d8c', modern_coffee_table_01: '#6f7682', coffee_table_round_01: '#8a8a8c' },
    },
  },
  warm: {
    name: 'Warm modern', blurb: 'Oak, linen and soft white', swatch: ['#f5f3ef', '#cdab7f', '#5a5149'],
    wall: 'white', floors: { wood: 'oak', tile: 'tile', stone: 'stone' },
    outside: '#efe8dc', trim: '#faf8f4', door: '#b88f63', frame: '#5a5149', metal: '#3a3633', top: '#5b554e',
  },
  scandi: {
    name: 'Scandinavian', blurb: 'Pale ash, snow white and lots of light', swatch: ['#fbfbfa', '#dccbb0', '#a9b7b5'],
    wall: 'snow', floors: { wood: 'ash', tile: 'terrazzo', stone: 'concrete' },
    outside: '#f3f3f0', trim: '#ffffff', door: '#e9e6df', frame: '#f4f2ed', metal: '#2f3133', top: '#66706f',
  },
  riad: {
    name: 'Moroccan riad', blurb: 'Terracotta, painted tiles and blue doors', swatch: ['#b9714f', '#e6d9c3', '#2f6c86'],
    wall: 'sand', floors: { wood: 'terracotta', tile: 'bluetile', stone: 'startile' },
    outside: '#d9a883', trim: '#f3e8d5', door: '#2f6c86', frame: '#6a4329', metal: '#b08a45', top: '#7a4a35',
  },
  coastal: {
    name: 'Coastal', blurb: 'Sea mist walls, travertine and pale timber', swatch: ['#cfdde1', '#e2d4bb', '#6c8aa0'],
    wall: 'mist', floors: { wood: 'ash', tile: 'marble', stone: 'travertine' },
    outside: '#f6f5f1', trim: '#ffffff', door: '#6c8aa0', frame: '#ffffff', metal: '#a9a196', top: '#4f6675',
  },
  moody: {
    name: 'Dark and moody', blurb: 'Walnut, slate and charcoal with brass', swatch: ['#606367', '#6d4c37', '#b08d4f'],
    wall: 'charcoal', floors: { wood: 'walnut', tile: 'marble', stone: 'slate' },
    outside: '#6c6c6a', trim: '#36383a', door: '#2c2b2a', frame: '#1f2021', metal: '#b08d4f', top: '#25272a',
  },
  japandi: {
    name: 'Japandi', blurb: 'Oat walls, herringbone and quiet black lines', swatch: ['#e8dfd0', '#b48f68', '#2f2b28'],
    wall: 'oat', floors: { wood: 'herringbone', tile: 'stone', stone: 'concrete' },
    outside: '#d9d0c1', trim: '#e8dfd0', door: '#9c7552', frame: '#2f2b28', metal: '#2f2b28', top: '#4a433c',
  },
};

// What the outer walls and a pitched roof are made of. A house picks them in `outside.look` of
// its data file; without a pick its walls are plaster. `color` is used for the pale ones
// unless the house, or for walls the style, has a colour of its own.
export const FACINGS = {
  siding: { folder: 'siding', scale: 1.6, rough: 0.7, tinted: true },
  brick: { folder: 'brick', scale: 1.8, rough: 0.9 },
  rubble: { folder: 'rubble', scale: 2.4, rough: 0.9 },
};
export const COVERS = {
  shingle: { folder: 'shingle', scale: 2, rough: 0.85, color: '#55565a' },
  claytile: { folder: 'claytile', scale: 1.8, rough: 0.8, color: '#ffffff' },
  seam: { folder: 'seam', scale: 1.8, rough: 0.45, color: '#4b5357' },
};

const PLASTER = 1.6; // metres covered by one copy of the wall texture

const std = (color, roughness, more) => new THREE.MeshStandardMaterial({ color, roughness, ...more });

const loader = new THREE.TextureLoader();

async function loadTexture(folder, file, metres) {
  const t = await loader.loadAsync(`textures/${folder}/${file}.webp`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.setScalar(1 / metres);
  t.anisotropy = 8;
  if (file === 'color') t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Starts as a plain colour and turns into the real thing when its pictures arrive.
// If they never do, the plain colour stays.
export function texturedMaterial({ folder, color, scale, flat, rough, tint = '#ffffff' }) {
  const material = std(color, rough ?? 0.6);
  Promise.all([
    loadTexture(folder, 'color', scale),
    flat ? null : loadTexture(folder, 'normal', scale),
    rough ? null : loadTexture(folder, 'roughness', scale),
  ]).then(([map, normalMap, roughnessMap]) => {
    Object.assign(material, { map, normalMap, roughnessMap });
    material.color.set(tint);
    if (roughnessMap) material.roughness = 1;
    material.needsUpdate = true;
  }).catch(() => console.warn(`Could not load the ${folder} texture; using a plain colour.`));
  return material;
}

// Puts a facing or a cover on a material that already has its colour.
function faceWith(material, { folder, scale, rough }) {
  material.roughness = rough;
  Promise.all([loadTexture(folder, 'color', scale), loadTexture(folder, 'normal', scale)]).then(([map, normalMap]) => {
    Object.assign(material, { map, normalMap });
    material.needsUpdate = true;
  }).catch(() => console.warn(`Could not load the ${folder} texture; using a plain colour.`));
}

// The rough plaster of the outer walls.
export function stuccoOn(material) {
  loadTexture('stucco', 'normal', 1.6).then(texture => {
    material.normalMap = texture;
    material.normalScale.setScalar(0.6);
    material.needsUpdate = true;
  }).catch(() => console.warn('Could not load the stucco texture; the outside stays smooth.'));
}

// The walls round the plot stand in the garden but have the colour of the house.
export const plotWall = std('#e9e5dc', 0.95);

export class Materials {
  constructor(design) {
    this.design = design;
    this.ghost = false;
    this.floors = new Map();
    this.walls = new Map();
    this.wallCut = std('#5b554e', 0.95);
    this.outside = std('#efe8dc', 0.95);
    // Shadows start at the outer faces, so no sun slips in where the roof meets the walls.
    this.outside.shadowSide = THREE.FrontSide;
    // The lamp map holds the light at one height only, which would smear up the high walls.
    this.outside.onBeforeCompile = shader => {
      // White walls should look white in the shade too, not green from the lawn.
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vec3(1.03, 0.98, 1.0);');
    };
    this.outside.customProgramCacheKey = () => 'outside';
    this.trim = std('#faf8f4', 0.55);
    this.frame = std('#5a5149', 0.5);
    this.door = std('#b88f63', 0.55);
    this.doorEdge = std('#94714f', 0.55); // the borders round the door panels
    this.metal = std('#3a3633', 0.35, { metalness: 0.7 });
    // The outside, in the colours of the architect's pictures. See exterior.js.
    this.beige = std('#a99a83', 0.95);
    this.beige.shadowSide = THREE.FrontSide;
    this.look = design.house.floors[0].outside?.look ?? {};
    this.edge = std(this.look.trim ?? '#3b3835', 0.6); // frames round the windows, and posts
    const cover = COVERS[this.look.cover] ?? COVERS.shingle;
    this.roofing = std(this.look.roof ?? cover.color, cover.rough);
    if (this.look.cover) faceWith(this.roofing, cover);
    this.coping = std('#55534f', 0.55, { metalness: 0.3 });
    this.deck = std('#b9b4aa', 0.95);
    this.step = texturedMaterial({ folder: 'concrete', color: '#6d665e', scale: 1.4, rough: 0.35, tint: '#8a8178' });
    this.terrace = texturedMaterial({ folder: 'limestone', color: '#a69d90', scale: 3, rough: 0.35, tint: '#c4b8a6' });
    this.paving = texturedMaterial({ folder: 'paving', color: '#a0846d', scale: 2.4, tint: '#dcd8d6' });
    this.paving.onBeforeCompile = wetShader(0.6, 0.35, addLampLight);
    this.paving.customProgramCacheKey = () => 'wet paving';
    this.ceiling = std('#fbfaf8', 0.95);
    this.glass = std('#c4dde4', 0.05, { metalness: 0.1, transparent: true, opacity: 0.2, depthWrite: false });
    this.curb = std('#c9c6bf', 0.9);
    this.ground = texturedMaterial({ ...FLOORS.concrete, scale: 4, tint: '#d8cfc0' });
    // The outer doors have their own dark wood.
    this.frontDoor = texturedMaterial({ folder: 'doorwood', color: '#5a3c29', scale: 1.44, rough: 0.5 });
    this.front = { door: this.frontDoor, doorEdge: this.frontDoor, metal: this.metal, plain: true };
    this.addPlaster();
    this.applyStyle();
  }

  get style() { return STYLES[this.design.state.style]; }

  // A faint hand-plastered bumpiness, shared by every painted wall.
  addPlaster() {
    loadTexture('plaster', 'normal', PLASTER).then(texture => {
      this.plaster = texture;
      for (const m of [this.ceiling, ...this.walls.values()]) this.plasterOn(m);
    }).catch(() => console.warn('Could not load the plaster texture; walls stay smooth.'));
    const facing = FACINGS[this.look.walls];
    if (facing) faceWith(this.outside, facing);
    for (const m of facing ? [this.beige] : [this.outside, this.beige]) stuccoOn(m);
  }

  plasterOn(material) {
    if (!this.plaster) return;
    material.normalMap = this.plaster;
    material.normalScale.setScalar(0.35);
    material.needsUpdate = true;
  }

  // Recolours the parts that follow the style and are never chosen one by one.
  applyStyle() {
    const { outside, trim, door, frame, metal, top, furniture } = this.style;
    dressFurniture(furniture);
    // Brick and stone bring their own colour, so the style does not paint them.
    const facing = FACINGS[this.look.walls];
    this.outside.color.set(this.look.color ?? (facing && !facing.tinted ? '#ffffff' : outside));
    plotWall.color.set(outside);
    this.trim.color.set(trim);
    this.door.color.set(door);
    this.doorEdge.color.set(door).multiplyScalar(0.72);
    this.frame.color.set(frame);
    this.metal.color.set(metal);
    this.wallCut.color.set(top);
  }

  // The style's finish for one of the plan's floor kinds ('wood', 'tile', 'stone').
  floorOf(kind) { return this.style.floors[kind] ?? kind; }

  // Which finishes a room has right now, after the style and any per-room choice.
  finishOf(room) {
    const own = this.design.state.finishes[roomId(room)] ?? {};
    return { floor: own.floor ?? this.floorOf(room.floor), wall: own.wall ?? this.style.wall };
  }

  floor(id) {
    if (!this.floors.has(id)) this.floors.set(id, texturedMaterial(FLOORS[id]));
    return this.floors.get(id);
  }

  // `paint` is null for outside faces.
  wall(paint) {
    if (paint === null) return this.outside;
    if (!this.walls.has(paint)) {
      const material = std(PAINTS[paint].color, 0.9);
      this.plasterOn(material);
      this.walls.set(paint, material);
      this.fade(material);
    }
    return this.walls.get(paint);
  }

  // Makes the house see-through while the architect's drawing is showing.
  setGhost(on) {
    this.ghost = on;
    for (const m of [...this.walls.values(), this.outside, this.wallCut, this.trim, this.door, this.doorEdge, this.frame, this.metal, this.beige, this.edge, this.frontDoor]) this.fade(m);
  }

  fade(material) {
    if (material.transparent === this.ghost) return;
    material.transparent = this.ghost;
    material.opacity = this.ghost ? 0.28 : 1;
    material.depthWrite = !this.ghost;
    // Opaque materials compile without alpha, so switching needs a recompile.
    material.needsUpdate = true;
  }
}
