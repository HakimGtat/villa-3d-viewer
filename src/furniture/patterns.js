// Pictures drawn in code: rugs, wall art, marble and a few others.
// Each is drawn once on a canvas and shared.
import * as THREE from '../../vendor/three/three.module.js';

const made = new Map();

// Repeatable "random" numbers, so every visitor sees the same marble and rugs.
function random(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function fill(x, w, h, color) {
  x.fillStyle = color;
  x.fillRect(0, 0, w, h);
}

function polygon(x, points, color) {
  x.fillStyle = color;
  x.beginPath();
  points.forEach(([px, py]) => x.lineTo(px, py));
  x.fill();
}

const diamond = (x, cx, cy, rx, ry, color) => polygon(x, [[cx, cy - ry], [cx + rx, cy], [cx, cy + ry], [cx - rx, cy]], color);

// Fine threads over a finished rug, so it does not look printed.
function weave(x, w, h, strength = 0.05) {
  for (let i = 0; i < h; i += 3) {
    x.fillStyle = `rgba(0,0,0,${(i / 3) % 2 ? strength : 0})`;
    x.fillRect(0, i, w, 1.5);
  }
  for (let i = 0; i < w; i += 4) {
    x.fillStyle = `rgba(255,255,255,${(i / 4) % 2 ? strength : 0})`;
    x.fillRect(i, 0, 2, h);
  }
}

function eightPointStar(x, cx, cy, r, color) {
  for (const turn of [0, Math.PI / 4]) {
    const corners = [0, 1, 2, 3].map(i => {
      const a = turn + i * Math.PI / 2;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    });
    polygon(x, corners, color);
  }
}

// name: [width, height, draw]
const DRAW = {
  marble: [512, 512, (x, w, h) => {
    const rnd = random(7);
    fill(x, w, h, '#efece6');
    for (let i = 0; i < 26; i++) {
      x.strokeStyle = `rgba(150,142,130,${0.04 + rnd() * 0.12})`;
      x.lineWidth = 0.6 + rnd() * 3;
      let [px, py] = [rnd() * w, -40];
      x.beginPath();
      x.moveTo(px, py);
      while (py < h + 40) {
        const [bendX, bendY] = [px + (rnd() - 0.4) * 70, py + 30];
        px = bendX + (rnd() - 0.4) * 50;
        py = bendY + 30 + rnd() * 30;
        x.quadraticCurveTo(bendX, bendY, px, py);
      }
      x.stroke();
    }
  }],

  // Not a true reflection: a soft diagonal sheen that reads as mirror glass.
  mirror: [128, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#d5dfe2');
    g.addColorStop(0.35, '#b4c3c8');
    g.addColorStop(0.45, '#e6edee');
    g.addColorStop(0.58, '#c0cdd1');
    g.addColorStop(1, '#94a6ac');
    fill(x, w, h, g);
  }],

  brocade: [256, 256, (x, w, h) => {
    fill(x, w, h, '#9c4a3c');
    x.strokeStyle = '#d9b26a';
    x.lineWidth = 5;
    for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, h / 2]]) {
      eightPointStar(x, cx, cy, 62, '#d9b26a');
      eightPointStar(x, cx, cy, 50, '#7c352b');
      eightPointStar(x, cx, cy, 24, '#e6cd97');
    }
    for (const [cx, cy] of [[w / 2, 0], [w / 2, h], [0, h / 2], [w, h / 2]]) diamond(x, cx, cy, 20, 20, '#d9b26a');
  }],

  snakeLeaf: [64, 256, (x, w, h) => {
    fill(x, w, h, '#4c6e4b');
    for (let i = 0; i < 22; i++) {
      x.fillStyle = i % 2 ? 'rgba(150,175,130,.55)' : 'rgba(38,66,44,.5)';
      x.fillRect(0, i * 12 + (i % 3) * 3, w, 5);
    }
    x.fillStyle = '#c9c67f';
    x.fillRect(0, 0, 9, h);
    x.fillRect(w - 9, 0, 9, h);
  }],

  abstract: [384, 512, (x, w, h) => {
    fill(x, w, h, '#f1e9dc');
    x.fillStyle = '#c27a55';
    x.beginPath();
    x.arc(w * 0.62, h * 0.3, 82, 0, 7);
    x.fill();
    x.fillStyle = '#7d8b72';
    x.beginPath();
    x.ellipse(w * 0.36, h * 0.72, 118, 160, 0.3, Math.PI, 0);
    x.fill();
    x.fillStyle = '#dcb887';
    x.beginPath();
    x.ellipse(w * 0.7, h * 0.8, 92, 118, -0.2, Math.PI, 0);
    x.fill();
    x.strokeStyle = '#3f3a35';
    x.lineWidth = 3;
    x.beginPath();
    x.moveTo(w * 0.2, h * 0.9);
    x.bezierCurveTo(w * 0.2, h * 0.5, w * 0.6, h * 0.6, w * 0.45, h * 0.2);
    x.stroke();
  }],

  dunes: [512, 384, (x, w, h) => {
    fill(x, w, h, '#efe3d0');
    x.fillStyle = '#e8b98a';
    x.beginPath();
    x.arc(w * 0.7, h * 0.3, 38, 0, 7);
    x.fill();
    ['#dcbf97', '#cda577', '#b98a5f', '#94694a'].forEach((color, i) => {
      const y = h * (0.48 + i * 0.12);
      x.fillStyle = color;
      x.beginPath();
      x.moveTo(0, h);
      x.lineTo(0, y + (i % 2) * 24);
      x.bezierCurveTo(w * 0.3, y - 60, w * 0.55, y + 60, w, y - (i % 2) * 34);
      x.lineTo(w, h);
      x.fill();
    });
  }],

  star: [384, 384, (x, w, h) => {
    fill(x, w, h, '#f4eee2');
    const step = w / 3;
    for (let i = 0; i <= 3; i++) {
      for (let j = 0; j <= 3; j++) {
        const [cx, cy] = [i * step, j * step];
        eightPointStar(x, cx, cy, 56, '#49677a');
        eightPointStar(x, cx, cy, 45, '#f4eee2');
        eightPointStar(x, cx, cy, 30, '#c08a4e');
      }
    }
  }],

  // Rugs are drawn mostly in greys, because the chosen colour is multiplied in.
  rugPlain: [512, 768, (x, w, h) => {
    fill(x, w, h, '#ffffff');
    const rnd = random(3);
    for (let i = 0; i < 9000; i++) {
      x.fillStyle = `rgba(0,0,0,${rnd() * 0.07})`;
      x.fillRect(rnd() * w, rnd() * h, 7, 2);
    }
    x.strokeStyle = 'rgba(0,0,0,.2)';
    x.lineWidth = 8;
    x.strokeRect(26, 26, w - 52, h - 52);
    x.lineWidth = 2;
    x.strokeRect(40, 40, w - 80, h - 80);
    weave(x, w, h);
  }],

  rugBerber: [512, 768, (x, w, h) => {
    fill(x, w, h, '#fffdf8');
    x.strokeStyle = '#4b4038';
    x.lineWidth = 7;
    const [cw, ch] = [w / 3, h / 4];
    for (let i = -1; i <= 3; i++) {
      for (let j = -1; j <= 4; j++) {
        const [cx, cy] = [(i + 0.5) * cw, (j + 0.5) * ch];
        x.beginPath();
        [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([a, b]) => x.lineTo(cx + a * cw / 2, cy + b * ch / 2));
        x.closePath();
        x.stroke();
        if ((i + j) % 2) diamond(x, cx, cy, 15, 20, '#4b4038');
      }
    }
    weave(x, w, h, 0.06);
  }],

  rugKilim: [512, 768, (x, w, h) => {
    const bands = ['#b8593f', '#ead9b8', '#3f5866', '#d5a04c', '#ead9b8', '#8a3f33', '#6d7d62'];
    const bh = h / 14;
    for (let j = 0; j < 14; j++) {
      const color = bands[j % bands.length];
      x.fillStyle = color;
      x.fillRect(0, j * bh, w, bh + 1);
      const accent = bands[(j + 2) % bands.length];
      const n = 8;
      for (let i = 0; i < n; i++) {
        const cx = (i + 0.5) * w / n;
        if (j % 2) diamond(x, cx, (j + 0.5) * bh, 24, bh * 0.4, accent);
        else polygon(x, [[cx - w / n / 2, (j + 1) * bh], [cx, j * bh + 8], [cx + w / n / 2, (j + 1) * bh]], accent);
      }
    }
    weave(x, w, h, 0.07);
  }],

  rugClassic: [512, 768, (x, w, h) => {
    fill(x, w, h, '#84453c');
    const frames = [[14, '#d8c19a'], [22, '#34465a'], [66, '#d8c19a'], [72, '#94503f']];
    for (const [inset, color] of frames) {
      x.fillStyle = color;
      x.fillRect(inset, inset, w - inset * 2, h - inset * 2);
    }
    const flower = (cx, cy, s) => {
      eightPointStar(x, cx, cy, s, '#d8c19a');
      eightPointStar(x, cx, cy, s * 0.62, '#34465a');
      eightPointStar(x, cx, cy, s * 0.3, '#c98b5a');
    };
    for (let i = 0; i < 12; i++) for (const cy of [44, h - 44]) flower(44 + i * (w - 88) / 11, cy, 14);
    for (let j = 1; j < 18; j++) for (const cx of [44, w - 44]) flower(cx, 44 + j * (h - 88) / 18, 14);
    for (let j = 0; j < 9; j++) for (let i = 0; i < 6; i++) flower(110 + i * 58 + (j % 2) * 29 - 14, 112 + j * 68, 9);
    diamond(x, w / 2, h / 2, 150, 215, '#d8c19a');
    diamond(x, w / 2, h / 2, 140, 203, '#34465a');
    diamond(x, w / 2, h / 2, 92, 134, '#94503f');
    flower(w / 2, h / 2, 56);
    weave(x, w, h, 0.05);
  }],

  rugRound: [512, 512, (x, w, h) => {
    fill(x, w, h, '#ffffff');
    for (let r = 250, i = 0; r > 0; r -= 9, i++) {
      x.strokeStyle = i % 2 ? 'rgba(60,40,15,.16)' : 'rgba(60,40,15,.04)';
      x.lineWidth = 8;
      x.beginPath();
      x.arc(w / 2, h / 2, r, 0, 7);
      x.stroke();
    }
  }],
};

export function pattern(name) {
  if (!made.has(name)) {
    const [w, h, draw] = DRAW[name];
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    made.set(name, t);
  }
  return made.get(name);
}
