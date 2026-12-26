// The materials furniture is made of. Each one is created once and shared by every
// piece, so 300 pieces do not mean 300 materials.
//
// A surface name starting with `tint:` is the part a visitor may recolour. Such a
// piece gets its own copy of the material, and gives it back when it is removed.
import { shineAtNight } from '../lamps.js';
import * as THREE from '../../vendor/three/three.module.js';
import { pattern } from './patterns.js';
import { track } from './loading.js';

const TEXTURES = 'models/textures/';

// color, roughness, metalness: the usual material numbers
// map, bump:  picture files with the colour and the fine relief
// size:       how many metres one copy of the picture covers (default 1)
// art:        a picture drawn in code, see patterns.js
// fit:        stretch the picture over the whole part instead of repeating it
// shaded:     the shape carries its own light and dark, in vertex colours
// glow:       a lamp part: the brightness it gives off
const RECIPES = {
  linen: { color: '#d9d3c7', roughness: 0.95, map: 'rough_linen', bump: 'rough_linen_n', size: 0.5 },
  linenLight: { color: '#e9e3d8', roughness: 0.95, map: 'rough_linen', bump: 'rough_linen_n', size: 0.5 },
  drape: { color: '#f4eee2', roughness: 1, map: 'rough_linen', bump: 'rough_linen_n', fit: true, twoSided: true, shaded: true },
  bedding: { color: '#f1ede5', roughness: 0.9, bump: 'rough_linen_n', size: 0.4 },
  sage: { color: '#97a48c', roughness: 0.95, map: 'rough_linen', bump: 'rough_linen_n', size: 0.5 },
  clay: { color: '#bd7f5e', roughness: 0.95, map: 'rough_linen', bump: 'rough_linen_n', size: 0.5 },
  ochre: { color: '#cb9f56', roughness: 0.95, map: 'rough_linen', bump: 'rough_linen_n', size: 0.5 },
  navy: { color: '#4b5a6c', roughness: 0.95, map: 'rough_linen', bump: 'rough_linen_n', size: 0.5 },
  boucle: { color: '#dfd7c8', roughness: 1, bump: 'wool_boucle_n', size: 0.25 },
  knit: { color: '#c4ab88', roughness: 1, bump: 'wool_boucle_n', size: 0.2 },
  leather: { color: '#ffffff', roughness: 0.6, map: 'brown_leather', bump: 'brown_leather_n', size: 0.6 },
  tan: { color: '#b98a5c', roughness: 0.65, bump: 'brown_leather_n', size: 0.5 },
  brocade: { color: '#ffffff', roughness: 0.8, art: 'brocade', size: 0.42 },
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
  rugPlain: { color: '#b5a78f', roughness: 1, art: 'rugPlain', fit: true, bump: 'wool_boucle_n' },
  rugBerber: { color: '#f2eadb', roughness: 1, art: 'rugBerber', fit: true },
  rugKilim: { color: '#ffffff', roughness: 1, art: 'rugKilim', fit: true },
  rugClassic: { color: '#ffffff', roughness: 1, art: 'rugClassic', fit: true },
  rugRound: { color: '#d3bf9c', roughness: 1, art: 'rugRound', fit: true },
};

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
    t.anisotropy = 4;
    if (isColour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  const safe = track(loaded, `texture ${file}`);
  pictures.set(file, safe);
  return safe;
}

// Pictures are only attached once they have arrived: until then the plain colour shows.
function attach(name, slot, file) {
  loadPicture(file, slot === 'map').then(texture => {
    if (!texture) return;
    for (const m of living.get(name)) {
      m[slot] = texture;
      m.needsUpdate = true;
    }
  });
}

function create(name) {
  const r = RECIPES[name];
  const m = new THREE.MeshStandardMaterial({ color: r.color, roughness: r.roughness, metalness: r.metalness ?? 0 });
  if (r.art) m.map = pattern(r.art);
  if (r.shaded) m.vertexColors = true;
  if (r.twoSided) m.side = THREE.DoubleSide;
  if (r.opacity) Object.assign(m, { transparent: true, opacity: r.opacity, depthWrite: false });
  if (r.glow) {
    m.emissive.set('#ffd9a0');
    m.emissiveIntensity = r.glow;
    shineAtNight(m);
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
