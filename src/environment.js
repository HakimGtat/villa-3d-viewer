// Everything around the house: sky, sun, moon and the light for a given hour.
import * as THREE from '../vendor/three/three.module.js';
import { RoomEnvironment } from '../vendor/three/jsm/environments/RoomEnvironment.js';
import { ContactShadows } from './contact.js';
import { daylight } from './daylight.js';
import { Garden } from './garden.js';
import { setDayGlow, setLampPower, startLamps } from './lamps.js';
import { Sky } from './sky.js';

// The look of the day at a few chosen hours; anything between is a blend.
//   day, dusk, night: share of each sky photo     tint: colours the photos
//   top, low: sky colours overhead and at the horizon, which also colour the soft light
//   sun: its colour     power: sunlight     fill: soft light from the sky     lamps: 0 off, 1 on
const DAY = [
  { hour: 5, day: 0, dusk: 0.4, night: 0.6, tint: '#8a90a8', top: '#1b2a4a', low: '#5b5f7e', sun: '#ff9d6b', power: 0, fill: 0.7, lamps: 0.8 },
  { hour: 6, day: 0, dusk: 1, night: 0, tint: '#ffe6d6', top: '#6a80a6', low: '#e0b49c', sun: '#ffb487', power: 1.6, fill: 0.75, lamps: 0.4 },
  { hour: 7.5, day: 0.7, dusk: 0.3, night: 0, tint: '#ffeedd', top: '#93b2d6', low: '#f0e0cc', sun: '#ffcc98', power: 3, fill: 0.9, lamps: 0 },
  { hour: 10, day: 1, dusk: 0, night: 0, tint: '#ffffff', top: '#a3c0e0', low: '#e4ebf0', sun: '#fff0dc', power: 4.2, fill: 1, lamps: 0 },
  { hour: 15, day: 1, dusk: 0, night: 0, tint: '#ffffff', top: '#a3c0e0', low: '#e4ebf0', sun: '#fff1de', power: 4.4, fill: 1, lamps: 0 },
  { hour: 17, day: 1, dusk: 0, night: 0, tint: '#fff2e0', top: '#9fb8d6', low: '#f0e4d2', sun: '#ffdcae', power: 4.2, fill: 0.9, lamps: 0 },
  { hour: 18.5, day: 0.65, dusk: 0.35, night: 0, tint: '#ffd9b4', top: '#94a3bf', low: '#f3cfa6', sun: '#ffb878', power: 4.4, fill: 0.8, lamps: 0.15 },
  { hour: 19.5, day: 0, dusk: 1, night: 0, tint: '#e3ede6', top: '#7c98b8', low: '#d6c0bb', sun: '#ffb184', power: 1.7, fill: 0.8, lamps: 0.55 },
  { hour: 20.25, day: 0, dusk: 0.8, night: 0.2, tint: '#90a8b4', top: '#4a6a96', low: '#8d9cb4', sun: '#ff8550', power: 0, fill: 0.7, lamps: 0.9 },
  { hour: 21.5, day: 0, dusk: 0, night: 1, tint: '#9c958f', top: '#232d47', low: '#414b63', sun: '#8fa9e0', power: 0, fill: 0.6, lamps: 1 },
  { hour: 23, day: 0, dusk: 0, night: 1, tint: '#7b7672', top: '#1a2338', low: '#343e54', sun: '#8fa9e0', power: 0, fill: 0.55, lamps: 1 },
];
const COLORS = ['tint', 'top', 'low', 'sun'];
const SUNRISE = 5.6;
const SUNSET = 20;
const HIGHEST = 58; // degrees above the horizon at midday
const MOON = { color: '#b4c0da', power: 0.75, direction: new THREE.Vector3(-0.55, 0.66, 0.5).normalize() };
const RENEW = 0.12; // seconds between updates of the reflections while the time slider moves
const BRIGHTER = 1.5; // the photos cannot hold how bright a real sky is
const SKYLIGHT = 1.5; // brightness of the sky as the rooms see it
// The camera's exposure in a room, in the garden and above the open house. It drifts from
// one to the other, as eyes do when you step outside.
const EXPOSURE = { room: 2.6, garden: 1.05, above: 1.5 };
const PLEASANT = 0.44; // the average brightness a room should appear to have
const ADAPT = 2.5; // how fast, per second
const WHITE_BALANCE = new THREE.Color(1.07, 1, 0.87); // a camera set for indoors warms the blue skylight
const EYE = 1.5; // height the indoor reflections are seen from

const ramp = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const area = ([x0, x1, y0, y1]) => (x1 - x0) * (y1 - y0);

// The blend of the two rows of DAY around an hour.
function lookAt(hour) {
  const next = Math.max(1, DAY.findIndex(row => row.hour >= hour));
  const [a, b] = [DAY[next - 1], DAY[next]];
  const t = THREE.MathUtils.clamp((hour - a.hour) / (b.hour - a.hour), 0, 1);
  const look = {};
  for (const key of Object.keys(a)) {
    look[key] = COLORS.includes(key) ? new THREE.Color(a[key]).lerp(new THREE.Color(b[key]), t) : mix(a[key], b[key], t);
  }
  return look;
}

// Rises on the left of the drawing, passes in front of the house and sets on the right.
function sunDirection(hour) {
  const day = (hour - SUNRISE) / (SUNSET - SUNRISE);
  const height = THREE.MathUtils.degToRad(Math.max(3, Math.sin(day * Math.PI) * HIGHEST));
  const round = day * Math.PI;
  return new THREE.Vector3(-Math.cos(round) * Math.cos(height), Math.sin(height), Math.cos(height) * (0.35 + 0.4 * Math.sin(round))).normalize();
}

function makeSun(center) {
  const sun = new THREE.DirectionalLight('#ffffff', 1);
  sun.target.position.copy(center);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 110 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 3;
  return sun;
}

export class Environment {
  constructor(scene, renderer, house) {
    this.scene = scene;
    this.renderer = renderer;
    this.walking = false;
    this.wait = 0;
    const { width, depth } = house.site;
    this.center = new THREE.Vector3(width / 2, 0, -depth / 2);

    this.rooms = house.floors.flatMap(f => f.rooms);
    this.doorways = house.floors.flatMap(f => f.patches ?? []);
    this.lastRoom = undefined;
    this.exposure = EXPOSURE.above;
    startLamps(house);
    daylight.start(house, () => { this.roomStale = true; });
    this.garden = new Garden(scene, house);
    this.sky = new Sky(() => { this.stale = true; });
    this.sky.position.copy(this.center);
    this.fill = new THREE.HemisphereLight('#ffffff', '#d9cdb9', 1);
    this.sun = makeSun(this.center);
    scene.add(this.sky, this.fill, this.sun, this.sun.target);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.studio = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.setUpRoomCamera(house);
    const contact = new ContactShadows(renderer, scene, house.site);
    // The engine calls this just before drawing, whenever something has moved.
    scene.userData.mirror = (...a) => this.mirror(...a);
    scene.userData.moved = () => {
      const furniture = [];
      scene.traverseVisible(o => { if (o.userData.standsOnFloor) furniture.push(o); });
      contact.update(furniture);
    };
    this.setTime(15);
    this.renewReflections();
  }

  // Shiny things indoors reflect a real picture of the biggest room, taken from its middle.
  setUpRoomCamera(house) {
    const [x0, x1, y0, y1] = house.floors[0].rooms.flatMap(r => r.rects).sort((a, b) => area(b) - area(a))[0];
    const target = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
    this.roomCamera = new THREE.CubeCamera(0.2, 300, target);
    this.roomCamera.position.set((x0 + x1) / 2, EYE, -(y0 + y1) / 2);
    this.scene.add(this.roomCamera);
  }

  setTime(hour) {
    this.time = hour;
    const look = lookAt(hour);
    this.look = look;
    this.placeSun(hour, look);
    this.paintSky(look);
    this.balance();
    setLampPower(look.lamps);
    setDayGlow(look.fill * (1 - this.dark) * (1 - look.dusk * 0.6));
    this.stale = this.roomStale = true;
    daylight.setSun(this.sun.position.clone().sub(this.center).normalize());
  }

  // One light plays both parts: the moon takes over once the sun has faded to nothing.
  placeSun(hour, look) {
    const night = hour < SUNRISE || hour > 20.25;
    const direction = night ? MOON.direction : sunDirection(hour);
    this.dark = Math.max(ramp(hour, 20, 21.5), 1 - ramp(hour, 5, 6));
    this.sun.position.copy(this.center).addScaledVector(direction, 55);
    this.sun.color.copy(night ? new THREE.Color(MOON.color) : look.sun);
    this.sunPower = night ? MOON.power * Math.max(ramp(hour, 20.25, 21.2), 1 - ramp(hour, 5, SUNRISE)) : look.power;
    this.sky.face(direction);
    this.sky.values.sunDirection.value.copy(direction);
  }

  paintSky(look) {
    const v = this.sky.values;
    this.sky.setPhotos({ day: look.day, dusk: look.dusk, night: look.night });
    v.top.value.copy(look.top);
    v.low.value.copy(look.low);
    v.tint.value.copy(look.tint).multiplyScalar(BRIGHTER);
    v.sunColor.value.copy(look.sun);
    v.glow.value = Math.min(1, look.power / 3) * 0.6;
    // Far hills fade into the colour of the air at the horizon.
    v.horizon.value.copy(look.low).multiply(look.tint).multiplyScalar(mix(0.95, 0.5, this.dark));
    this.garden.setHaze(v.horizon.value);
    this.fill.color.copy(look.low).lerp(look.top, 0.5).lerp(new THREE.Color('#ffffff'), 0.6 - 0.2 * this.dark);
    // At night the garden is lit by blue moonlight, and by day light bounces off warm ground.
    this.groundLight = new THREE.Color('#cfc6b4').lerp(new THREE.Color('#4f5f86'), this.dark);
  }

  // Indoors the sky is hidden by the roof, so the daylight picture takes over there.
  balance() {
    const { fill, lamps } = this.look;
    this.sky.values.ground.value.copy(this.garden.backdrop).multiply(this.fill.color).multiplyScalar(mix(1, 0.35, this.dark));
    this.fill.groundColor.copy(this.groundLight);
    this.sun.intensity = this.sunPower;
    this.scene.userData.glowFrom = mix(2.8, 1.3, lamps); // see bloom in engine.js
    // On foot the eye gets used to the dark, so evenings outside stay calmer.
    const evening = lamps * (this.walking ? 0.5 : this.roofed ? 0.42 : 0.15);
    this.fill.intensity = fill * (1 - evening) * 1.15;
    const skylight = this.fill.color.clone().multiply(WHITE_BALANCE).multiplyScalar(SKYLIGHT * fill * (1 - evening));
    const sunlight = this.sun.color.clone().multiplyScalar(this.sunPower / Math.PI);
    daylight.setStrength(skylight, sunlight, this.walking || this.roofed ? 1 : 0);
    this.scene.environment = (this.walking ? this.room?.texture ?? this.studio : this.outdoors?.texture) ?? null;
    this.scene.environmentIntensity = this.walking ? 1 : 0.65;
  }

  renewReflections() {
    const old = this.outdoors;
    const alone = new THREE.Scene();
    alone.add(this.sky); // borrowed for a moment, then given back
    const at = this.sky.position.clone();
    this.sky.position.set(0, 0, 0);
    this.outdoors = this.pmrem.fromScene(alone, 0, 1, 420);
    this.sky.position.copy(at);
    this.scene.add(this.sky);
    old?.dispose();
    this.stale = false;
    this.balance();
  }

  // Photographs the room all around, for the reflections indoors.
  renewRoom() {
    const old = this.room;
    this.roomCamera.update(this.renderer, this.scene);
    this.room = this.pmrem.fromCubemap(this.roomCamera.renderTarget.texture);
    old?.dispose();
    this.roomStale = false;
    this.balance();
  }

  // walking: the visitor is inside, in first person.
  setWalking(walking) {
    this.walking = walking;
    this.roomStale = true;
    this.balance();
  }

  // The roof is on while the visitor looks from outside, so the rooms need their own light.
  setRoofed(on) {
    this.roofed = on;
    this.balance();
  }

  // Just before each picture: the wet street mirrors the house, and grass grows around the visitor.
  mirror(renderer, camera, fine) {
    this.garden.showLawn(camera, fine && (this.walking || !!this.roofed));
    this.garden.mirror(renderer, this.scene, camera, !!this.roofed && fine, mix(0.45, 1, Math.min(1, this.look.lamps * 2)));
  }

  // The engine hands over its camera, so trees can move out of its way.
  update(dt) {
    daylight.update(dt);
    this.wait -= dt;
    if (this.wait <= 0) {
      if (this.stale) this.renewReflections();
      else if (this.roomStale && this.walking && daylight.settled) this.renewRoom();
      this.wait = RENEW;
    }
    const { camera } = this.scene.userData;
    if (!camera) return;
    this.garden.update(dt, camera, this.walking);
    this.expose(dt, camera);
  }

  // Like a camera's light meter: opens up in dim rooms and closes down in bright ones.
  meter(room) {
    const key = `${this.rooms.indexOf(room)} ${daylight.version} ${this.time}`;
    if (key !== this.metered?.key) {
      const bright = daylight.brightnessOf(room);
      this.metered = { key, factor: bright ? THREE.MathUtils.clamp(PLEASANT / bright, 0.75, 2.2) : 1 };
    }
    return this.metered.factor;
  }

  expose(dt, { position }) {
    const [x, y] = [position.x, -position.z];
    const within = part => part.rects.some(r => x >= r[0] && x <= r[1] && y >= r[2] && y <= r[3]);
    // A doorway belongs to no room. The light setting stays as it was until the next one.
    const inside = this.rooms.find(within) ?? (this.doorways.some(within) ? this.lastRoom : undefined);
    this.lastRoom = inside;
    let goal = EXPOSURE[this.walking ? (inside ? 'room' : 'garden') : this.roofed ? 'garden' : 'above'];
    if (this.walking && inside) goal *= mix(this.meter(inside), 1, Math.min(1, this.look.lamps * 1.5)) * (1 - 0.32 * this.look.lamps); // lamps are brighter than daylight in a corner
    else goal *= 1 + 0.2 * this.look.dusk; // the low sun hardly lights the ground
    this.exposure += (goal - this.exposure) * Math.min(1, dt * ADAPT);
    this.renderer.toneMappingExposure = this.exposure;
  }
}
