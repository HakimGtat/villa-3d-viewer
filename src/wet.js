// Rain on the street and the paving, which mirrors the house. The mirror picture is the
// house drawn once more, upside down and at half size, so it is only made while the finished
// house is seen from outside (see Garden.mirror).
import * as THREE from '../vendor/three/three.module.js';

const SHARE = 0.5; // of the size of the main picture

const shared = {
  mirrorMap: { value: null },
  mirrorMatrix: { value: new THREE.Matrix4() },
  wet: { value: 0 },
};

// Makes a level surface wet. `film` is how much the whole surface mirrors, `pools` how much
// standing water it has. `before` is another change to the same shader.
export function wetShader(film, pools, before) {
  return shader => {
    before?.(shader);
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = `uniform mat4 mirrorMatrix;\nvarying vec4 vMirror;\nvarying vec3 vWet;\n${shader.vertexShader}`
      .replace('#include <project_vertex>', `#include <project_vertex>
        vWet = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vMirror = mirrorMatrix * vec4(vWet, 1.0);`);
    shader.fragmentShader = `uniform sampler2D mirrorMap;\nuniform float wet;\nvarying vec4 vMirror;\nvarying vec3 vWet;
      float wetGrain(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        #define H(q) fract(sin(dot(q, vec2(12.99, 78.23))) * 43758.5)
        return mix(mix(H(i), H(i + vec2(1.0, 0.0)), f.x), mix(H(i + vec2(0.0, 1.0)), H(i + vec2(1.0)), f.x), f.y);
      }
      ${shader.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
        vec2 wp = vWet.xz;
        float wide = 0.62 * wetGrain(wp * vec2(0.16, 0.3) + 3.7) + 0.38 * wetGrain(wp * vec2(0.5, 0.8));
        float pool = ${pools.toFixed(2)} * smoothstep(0.47, 0.53, wide);
        diffuseColor.rgb *= 1.0 - wet * (0.25 + 0.4 * pool);`)
      .replace('#include <tonemapping_fragment>', `
        if (wet > 0.0 && vMirror.w > 0.0) {
          vec2 at = vMirror.xy / vMirror.w;
          float far = length(vViewPosition);
          float rough = 1.0 - pool;
          vec2 shake = vec2(wetGrain(wp * 5.0) - 0.5, wetGrain(wp * vec2(4.0, 7.0) + 9.0) - 0.5);
          at += shake * vec2(0.4, 1.4) * (0.0012 + 0.006 * rough);
          vec3 seen = vec3(0.0);
          for (int i = -3; i <= 3; i++) seen += texture2D(mirrorMap, clamp(at + vec2(0.0, float(i) * 0.016 * rough), 0.002, 0.998)).rgb;
          float slant = 1.0 - abs(dot(normalize(vViewPosition), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
          float shine = mix(${film.toFixed(2)} * (0.35 + 0.65 * wetGrain(wp * 1.7)), 0.92, pool) * (0.18 + 0.82 * pow(slant, 3.0));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, seen / 7.0, wet * shine);
        }
        #include <tonemapping_fragment>`);
  };
}

export class Mirror {
  constructor(level) {
    this.level = level;
    this.camera = new THREE.PerspectiveCamera();
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 });
  }

  // Draws `scene` as the water at this.level mirrors it. `hidden`: what to leave out.
  draw(renderer, scene, camera, hidden) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()).multiplyScalar(SHARE).floor();
    if (this.target.width !== size.x || this.target.height !== size.y) this.target.setSize(size.x, size.y);
    const { level, camera: mine } = this;
    camera.updateMatrixWorld();
    // The same view from under the water, looking up.
    const flip = v => { v.y = 2 * level - v.y; return v; };
    const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const ahead = new THREE.Vector3(0, 0, -1).applyMatrix4(camera.matrixWorld);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    mine.position.copy(flip(eye));
    mine.up.set(up.x, -up.y, up.z).negate();
    mine.lookAt(flip(ahead));
    mine.near = camera.near;
    mine.far = camera.far;
    mine.updateMatrixWorld();
    mine.projectionMatrix.copy(camera.projectionMatrix);
    shared.mirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(mine.projectionMatrix).multiply(mine.matrixWorldInverse);

    // Cut off everything below the water by tilting the near side of the view (Lengyel's method).
    const water = new THREE.Plane(new THREE.Vector3(0, 1, 0), -level).applyMatrix4(mine.matrixWorldInverse);
    const plane = new THREE.Vector4(water.normal.x, water.normal.y, water.normal.z, water.constant);
    const p = mine.projectionMatrix;
    const q = new THREE.Vector4((Math.sign(plane.x) + p.elements[8]) / p.elements[0], (Math.sign(plane.y) + p.elements[9]) / p.elements[5], -1, (1 + p.elements[10]) / p.elements[14]);
    plane.multiplyScalar(2 / plane.dot(q));
    p.elements[2] = plane.x;
    p.elements[6] = plane.y;
    p.elements[10] = plane.z + 1;
    p.elements[14] = plane.w;
    mine.projectionMatrixInverse.copy(p).invert();

    const were = hidden.map(o => o.visible);
    hidden.forEach(o => { o.visible = false; });
    const wet = shared.wet.value;
    shared.wet.value = 0; // water does not mirror itself
    shared.mirrorMap.value = null;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, mine);
    renderer.setRenderTarget(null);
    shared.mirrorMap.value = this.target.texture;
    shared.wet.value = wet;
    hidden.forEach((o, i) => { o.visible = were[i]; });
  }

  setWet(amount) { shared.wet.value = amount; }
}
