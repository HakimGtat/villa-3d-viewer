// The pair of arrows above the selected piece. Dragging them lifts or lowers it; the
// sums are in src/editor.js. They are always the same size on screen.
import * as THREE from '../vendor/three/three.module.js';

const SIZE = 0.062; // height on screen, as a share of the picture's height
const ABOVE = 0.75; // gap to the top of the piece, in heights of the handle

// Seen from the front: two arrow heads joined by a stem, one unit tall.
function arrows(grow) {
  const g = grow;
  const shape = new THREE.Shape([
    [0, 0.5 + g * 1.4], [0.27 + g * 1.5, 0.16 - g], [0.08 + g, 0.16 - g], [0.08 + g, -0.16 + g], [0.27 + g * 1.5, -0.16 + g],
    [0, -0.5 - g * 1.4], [-0.27 - g * 1.5, -0.16 + g], [-0.08 - g, -0.16 + g], [-0.08 - g, 0.16 - g], [-0.27 - g * 1.5, 0.16 - g],
  ].map(p => new THREE.Vector2(...p)));
  return new THREE.ShapeGeometry(shape);
}

export class LiftHandle extends THREE.Group {
  constructor() {
    super();
    const layer = (grow, color, order) => {
      const mesh = new THREE.Mesh(arrows(grow), new THREE.MeshBasicMaterial({ color, toneMapped: false, depthTest: false, transparent: true }));
      mesh.renderOrder = order;
      mesh.raycast = () => {};
      this.add(mesh);
    };
    layer(0.055, '#ffffff', 10);
    layer(0, '#1f6b58', 11);
    this.userData.noAO = true;
    this.visible = false;
  }

  // Puts it above the point x, top, z, turned to the camera and kept inside the picture.
  place(x, top, z, camera) {
    const distance = Math.max(0.4, camera.position.distanceTo(new THREE.Vector3(x, top, z)));
    const size = distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 2 * SIZE;
    this.scale.setScalar(size);
    this.position.set(x, top + size * ABOVE, z);
    this.quaternion.copy(camera.quaternion);
    const seen = this.position.clone().project(camera);
    if (seen.z < 1 && seen.y > 0.78) {
      seen.y = 0.78;
      this.position.copy(seen.unproject(camera));
    }
  }
}
