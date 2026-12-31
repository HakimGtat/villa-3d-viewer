// The drawing machinery: renderer, label layer, post-processing and picture quality.
import * as THREE from '../vendor/three/three.module.js';
import { CSS2DRenderer } from '../vendor/three/jsm/renderers/CSS2DRenderer.js';
import { EffectComposer } from '../vendor/three/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from '../vendor/three/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from '../vendor/three/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/jsm/postprocessing/OutputPass.js';

// From best to fastest. `ao` is the soft darkening in corners, `bloom` the faint glow
// around lamps and sunlit windows. The levels with `ao` also mirror the house in the wet street.
const LEVELS = [
  { pixelRatio: 2, ao: true, bloom: true, shadow: 4096 },
  { pixelRatio: 1.5, ao: true, bloom: true, shadow: 2048 },
  { pixelRatio: 1.25, ao: false, bloom: false, shadow: 2048 },
  { pixelRatio: 1, ao: false, bloom: false, shadow: 1024 },
];
const BLOOM = { strength: 0.06, radius: 0.5 };
const CONTRAST = 1.36;
const WHITE = 1.12; // lets white walls reach white instead of light grey
const COLOR = 1.14;
const CORNERS = 0.16; // how much darker the corners of the picture are, as with a real lens
const SLOW = 1 / 40; // seconds per frame that count as too slow
const SAMPLE = 45; // frames measured before deciding
const SETTLE = 1.5; // seconds to ignore after a change, while shaders and textures load

function createRenderer() {
  try {
    return new THREE.WebGLRenderer({ antialias: false });
  } catch {
    throw new Error('This browser could not start 3D graphics (WebGL). Try updating the browser, turning on hardware acceleration in its settings, or opening the page on another device.');
  }
}

// Measures frames and says when they are too slow. It only ever asks to step down:
// stepping back up would make the picture flicker between two levels.
class SpeedCheck {
  constructor() { this.restart(); }

  restart() {
    this.times = [];
    this.settled = 0;
  }

  tooSlow(now) {
    const dt = (now - (this.last ?? now)) / 1000;
    this.last = now;
    if (dt <= 0 || dt > 0.5) return false; // a hidden tab or a pause, not a slow frame
    this.settled += dt;
    if (this.settled < SETTLE) return false;
    this.times.push(dt);
    if (this.times.length < SAMPLE) return false;
    // The middle value ignores a few hiccups that an average would not.
    const middle = this.times.sort((a, b) => a - b)[SAMPLE >> 1];
    this.times = [];
    return middle > SLOW;
  }
}

export class Engine {
  constructor(stage) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 420);
    this.scene.userData.camera = this.camera; // for scenery that reacts to the viewpoint
    const renderer = createRenderer();
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Shadows are redrawn only when something moved; see shadowsChanged().
    renderer.shadowMap.autoUpdate = false;
    // Bright windows roll off softly to white, the way film does. See also createFinish().
    renderer.toneMapping = THREE.AgXToneMapping;
    stage.append(renderer.domElement);
    this.renderer = renderer;

    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'labels-layer';
    stage.append(this.labels.domElement);

    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.gtao = this.createAO();
    this.composer.addPass(this.gtao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), BLOOM.strength, BLOOM.radius, 1);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.createFinish());

    this.aoWanted = true;
    this.speed = new SpeedCheck();
    this.setQuality('auto');
    addEventListener('resize', () => this.resize());
  }

  // The element that receives pointer events for the 3D view.
  get surface() { return this.labels.domElement; }

  createAO() {
    const gtao = new GTAOPass(this.scene, this.camera, 1, 1);
    gtao.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.4, thickness: 0.8, scale: 1, samples: 16 });
    gtao.updatePdMaterial({ samples: 16, rings: 2, radius: 9, radiusExponent: 1.2 });
    gtao.blendIntensity = 0.9;
    this.smoothTwice(gtao);
    // This pass redraws the scene as solid shapes. Leave out glass, so corners behind a
    // window still darken, and anything that asks to be left out.
    const hide = gtao.overrideVisibility;
    gtao.overrideVisibility = () => {
      hide.call(gtao);
      this.scene.traverse(o => {
        if (o.userData.noAO || (o.material?.transparent && !o.material.depthWrite)) o.visible = false;
      });
    };
    return gtao;
  }

  // One round of smoothing leaves grain on curtains and thin things, so run two more.
  smoothTwice(gtao) {
    const draw = gtao.renderPass.bind(gtao);
    gtao.renderPass = (renderer, material, target, ...more) => {
      draw(renderer, material, target, ...more);
      if (material !== gtao.pdMaterial) return;
      const { tDiffuse } = material.uniforms;
      const first = tDiffuse.value;
      for (const [from, to] of [[target, gtao.gtaoRenderTarget], [gtao.gtaoRenderTarget, target]]) {
        tDiffuse.value = from.texture;
        draw(renderer, material, to, ...more);
      }
      tDiffuse.value = first;
    };
  }

  // The last step: film-like colours, and corners a touch darker than the middle.
  createFinish() {
    const finish = new OutputPass();
    const read = 'gl_FragColor = texture2D( tDiffuse, vUv );';
    // AgX is a little pale on its own, so contrast and colour are lifted after it.
    const last = '#ifdef SRGB_TRANSFER';
    finish.material.fragmentShader = finish.material.fragmentShader.replace(last, `
      gl_FragColor.rgb = pow(max(gl_FragColor.rgb * ${WHITE}, 0.0), vec3(${CONTRAST}));
      gl_FragColor.rgb = max(mix(vec3(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722))), gl_FragColor.rgb, ${COLOR}), 0.0);
      ${last}`).replace(read,
      `${read}\nvec2 off = vUv - 0.5;\ngl_FragColor.rgb *= 1.0 - ${CORNERS} * smoothstep(0.1, 0.5, dot(off, off));`);
    return finish;
  }

  setAO(on) {
    this.aoWanted = on;
    this.gtao.enabled = on && LEVELS[this.level].ao;
  }

  // Quality

  // 'high' and 'low' stay put. 'auto' starts high (one step lower on touch screens)
  // and steps down if the device cannot keep up.
  setQuality(quality) {
    this.quality = quality;
    const touch = matchMedia('(pointer: coarse)').matches;
    this.setLevel(quality === 'low' ? LEVELS.length - 1 : quality === 'auto' && touch ? 1 : 0);
  }

  setLevel(level) {
    this.level = level;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, LEVELS[level].pixelRatio));
    this.setAO(this.aoWanted);
    this.bloom.enabled = LEVELS[level].bloom;
    this.resize();
    this.speed.restart();
  }

  // Checked at each draw, because the sun is added after the engine starts.
  fitShadowSize() {
    this.sun ??= this.scene.children.find(o => o.isDirectionalLight);
    const shadow = this.sun?.shadow;
    const size = LEVELS[this.level].shadow;
    if (!shadow || shadow.mapSize.x === size) return;
    shadow.mapSize.set(size, size);
    shadow.map?.dispose();
    shadow.map = null; // Three.js makes a new one at the new size
    this.renderer.shadowMap.needsUpdate = true;
  }

  // Drawing

  resize() {
    const w = document.documentElement.clientWidth;
    const h = document.documentElement.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.labels.setSize(w, h);
  }

  // Sums up where every shadow-casting thing is. A different sum means one of them
  // moved, appeared, vanished or changed shape, so the shadows are out of date.
  shadowsChanged() {
    let sum = 0;
    const add = o => {
      if (!o.visible) return;
      if (o.castShadow) {
        const e = o.matrixWorld.elements;
        const id = o.geometry?.id ?? 1;
        sum += id * 0.618 + (e[12] * 3.1 + e[13] * 5.3 + e[14] * 7.7 + e[0] * 11.9 + e[8] * 13.7 + e[5] * 17.3) * (1 + (o.id % 97) * 0.01);
      }
      for (const child of o.children) add(child);
    };
    this.scene.updateMatrixWorld();
    add(this.scene);
    const changed = sum !== this.shadowSum;
    this.shadowSum = sum;
    return changed;
  }

  draw() {
    this.fitShadowSize();
    if (this.shadowsChanged()) {
      this.scene.userData.moved?.();
      this.renderer.shadowMap.needsUpdate = true;
    }
    // How bright something must be to glow. The environment lowers it for the evening.
    this.bloom.threshold = this.scene.userData.glowFrom ?? 2.8;
    this.scene.userData.mirror?.(this.renderer, this.camera, LEVELS[this.level].ao);
    this.composer.render();
  }

  render() {
    this.draw();
    this.labels.render(this.scene, this.camera);
    const slow = this.speed.tooSlow(performance.now());
    if (slow && this.quality === 'auto' && this.level < LEVELS.length - 1) this.setLevel(this.level + 1);
  }

  // The current picture at full quality, without labels or controls.
  snapshot() {
    const level = this.level;
    this.setLevel(0);
    this.renderer.setPixelRatio(2); // sharp even when the screen itself is not
    this.resize();
    this.draw();
    const picture = new Promise(done => this.renderer.domElement.toBlob(done, 'image/png'));
    this.setLevel(level);
    this.draw(); // changing size clears the canvas, so fill it again at once
    return picture;
  }
}
