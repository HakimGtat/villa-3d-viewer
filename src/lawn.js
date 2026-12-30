// Real blades of grass on the lawn, around whoever stands in the garden.
//
// One patch of tufts is drawn again and again wherever the camera goes: the graphics card
// moves every tuft to the copy of its place nearest to the viewer, so the grass stands still
// while the patch travels along. A small map says where the lawn is.
import * as THREE from '../vendor/three/three.module.js';
import { addLampLight } from './lamps.js';

const PATCH = 15; // metres across
const AHEAD = 5.2; // how far in front of the viewer its middle lies
const TUFTS = matchMedia('(pointer: coarse)').matches ? 0 : 15000;
const BLADES = 5;
const CELL = 0.1; // metres per pixel of the map
const HIGHEST = 5; // metres above the ground: from higher up the photo of grass is enough

// A few bent blades, one metre tall before the shader sizes them. Colours: dark at the root.
function tuft(random) {
  const [points, colors, faces] = [[], [], []];
  for (let b = 0; b < BLADES; b++) {
    const turn = random() * 6.283;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const [x, z] = [(random() - 0.5) * 1.6, (random() - 0.5) * 1.6];
    const tall = 0.65 + random() * 0.5;
    const lean = 0.15 + random() * 0.55;
    const wide = 0.07 + random() * 0.04;
    const n = points.length / 3;
    for (const [t, w] of [[0, 1], [0.55, 0.8], [1, 0]]) {
      const out = lean * tall * t * t;
      for (const side of w ? [-1, 1] : [0]) {
        points.push(x + cos * out - sin * side * w * wide, tall * t, z + sin * out + cos * side * w * wide);
        const light = 0.7 + 0.4 * t;
        colors.push(light * (1 + 0.1 * t), light, light * (1 - 0.12 * t));
      }
    }
    faces.push(n, n + 1, n + 3, n, n + 3, n + 2, n + 2, n + 3, n + 4);
  }
  return { points, colors, faces };
}

// White where grass grows. `area` is [x0, x1, y0, y1] in plan metres.
function lawnMap([x0, x1, y0, y1], bare) {
  const [w, h] = [Math.round((x1 - x0) / CELL), Math.round((y1 - y0) / CELL)];
  const data = new Uint8Array(w * h).fill(255);
  for (const [a, b, c, d] of bare) {
    for (let j = Math.max(0, Math.floor((c - y0) / CELL)); j < Math.min(h, Math.ceil((d - y0) / CELL)); j++) {
      const row = j * w;
      data.fill(0, row + Math.max(0, Math.floor((a - x0) / CELL)), row + Math.min(w, Math.max(0, Math.ceil((b - x0) / CELL))));
    }
  }
  const map = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  map.unpackAlignment = 1;
  map.needsUpdate = true;
  return map;
}

export class Lawn {
  // bare: plan rectangles without grass.
  constructor(group, area, bare, random) {
    if (!TUFTS) return;
    const { points, colors, faces } = tuft(random);
    const shape = new THREE.InstancedBufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    shape.setAttribute('normal', new THREE.Float32BufferAttribute(points.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    shape.setIndex(faces);
    shape.instanceCount = TUFTS;
    const spots = new Float32Array(TUFTS * 4);
    for (let i = 0; i < TUFTS; i++) spots.set([random() * PATCH, random() * PATCH, random() * 6.283, random()], i * 4);
    shape.setAttribute('spot', new THREE.InstancedBufferAttribute(spots, 4));

    this.eye = new THREE.Vector2();
    const uniforms = {
      lawnEye: { value: this.eye }, lawnMap: { value: lawnMap(area, bare) },
      lawnArea: { value: new THREE.Vector4(area[0], area[2], area[1] - area[0], area[3] - area[2]) },
    };
    const material = new THREE.MeshStandardMaterial({ color: '#63763a', roughness: 0.9, vertexColors: true, side: THREE.DoubleSide });
    material.onBeforeCompile = shader => {
      addLampLight(shader);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = `attribute vec4 spot;\nuniform vec2 lawnEye;\nuniform vec4 lawnArea;\nuniform sampler2D lawnMap;\nvarying float vTone;\n${shader.vertexShader}`
        .replace('#include <begin_vertex>', /* glsl */`
          vec2 place = spot.xy + ${PATCH}.0 * floor((lawnEye - spot.xy) / ${PATCH}.0 + 0.5);
          vec2 onMap = (place - lawnArea.xy) / lawnArea.zw;
          float grows = step(0.0, min(onMap.x, onMap.y)) * step(max(onMap.x, onMap.y), 1.0) * step(0.5, texture2D(lawnMap, onMap).r);
          float rim = smoothstep(${(PATCH / 2).toFixed(1)}, ${(PATCH * 0.3).toFixed(1)}, distance(place, lawnEye));
          float tall = (0.03 + 0.03 * spot.w) * grows * rim;
          mat2 turned = mat2(cos(spot.z), sin(spot.z), -sin(spot.z), cos(spot.z));
          vec3 transformed = vec3(0.0);
          transformed.xz = turned * position.xz * 0.055 * step(0.001, tall) + vec2(place.x, -place.y);
          transformed.y = position.y * tall;
          vTone = 0.72 + 0.5 * fract(spot.w * 7.3);`);
      shader.fragmentShader = `varying float vTone;\n${shader.fragmentShader}`
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTone;')
        // Both sides of a blade are lit like the ground it stands on.
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    material.customProgramCacheKey = () => 'lawn';
    this.mesh = new THREE.Mesh(shape, material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.raycast = () => {};
    this.mesh.visible = false;
    this.mesh.position.y = -0.05; // the land lies a little under the paving
    this.mesh.userData.noAO = this.mesh.userData.land = true;
    group.add(this.mesh);
  }

  // Called before each picture.
  follow(camera, on, ground) {
    if (!this.mesh) return;
    this.mesh.visible = on && camera.position.y - ground < HIGHEST;
    if (!this.mesh.visible) return;
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize();
    this.eye.set(camera.position.x + ahead.x * AHEAD, -camera.position.z - ahead.z * AHEAD);
  }
}
