// Packs the villa's furniture into one .glb file, so that Blender can put it in the rooms.
//
// Start `python tools/render/receive.py`, open http://localhost:8000/house.html?fresh, wait for the
// house, then run this in the console:
//   (await import('/tools/render/export.js')).sendFurniture(app)
import * as THREE from '../../vendor/three/three.module.js';

const RECEIVER = 'http://127.0.0.1:8017/';
const FLOAT = 5126;
const UINT = 5125;

export async function sendFurniture(app) {
  app.scene.updateMatrixWorld(true);
  const body = await pack(app.built[0].furniture);
  const reply = await fetch(RECEIVER, { method: 'POST', body });
  return `${reply.ok ? 'Sent' : 'Failed'}: ${(body.size / 1e6).toFixed(1)} MB`;
}

async function pack(group) {
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], textures: [], images: [], accessors: [], bufferViews: [], buffers: [] };
  const chunks = [];
  let size = 0;
  const add = bytes => {
    json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.byteLength });
    const room = Math.ceil(bytes.byteLength / 4) * 4;
    const padded = new Uint8Array(room);
    padded.set(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    chunks.push(padded);
    size += room;
    return json.bufferViews.length - 1;
  };
  const numbers = (array, type, componentType, extra) => {
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3 }[type];
    json.accessors.push({ bufferView: add(array), componentType, count: array.length / width, type, ...extra });
    return json.accessors.length - 1;
  };

  const images = new Map();
  const textureOf = async map => {
    if (!images.has(map.image)) {
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [map.image.width, map.image.height];
      canvas.getContext('2d').drawImage(map.image, 0, 0);
      // toBlob() would wait for an idle moment, which a tab in the background never gets.
      const png = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0));
      json.images.push({ bufferView: add(png), mimeType: 'image/png' });
      json.textures.push({ source: json.images.length - 1 });
      images.set(map.image, json.textures.length - 1);
    }
    return images.get(map.image);
  };
  const materials = new Map();
  const materialOf = async m => {
    if (!materials.has(m.uuid)) {
      const pbr = { baseColorFactor: [m.color.r, m.color.g, m.color.b, m.transparent ? m.opacity : 1], roughnessFactor: m.roughness ?? 0.8, metallicFactor: m.metalness ?? 0 };
      if (m.map?.image) pbr.baseColorTexture = { index: await textureOf(m.map) };
      const made = { name: m.name || m.type, pbrMetallicRoughness: pbr, doubleSided: true };
      if (m.transparent) made.alphaMode = 'BLEND';
      else if (m.alphaTest) Object.assign(made, { alphaMode: 'MASK', alphaCutoff: m.alphaTest });
      json.materials.push(made);
      materials.set(m.uuid, json.materials.length - 1);
    }
    return materials.get(m.uuid);
  };

  const meshes = [];
  group.traverse(o => { if (o.isMesh && o.visible) meshes.push(o); });
  for (const mesh of meshes) {
    const { attributes, index } = mesh.geometry;
    const read = (attribute, width, change) => {
      const out = new Float32Array(attribute.count * width);
      const v = new THREE.Vector3();
      for (let i = 0; i < attribute.count; i++) {
        v.set(attribute.getX(i), attribute.getY(i), width > 2 ? attribute.getZ(i) : 0);
        change(v);
        v.toArray(out, i * width);
      }
      return out;
    };
    const turn = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const places = read(attributes.position, 3, v => v.applyMatrix4(mesh.matrixWorld));
    const box = new THREE.Box3().setFromArray(places);
    const shared = {
      POSITION: numbers(places, 'VEC3', FLOAT, { min: box.min.toArray(), max: box.max.toArray() }),
      NORMAL: numbers(read(attributes.normal, 3, v => v.applyMatrix3(turn).normalize()), 'VEC3', FLOAT),
    };
    if (attributes.color) shared.COLOR_0 = numbers(read(attributes.color, 3, () => {}), 'VEC3', FLOAT);
    const list = [mesh.material].flat();
    const order = index ? Uint32Array.from(index.array) : Uint32Array.from({ length: attributes.position.count }, (_, i) => i);
    const parts = Array.isArray(mesh.material) ? mesh.geometry.groups : [{ start: 0, count: order.length, materialIndex: 0 }];
    const primitives = [];
    for (const part of parts) {
      const m = list[part.materialIndex];
      const inPart = { ...shared };
      if (attributes.uv) {
        const spot = new THREE.Vector2();
        m.map?.updateMatrix();
        // Pictures here count rows from the bottom unless told otherwise; .glb files count from the top.
        inPart.TEXCOORD_0 = numbers(read(attributes.uv, 2, v => {
          spot.set(v.x, v.y);
          if (m.map) spot.applyMatrix3(m.map.matrix);
          v.set(spot.x, m.map?.flipY === false ? spot.y : 1 - spot.y, 0);
        }), 'VEC2', FLOAT);
      }
      const count = Math.min(part.count, order.length - part.start);
      primitives.push({ attributes: inPart, indices: numbers(order.slice(part.start, part.start + count), 'SCALAR', UINT), material: await materialOf(m) });
    }
    let piece = mesh;
    while (piece && !piece.userData.itemId) piece = piece.parent;
    json.meshes.push({ primitives });
    json.nodes.push({ mesh: json.meshes.length - 1, name: piece?.userData.itemId ?? 'piece' });
    json.scenes[0].nodes.push(json.nodes.length - 1);
  }

  json.buffers.push({ byteLength: size });
  for (const key of ['images', 'textures']) if (!json[key].length) delete json[key];
  let text = new TextEncoder().encode(JSON.stringify(json));
  const spaces = new Uint8Array(Math.ceil(text.length / 4) * 4).fill(32);
  spaces.set(text);
  text = spaces;
  const head = new Uint32Array([0x46546c67, 2, 12 + 8 + text.length + 8 + size, text.length, 0x4e4f534a]);
  return new Blob([head, text, new Uint32Array([size, 0x004e4942]), ...chunks]);
}
