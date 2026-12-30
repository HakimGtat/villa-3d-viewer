// Downloads the furniture models (.glb files) and fits them to a wanted size.
import * as THREE from '../../vendor/three/three.module.js';
import { GLTFLoader } from '../../vendor/three/jsm/loaders/GLTFLoader.js';
import { track } from './loading.js';
import { keepModel } from './surfaces.js';

const loader = new GLTFLoader();
const files = new Map();

// Each file is fetched once. Gives the untouched parts, or null if it failed.
export function loadModel(file) {
  if (!files.has(file)) {
    files.set(file, track(loader.loadAsync(`models/${file}.glb`).then(gltf => {
      const parts = partsOf(gltf.scene);
      keepModel(file, [...new Set(parts.map(p => p.material))]);
      return parts;
    }), `model ${file}`));
  }
  return files.get(file);
}

// Flattens the model to plain parts: [{ geometry, material }].
function partsOf(scene) {
  const parts = [];
  scene.updateMatrixWorld(true);
  scene.traverse(o => {
    if (o.isMesh) parts.push({ geometry: o.geometry.clone().applyMatrix4(o.matrixWorld), material: o.material });
  });
  return parts;
}

function boxOf(parts) {
  const box = new THREE.Box3();
  for (const { geometry } of parts) {
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox);
  }
  return box;
}

// Makes one side longer or shorter without stretching the ends: points near an end
// (table legs, sofa arms) only move, and just the middle part is stretched. Small
// changes are spread over everything instead, so round things stay round.
function stretch(parts, axis, from, to) {
  const small = Math.abs(to / from - 1) < 0.15;
  const end = small ? 0 : Math.min(from, to) * 0.3;
  const middle = (to / 2 - end) / (from / 2 - end);
  for (const { geometry } of parts) {
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = p.getComponent(i, axis);
      const edge = from / 2 - end;
      const moved = Math.abs(v) <= edge ? v * middle : Math.sign(v) * (Math.abs(v) - edge + to / 2 - end);
      p.setComponent(i, axis, moved);
    }
    p.needsUpdate = true;
  }
}

// A copy of the parts, turned to face +z, standing on the floor and exactly w by h by d.
export function fitted(parts, { w, d, h }, turn = 0) {
  const copy = parts.map(p => ({ geometry: p.geometry.clone(), material: p.material }));
  const around = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(turn));
  copy.forEach(p => p.geometry.applyMatrix4(around));
  const box = boxOf(copy);
  const size = box.getSize(new THREE.Vector3());
  const scale = h / size.y;
  const place = new THREE.Matrix4().makeScale(scale, scale, scale)
    .multiply(new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2));
  copy.forEach(p => p.geometry.applyMatrix4(place));
  stretch(copy, 0, size.x * scale, w);
  stretch(copy, 2, size.z * scale, d);
  // The outline changed, so the old one must not be used to decide what is in view.
  for (const { geometry } of copy) {
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
  return copy;
}
