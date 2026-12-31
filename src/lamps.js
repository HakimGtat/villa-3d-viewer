// Lamp light for the evening.
//
// Sixteen real lights would be slow, and without shadows they would shine through
// walls. Instead we work out once, on the plan, how much lamp light reaches every spot
// on the floor and store it in a small picture, the "lamp map". Each surface then looks
// up its own spot. The cost is one picture lookup, however many lamps there are.
import * as THREE from '../vendor/three/three.module.js';
import { addContact } from './contact.js';
import { addDaylight } from './daylight.js';
import { solidStretches, wallFrame } from './walls.js';

const CELL = 0.15; // metres per pixel of the lamp map
const MARGIN = 4; // how far light can spill out into the garden
const REACH = 7; // lamps are not worth counting beyond this
const SPREAD = 0.25; // a lamp is not a point, so its shadows have soft edges
const FILL = 0.35; // light that bounces around inside a room with a lamp
const MIN_AREA = 2; // smaller corners get no lamp of their own

let home = null; // the house, kept until the lamps are first needed

const middle = ([x0, x1, y0, y1]) => [(x0 + x1) / 2, (y0 + y1) / 2];
const area = ([x0, x1, y0, y1]) => (x1 - x0) * (y1 - y0);
const holds = ([x0, x1, y0, y1], x, y) => x > x0 && x < x1 && y > y0 && y < y1;

// Every surface shares these values, so changing one here changes the whole scene.
const shared = {
  lampMap: { value: null },
  lampOrigin: { value: new THREE.Vector2() },
  lampSize: { value: new THREE.Vector2(1, 1) },
  lampHeight: { value: 2.3 },
  lampColor: { value: new THREE.Color('#ffd6a8') },
  lampPower: { value: 0 },
};

const shade = new THREE.MeshStandardMaterial({ color: '#f6f1e6', roughness: 0.6, emissive: '#ffd9a8', emissiveIntensity: 0 });

// Glowing parts of the furniture's own lamps, with how bright each is by day.
const glowing = new Map();

// Makes a lamp part shine brighter in the evening. It lights nothing around it:
// the ceiling lamps above already light every room.
export function shineAtNight(material) {
  glowing.set(material, material.emissiveIntensity);
  shine(material, material.emissiveIntensity);
}

function shine(material, byDay) {
  material.emissiveIntensity = byDay * (0.4 + shared.lampPower.value * 2.6);
}

// Patches of lamp light painted on a wall. They are gone by day.
const fading = new Map();

export function fadeWithLamps(material, most) {
  fading.set(material, most);
  fade(material, most);
}

function fade(material, most) {
  material.color.setScalar(most * shared.lampPower.value);
  material.visible = shared.lampPower.value > 0;
}

// Thin curtains glow softly where daylight comes through them. The environment says how much.
const sunlit = new Map();
let day = 1;

export function shineByDay(material, most) {
  sunlit.set(material, most);
  material.emissiveIntensity = most * day;
}

export function setDayGlow(amount) {
  day = amount;
  for (const [material, most] of sunlit) material.emissiveIntensity = most * day;
}

// One lamp in the middle of each part of each room.
export function lampsOf(floor) {
  return floor.rooms.flatMap(room => room.rects.filter(r => area(r) >= MIN_AREA).map(r => {
    const [x, y] = middle(r);
    return { x, y, room };
  }));
}

// The fitting on the ceiling. It only looks bright; the lamp map does the lighting.
export function lampFitting(lamp, ceiling) {
  shared.lampHeight.value = ceiling - 0.1;
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.06, 32), shade);
  mesh.position.set(lamp.x, ceiling - 0.03, -lamp.y);
  return mesh;
}

// 0 is off, 1 is a normal evening.
export function setLampPower(power) {
  // Most visits start in daylight, so the slow part waits for the first evening.
  if (power > 0 && !shared.lampMap.value) bakeLampMap(home);
  shared.lampPower.value = power;
  shade.emissiveIntensity = power * 1.6;
  for (const [material, byDay] of glowing) shine(material, byDay);
  for (const [material, most] of fading) fade(material, most);
}

// Everything light cannot pass: walls and doors, but not windows and arches.
function blockers(floor) {
  return floor.walls.flatMap(wall => {
    const f = wallFrame(wall);
    const doors = f.openings.filter(o => o.type === 'door' || o.type === 'double').map(o => [o.from, o.to]);
    return [...solidStretches(f), ...doors].map(([from, to]) => f.rect(from, to, f.c[0], f.c[1]));
  });
}

// Whether the straight line between two plan points crosses a rectangle.
// `enter` and `leave` are how far along the line it is inside, first by x, then by y.
// This runs a million times, so it is written out plainly and makes no arrays.
function crosses(rect, ax, ay, bx, by) {
  const stepX = bx - ax || 1e-9; // never zero, so the divisions below are safe
  const stepY = by - ay || 1e-9;
  const x0 = (rect[0] - ax) / stepX;
  const x1 = (rect[1] - ax) / stepX;
  const y0 = (rect[2] - ay) / stepY;
  const y1 = (rect[3] - ay) / stepY;
  const enter = Math.max(0, Math.min(x0, x1), Math.min(y0, y1));
  const leave = Math.min(1, Math.max(x0, x1), Math.max(y0, y1));
  return enter < leave;
}

// The share of a lamp (0 to 1) that can be seen from a plan point.
function visiblePart(lamp, x, y) {
  let seen = 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const clear = !lamp.near.some(r => crosses(r, x, y, lamp.x + dx * SPREAD, lamp.y + dy * SPREAD));
    if (clear) seen += 0.25;
  }
  return seen;
}

// What one pixel stores: [amount of light, x and y distance to where it comes from].
function lightAt(floor, lamps, x, y) {
  const room = floor.rooms.find(r => r.rects.some(rect => holds(rect, x, y)));
  let total = 0;
  let dx = 0;
  let dy = 0;
  for (const lamp of lamps) {
    const d = Math.hypot(lamp.x - x, lamp.y - y);
    if (d > REACH) continue;
    const light = (visiblePart(lamp, x, y) + (lamp.room === room ? FILL : 0)) * (1 - d / REACH) / (1 + d * d * 0.05);
    total += light;
    dx += light * (lamp.x - x);
    dy += light * (lamp.y - y);
  }
  return total ? [total, dx / total, dy / total] : [0, 0, 0];
}

function bakeLampMap(house) {
  const [floor] = house.floors; // there is one floor; a second would need its own map
  const width = Math.ceil((house.site.width + 2 * MARGIN) / CELL);
  const height = Math.ceil((house.site.depth + 2 * MARGIN) / CELL);
  const walls = blockers(floor);
  const lamps = lampsOf(floor).map(lamp => ({
    ...lamp,
    near: walls.filter(r => Math.hypot(Math.max(r[0] - lamp.x, 0, lamp.x - r[1]), Math.max(r[2] - lamp.y, 0, lamp.y - r[3])) < REACH),
  }));
  const data = new Uint16Array(width * height * 4);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const x = (i + 0.5) * CELL - MARGIN;
      const y = (j + 0.5) * CELL - MARGIN;
      if (walls.some(r => holds(r, x, y))) continue;
      const light = lightAt(floor, lamps, x, y);
      light.forEach((v, k) => { data[(j * width + i) * 4 + k] = THREE.DataUtils.toHalfFloat(v); });
    }
  }
  const map = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  shared.lampMap.value = map;
  shared.lampOrigin.value.set(-MARGIN, -MARGIN);
  shared.lampSize.value.set(width * CELL, height * CELL);
}

const DECLARE = /* glsl */`
uniform sampler2D lampMap;
uniform vec2 lampOrigin;
uniform vec2 lampSize;
uniform float lampHeight;
uniform vec3 lampColor;
uniform float lampPower;
`;

// Runs for every pixel, after Three.js has added up its own lights.
const ADD_LAMPS = /* glsl */`
if (lampPower > 0.0) {
  vec3 spot = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
  vec3 facing = inverseTransformDirection(normal, viewMatrix);
  // Look a little in front of the surface, so a wall reads its own room's light.
  vec2 plan = vec2(spot.x, -spot.z) + 0.16 * vec2(facing.x, -facing.z);
  vec4 lamp = texture2D(lampMap, (plan - lampOrigin) / lampSize);
  vec3 toLamp = vec3(lamp.g, lampHeight - spot.y, -lamp.b);
  float away = length(toLamp);
  float straight = max(dot(facing, toLamp) / away, 0.0);
  float light = lamp.r * (0.4 + 0.6 * straight) * 8.5 / (7.0 + away * away);
  light *= 1.3 / (1.0 + 0.55 * light); // where many lamps meet, stop short of glaring
  reflectedLight.indirectDiffuse += contact * lampPower * light * lampColor * material.diffuseColor;
}
`;

// Teaches one material about the lamp map and, for the day, the daylight in the rooms.
export function addLampLight(shader) {
  addDaylight(shader);
  addContact(shader); // after daylight, because it darkens whatever light that found
  Object.assign(shader.uniforms, shared);
  shader.fragmentShader = DECLARE + shader.fragmentShader.replace('#include <lights_fragment_end>',
    `#include <lights_fragment_end>\n${ADD_LAMPS}`);
}

// Three.js calls `onBeforeCompile` on every material before first use. Setting it on the
// class, not on one material, lights everything, including furniture added later.
export function startLamps(house) {
  home = house;
  THREE.MeshStandardMaterial.prototype.onBeforeCompile = addLampLight;
}
