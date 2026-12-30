// Daylight indoors: bright beside the windows, dimmer further in, tinted by the floor
// and the walls. daylight-worker.js does the sums; this file asks for them, stores the
// answer in a small 3D picture and lets every surface look up the light around it.
import * as THREE from '../vendor/three/three.module.js';
import { FLOORS, PAINTS } from './materials.js';
import { openingHeights, solidStretches, wallFrame } from './walls.js';

const CELL = 0.2; // metres between probes; as thin as a wall, so light cannot leak through
const LEVELS = [0.12, 0.5, 0.88]; // probe heights, as a share of the ceiling height
const MARGIN = 0.6; // metres of open air kept round the lot, so its outer walls have light to read
const ZONE_CELL = 0.05;
const RAYS = matchMedia('(pointer: coarse)').matches ? 80 : 200;
const EVEN = 0.3; // 0: true contrast between bright and dark corners, 1: none
const CEILING = '#f4f2ee';
const FURNISHED = 0.7; // furniture covers part of the floor and soaks up light
const SKIN = 0.03;
const NEAR = 0.15; // closer to a room than this is not yet outdoors
const OUTDOORS = -1; // marks for places without a probe
const IN_WALL = -2;
// Daylight in the open air, from the sides, from above and from below.
const OPEN_AIR = [0.62, 0.62, 1, 0.3, 0.62, 0.62];
const FADE = 1.5; // seconds for new light to appear

const emptyTexture = () => {
  const t = new THREE.Data3DTexture(new Uint16Array(4), 1, 1, 1);
  t.type = THREE.HalfFloatType;
  t.needsUpdate = true;
  return t;
};

const daylightUniforms = {
  skyLight: { value: emptyTexture() },
  sunLight: { value: emptyTexture() },
  roomSize: { value: new THREE.Vector3(1, 1, 1) },
  skyTint: { value: new THREE.Color(0, 0, 0) },
  sunTint: { value: new THREE.Color(0, 0, 0) },
  indoorAmount: { value: 0 }, // 0: off, 1: daylight comes from the 3D picture
};

const DAYLIGHT_DECLARE = /* glsl */`
precision highp sampler3D;
uniform sampler3D skyLight;
uniform sampler3D sunLight;
uniform vec3 roomSize;
uniform vec3 skyTint;
uniform vec3 sunTint;
uniform float indoorAmount;

// The picture holds six blocks of layers, one block for each direction light comes from.
vec4 lightFrom(sampler3D box, vec3 at, vec3 facing) {
  vec3 share = facing * facing;
  float layers = ${LEVELS.length}.0;
  float low = ${LEVELS[0]};
  float high = ${LEVELS.at(-1)};
  float level = clamp((at.z - low) / (high - low), 0.0, 1.0) * (layers - 1.0) + 0.5;
  vec3 block = vec3(facing.x < 0.0 ? 1.0 : 0.0, facing.y < 0.0 ? 3.0 : 2.0, facing.z < 0.0 ? 5.0 : 4.0);
  return share.x * texture(box, vec3(at.xy, (block.x * layers + level) / (6.0 * layers)))
    + share.y * texture(box, vec3(at.xy, (block.y * layers + level) / (6.0 * layers)))
    + share.z * texture(box, vec3(at.xy, (block.z * layers + level) / (6.0 * layers)));
}

// Eyes and cameras even out bright and dark rooms; this does the same.
vec3 adapt(vec3 light) {
  light += 0.012; // no room is ever pitch dark by day
  float bright = dot(light, vec3(0.3, 0.6, 0.1));
  light = mix(light, vec3(bright), 0.4); // the camera's white balance takes out part of the wood's glow
  return light * pow(bright, -${EVEN});
}
`;

// Runs just before Three.js mixes in the light from the surroundings, and replaces it.
const DAYLIGHT_APPLY = /* glsl */`
#if defined(RE_IndirectDiffuse) && defined(RE_IndirectSpecular)
if (indoorAmount > 0.0) {
  vec3 at = (cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz);
  vec3 facing = inverseTransformDirection(normal, viewMatrix);
  at += facing * 0.2; // read the air in front of the surface, never the far side of a wall
  vec3 cell = vec3(at.x + ${MARGIN}, ${MARGIN} - at.z, at.y) / roomSize;
  vec4 sky = lightFrom(skyLight, cell, facing);
  bool onRoof = facing.y > 0.5 && cell.z > 1.0;
  if (sky.a > 0.0001 && !onRoof) {
    vec3 light = sky.rgb / sky.a * skyTint + lightFrom(sunLight, cell, facing).rgb / sky.a * sunTint;
    light = adapt(light);
    irradiance = mix(irradiance, vec3(0.0), indoorAmount);
    iblIrradiance = mix(iblIrradiance, light * PI, indoorAmount);
    radiance *= mix(1.0, clamp(dot(light, vec3(0.45)), 0.15, 1.3), indoorAmount);
  }
}
#endif
`;

const linear = color => new THREE.Color(color).toArray();

// Every solid box in the house, heights included, as x0 x1 y0 y1 h0 h1.
function solidBoxes(floor, params) {
  const boxes = [];
  const { ceiling } = params;
  for (const wall of floor.walls) {
    const f = wallFrame(wall);
    const add = (from, to, h0, h1) => { if (h1 > h0) boxes.push(...f.rect(from, to, f.c[0], f.c[1]), h0, h1); };
    for (const [from, to] of solidStretches(f)) add(from, to, 0, ceiling);
    for (const o of f.openings) {
      if (o.type === 'window') {
        const { sill, head } = openingHeights(o, params);
        add(o.from, o.to, 0, sill);
        add(o.from, o.to, head, ceiling);
      } else add(o.from, o.to, o.type === 'arch' ? openingHeights(o, params).head : 0, ceiling);
    }
  }
  return new Float32Array(boxes);
}

// A fine map of the plan: which room (counted from 1) each spot is in, 0 for outdoors.
function zoneMap(floor, site) {
  const wide = Math.ceil(site.width / ZONE_CELL);
  const deep = Math.ceil(site.depth / ZONE_CELL);
  const zones = new Uint8Array(wide * deep);
  const fill = (rects, value) => {
    for (const [x0, x1, y0, y1] of rects) {
      for (let j = Math.round(y0 / ZONE_CELL); j < Math.min(deep, Math.round(y1 / ZONE_CELL)); j++) {
        zones.fill(value, j * wide + Math.round(x0 / ZONE_CELL), j * wide + Math.round(x1 / ZONE_CELL));
      }
    }
  };
  // Walls and thresholds first; they count as part of whichever room is listed beside them.
  const middle = ([x0, x1, y0, y1]) => [(x0 + x1) / 2, (y0 + y1) / 2];
  for (const rect of (floor.patches ?? []).flatMap(p => p.rects)) {
    const [x, y] = middle(rect);
    const far = room => Math.min(...room.rects.map(r => Math.hypot(Math.max(r[0] - x, 0, x - r[1]), Math.max(r[2] - y, 0, y - r[3]))));
    const nearest = floor.rooms.reduce((best, room) => (far(room) < far(best) ? room : best));
    fill([rect], floor.rooms.indexOf(nearest) + 1);
  }
  floor.rooms.forEach((room, i) => fill(room.rects, i + 1));
  return { zones, zoneCell: ZONE_CELL, zoneWide: wide, zoneDeep: deep };
}

// Teaches one material to look up the daylight around it.
export function addDaylight(shader) {
  Object.assign(shader.uniforms, daylightUniforms);
  shader.fragmentShader = DAYLIGHT_DECLARE + shader.fragmentShader.replace('#include <lights_fragment_end>',
    `${DAYLIGHT_APPLY}\n#include <lights_fragment_end>`);
}

class Daylight {
  // One set of light for the whole page, shared by every surface.
  // `changed` is called when new light has fully appeared.
  start(house, changed) {
    this.changed = changed;
    this.site = house.site;
    this.floor = house.floors[0]; // there is one floor; a second would need its own light
    this.worker = new Worker(new URL('./daylight-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => this.receive(data);
    this.busy = false;
    this.wanted = {};
    this.ready = 0;
    this.light = {};
    this.version = 0; // goes up whenever new light arrives
  }

  // Call when wall heights change. Everything after that is worked out again.
  setHeights(params) {
    const key = JSON.stringify(params);
    if (key === this.heightsKey) return;
    this.heightsKey = key;
    const wide = Math.round((this.site.width + 2 * MARGIN) / CELL);
    const deep = Math.round((this.site.depth + 2 * MARGIN) / CELL);
    const zones = zoneMap(this.floor, this.site);
    const heights = LEVELS.map(l => l * params.ceiling);
    const probes = [];
    const probeRooms = []; // which room each is in
    const probeOf = new Int32Array(wide * deep * heights.length).fill(OUTDOORS);
    const onLot = (x, y) => x > 0 && y > 0 && x < this.site.width && y < this.site.depth;
    const inRoom = (x, y) => (onLot(x, y) ? zones.zones[Math.floor(y / ZONE_CELL) * zones.zoneWide + Math.floor(x / ZONE_CELL)] : 0);
    // Air right beside a room, such as the edge of the porch, gets a real probe too.
    const besideRoom = (x, y) => [[NEAR, 0], [-NEAR, 0], [0, NEAR], [0, -NEAR]].some(([a, b]) => inRoom(x + a, y + b));
    // A probe right on the face of a wall would see through it, so walls count as a bit thicker.
    const inWall = (x, y) => this.floor.walls.some(({ r }) => x > r[0] - SKIN && x < r[1] + SKIN && y > r[2] - SKIN && y < r[3] + SKIN);
    heights.forEach((h, k) => {
      for (let j = 0; j < deep; j++) for (let i = 0; i < wide; i++) {
        const [x, y] = [(i + 0.5) * CELL - MARGIN, (j + 0.5) * CELL - MARGIN];
        const at = (k * deep + j) * wide + i;
        if (inWall(x, y)) {
          probeOf[at] = IN_WALL;
          continue;
        }
        if (!inRoom(x, y) && !besideRoom(x, y)) continue;
        probeOf[at] = probes.length / 3;
        probes.push(x, y, h);
        probeRooms.push(inRoom(x, y) - 1);
      }
    });
    this.grid = { wide, deep, probeOf };
    this.probeRooms = probeRooms;
    daylightUniforms.roomSize.value.set(wide * CELL, deep * CELL, params.ceiling);
    this.wanted.world = {
      ...zones, cell: CELL, margin: MARGIN, wide, deep, heights, probeOf, ceiling: params.ceiling,
      probes: new Float32Array(probes), boxes: solidBoxes(this.floor, params), rayCount: RAYS,
    };
    this.light = {}; // the old light belongs to other probes
    this.wanted.sky = this.wanted.sun = true;
  }

  // Call when paints or floors change. finishOf(room) gives { floor, wall } ids.
  setFinishes(finishOf) {
    const colors = this.floor.rooms.flatMap(room => {
      const { floor, wall } = finishOf(room);
      const ground = new THREE.Color(FLOORS[floor].color).multiplyScalar(FURNISHED).toArray();
      return [...ground, ...linear(PAINTS[wall].color), ...linear(CEILING)];
    });
    if (String(colors) === String(this.colors)) return;
    this.colors = colors;
    this.wanted.sky = this.wanted.sun = true;
  }

  // Call when the sun moves; `direction` is a world direction towards it.
  setSun(direction) {
    this.sun = [direction.x, -direction.z, direction.y];
    this.wanted.sun = true;
  }

  // How strong the light is: colours for the sky and the sun, and 0 to 1 for how much of
  // the indoor light should come from here (none in the dollhouse, which has no roof).
  setStrength(sky, sun, amount) {
    daylightUniforms.skyTint.value.copy(sky);
    daylightUniforms.sunTint.value.copy(sun);
    this.amount = amount;
  }

  // How bright a room is on average, on the same scale as the shader, for the exposure.
  // Null until the light for it has arrived.
  brightnessOf(room) {
    const { sky, sun } = this.light;
    if (!sky || !sun) return null;
    const tints = [daylightUniforms.skyTint.value.toArray(), daylightUniforms.sunTint.value.toArray()];
    const index = this.floor.rooms.indexOf(room);
    let total = 0;
    let count = 0;
    this.probeRooms.forEach((r, p) => {
      if (r !== index) return;
      let bright = 0;
      for (let v = 0; v < 18; v++) {
        bright += [0.3, 0.6, 0.1][v % 3] / 6 * (sky[p * 18 + v] * tints[0][v % 3] + sun[p * 18 + v] * tints[1][v % 3]);
      }
      total += (bright + 0.012) ** (1 - EVEN);
      count++;
    });
    return count ? total / count : null;
  }

  get settled() { return this.ready === 1; }

  // Sends the newest request once the worker is free, so a dragged slider never queues up.
  update(dt) {
    const before = this.ready;
    this.ready = Math.min(1, before + (this.arrived ? dt / FADE : 0));
    if (before < 1 && this.ready === 1) this.changed();
    daylightUniforms.indoorAmount.value = this.ready * (this.amount ?? 0);
    if (this.busy || !this.colors || !this.grid) return;
    const { world, sky, sun } = this.wanted;
    if (!world && !sky && !sun) return;
    this.busy = true;
    this.wanted = {};
    this.worker.postMessage({ world, sky, sun: sun ? this.sun : null, colors: new Float32Array(this.colors) });
  }

  receive({ sky, sun }) {
    this.busy = false;
    // A newer height was asked for meanwhile: this answer no longer fits the grid.
    if (this.wanted.world) return;
    if (sky) this.store('skyLight', sky);
    if (sun) this.store('sunLight', sun);
    this.light = { sky: sky ?? this.light.sky, sun: sun ?? this.light.sun };
    this.version++;
    this.arrived = true;
    if (this.ready === 1) this.changed();
  }

  // The light at one grid point from one of the six directions, or null inside a wall.
  lightAt(light, at, d, sky) {
    const probe = this.grid.probeOf[at];
    if (probe === undefined || probe === IN_WALL) return null;
    if (probe === OUTDOORS) return sky ? [OPEN_AIR[d], OPEN_AIR[d], OPEN_AIR[d]] : [0, 0, 0];
    return light.subarray(probe * 18 + d * 3, probe * 18 + d * 3 + 3);
  }

  // Lays the grid out as a picture. Its fourth number says how much a point counts: 1 in
  // the air and next to nothing inside walls, where the value is borrowed from the
  // neighbours. The shader divides by it, so walls never darken or brighten a room.
  store(name, light) {
    const { wide, deep, probeOf } = this.grid;
    const layers = LEVELS.length;
    const data = new Uint16Array(wide * deep * layers * 6 * 4);
    const half = THREE.DataUtils.toHalfFloat;
    for (let at = 0; at < probeOf.length; at++) {
      const level = Math.floor(at / (wide * deep));
      const spot = at % (wide * deep);
      for (let d = 0; d < 6; d++) {
        const get = place => this.lightAt(light, place, d, name === 'skyLight');
        const here = get(at);
        const near = here ? [here] : [at - 1, at + 1, at - wide, at + wide].map(get).filter(Boolean);
        const weight = here ? 1 : near.length ? 0.02 : 0;
        const to = ((d * layers + level) * wide * deep + spot) * 4;
        for (let c = 0; c < 3; c++) data[to + c] = half(near.reduce((sum, v) => sum + v[c], 0) / (near.length || 1) * weight);
        data[to + 3] = half(weight);
      }
    }
    const texture = new THREE.Data3DTexture(data, wide, deep, layers * 6);
    texture.type = THREE.HalfFloatType;
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    daylightUniforms[name].value.dispose();
    daylightUniforms[name].value = texture;
  }
}

export const daylight = new Daylight();
