// Tables, desks and storage. See seating.js for how builders work.
import { PI } from './kit.js';

// A row of books standing on a shelf between x0 and x1.
const SPINES = ['paper', 'bookRed', 'bookSand', 'bookBlue', 'bookGreen', 'paper', 'bookSand'];
export function books(k, x0, x1, y, z, tall = 0.24) {
  let x = x0;
  for (let i = 0; x < x1 - 0.03; i++) {
    const t = 0.018 + (i * 7 % 5) * 0.006;
    const h = tall * (0.72 + (i * 5 % 7) * 0.045);
    const deep = 0.13 + (i * 3 % 4) * 0.012;
    const c = SPINES[(i * 3 + Math.round(x0 * 10) + 70) % SPINES.length];
    const lean = x + t * 3 > x1 - 0.03 ? 0.1 : 0; // the last one leans on the others
    k.box(c, t, h, deep, x + t / 2, y, z + (0.15 - deep) / 2, { r: 0.002, tilt: [0, 0, lean] });
    if (!lean) k.box('paper', t - 0.005, 0.001, deep - 0.01, x + t / 2, y + h, z + (0.15 - deep) / 2 - 0.004, { r: 0.0004 });
    x += t + 0.002;
  }
}

export function smallVase(k, name, x, y, z, s = 1) {
  k.turned(name, [[0, 0], [0.045, 0], [0.075, 0.06], [0.07, 0.12], [0.028, 0.17], [0.032, 0.21], [0.024, 0.2]].map(q => q.map(v => v * s)), x, y, z, { sides: 22, smooth: true });
}

function diningTable(k, { w, d, h }) {
  k.box('tableWood', w, 0.035, d, 0, h - 0.035, 0, { r: 0.006 });
  k.box('tableWood', w - 0.3, 0.06, d - 0.4, 0, h - 0.095, 0, { r: 0.004 });
  // Legs that lean out a little towards the corners.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.bar('tableWood', [[sx * (w / 2 - 0.05), 0, sz * (d / 2 - 0.12)], [sx * (w / 2 - 0.13), h - 0.035, sz * (d / 2 - 0.24)]], 0.03, { sides: 16 });
  }
}

function roundTable(k, { w, d, h }) {
  const r = Math.min(w, d) / 2;
  k.turned('tableWood', [[0, h - 0.035], [r * 0.95, h - 0.035], [r, h - 0.015], [r - 0.006, h], [0, h]], 0, 0, 0, { sides: 56 });
  k.turned('tableWood', [[0, 0], [r * 0.48, 0], [r * 0.48, 0.02], [r * 0.3, 0.05], [0.09, 0.2], [0.065, h * 0.5], [0.09, h - 0.1], [r * 0.4, h - 0.035]], 0, 0, 0, { sides: 40, smooth: true });
}

// A round black-stained table on three thick round legs.
function blackTable(k, { w, d, h }) {
  const r = Math.min(w, d) / 2;
  k.turned('blackWood', [[0, h - 0.04], [r * 0.985, h - 0.04], [r, h - 0.034], [r, h - 0.006], [r - 0.006, h], [0, h]], 0, 0, 0, { sides: 72 });
  for (let i = 0; i < 3; i++) {
    const a = PI / 2 + i * PI * 2 / 3;
    k.cyl('blackWood', 0.052, 0.052, h - 0.04, Math.cos(a) * r * 0.6, 0, Math.sin(a) * r * 0.6, { sides: 28 });
  }
}

// A long low black-stained table with a shelf underneath.
function lowTable(k, { w, d, h }) {
  k.box('blackWood', w, 0.035, d, 0, h - 0.035, 0, { r: 0.004 });
  k.legs('blackWood', w - 0.03, d - 0.03, h - 0.035, 0.05);
  k.box('blackWood', w - 0.08, 0.022, d - 0.08, 0, 0.11, 0, { r: 0.004 });
}

// A brass tray on folding legs, for mint tea.
function teaTable(k, { w, d, h: tallest }) {
  const h = tallest - 0.16; // the tray; the teapot stands on it
  const r = Math.min(w, d) / 2;
  k.turned('brass', [[0, h - 0.035], [r * 0.9, h - 0.035], [r, h], [r - 0.012, h - 0.004], [r * 0.88, h - 0.026], [0, h - 0.026]], 0, 0, 0, { sides: 48 });
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * PI * 2;
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    k.bar('walnut', [[cx * r * 0.7, 0, cz * r * 0.7], [cx * r * 0.45, h * 0.5, cz * r * 0.45], [cx * r * 0.72, h - 0.035, cz * r * 0.72]], 0.016);
  }
  // A teapot and three glasses.
  k.turned('steel', [[0, 0], [0.05, 0], [0.075, 0.05], [0.055, 0.1], [0.03, 0.125], [0.035, 0.13], [0.008, 0.175], [0, 0.185]], -0.05, h - 0.026, -0.04, { smooth: true });
  k.bar('steel', [[0.01, h + 0.02, -0.04], [0.06, h + 0.045, -0.04], [0.085, h + 0.09, -0.04]], 0.009);
  k.bar('steel', [[-0.11, h + 0.02, -0.04], [-0.17, h + 0.05, -0.04], [-0.1, h + 0.09, -0.04]], 0.006);
  for (const [x, z] of [[0.1, 0.09], [0.0, 0.13], [-0.12, 0.1]]) k.cyl('clay', 0.024, 0.018, 0.07, x, h - 0.026, z, { sides: 14 });
}

function console_(k, { w, d, h }) {
  k.box('darkWood', w, 0.03, d, 0, h - 0.03, 0, { r: 0.006 });
  k.box('darkWood', w - 0.1, 0.13, d - 0.05, 0, h - 0.16, 0, { r: 0.006 });
  for (const s of [-1, 1]) k.box('pull', 0.12, 0.012, 0.014, s * w / 4, h - 0.1, d / 2 - 0.02, { r: 0.004 });
  k.legs('black', w - 0.04, d - 0.03, h - 0.03, 0.022);
  k.box('darkWood', w - 0.06, 0.02, d - 0.05, 0, 0.16, 0, { r: 0.005 });
}

function desk(k, { w, d, h }) {
  k.box('oak', w, 0.03, d, 0, h - 0.03, 0, { r: 0.008 });
  k.legs('black', w - 0.06, d - 0.06, h - 0.03, 0.03);
  const drawers = Math.min(0.4, w * 0.35);
  k.box('white', drawers, 0.13, d - 0.08, w / 2 - drawers / 2 - 0.06, h - 0.16, 0, { r: 0.006 });
  k.box('pull', 0.1, 0.01, 0.014, w / 2 - drawers / 2 - 0.06, h - 0.1, d / 2 - 0.036, { r: 0.003 });
}

// Cabinet with doors or drawers in a grid. `rows` are shares of the height.
export function cabinet(k, body, front, { w, d, h }, { cols, rows, y = 0, handles = 'pull', knobs = false }) {
  k.box(body, w, h, d - 0.02, 0, y, -0.01, { r: 0.006 });
  k.box('shadow', w - 0.03, h - 0.03, 0.004, 0, y + 0.015, d / 2 - 0.019, { r: 0.001 });
  const total = rows.reduce((a, b) => a + b, 0);
  const [cw, usable] = [(w - 0.03) / cols, h - 0.03];
  let top = y + h - 0.015;
  for (const share of rows) {
    const rh = usable * share / total;
    top -= rh;
    for (let i = 0; i < cols; i++) {
      const x = -w / 2 + 0.015 + cw * (i + 0.5);
      k.box(front, cw - 0.006, rh - 0.006, 0.016, x, top + 0.003, d / 2 - 0.012, { r: 0.004 });
      const standing = rh > cw;
      const side = i % 2 ? -1 : 1;
      if (knobs) k.ball(handles, 0.012, x, top + rh / 2, d / 2 - 0.006);
      else if (standing) k.box(handles, 0.012, Math.min(0.3, rh * 0.4), 0.014, x + side * (cw / 2 - 0.045), top + rh * (y > 1 ? 0.15 : 0.45), d / 2 - 0.007, { r: 0.004 });
      else k.box(handles, Math.min(0.16, cw * 0.4), 0.012, 0.014, x, top + rh * 0.62, d / 2 - 0.007, { r: 0.004 });
    }
  }
}

function sideboard(k, { w, d, h }) {
  const legs = 0.16;
  k.legs('black', w - 0.16, d - 0.08, legs, 0.025);
  k.box('darkWood', w, h - legs, d - 0.03, 0, legs, -0.015, { r: 0.008 });
  // Sliding doors of thin upright slats.
  const n = Math.round((w - 0.08) / 0.035);
  for (let i = 0; i < n; i++) k.box('oak', 0.02, h - legs - 0.07, 0.022, -w / 2 + 0.04 + (w - 0.08) * (i + 0.5) / n, legs + 0.035, d / 2 - 0.02, { r: 0.002 });
}

function bookshelf(k, { w, d, h }) {
  const t = 0.025;
  for (const s of [-1, 1]) k.box('oak', t, h, d, s * (w - t) / 2, 0, 0, { r: 0.004 });
  k.box('oak', w - 2 * t, h - 0.05, 0.012, 0, 0.05, -d / 2 + 0.006, { r: 0.002 });
  const shelves = 5;
  const gap = (h - t - 0.05) / shelves;
  for (let i = 0; i <= shelves; i++) k.box('oak', w - 2 * t, t, d - 0.01, 0, 0.05 + i * gap, 0, { r: 0.004 });
  const [x0, x1] = [-w / 2 + t + 0.02, w / 2 - t - 0.02];
  const span = x1 - x0;
  const on = i => 0.05 + i * gap + t;
  // Half empty, so the eye can rest.
  books(k, x0, x0 + span * 0.42, on(4), -0.02);
  smallVase(k, 'terracotta', x1 - 0.14, on(4), 0, 1.1);
  smallVase(k, 'ceramic', x0 + 0.15, on(3), 0, 1.3);
  books(k, x0 + span * 0.6, x1, on(3), -0.02);
  books(k, x0 + span * 0.05, x0 + span * 0.5, on(2), -0.02);
  k.turned('black', [[0, 0], [0.04, 0], [0.1, 0.045], [0.11, 0.06], [0.1, 0.055], [0.03, 0.012], [0, 0.01]], x1 - 0.17, on(2), 0.01, { smooth: true });
  books(k, x0 + span * 0.45, x1, on(1), -0.02);
  for (const s of [-1, 1]) k.box('cane', span / 2 - 0.03, gap * 0.62, d - 0.07, s * span / 4, on(0), 0.01, { r: 0.012 });
}

function nightstand(k, { w, d, h }) {
  k.legs('oak', w - 0.04, d - 0.04, 0.14, 0.03, { round: true });
  cabinet(k, 'oak', 'oak', { w, d, h: h - 0.13 }, { cols: 1, rows: [1, 1], y: 0.13 });
}

function dresser(k, { w, d, h }) {
  k.legs('oak', w - 0.08, d - 0.06, 0.12, 0.035, { round: true });
  cabinet(k, 'oak', 'cabinet', { w, d, h: h - 0.11 }, { cols: 2, rows: [1, 1.2, 1.2], y: 0.11, knobs: true });
}

function wardrobe(k, { w, d, h }) {
  k.box('shadow', w - 0.06, 0.07, d - 0.08, 0, 0, -0.02);
  const cols = Math.max(2, Math.round(w / 0.5));
  cabinet(k, 'cabinet', 'cabinet', { w, d, h: h - 0.06 }, { cols, rows: [1], y: 0.06 });
}

export const tables = {
  diningTable, roundTable, blackTable, lowTable, teaTable, console: console_, desk, sideboard, bookshelf, nightstand, dresser, wardrobe,
};
