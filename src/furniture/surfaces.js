// The materials furniture is made of. Each one is created once and shared by every
// piece, so 300 pieces do not mean 300 materials.
//
// A surface name starting with `tint:` is the part a visitor may recolour. Such a
// piece gets its own copy of the material, and gives it back when it is removed.
import { shineAtNight, shineByDay } from '../lamps.js';
import * as THREE from '../../vendor/three/three.module.js';
import { pattern } from './patterns.js';
import { track } from './loading.js';

const TEXTURES = 'models/textures/';

// color, roughness, metalness: the usual material numbers
// map, bump:  picture files with the colour and the fine relief
// size:       how many metres one copy of the picture covers (default 1)
// relief:     how deep that relief looks (default 1)
// art:        a picture drawn in code, see patterns.js
// fit:        stretch the picture over the whole part instead of repeating it
// shaded:     the shape carries its own light and dark, in vertex colours
// glow:       a lamp part: the brightness it gives off
// daylit:     thin cloth in a window: how brightly daylight shines through it
// pile:       a rug: how many metres one copy of its bump picture covers
const RECIPES = {
  linen: { color: '#d9d3c7', roughness: 0.95, map: 'soft_linen', bump: 'soft_linen_n', size: 0.5, relief: 1.6 },
  linenLight: { color: '#e9e3d8', roughness: 0.95, map: 'soft_linen', bump: 'soft_linen_n', size: 0.5, relief: 1.6 },
  drape: { color: '#f4eee2', roughness: 1, map: 'rough_linen', bump: 'rough_linen_n', fit: true, twoSided: true, shaded: true },
  bedding: { color: '#f1ede5', roughness: 0.9, map: 'soft_linen', bump: 'soft_linen_n', size: 0.5, relief: 1.6 },
  throw: { color: '#bd7f5e', roughness: 1, map: 'wool_boucle', bump: 'wool_boucle_n', size: 0.25 },
  sheer: { color: '#ffffff', roughness: 1, map: 'rough_linen', fit: true, twoSided: true, opacity: 0.62, daylit: 0.2 },
  sage: { color: '#97a48c', roughness: 0.95, map: 'soft_linen', bump: 'soft_linen_n', size: 0.5, relief: 1.6 },
  clay: { color: '#bd7f5e', roughness: 0.95, map: 'soft_linen', bump: 'soft_linen_n', size: 0.5, relief: 1.6 },
  ochre: { color: '#cb9f56', roughness: 0.95, map: 'soft_linen', bump: 'soft_linen_n', size: 0.5, relief: 1.6 },
  navy: { color: '#4b5a6c', roughness: 0.95, map: 'soft_linen', bump: 'soft_linen_n', size: 0.5, relief: 1.6 },
  boucle: { color: '#dfd7c8', roughness: 1, map: 'wool_boucle', bump: 'wool_boucle_n', size: 0.25, relief: 1.8 },
  knit: { color: '#c4ab88', roughness: 1, map: 'wool_boucle', bump: 'wool_boucle_n', size: 0.2, relief: 1.8 },
  leather: { color: '#ffffff', roughness: 0.6, map: 'brown_leather', bump: 'brown_leather_n', size: 0.6 },
  tan: { color: '#b98a5c', roughness: 0.65, bump: 'brown_leather_n', size: 0.5 },
  brocade: { color: '#ffffff', roughness: 0.8, art: 'brocade', size: 0.42 },
  salonCushion: { color: '#ffffff', roughness: 0.85, art: 'brocade', bump: 'soft_linen_n', size: 0.42, relief: 1.6 },
  // Parts that are oak or walnut by default, but that a style can stain on their own.
  seatWood: { color: '#ffffff', roughness: 0.5, map: 'oak_veneer_01', size: 1 },
  tableWood: { color: '#ffffff', roughness: 0.5, map: 'oak_veneer_01', size: 1 },
  islandWood: { color: '#ffffff', roughness: 0.55, map: 'oak_veneer_01', size: 1 },
  headboard: { color: '#ffffff', roughness: 0.55, map: 'oak_veneer_01', size: 1 },
  darkWood: { color: '#c9b6aa', roughness: 0.5, map: 'walnut_veneer', size: 1 },
  blackWood: { color: '#5b6d8c', roughness: 0.45, map: 'oak_veneer_01', size: 1 },
  walnutBoard: { color: '#c9b6aa', roughness: 0.6, map: 'walnut_veneer', size: 1 },
  cordSeat: { color: '#d9d0c0', roughness: 0.95, bump: 'wool_boucle_n', size: 0.14 },
  pendantShade: { color: '#cda873', roughness: 0.7, bump: 'wool_boucle_n', size: 0.12 },
  pull: { color: '#c9a35c', roughness: 0.32, metalness: 0.55 },
  fridgeDoor: { color: '#c9cccf', roughness: 0.32, metalness: 0.55 },
  oak: { color: '#ffffff', roughness: 0.55, map: 'oak_veneer_01', size: 1 },
  walnut: { color: '#c9b6aa', roughness: 0.5, map: 'walnut_veneer', size: 1 },
  white: { color: '#f3f1ec', roughness: 0.45 },
  cabinet: { color: '#e4e0d6', roughness: 0.55 },
  ceramic: { color: '#fbfbf9', roughness: 0.15 },
  stoneware: { color: '#d8cfc2', roughness: 0.8 },
  terracotta: { color: '#bb7a55', roughness: 0.85 },
  marble: { color: '#ffffff', roughness: 0.25, art: 'marble', size: 1.6 },
  steel: { color: '#c9cccf', roughness: 0.32, metalness: 0.55 },
  brass: { color: '#c9a35c', roughness: 0.32, metalness: 0.55 },
  black: { color: '#2b2b2c', roughness: 0.45 },
  gloss: { color: '#17181a', roughness: 0.12 },
  piano: { color: '#141414', roughness: 0.1 },
  shadow: { color: '#6f6a62', roughness: 1 },
  glass: { color: '#dcebee', roughness: 0.05, opacity: 0.25 },
  water: { color: '#cfe6ea', roughness: 0.05, opacity: 0.6 },
  mirror: { color: '#ffffff', roughness: 0.08, art: 'mirror', fit: true },
  soil: { color: '#4a3b2f', roughness: 1 },
  leaf: { color: '#5d8550', roughness: 0.6, twoSided: true },
  leafDark: { color: '#3f6644', roughness: 0.5, twoSided: true },
  leafOlive: { color: '#7f9173', roughness: 0.75, twoSided: true },
  leafStripe: { color: '#ffffff', roughness: 0.5, art: 'snakeLeaf', fit: true, twoSided: true },
  bark: { color: '#8b7a66', roughness: 1 },
  wicker: { color: '#cdc4ba', roughness: 0.62, map: 'wicker', bump: 'wicker_n', size: 0.22 },
  teakDark: { color: '#8a6a58', roughness: 0.5, map: 'walnut_veneer', size: 1 },
  teal: { color: '#2c5a62', roughness: 0.95, map: 'soft_linen', bump: 'soft_linen_n', size: 0.5, relief: 1.6 },
  cane: { color: '#cda873', roughness: 0.8, bump: 'wool_boucle_n', size: 0.12 },
  paper: { color: '#f2ecdf', roughness: 0.9 },
  bookRed: { color: '#9a4f3f', roughness: 0.8 },
  bookBlue: { color: '#51657a', roughness: 0.8 },
  bookGreen: { color: '#6d7d62', roughness: 0.8 },
  bookSand: { color: '#cdb58d', roughness: 0.8 },
  shade: { color: '#f6ead3', roughness: 0.9, glow: 0.35, twoSided: true },
  bulb: { color: '#fff3dc', roughness: 0.5, glow: 0.9 },
  artAbstract: { color: '#ffffff', roughness: 0.9, art: 'abstract', fit: true },
  artDunes: { color: '#ffffff', roughness: 0.9, art: 'dunes', fit: true },
  artStar: { color: '#ffffff', roughness: 0.9, art: 'star', fit: true },
  rugPlain: { color: '#b5a78f', roughness: 1, art: 'rugPlain', fit: true, bump: 'wool_boucle_n', pile: 0.3 },
  rugBerber: { color: '#f2eadb', roughness: 1, art: 'rugBerber', fit: true, bump: 'wool_boucle_n', pile: 0.3 },
  rugKilim: { color: '#ffffff', roughness: 1, art: 'rugKilim', fit: true, bump: 'wool_boucle_n', pile: 0.3 },
  rugClassic: { color: '#ffffff', roughness: 1, art: 'rugClassic', fit: true, bump: 'wool_boucle_n', pile: 0.3 },
  artLake: { color: '#ffffff', roughness: 0.6, art: 'lake', fit: true },
  rugRound: { color: '#d3bf9c', roughness: 1, art: 'rugRound', fit: true, bump: 'wool_boucle_n', pile: 0.3 },
};

// Pictures of which one copy covers more metres than the others: how many times as many.
const WIDER = { soft_linen: 2, soft_linen_n: 2 };

const shared = new Map();
const pictures = new Map();
// Every living material of a surface, so a picture that arrives late reaches them all.
const living = new Map();

export const isTint = name => name.startsWith('tint:');
export const plainName = name => name.replace('tint:', '');
export const recipeOf = name => RECIPES[plainName(name)];

function loadPicture(file, isColour) {
  if (pictures.has(file)) return pictures.get(file);
  const loaded = new THREE.TextureLoader().loadAsync(`${TEXTURES}${file}.webp`).then(t => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.repeat.setScalar(1 / (WIDER[file] ?? 1));
    if (isColour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  const safe = track(loaded, `texture ${file}`);
  pictures.set(file, safe);
  return safe;
}

// Pictures are only attached once they have arrived: until then the plain colour shows.
function attach(name, slot, file) {
  loadPicture(file, slot === 'map').then(picture => {
    if (!picture) return;
    const { pile } = RECIPES[name];
    let texture = picture;
    if (pile && slot === 'normalMap') { // a rug's own coordinates run from 0 to 1 over all of it
      texture = picture.clone();
      texture.repeat.set(2 / pile, 3 / pile);
    }
    for (const m of living.get(name)) {
      m[slot] = texture;
      m.needsUpdate = true;
    }
  });
}

// The style in use may give a surface another colour, shine or picture.
let look = {};

const wearing = name => {
  const own = look[name];
  return { ...RECIPES[name], ...(typeof own === 'string' ? { color: own } : own) };
};

function wear(m, name, { keepColor = false } = {}) {
  const r = wearing(name);
  if (!keepColor) m.color.set(r.color).multiplyScalar(r.bright ?? 1);
  m.roughness = r.roughness;
  m.metalness = r.metalness ?? 0;
  if (!RECIPES[name].art) return;
  const map = r.art ? pattern(r.art) : null;
  if (!map !== !m.map) m.needsUpdate = true;
  m.map = map;
}

// Called when the style changes. `next` maps surface names to a colour or a changed recipe,
// and `models` in it maps model files to a colour. Pieces with a colour of their own keep it.
export function dressFurniture(next = {}) {
  if (next === look) return;
  look = next;
  for (const [name, materials] of living) for (const m of materials) wear(m, name, { keepColor: m !== shared.get(name) });
  for (const file of models.keys()) dressModel(file);
}

// The materials that came with each model file, with their own colours.
const models = new Map();

export function keepModel(file, materials) {
  models.set(file, materials.map(m => ({ m, own: m.color.clone() })));
  dressModel(file);
}

function dressModel(file) {
  const stain = new THREE.Color(look.models?.[file] ?? '#ffffff');
  for (const { m, own } of models.get(file)) m.color.copy(own).multiply(stain);
}

function create(name) {
  const r = RECIPES[name];
  const m = new THREE.MeshStandardMaterial({ color: r.color, roughness: r.roughness, metalness: r.metalness ?? 0 });
  wear(m, name);
  if (r.relief) m.normalScale.setScalar(r.relief);
  if (r.shaded) m.vertexColors = true;
  if (r.twoSided) m.side = THREE.DoubleSide;
  if (r.opacity) Object.assign(m, { transparent: true, opacity: r.opacity, depthWrite: false });
  if (r.glow) {
    m.emissive.set('#ffd9a0');
    m.emissiveIntensity = r.glow;
    shineAtNight(m);
  }
  if (r.daylit) {
    m.emissive.set('#fff8ec');
    shineByDay(m, r.daylit);
  }
  return m;
}

export function surface(name) {
  if (!shared.has(name)) {
    const m = create(name);
    shared.set(name, m);
    living.set(name, new Set([m]));
    const { map, bump } = RECIPES[name];
    if (map) attach(name, 'map', map);
    if (bump) attach(name, 'normalMap', bump);
  }
  return shared.get(name);
}

// A recoloured copy for one piece. Call `release` when the piece is removed.
export function tinted(name, color) {
  const material = surface(name).clone();
  material.color.set(color);
  living.get(name).add(material);
  const release = () => {
    living.get(name).delete(material);
    material.dispose();
  };
  return { material, release };
}
