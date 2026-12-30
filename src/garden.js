// The grounds: lawn, path, low garden wall, planting beds and trees. The plants are
// scanned from real ones (see plants/CREDITS.md). Plants of one kind share a single
// mesh, drawn many times ("instanced"), so a full garden costs a few draw calls.
import * as THREE from '../vendor/three/three.module.js';
import { GLTFLoader } from '../vendor/three/jsm/loaders/GLTFLoader.js';
import { addLampLight } from './lamps.js';
import { texturedMaterial } from './materials.js';
import { Landscape } from './landscape.js';

const WALL = { x0: -4.6, x1: 24, y0: -6, y1: 30.4, height: 0.75, thick: 0.22, gate: 1.7 };
const BED = 1.15; // depth of the planting along the garden wall
const GAP = 0.05; // metres kept free between a plant's leaves and the edge of its bed
const PATH = { x: 10.2, y0: -9.9, y1: 0.2, width: 2.2, step: 0.92 };
const FADE_SPEED = 3; // full fades per second

// Plan x, y, height in metres. Every trunk is outside the lot, so none stands in a room.
// The trees further away are in src/landscape.js.
const TREES = [[-7.4, 5.5, 6.4], [-7.2, 26.5, 7.2], [27.2, 17.5, 7], [17.5, 33.8, 6.6], [27.4, 3.5, 5.8]];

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
    this.backdrop = new THREE.Color('#6f7a55'); // the ground below the horizon, should any show
    scene.add(this.group);
    const { width, depth } = house.site;
    // The house as a box, to tell which trees stand in front of it.
    this.house = new THREE.Box3(new THREE.Vector3(3, 0, -depth), new THREE.Vector3(width, 2.6, -2));
    this.trees = [];
    this.landscape = new Landscape(this.group, house, WALL);
    this.addPath();
    this.addWall();
    this.addTrees();
  }

  setHaze(color) { this.landscape.setHaze(color); }

  addPath() {
    const { x, y0, y1, width, step } = PATH;
    const spots = [];
    for (let y = y0; y <= y1; y += step) spots.push({ x, y, h: -0.03, size: [width, 0.05, step - 0.1] });
    const material = texturedMaterial({ folder: 'concrete', color: '#b9b4a8', scale: 1, rough: 0.9, tint: '#d8d2c6' });
    this.group.add(copies(new THREE.BoxGeometry(), material, spots, { shadow: false }));
  }

  // A low plastered wall with a stone top, open at the path, and planting along its inside.
  addWall() {
    const { x0, x1, y0, y1, height, thick, gate } = WALL;
    const t = thick / 2;
    const runs = [
      [x0, PATH.x - gate, y0 - t, y0 + t], [PATH.x + gate, x1, y0 - t, y0 + t], [x0, x1, y1 - t, y1 + t],
      [x0 - t, x0 + t, y0 - t, y1 + t], [x1 - t, x1 + t, y0 - t, y1 + t],
    ];
    const boxes = (extra, h, tall) => runs.map(([a, b, c, d]) => ({
      x: (a + b) / 2, y: (c + d) / 2, h, size: [b - a + 2 * extra, tall, d - c + 2 * extra],
    }));
    const plaster = new THREE.MeshStandardMaterial({ color: '#d9d1c3', roughness: 0.95 });
    const stone = new THREE.MeshStandardMaterial({ color: '#a8a196', roughness: 0.8 });
    this.group.add(copies(new THREE.BoxGeometry(), plaster, boxes(0, height / 2 - 0.05, height)));
    this.group.add(copies(new THREE.BoxGeometry(), stone, boxes(0.03, height - 0.03, 0.05)));
    addBeds(this.group, [
      [x0 + t, x0 + t + BED, y0 + 3, y1 - t], [x1 - t - BED, x1 - t, y0 + 3, y1 - t], [x0 + t + BED, x1 - t - BED, y1 - t - BED, y1 - t],
      [x0 + t, PATH.x - gate - 0.3, y0 + t, y0 + t + BED], [PATH.x + gate + 0.3, x1 - t, y0 + t, y0 + t + BED],
    ], { gap: 0.42, scale: 1.3, balls: 0.14 });
  }

  async addTrees() {
    try {
      const parts = await loadPlant('tree');
      const random = makeRandom(7);
      this.shown = new THREE.InstancedBufferAttribute(new Float32Array(TREES.length).fill(1), 1);
      const trees = TREES.map(([x, y, tall]) => ({ x, y, h: -0.05, size: [tall, tall, tall], turn: random() * 6.28 }));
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
