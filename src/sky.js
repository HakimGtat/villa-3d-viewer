// The sky: three real panorama photos (day, dusk, night), blended for the hour.
// Until the photos arrive, or if they never do, a plain colour gradient stands in.
import * as THREE from '../vendor/three/three.module.js';

const SHOWN = 1152 / 2048; // the photos keep this share of a full panorama: all sky, a strip of ground

// Where the brightest spot sits in each photo, from 0 (left edge) to 1 (right edge).
// tools/sky.py prints these.
const BRIGHT = { day: 0.607, dusk: 0.606, night: 0.6 };
const NAMES = Object.keys(BRIGHT);

const VERTEX = /* glsl */`
varying vec3 look;
void main() {
  look = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = /* glsl */`
uniform sampler2D day, dusk, night;
uniform vec3 share;  // how much of each photo
uniform vec3 turn;   // how far each is turned round
uniform vec3 top, low, ground, tint;
uniform vec3 horizon; // the colour of the far hills and the air in front of them
uniform vec3 sunColor, sunDirection;
uniform float glow;
varying vec3 look;

vec3 photo(sampler2D picture, float turned, vec3 d) {
  float across = atan(d.z, d.x) / 6.2831853 + 0.5 + turned;
  float down = 0.5 - asin(clamp(d.y, -1.0, 1.0)) / 3.1415927;
  return texture2D(picture, vec2(across, 1.0 - down / ${SHOWN})).rgb;
}

void main() {
  vec3 d = normalize(look);
  float total = share.x + share.y + share.z;
  // Skies can be mixed, but two mixed tree lines look like ghosts. So near the horizon
  // the photo with the biggest share takes over almost completely.
  vec3 strong = pow(share, vec3(9.0));
  strong *= total / max(strong.x + strong.y + strong.z, 1e-9);
  vec3 part = mix(strong, share, smoothstep(0.2, 0.5, d.y));
  vec3 color = mix(low, top, pow(max(d.y, 0.0), 0.55)) * (1.0 - total);
  if (share.x > 0.0) color += part.x * photo(day, turn.x, d);
  if (share.y > 0.0) color += part.y * photo(dusk, turn.y, d);
  if (share.z > 0.0) color += part.z * photo(night, turn.z, d);
  // The evening clouds are thinned out: the architect's evenings have a calm, clear sky.
  color = mix(color, mix(low, top, pow(max(d.y, 0.0), 0.55)), 0.62 * share.y);
  color *= tint;
  float near = max(dot(d, sunDirection), 0.0);
  color += sunColor * glow * (0.25 * pow(near, 8.0) + 1.2 * pow(near, 90.0));
  // The land hides everything below the horizon. Haze lies just above it.
  color = mix(color, horizon, 0.55 * smoothstep(0.16, 0.0, d.y));
  gl_FragColor = vec4(mix(color, ground, smoothstep(0.0, -0.05, d.y)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sky extends THREE.Mesh {
  // `loaded` is called each time a photo arrives.
  constructor(loaded) {
    const values = { day: null, dusk: null, night: null, glow: 0 };
    for (const key of ['share', 'turn', 'sunDirection']) values[key] = new THREE.Vector3();
    for (const key of ['top', 'low', 'ground', 'horizon', 'tint', 'sunColor']) values[key] = new THREE.Color();
    const uniforms = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }]));
    const material = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT });
    super(new THREE.SphereGeometry(1, 48, 32), material);
    this.loaded = loaded;
    this.photos = {}; // name -> 'loading' | 'ready' | 'failed'
    this.scale.setScalar(330);
    this.frustumCulled = false;
    this.renderOrder = -2;
    this.raycast = () => {};
    this.userData.noAO = true;
  }

  get values() { return this.material.uniforms; }

  // Each photo is downloaded the first time its hour comes round.
  load(name) {
    if (this.photos[name]) return;
    this.photos[name] = 'loading';
    new THREE.TextureLoader().loadAsync(`sky/${name}.webp`).then(picture => {
      picture.colorSpace = THREE.SRGBColorSpace;
      picture.wrapS = THREE.RepeatWrapping;
      picture.generateMipmaps = false; // they would show as a seam where the photo's ends meet
      picture.minFilter = THREE.LinearFilter;
      this.values[name].value = picture;
      this.photos[name] = 'ready';
      this.setPhotos(this.wanted);
      this.loaded();
    }).catch(() => {
      this.photos[name] = 'failed';
      console.warn(`Could not load the ${name} sky; using plain colours.`);
    });
  }

  // `wanted` is the share of each photo, such as { day: 0.6, dusk: 0.4 }.
  setPhotos(wanted) {
    this.wanted = wanted;
    for (const name of NAMES) if (wanted[name]) this.load(name);
    this.values.share.value.fromArray(NAMES.map(name => (this.photos[name] === 'ready' ? wanted[name] ?? 0 : 0)));
  }

  // Turns every photo so that its bright spot lies towards `direction`.
  face(direction) {
    const across = Math.atan2(direction.z, direction.x) / (2 * Math.PI) + 0.5;
    this.values.turn.value.fromArray(NAMES.map(name => BRIGHT[name] - across));
  }
}
