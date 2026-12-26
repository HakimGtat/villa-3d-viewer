// Soft dark patches on the floor under and around furniture, so nothing seems to float.
//
// We photograph the furniture from just below, looking up. The lower a piece hangs over
// a spot, the darker that spot. The picture is then blurred and every floor and rug looks
// itself up in it. It is only taken again when something in the house has moved.
import * as THREE from '../vendor/three/three.module.js';
import { FullScreenQuad } from '../vendor/three/jsm/postprocessing/Pass.js';

const PIXELS = 48; // per metre
const ABOVE = 0.045; // rugs are thinner than this, and must not darken themselves
const REACH = 1; // things higher than this above the floor leave no mark
const SPREAD = 0.13; // metres that one round of blurring reaches

const shared = {
  contactMap: { value: null },
  contactSize: { value: new THREE.Vector2(1, 1) },
};

const nearness = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: /* glsl */`
    varying float height;
    void main() {
      vec4 world = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        world = instanceMatrix * world;
      #endif
      world = modelMatrix * world;
      height = world.y;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`,
  fragmentShader: /* glsl */`
    varying float height;
    void main() { gl_FragColor = vec4(exp(-4.0 * max(height - ${ABOVE}, 0.0)), 0.0, 0.0, 1.0); }`,
});

const blur = new THREE.ShaderMaterial({
  uniforms: { picture: { value: null }, stride: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D picture;
    uniform vec2 stride;
    varying vec2 at;
    void main() {
      float sum = 0.0;
      float weights = 0.0;
      for (int i = -6; i <= 6; i++) {
        float w = exp(-float(i * i) / 14.0);
        sum += w * texture2D(picture, at + stride * float(i) / 6.0).r;
        weights += w;
      }
      gl_FragColor = vec4(sum / weights, 0.0, 0.0, 1.0);
    }`,
});

export class ContactShadows {
  constructor(renderer, scene, { width, depth }) {
    this.renderer = renderer;
    this.scene = scene;
    const size = [Math.round(width * PIXELS), Math.round(depth * PIXELS)];
    const target = () => new THREE.WebGLRenderTarget(...size, { format: THREE.RedFormat, depthBuffer: true });
    this.targets = [target(), target()];
    // Looks straight up from the floor; `up` makes plan y run up the picture.
    this.camera = new THREE.OrthographicCamera(-width / 2, width / 2, depth / 2, -depth / 2, 0, REACH);
    this.camera.position.set(width / 2, ABOVE, -depth / 2);
    this.camera.up.set(0, 0, -1);
    this.camera.lookAt(width / 2, 1, -depth / 2);
    this.camera.updateMatrixWorld();
    this.quad = new FullScreenQuad(blur);
    this.steps = [[SPREAD / width, 0], [0, SPREAD / depth], [SPREAD * 1.6 / width, 0], [0, SPREAD * 1.6 / depth]];
    shared.contactMap.value = this.targets[0].texture;
    shared.contactSize.value.set(width, depth);
  }

  // Takes a new picture of `furniture`, the groups that stand on the floor.
  update(furniture) {
    const { renderer, targets } = this;
    const was = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
    const shadows = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false; // this picture has no use for them
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(targets[0]);
    renderer.clear();
    this.scene.overrideMaterial = nearness;
    const hidden = this.scene.children.filter(o => o.visible && !furniture.some(f => within(f, o)));
    hidden.forEach(o => { o.visible = false; });
    const siblings = furniture.flatMap(f => f.parent.children).filter(o => o.visible && !furniture.includes(o));
    siblings.forEach(o => { o.visible = false; });
    renderer.render(this.scene, this.camera);
    [...hidden, ...siblings].forEach(o => { o.visible = true; });
    this.scene.overrideMaterial = null;
    this.steps.forEach((step, i) => {
      blur.uniforms.picture.value = targets[i % 2].texture;
      blur.uniforms.stride.value.set(...step);
      renderer.setRenderTarget(targets[(i + 1) % 2]);
      this.quad.render(renderer);
    });
    renderer.setRenderTarget(was.target);
    renderer.setClearColor(was.color, was.alpha);
    renderer.shadowMap.needsUpdate = shadows;
  }
}

const within = (inner, outer) => {
  for (let o = inner; o; o = o.parent) if (o === outer) return true;
  return false;
};

const DECLARE = /* glsl */`
uniform sampler2D contactMap;
uniform vec2 contactSize;
`;

// Only level surfaces close to the floor are darkened, and only their soft light:
// direct sun has real shadows of its own.
// `contact` is used again by the lamps.
const APPLY = /* glsl */`
float contact = 1.0;
{
  vec3 ground = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
  if (ground.y < ${ABOVE} && inverseTransformDirection(normal, viewMatrix).y > 0.6) {
    contact = 1.0 - 0.8 * texture2D(contactMap, vec2(1.0 - ground.x / contactSize.x, -ground.z / contactSize.y)).r;
    irradiance *= contact;
    iblIrradiance *= contact;
    radiance *= contact;
  }
}
`;

export function addContact(shader) {
  Object.assign(shader.uniforms, shared);
  shader.fragmentShader = DECLARE + shader.fragmentShader.replace('#include <lights_fragment_end>',
    `${APPLY}\n#include <lights_fragment_end>`);
}
