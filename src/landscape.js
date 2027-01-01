// Everything beyond the plot: the street in front, meadows, groves and hills that
// fade into the haze. The lawn round the house is part of the same ground.
import * as THREE from '../vendor/three/three.module.js';
import { addLampLight } from './lamps.js';
import { texturedMaterial } from './materials.js';
import { wetShader } from './wet.js';
import { copies, leafMaterial, loadPlant, makeRandom, treeLeaves, withShader } from './garden.js';

const EDGE = 300; // metres to the end of the land, where the haze hides it
const FLAT = 42; // the ground is level up to here
const HAZE = { from: 95, to: 330 };
const STREET = { y0: -8.6, y1: -1.7, pavement: 1.7, kerb: 0.1 }; // plan y
const LIGHT = matchMedia('(pointer: coarse)').matches; // phones get fewer trees
const NEAR_TREES = LIGHT ? 34 : 84;
const FAR_TREES = LIGHT ? 110 : 330;
const HEDGE_GAP = 0.9;

const { smoothstep } = THREE.MathUtils;

// How high the land is, `far` metres from the house in the direction `round`.
function landHeight(far, round) {
  const rise = smoothstep(far, FLAT, EDGE);
  const rolling = 0.55 + 0.25 * Math.sin(round * 3 + 1) + 0.2 * Math.sin(round * 7 + far * 0.012);
  return 34 * rise * rolling + 1.6 * smoothstep(far, FLAT, FLAT + 40) * Math.sin(far * 0.07 + round * 5);
}

const haze = { hazeColor: { value: new THREE.Color('#dfe6ea') } };

// Air between the viewer and far things takes on the colour of the horizon.
function addHaze(shader) {
  Object.assign(shader.uniforms, haze);
  shader.fragmentShader = `uniform vec3 hazeColor;\n${shader.fragmentShader}`.replace('#include <tonemapping_fragment>', /* glsl */`
    float thick = smoothstep(${HAZE.from}.0, ${HAZE.to}.0, length(vViewPosition));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor, 0.94 * pow(thick, 0.8));
    #include <tonemapping_fragment>`);
}

// One small photo of grass repeats visibly over a big field. Mixing it with larger, turned
// copies of itself hides the pattern. Near the house the lawn is kept short and even.
export const lawnOf = ({ width, depth }) => ({ x0: -14, x1: width + 13.6, y0: 0, y1: depth + 12.4 });
function paintLand(wall) {
  return shader => {
    addLampLight(shader);
    addHaze(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      #ifdef USE_MAP
        vec2 a = vMapUv;
        vec3 fine = texture2D(map, a).rgb;
        vec3 turned = texture2D(map, mat2(0.8, 0.6, -0.6, 0.8) * a * 0.43 + 0.37).rgb;
        float broad = texture2D(map, mat2(0.6, -0.8, 0.8, 0.6) * a * 0.071, 3.0).g;
        float wide = texture2D(map, a * 0.023 + 0.6, 4.0).g;
        vec3 grass = mix(fine, turned, 0.45);
        float patches = smoothstep(0.1, 0.5, 0.5 * (broad + wide));
        vec2 plan = a * MAP_METRES;
        vec2 inWall = smoothstep(vec2(${wall.x0.toFixed(1)}, ${wall.y0.toFixed(1)}) - 0.1, vec2(${wall.x0.toFixed(1)}, ${wall.y0.toFixed(1)}) + 0.1, plan)
          * smoothstep(vec2(${wall.x1.toFixed(1)}, ${wall.y1.toFixed(1)}) + 0.1, vec2(${wall.x1.toFixed(1)}, ${wall.y1.toFixed(1)}) - 0.1, plan);
        float lawn = inWall.x * inWall.y;
        float stripe = smoothstep(-0.25, 0.25, sin(plan.x * 3.1416 / 1.1));
        vec3 meadow = grass * (0.62 + 0.85 * patches) * mix(vec3(1.0), vec3(1.1, 1.02, 0.86), 1.0 - patches);
        meadow = mix(vec3(dot(meadow, vec3(0.3, 0.6, 0.1))), meadow, 0.66);
        vec3 mown = grass * (0.9 + 0.24 * patches) * mix(0.97, 1.03, stripe) * vec3(0.96, 0.98, 0.8);
        mown = mix(vec3(dot(mown, vec3(0.3, 0.6, 0.1))), mown, 0.62);
        diffuseColor.rgb *= mix(meadow, mown, lawn);
      #endif`).replace('uniform vec3 hazeColor;', `uniform vec3 hazeColor;\n#define MAP_METRES ${GRASS_SIZE.toFixed(2)}`);
  };
}
const GRASS_SIZE = 2.3;

const hazyLeaves = base => shader => { base(shader); addHaze(shader); };

export class Landscape {
  constructor(group, { site, floors }) {
    this.lawn = lawnOf(site);
    this.crossing = floors[0].outside?.crossing;
    this.group = group;
    this.middle = { x: site.width / 2, y: site.depth / 2 };
    this.near = [];
    this.shown = new THREE.InstancedBufferAttribute(new Float32Array(NEAR_TREES).fill(1), 1);
    this.addLand();
    this.addStreet();
    this.addHedges();
  }

  setHaze(color) { haze.hazeColor.value.copy(color); }

  // The height of the ground at a plan point.
  heightAt(x, y) {
    const [dx, dy] = [x - this.middle.x, y - this.middle.y];
    return landHeight(Math.hypot(dx, dy), Math.atan2(dy, dx)) * this.offStreet(y) - 0.05;
  }

  // The street stays level all the way, with the land rising beside it.
  offStreet(y) {
    const middle = (STREET.y0 + STREET.y1) / 2;
    return smoothstep(Math.abs(y - middle), 6, 40);
  }

  addLand() {
    const rings = 70;
    const slices = 120;
    const geometry = new THREE.RingGeometry(0, 1, slices, rings);
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const [px, py] = [position.getX(i), position.getY(i)];
      const far = Math.hypot(px, py) ** 1.7 * EDGE; // finer near the house
      const round = Math.atan2(py, px);
      const [x, y] = [this.middle.x + Math.cos(round) * far, this.middle.y + Math.sin(round) * far];
      position.setXYZ(i, x, y, this.heightAt(x, y));
      uv.setXY(i, x, y);
    }
    geometry.computeVertexNormals();
    const material = texturedMaterial({ folder: 'grass', color: '#6f7658', scale: GRASS_SIZE, rough: 1, tint: '#b4bd9c' });
    const land = new THREE.Mesh(geometry, withShader(material, paintLand(this.lawn)));
    land.rotation.x = -Math.PI / 2;
    land.receiveShadow = true;
    land.raycast = () => {};
    land.userData.noAO = land.userData.land = true;
    this.group.add(land);
  }

  // A quiet street with a pavement on both sides and a kerb.
  addStreet() {
    const { y0, y1, pavement, kerb } = STREET;
    const slab = (from, to, top, material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(2 * EDGE, 0.3, to - from), material);
      mesh.geometry.attributes.uv.needsUpdate = true;
      scaleUv(mesh.geometry, 2 * EDGE, to - from);
      mesh.position.set(this.middle.x, top - 0.15, -(from + to) / 2);
      mesh.receiveShadow = true;
      mesh.raycast = () => {};
      mesh.userData.noAO = true;
      this.group.add(mesh);
    };
    const hazy = material => withShader(material, shader => { addLampLight(shader); addHaze(shader); });
    const paving = hazy(texturedMaterial({ folder: 'concrete', color: '#b9b4a8', scale: 1.7, rough: 0.95, tint: '#cfc9bd' }));
    const asphalt = withShader(texturedMaterial({ folder: 'gravel', color: '#56575a', scale: 0.9, rough: 0.9, tint: '#55565a' }), wetShader(0.55, 1, shader => { addLampLight(shader); addHaze(shader); }));
    asphalt.customProgramCacheKey = () => 'wet street';
    slab(y0, y1, -0.035, asphalt);
    slab(y0 - pavement, y0, -0.035 + kerb, paving);
    slab(y1, y1 + pavement, -0.035 + kerb, paving);
    const paint = hazy(new THREE.MeshStandardMaterial({ color: '#d9d8d2', roughness: 0.9 }));
    const dashes = [];
    for (let x = -80; x < 100; x += 6) dashes.push({ x, y: (y0 + y1) / 2, h: -0.034, size: [2.4, 0.006, 0.11] });
    // The crossing in front of the entrance.
    if (this.crossing !== undefined) for (let y = y0 + 0.5; y < y1 - 0.3; y += 0.95) dashes.push({ x: this.crossing, y, h: -0.034, size: [4, 0.006, 0.48] });
    this.group.add(copies(new THREE.BoxGeometry(), paint, dashes, { shadow: false }));
  }

  // Clipped hedges around the plots next door and across the street.
  async addHedges() {
    const { x0, x1, y1 } = this.lawn;
    const far = STREET.y0 - STREET.pavement - 0.9;
    const lines = [
      [x0 - 32, x0 + 2, far, far], [x1 - 1, x1 + 33, far, far], // open where people stand to look at the house
      [x0 - 20, x0 - 2, 1.2, 1.2], [x1 + 2, x1 + 20, 1.2, 1.2],
      [x0 - 2, x0 - 2, 1.2, y1 + 3], [x1 + 2, x1 + 2, 1.2, y1 + 3], [x0 - 2, x1 + 2, y1 + 3, y1 + 3],
    ];
    const random = makeRandom(23);
    // A dense core of clipped green, with real leaves sticking out of it.
    const green = withShader(texturedMaterial({ folder: 'grass', color: '#4d5a3a', scale: 1.1, rough: 1, tint: '#8f8c84' }), shader => { addLampLight(shader); addHaze(shader); });
    for (const [ax, bx, ay, by] of lines) {
      const [wide, deep] = [Math.abs(bx - ax) + 0.8, Math.abs(by - ay) + 0.8];
      const core = new THREE.Mesh(new THREE.BoxGeometry(wide, 1.35, deep), green);
      scaleUv(core.geometry, Math.max(wide, deep), 1.35);
      core.position.set((ax + bx) / 2, 0.6, -(ay + by) / 2);
      core.castShadow = core.receiveShadow = true;
      core.raycast = () => {};
      core.userData.noAO = core.userData.land = true;
      this.group.add(core);
    }
    const spots = [];
    for (const [ax, bx, ay, by] of lines) {
      const n = Math.round(Math.hypot(bx - ax, by - ay) / (LIGHT ? HEDGE_GAP * 1.5 : HEDGE_GAP));
      for (let i = 0; i <= n; i++) {
        const tall = 1.4 + random() * 0.2;
        const shade = 0.62 + random() * 0.22;
        spots.push({
          x: ax + (bx - ax) * i / n, y: ay + (by - ay) * i / n + (random() - 0.5) * 0.2, h: -0.1,
          size: [LIGHT ? 2.3 : 1.7, tall, 1.5], turn: random() * 6.28, color: new THREE.Color(shade, shade * 1.04, shade * 0.9),
        });
      }
    }
    try {
      const { plant } = await loadPlant('shrub');
      const solid = plant.clone();
      solid.setAttribute('shown', new THREE.InstancedBufferAttribute(new Float32Array(spots.length).fill(1), 1));
      const leaves = copies(solid, withShader(leafMaterial('shrub', '#c9d2ad'), hazyLeaves(treeLeaves)), spots, { shadow: false });
      leaves.userData.land = true;
      this.group.add(leaves);
    } catch {
      console.warn('Could not load the hedges; the plots next door stay open.');
    }
  }

  // Groves around the house, thicker further out, and woods on the hills. `materials` are
  // those of the garden trees, so all of them share their pictures.
  async addTrees(materials) {
    const parts = await loadPlant('tree-light');
    const random = makeRandom(41);
    const { x: mx, y: my } = this.middle;
    const spotAt = (far, round, low, high) => {
      const [x, y] = [mx + Math.cos(round) * far, my + Math.sin(round) * far];
      const tall = low + (high - low) * random();
      const shade = 0.72 + random() * 0.38;
      const warm = random() * 0.16;
      return {
        x, y, h: this.heightAt(x, y), size: [tall * (0.85 + random() * 0.35), tall, tall * (0.85 + random() * 0.35)],
        turn: random() * 6.28, color: new THREE.Color(shade * (0.76 + warm), shade, shade * (0.8 - warm)),
      };
    };
    // No trees on the street, nor across it where people stand to look at the house.
    const inTheWay = ({ x, y }) => (y > STREET.y0 - 4 && y < STREET.y1 + 4) || (y < STREET.y0 && y > -62 && x > this.lawn.x0 - 4 && x < this.lawn.x1 - 3);
    const fill = (count, from, to, low, high, room) => {
      const list = [];
      for (let tries = 0; list.length < count && tries < count * 40; tries++) {
        const far = from + (to - from) * random() ** 0.8;
        const spot = spotAt(far, random() * 6.283, low, high);
        if (inTheWay(spot) || list.some(s => Math.hypot(s.x - spot.x, s.y - spot.y) < room)) continue;
        list.push(spot);
      }
      return list;
    };
    this.near = fill(NEAR_TREES, 34, 76, 6.5, 11, 5);
    const far = fill(FAR_TREES, 76, 225, 9, 16, 5);
    this.shown = new THREE.InstancedBufferAttribute(new Float32Array(this.near.length).fill(1), 1);
    const hazy = {};
    for (const [name, material] of Object.entries(materials)) {
      hazy[name] = withShader(material.clone(), hazyLeaves(material.onBeforeCompile));
    }
    for (const [name, geometry] of Object.entries(parts)) {
      const add = (shape, spots, shown) => {
        shape.setAttribute('shown', shown);
        const mesh = copies(shape, hazy[name], spots, { shadow: false });
        mesh.receiveShadow = false;
        mesh.userData.land = true; // left out of the mirror picture
        this.group.add(mesh);
      };
      add(geometry.clone(), this.near, this.shown);
      const all = new THREE.InstancedBufferAttribute(new Float32Array(far.length).fill(1), 1);
      if (name === 'leaves') add(thinned(geometry, 5), far, all);
      else add(geometry.clone(), far, all);
    }
    this.addShade([...this.near, ...far]);
  }

  // Soft dark patches under the trees that are too far out for real shadows.
  addShade(trees) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const c = canvas.getContext('2d');
    const glow = c.createRadialGradient(32, 32, 2, 32, 32, 32);
    glow.addColorStop(0, 'rgba(24, 30, 14, .62)');
    glow.addColorStop(0.55, 'rgba(24, 30, 14, .42)');
    glow.addColorStop(1, 'rgba(24, 30, 14, 0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const flat = new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const mesh = copies(flat, material, trees.map(t => ({ ...t, h: t.h + 0.06 + 0.006 * Math.hypot(t.x, t.y), size: [t.size[0], 1, t.size[2]], color: null })), { shadow: false });
    mesh.receiveShadow = false;
    this.group.add(mesh);
  }
}

// Every nth leaf card, enlarged to fill the gaps.
function thinned(geometry, n) {
  const g = geometry.toNonIndexed();
  const out = new THREE.BufferGeometry();
  const cards = Math.floor(g.attributes.position.count / 6);
  const kept = [];
  for (let i = 0; i < cards; i += n) kept.push(i);
  for (const [name, attribute] of Object.entries(g.attributes)) {
    if (attribute.isInstancedBufferAttribute) continue;
    const { itemSize } = attribute;
    const array = new Float32Array(kept.length * 6 * itemSize);
    kept.forEach((card, k) => {
      for (let v = 0; v < 6; v++) for (let a = 0; a < itemSize; a++) array[(k * 6 + v) * itemSize + a] = attribute.getComponent(card * 6 + v, a);
      if (name !== 'position') return;
      const middle = [0, 1, 2].map(a => [0, 1, 2, 3, 4, 5].reduce((sum, v) => sum + array[(k * 6 + v) * 3 + a], 0) / 6);
      for (let v = 0; v < 6; v++) for (let a = 0; a < 3; a++) array[(k * 6 + v) * 3 + a] = middle[a] + (array[(k * 6 + v) * 3 + a] - middle[a]) * Math.sqrt(n) * 0.95;
    });
    out.setAttribute(name, new THREE.BufferAttribute(array, itemSize));
  }
  return out;
}

// Stretches a box's texture coordinates to metres, so its picture keeps its real size.
function scaleUv(geometry, wide, deep) {
  const { uv } = geometry.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * wide, uv.getY(i) * deep);
}
