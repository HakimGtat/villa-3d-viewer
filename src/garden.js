// The grounds: lawn, the walls round the plot, planting and trees. The plants are
// scanned from real ones (see plants/CREDITS.md). Plants of one kind share a single
// mesh, drawn many times ("instanced"), so a full garden costs a few draw calls.
import * as THREE from '../vendor/three/three.module.js';
import { GLTFLoader } from '../vendor/three/jsm/loaders/GLTFLoader.js';
import { Batch } from './batch.js';
import { addLines } from './exterior.js';
import { addLampLight } from './lamps.js';
import { plotWall, stuccoOn, texturedMaterial } from './materials.js';
import { Mirror } from './wet.js';
import { Landscape } from './landscape.js';
import { Lawn } from './lawn.js';

const GAP = 0.05; // metres kept free between a plant's leaves and the edge of its bed
const SPRAYS = matchMedia('(pointer: coarse)').matches ? 40 : 90; // on each cypress
const FADE_SPEED = 3; // full fades per second

// Kinds of plant for the beds: the height range they grow to, how often they appear and
// how far they spread from the stem, as a share of their width.
const KINDS = {
  shrub: { heights: [0.55, 1], often: 0.36, spread: 0.42 },
  greyshrub: { heights: [0.5, 0.85], often: 0.32, spread: 0.34 },
  grass: { heights: [0.38, 0.6], often: 0.32, spread: 0.7 },
};

// The same "random" numbers every time, so the garden never changes between visits.
export function makeRandom(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

// The plants

const files = new Map();

// The parts of a plant file by name, resized to one metre tall. Fetched once.
export function loadPlant(name) {
  if (!files.has(name)) files.set(name, new GLTFLoader().loadAsync(`plants/${name}.glb`).then(({ scene }) => partsOf(scene)));
  return files.get(name);
}

function partsOf(scene) {
  scene.updateMatrixWorld(true);
  const height = new THREE.Box3().setFromObject(scene).max.y;
  const parts = {};
  scene.traverse(o => {
    if (!o.isMesh) return;
    // The files store small whole numbers to save space; turn them back into metres.
    const plain = attribute => new THREE.Float32BufferAttribute(Array.from({ length: attribute.count * 3 },
      (_, i) => attribute.getComponent(Math.floor(i / 3), i % 3)), 3);
    const geometry = o.geometry.clone();
    geometry.setAttribute('position', plain(o.geometry.attributes.position));
    geometry.applyMatrix4(o.matrixWorld).scale(1 / height, 1 / height, 1 / height);
    parts[o.name] = geometry;
  });
  return parts;
}

// A cut-out picture of leaves on flat cards.
export function leafMaterial(file, tint) {
  const map = new THREE.TextureLoader().load(`plants/${file}.webp`);
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false; // the .glb files count texture rows from the top
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, color: tint, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, alphaTest: 0.35 });
}

// Three.js flips the light on the back of a card, which makes half of the leaves dark.
// Real leaves let light through, so both sides here are lit the same.
function evenLeaves(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
    '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
}

// Lets each copy fade on its own by leaving out more and more of its pixels.
function fadeOut(shader) {
  shader.vertexShader = `attribute float shown;\nvarying float vShown;\n${shader.vertexShader}`
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShown = shown;');
  shader.fragmentShader = `varying float vShown;\n${shader.fragmentShader}`
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      float grain = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.005837))));
      if (vShown <= grain) discard;`);
}

export const treeLeaves = shader => { addLampLight(shader); evenLeaves(shader); fadeOut(shader); };
export const treeWood = shader => { addLampLight(shader); fadeOut(shader); };
const shrubLeaves = shader => { addLampLight(shader); evenLeaves(shader); };

export function withShader(material, change) {
  material.onBeforeCompile = change;
  // Three.js shares shaders between materials that look alike; this keeps ours apart.
  material.customProgramCacheKey = () => change.toString();
  return material;
}

export function copies(geometry, material, spots, { shadow = true } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  const m = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  spots.forEach(({ x, y, h = 0, size, turn: angle = 0, color }, i) => {
    turn.setFromAxisAngle(up, angle);
    m.compose(new THREE.Vector3(x, h, -y), turn, new THREE.Vector3(...size));
    mesh.setMatrixAt(i, m);
    if (color) mesh.setColorAt(i, color);
  });
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  // The soft-shadow pass draws whole shapes, so it would outline the cards the leaves are on.
  mesh.userData.noAO = true;
  mesh.raycast = () => {}; // plants never block a click
  return mesh;
}

// Planting beds

let soil = null;
const leaves = new Map();

function pickKind(random) {
  let r = random();
  for (const [name, { often }] of Object.entries(KINDS)) if ((r -= often) < 0) return name;
  return 'grass';
}

// Fills rectangles [x0, x1, y0, y1] with soil and mixed low plants. `balls` is the share of
// clipped evergreen balls among them.
export function addBeds(group, rects, { seed = 5, gap = 0.75, scale = 1, balls = 0.1 } = {}) {
  const random = makeRandom(seed);
  soil ??= texturedMaterial({ folder: 'gravel', color: '#5d5044', scale: 1.1, rough: 1, tint: '#6b5a4b' });
  const spots = { shrub: [], greyshrub: [], grass: [] };
  const round = [];
  for (const [x0, x1, y0, y1] of rects) {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), soil);
    const { uv } = ground.geometry.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0), uv.getY(i) * (y1 - y0)); // metres
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((x0 + x1) / 2, 0.012, -(y0 + y1) / 2);
    ground.receiveShadow = true;
    group.add(ground);
    const alongX = x1 - x0 > y1 - y0;
    const length = Math.max(x1 - x0, y1 - y0);
    const depth = Math.min(x1 - x0, y1 - y0);
    for (let at = gap / 2; at < length; at += gap * (0.75 + random() * 0.5)) {
      if (random() < balls) {
        const size = Math.min(depth - 0.12, 0.5 + random() * 0.32);
        const across = size / 2 + 0.05 + (depth - size - 0.1) * random();
        const shade = 0.85 + random() * 0.25;
        round.push({
          x: alongX ? x0 + at : x0 + across, y: alongX ? y0 + across : y0 + at, h: size * 0.4,
          size: [size, size * 0.92, size], turn: random() * 6.28, color: new THREE.Color(shade, shade, shade * 0.92),
        });
        at += size * 0.45;
        continue;
      }
      const kind = pickKind(random);
      const { heights: [low, high], spread } = KINDS[kind];
      const tall = (low + (high - low) * random()) * scale;
      // Never wider than the bed, and far enough from its edges to stay out of the wall.
      const wide = Math.min(tall * (0.95 + random() * 0.35), (depth / 2 - GAP) / spread);
      const reach = wide * spread + GAP;
      const across = reach + (depth - 2 * reach) * random();
      const shade = 0.8 + random() * 0.3;
      spots[kind].push({
        x: alongX ? x0 + at : x0 + across, y: alongX ? y0 + across : y0 + at,
        size: [wide, tall, wide], turn: random() * 6.28, color: new THREE.Color(shade, shade, shade * 0.95),
      });
    }
  }
  if (round.length) group.add(copies(ballShape(), ballMaterial(), round));
  for (const [kind, list] of Object.entries(spots)) if (list.length) plantBed(group, kind, list);
}

// A clipped ball, one metre across, with the uneven skin of small leaves.
let ball = null;
function ballShape() {
  if (ball) return ball;
  ball = new THREE.IcosahedronGeometry(0.5, 12);
  const p = ball.attributes.position;
  const shade = new Float32Array(p.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const rough = Math.sin(v.x * 61 + 3 * Math.sin(v.y * 47)) * Math.sin(v.y * 57 + 2 * Math.sin(v.z * 53)) * Math.sin(v.z * 59 + 2 * Math.sin(v.x * 43));
    v.multiplyScalar(1 + 0.05 * rough);
    p.setXYZ(i, v.x, v.y, v.z);
    shade.fill((0.72 + 0.5 * rough) * (0.72 + 0.56 * (v.y + 0.5)), i * 3, i * 3 + 3); // darker in the gaps and underneath
  }
  ball.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  ball.computeVertexNormals();
  return ball;
}

let ballGreen = null;
function ballMaterial() {
  if (ballGreen) return ballGreen;
  ballGreen = texturedMaterial({ folder: 'grass', color: '#4d5a3a', scale: 0.35, rough: 0.9, tint: '#9aa078' });
  ballGreen.vertexColors = true;
  return ballGreen;
}

// Slim cypresses: a tall, narrow flame of small leaves.
export function addCypresses(group, spots) {
  const shape = new THREE.SphereGeometry(0.5, 40, 90);
  const p = shape.attributes.position;
  const shade = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const up = y + 0.5;
    const turn = Math.atan2(z, x);
    // Widest low down, drawn out to a tip, with tufts that lean upwards.
    const wide = 0.5 * Math.min(1, up * 9 + 0.2) ** 0.5 * (1 - up) ** 0.62;
    const tuft = Math.sin(turn * 7 + up * 34) * Math.sin(turn * 5 - up * 51 + 1.3) + 0.6 * Math.sin(turn * 13 + up * 90) * Math.sin(up * 140 + turn * 3);
    const reach = wide * (1 + 0.16 * tuft);
    p.setXYZ(i, Math.cos(turn) * reach, up, Math.sin(turn) * reach);
    shade.fill((0.62 + 0.3 * tuft) * (0.75 + 0.35 * up), i * 3, i * 3 + 3);
  }
  shape.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  shape.computeVertexNormals();
  const random = makeRandom(31);
  const core = spots.map(([x, y, tall]) => ({ x, y, size: [tall * 0.19, tall * 0.96, tall * 0.19], turn: random() * 6.28, color: new THREE.Color(0.3, 0.36, 0.26) }));
  group.add(copies(shape, ballMaterial(), core));
  // Sprays of real leaves all over it, smaller towards the tip.
  const sprays = [];
  for (const [x, y, tall] of spots) {
    for (let i = 0; i < SPRAYS; i++) {
      const up = (i + random()) / SPRAYS;
      const round = i * 2.4;
      const out = tall * 0.075 * Math.min(1, up * 9 + 0.5) * (1 - up) ** 0.62;
      const size = tall * (0.17 - 0.09 * up);
      const shade = 0.5 + random() * 0.35;
      sprays.push({
        x: x + Math.cos(round) * out, y: y + Math.sin(round) * out, h: up * tall * 0.93,
        size: [size * 0.62, size * 1.5, size * 0.62], turn: random() * 6.28, color: new THREE.Color(shade * 0.72, shade * 0.95, shade * 0.6),
      });
    }
  }
  plantBed(group, 'shrub', sprays);
}

async function plantBed(group, kind, spots) {
  try {
    const { plant } = await loadPlant(kind);
    if (!leaves.has(kind)) leaves.set(kind, withShader(leafMaterial(kind, '#d6d8c4'), shrubLeaves));
    group.add(copies(plant, leaves.get(kind), spots));
  } catch {
    console.warn(`Could not load the ${kind} plants; the beds stay bare.`);
  }
}

export class Garden {
  constructor(scene, house) {
    this.group = new THREE.Group();
    const outside = house.floors[0].outside;
    this.ground = outside?.ground ?? 0;
    this.group.position.y = this.ground;
    this.backdrop = new THREE.Color('#6f7a55'); // the ground below the horizon, should any show
    scene.add(this.group);
    // The house as a box, to tell which trees stand in front of it.
    this.house = new THREE.Box3();
    for (const { r: [x0, x1, y0, y1] } of house.floors[0].walls) {
      this.house.expandByPoint(new THREE.Vector3(x0, 0, -y1)).expandByPoint(new THREE.Vector3(x1, 2.6, -y0));
    }
    this.trees = [];
    this.landscape = new Landscape(this.group, house);
    if (outside) {
      if (outside.lotWalls) this.addWalls(outside, house.site);
      addBeds(this.group, outside.beds ?? [], { gap: 0.36, scale: 1, balls: 0.12 });
      if (outside.planter) this.addPlanter(outside);
      if (outside.cypresses) addCypresses(this.group, outside.cypresses);
      this.addLawn(outside);
    }
    // The trees further away are in src/landscape.js.
    this.addTrees(outside?.trees ?? []);
    this.water = new Mirror(this.ground - 0.02);
  }

  // Far trees are left out of the mirror picture: they cost the most and show the least.
  mirror(renderer, scene, camera, on, wet) {
    this.water.setWet(on ? wet : 0);
    if (on) this.water.draw(renderer, scene, camera, this.group.children.filter(o => o.userData.land));
  }

  // Nothing grows under the house, on paving, or on what is listed as `bare`.
  addLawn({ blocks, floors = [], steps = [], paving = [], lotWalls, beds = [], planter, bare: kept = [] }) {
    const wider = ([x0, x1, y0, y1], by = 0.02) => [x0 - by, x1 + by, y0 - by, y1 + by];
    const bare = [...blocks.flatMap(b => b.rects), ...floors, ...steps.map(s => s.r), ...paving, ...(lotWalls?.rects ?? []), ...beds, ...(planter ? [planter.r] : [])].map(r => wider(r));
    bare.push(...kept);
    const { x0, x1, y0, y1 } = this.landscape.lawn;
    this.lawn = new Lawn(this.group, [x0, x1, y0, y1], bare, makeRandom(17));
  }

  // Blades of grass around a visitor in the garden.
  showLawn(camera, on) { this.lawn?.follow(camera, on, this.ground); }

  // Full green plants in the box under the kitchen window.
  addPlanter({ planter: { r: [x0, x1, y0, y1], top }, ground }) {
    const box = new THREE.Group();
    box.position.y = top - ground;
    this.group.add(box);
    const random = makeRandom(3);
    const spots = [];
    for (let y = y0 + 0.15; y < y1 - 0.1; y += 0.17) {
      const tall = 0.42 + random() * 0.25;
      spots.push({ x: (x0 + x1) / 2 + 0.05, y, size: [tall * 1.1, tall, tall * 1.1], turn: random() * 6.28, color: new THREE.Color(0.85, 1, 0.7) });
    }
    plantBed(box, 'shrub', spots);
  }

  setHaze(color) { this.landscape.setHaze(color); }

  // The walls round the plot. Seen from outside, the ones in front of the house step aside.
  addWalls({ lotWalls: { height, rects }, lines = [], ground }, site) {
    stuccoOn(plotWall);
    const cap = new THREE.MeshStandardMaterial({ color: '#55534f', roughness: 0.55, metalness: 0.3 });
    this.walls = rects.map(([x0, x1, y0, y1]) => {
      const wall = new THREE.Group();
      for (const [material, extra, low, high] of [[plotWall, 0, -0.1, height], [cap, 0.02, height, height + 0.035]]) {
        const batch = new Batch();
        batch.box(material, [x0 - extra, x1 + extra, y0 - extra, y1 + extra], low, high);
        batch.addTo(wall, { solid: false });
      }
      this.group.add(wall);
      const lit = lines.filter(([x, y]) => Math.abs(x - x1) < 0.01 && y > y0 && y < y1);
      if (lit.length) addLines(wall, lit.map(([x, y, h0, h1]) => [x, y, h0 - ground, h1 - ground]));
      const alongX = x1 - x0 > y1 - y0;
      // Which side of it is the street or a neighbour.
      const out = alongX ? [0, (y0 + y1) / 2 > site.depth / 2 ? 1 : -1] : [(x0 + x1) / 2 > site.width / 2 ? 1 : -1, 0];
      return { wall, x: (x0 + x1) / 2, y: (y0 + y1) / 2, out };
    });
  }

  // Each tree as [x, y, height], standing outside the plot, so none is in a room.
  async addTrees(spots) {
    try {
      const parts = await loadPlant('tree');
      const random = makeRandom(7);
      this.shown = new THREE.InstancedBufferAttribute(new Float32Array(spots.length).fill(1), 1);
      const trees = spots.map(([x, y, tall]) => ({ x, y, h: -0.05, size: [tall, tall, tall], turn: random() * 6.28 }));
      const wood = new THREE.MeshStandardMaterial({ color: '#8d8276', roughness: 1, vertexColors: true });
      const materials = { leaves: withShader(leafMaterial('tree-leaves', '#f2f4d2'), treeLeaves), wood: withShader(wood, treeWood) };
      for (const [name, geometry] of Object.entries(parts)) {
        geometry.setAttribute('shown', this.shown);
        this.group.add(copies(geometry, materials[name], trees));
      }
      this.trees = trees;
      this.landscape.addTrees(materials);
    } catch {
      console.warn('Could not load the trees; the garden does without.');
    }
  }

  // Whether a tree stands between the camera and the house.
  hides(tree, camera) {
    const crownAt = new THREE.Vector3(tree.x, tree.size[1] * 0.65, -tree.y);
    const ray = new THREE.Ray(camera.position, crownAt.clone().sub(camera.position).normalize());
    const around = this.house.clone().expandByScalar(tree.size[1] * 0.6);
    const hit = ray.intersectBox(around, new THREE.Vector3());
    return !!hit && hit.distanceTo(camera.position) > crownAt.distanceTo(camera.position) - tree.size[1] * 0.6;
  }

  // Trees in the way fade out in the dollhouse view; on foot they all stay.
  update(dt, camera, walking) {
    const { x, z } = camera.position;
    for (const { wall, x: wx, y: wy, out: [ox, oy] } of this.walls ?? []) {
      wall.visible = walking || (x - wx) * ox + (-z - wy) * oy < 0.3;
    }
    this.fade(this.trees, this.shown, dt, camera, walking);
    this.fade(this.landscape.near, this.landscape.shown, dt, camera, walking);
  }

  fade(trees, shown, dt, camera, walking) {
    trees.forEach((tree, i) => {
      const goal = !walking && this.hides(tree, camera) ? 0 : 1;
      const now = shown.array[i];
      if (now === goal) return;
      shown.array[i] = now < goal ? Math.min(goal, now + dt * FADE_SPEED) : Math.max(goal, now - dt * FADE_SPEED);
      shown.needsUpdate = true;
    });
  }
}
