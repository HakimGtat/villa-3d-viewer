// Works out how daylight spreads indoors. Runs in the background, off the page's thread.
//
// The air in the rooms is filled with measuring points ("probes") on a small grid. From
// each one we shoot rays in all directions. A ray either leaves through a window, and
// sees the sky or the garden, or it lands on a wall, floor or ceiling. What a surface
// sends back depends on the light arriving there, so we repeat the sum a few times and
// the light bounces round the room, picking up the colour of the paint and the floor.
//
// Each probe keeps six numbers per colour: the light arriving from +x, -x, up, down,
// and the two plan-y directions (in 3D world axes, so plan +y is world -z).

const BOUNCES = 4;
const OUTSIDE_WALL = 0.45; // brightness of outer walls seen through a window; the sky is 1
const GARDEN = [0.2, 0.22, 0.13]; // how much light lawn and paving send back
const GLASS = 0.85; // light that gets through a pane
const SCATTER = 0.28;
const SKY = -1;
const GROUND = -2;
const OUTER = -3;

let world = null; // the walls, rooms and probes, sent by the page
let hits = null; // what every ray from every probe ran into

// Directions spread evenly over a ball.
function directions(count) {
  const list = [];
  for (let i = 0; i < count; i++) {
    const h = 1 - (2 * i + 1) / count;
    const r = Math.sqrt(1 - h * h);
    const turn = i * 2.399963;
    list.push([r * Math.cos(turn), r * Math.sin(turn), h]);
  }
  return list;
}

// The nearest box in front of a point: fills `out` with [distance, face it hits].
// Faces: 0/1 are the +x/-x sides, 2/3 top/bottom, 4/5 the -y/+y sides (world +z/-z).
function nearestBox(x, y, h, dx, dy, dh, out) {
  const { boxes } = world;
  const ix = 1 / (dx || 1e-9);
  const iy = 1 / (dy || 1e-9);
  const ih = 1 / (dh || 1e-9);
  let best = Infinity;
  let face = -1;
  for (let i = 0; i < boxes.length; i += 6) {
    const ax = (boxes[i] - x) * ix;
    const bx = (boxes[i + 1] - x) * ix;
    const ay = (boxes[i + 2] - y) * iy;
    const by = (boxes[i + 3] - y) * iy;
    const ah = (boxes[i + 4] - h) * ih;
    const bh = (boxes[i + 5] - h) * ih;
    const nearX = ax < bx ? ax : bx;
    const nearY = ay < by ? ay : by;
    const nearH = ah < bh ? ah : bh;
    const enter = Math.max(nearX, nearY, nearH);
    const leave = Math.min(ax > bx ? ax : bx, ay > by ? ay : by, ah > bh ? ah : bh);
    if (enter <= 1e-4 || enter >= leave || enter >= best) continue;
    best = enter;
    if (enter === nearX) face = dx < 0 ? 0 : 1;
    else if (enter === nearH) face = dh < 0 ? 2 : 3;
    else face = dy < 0 ? 5 : 4;
  }
  out[0] = best;
  out[1] = face;
}

function zoneAt(x, y) {
  const { zones, zoneCell, zoneWide, zoneDeep } = world;
  const i = Math.floor(x / zoneCell);
  const j = Math.floor(y / zoneCell);
  return i < 0 || j < 0 || i >= zoneWide || j >= zoneDeep ? 0 : zones[j * zoneWide + i];
}

function probeAt(x, y, h) {
  const { cell, margin, wide, deep, heights, probeOf } = world;
  const i = Math.min(wide - 1, Math.max(0, Math.floor((x + margin) / cell)));
  const j = Math.min(deep - 1, Math.max(0, Math.floor((y + margin) / cell)));
  let level = 0;
  for (let k = 1; k < heights.length; k++) if (Math.abs(heights[k] - h) < Math.abs(heights[level] - h)) level = k;
  return probeOf[(level * deep + j) * wide + i];
}

const NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, 1, 0]];

// Follows one ray and writes down what it found, for the sums that come later.
function follow(at, x, y, h, [dx, dy, dh], out) {
  const { ceiling } = world;
  nearestBox(x, y, h, dx, dy, dh, out);
  let [far, face] = out;
  const flat = dh > 0 ? (ceiling - h) / dh : -h / (dh || -1e-9);
  const px = x + dx * flat;
  const py = y + dy * flat;
  let kind = 1; // 0 floor, 1 wall, 2 ceiling
  if (flat < far && (dh < 0 || zoneAt(px, py))) {
    far = flat;
    face = dh > 0 ? 3 : 2;
    kind = dh > 0 ? 2 : 0;
  }
  if (far === Infinity) {
    hits.probe[at] = SKY;
    return;
  }
  // Step back a little, to stand in front of the surface instead of inside it.
  const n = NORMALS[face];
  const hx = x + dx * far + n[0] * 0.06;
  const hy = y + dy * far + n[1] * 0.06;
  const hh = h + dh * far + n[2] * 0.06;
  const zone = zoneAt(hx, hy);
  const probe = zone ? probeAt(hx + n[0] * 0.05, hy + n[1] * 0.05, hh) : -1;
  hits.probe[at] = probe >= 0 ? probe : kind === 0 ? GROUND : OUTER;
  hits.face[at] = face;
  hits.paint[at] = zone ? (zone - 1) * 3 + kind : 0;
  hits.spot.set([hx, hy, hh], at * 3);
}

function shootRays() {
  const { probes, rays } = world;
  const count = probes.length / 3;
  const total = count * rays.length;
  hits = { probe: new Int32Array(total), face: new Uint8Array(total), paint: new Uint16Array(total), spot: new Float32Array(total * 3), lit: new Uint8Array(total) };
  const out = [0, 0];
  for (let p = 0; p < count; p++) {
    for (let r = 0; r < rays.length; r++) {
      follow(p * rays.length + r, probes[p * 3], probes[p * 3 + 1], probes[p * 3 + 2], rays[r], out);
    }
  }
}

// Marks the spots that stand in direct sun.
function findSun(sun) {
  const out = [0, 0];
  const { ceiling } = world;
  for (let i = 0; i < hits.probe.length; i++) {
    hits.lit[i] = 0;
    if (hits.probe[i] === SKY) continue;
    const n = NORMALS[hits.face[i]];
    if (n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2] <= 0) continue;
    const x = hits.spot[i * 3];
    const y = hits.spot[i * 3 + 1];
    const h = hits.spot[i * 3 + 2];
    const up = (ceiling - h) / sun[2];
    if (up > 0 && zoneAt(x + sun[0] * up, y + sun[1] * up)) continue; // the roof is in the way
    nearestBox(x, y, h, sun[0], sun[1], sun[2], out);
    if (out[0] === Infinity) hits.lit[i] = 1;
  }
}

// How much each ray counts towards each of the six directions.
function rayWeights(rays) {
  const weights = new Float32Array(rays.length * 6);
  const sums = new Float32Array(6);
  rays.forEach(([dx, dy, dh], r) => {
    [dx, -dx, dh, -dh, -dy, dy].forEach((w, d) => {
      weights[r * 6 + d] = Math.max(0, w);
      sums[d] += Math.max(0, w);
    });
  });
  for (let i = 0; i < weights.length; i++) weights[i] /= sums[i % 6];
  return weights;
}

// Adds up the light, bounce after bounce. `sky` is 1 for skylight; `sun` is a direction
// for sunlight, whose own direct beam is left out because the 3D view draws it already.
function gather({ sky, sun, colors }) {
  const { rays, weights } = world;
  const count = world.probes.length / 3;
  let light = new Float32Array(count * 18);
  for (let bounce = 0; bounce < BOUNCES; bounce++) {
    const next = new Float32Array(count * 18);
    for (let p = 0; p < count; p++) {
      for (let r = 0; r < rays.length; r++) {
        const i = p * rays.length + r;
        const probe = hits.probe[i];
        const n = NORMALS[hits.face[i]];
        const beam = sun && hits.lit[i] ? n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2] : 0;
        for (let c = 0; c < 3; c++) {
          let seen;
          if (probe === SKY) seen = sky * GLASS;
          else if (probe === GROUND) seen = GARDEN[c] * (sky + beam) * GLASS;
          else if (probe === OUTER) seen = OUTSIDE_WALL * (sky + beam) * GLASS;
          else seen = colors[hits.paint[i] * 3 + c] * (light[probe * 18 + hits.face[i] * 3 + c] + beam);
          if (seen === 0) continue;
          for (let d = 0; d < 6; d++) next[p * 18 + d * 3 + c] += seen * weights[r * 6 + d];
        }
      }
    }
    light = next;
  }
  return light;
}

// Averages each probe with its neighbours in the same air, to hide the grain of the rays.
function smooth(light) {
  const { wide, deep, heights, probeOf } = world;
  const out = new Float32Array(light.length);
  for (let k = 0; k < heights.length; k++) for (let j = 0; j < deep; j++) for (let i = 0; i < wide; i++) {
    const at = (k * deep + j) * wide + i;
    const p = probeOf[at];
    if (p < 0) continue;
    const near = [p, p];
    if (i > 0) near.push(probeOf[at - 1]);
    if (i < wide - 1) near.push(probeOf[at + 1]);
    if (j > 0) near.push(probeOf[at - wide]);
    if (j < deep - 1) near.push(probeOf[at + wide]);
    const good = near.filter(q => q >= 0);
    for (const q of good) for (let v = 0; v < 18; v++) out[p * 18 + v] += light[q * 18 + v] / good.length;
  }
  return out;
}

// The wall round a window gets no light from that window, so it would look almost black.
// Furniture and curtains scatter light in a real room; sharing a part of the light
// between all six directions does the same here.
function scatter(light) {
  for (let p = 0; p < light.length; p += 18) {
    for (let c = 0; c < 3; c++) {
      let mean = 0;
      for (let d = 0; d < 6; d++) mean += light[p + d * 3 + c] / 6;
      for (let d = 0; d < 6; d++) light[p + d * 3 + c] += (mean - light[p + d * 3 + c]) * SCATTER;
    }
  }
  return light;
}

onmessage = ({ data }) => {
  if (data.world) {
    world = data.world;
    world.rays = directions(world.rayCount);
    world.weights = rayWeights(world.rays);
    shootRays();
  }
  const reply = { id: data.id };
  if (data.sky) reply.sky = scatter(smooth(smooth(gather({ sky: 1, sun: null, colors: data.colors }))));
  if (data.sun) {
    findSun(data.sun);
    reply.sun = scatter(smooth(smooth(gather({ sky: 0, sun: data.sun, colors: data.colors }))));
  }
  postMessage(reply, [reply.sky?.buffer, reply.sun?.buffer].filter(Boolean));
};
