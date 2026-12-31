// Lamps. The glowing part is made of the `shade` or `bulb` surface, which
// shapes.js marks with userData.lamp so the night lighting can find it.
import { PI } from './kit.js';

// A cloth shade, open at the top and bottom, with a bulb inside.
function clothShade(k, bottom, top, tall, x, y, z) {
  k.cyl('shade', top, bottom, tall, x, y, z, { sides: 36, open: true });
  k.ball('bulb', 0.035, x, y + tall * 0.35, z);
}

function floorLamp(k, { w, d, h }) {
  const r = Math.min(w, d) / 2;
  k.cyl('black', 0.13, 0.14, 0.02, 0, 0, 0, { sides: 36 });
  k.cyl('brass', 0.011, 0.011, h - 0.2, 0, 0.02, 0, { sides: 12 });
  clothShade(k, r, r * 0.78, 0.28, 0, h - 0.28, 0);
}

function tableLamp(k, { w, d, h }) {
  const r = Math.min(w, d) / 2;
  k.turned('stoneware', [[0, 0], [0.05, 0], [0.082, 0.06], [0.078, 0.13], [0.03, 0.2], [0.016, 0.22], [0, 0.22]], 0, 0, 0, { smooth: true });
  k.cyl('brass', 0.007, 0.007, h - 0.32, 0, 0.21, 0, { sides: 10 });
  clothShade(k, r, r * 0.72, 0.19, 0, h - 0.19, 0);
}

function cordFrom(k, y, h) {
  k.cyl('black', 0.004, 0.004, h - y, 0, y, 0, { sides: 6 });
  k.cyl('brass', 0.05, 0.055, 0.02, 0, h - 0.02, 0);
}

function pendant(k, { w, d, h }) {
  const r = Math.min(w, d) / 2;
  const y = 1.72;
  cordFrom(k, y + 0.24, h);
  // A dome: the outside in the shade's own colour, the inside always light.
  const dome = t => [r * Math.cos(t * PI / 2) ** 0.8, 0.2 * Math.sin(t * PI / 2)];
  const steps = [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 0.93];
  k.turned('pendantShade', [[r - 0.004, -0.012], [r, -0.01], ...steps.map(dome), [0.028, 0.215], [0.024, 0.262], [0, 0.264]], 0, y + 0.012, 0, { sides: 48 });
  k.turned('white', steps.map(dome).reverse().map(([a, b]) => [Math.max(0, a - 0.006), b - 0.004]).concat([[r - 0.004, -0.012]]), 0, y + 0.012, 0, { sides: 48 });
  k.ball('bulb', 0.045, 0, y + 0.07, 0);
}

// A Moroccan lantern: glowing panels in a brass cage.
function lantern(k, { w, d, h }) {
  const r = Math.min(w, d) / 2;
  const y = 1.7;
  const ring = { sides: 8 };
  cordFrom(k, y + 0.5, h);
  k.cyl('brass', r * 0.4, r * 0.3, 0.03, 0, y, 0, ring);
  k.cyl('shade', r - 0.012, r * 0.4, 0.09, 0, y + 0.03, 0, ring);
  k.cyl('shade', r * 0.86, r - 0.012, 0.22, 0, y + 0.12, 0, ring);
  k.cyl('brass', r, r, 0.012, 0, y + 0.115, 0, ring);
  k.cyl('brass', r * 0.88, r * 0.9, 0.012, 0, y + 0.336, 0, ring);
  k.turned('brass', [[r * 0.88, 0], [r * 0.6, 0.06], [r * 0.22, 0.1], [r * 0.16, 0.14], [0.01, 0.17]], 0, y + 0.345, 0, { sides: 8 });
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * PI * 2;
    const [cx, cz] = [Math.sin(a), Math.cos(a)];
    k.bar('brass', [[cx * r * 0.42, y + 0.03, cz * r * 0.42], [cx * r, y + 0.12, cz * r]], 0.006);
    k.bar('brass', [[cx * r, y + 0.12, cz * r], [cx * r * 0.88, y + 0.34, cz * r * 0.88]], 0.006);
  }
}

// A long slim bar over a dining table, on two fine wires. It runs front to back.
function linearLight(k, { w, d, h }) {
  const y = 1.7;
  k.box('black', w, 0.045, d, 0, y, 0, { r: 0.004 });
  k.box('shade', w - 0.012, 0.004, d - 0.04, 0, y - 0.003, 0, { r: 0.001 });
  for (const s of [-1, 1]) k.bar('black', [[0, y + 0.04, s * d * 0.42], [0, h - 0.02, s * 0.12]], 0.0016, { sides: 5 });
  k.box('black', 0.05, 0.02, 0.34, 0, h - 0.02, 0, { r: 0.003 });
}

function wallLight(k, { w, d, h }) {
  const [back, y] = [-d / 2, h - 0.26];
  const r = Math.min(w / 2, d / 2 - 0.02);
  k.cyl('brass', 0.045, 0.045, 0.015, 0, y + 0.02, back + 0.0075, { tilt: [PI / 2, 0, 0] });
  k.bar('brass', [[0, y + 0.03, back + 0.01], [0, y + 0.01, back + d / 2], [0, y + 0.07, d / 2 - r]], 0.008);
  clothShade(k, r, r * 0.75, 0.19, 0, y + 0.07, d / 2 - r);
}

export const lighting = { floorLamp, tableLamp, pendant, linearLight, lantern, wallLight };
