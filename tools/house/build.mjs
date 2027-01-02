// Makes a complete house for the page from a traced floor plan.
//
//   node tools/house/build.mjs farmhouse
//
// Reads tools/house/plans/<id>.json and writes data/<id>.json: walls, rooms, furniture, the
// outside, the tour and the picture cameras. Then add the id to src/houses.js. To change the
// house, change the traced plan or the recipes and run this again, so nothing is lost.
// docs/new-house.md explains how to trace a plan.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { furnish } from './arrange.mjs';
import { drawOutside, porchSeats } from './outside.mjs';
import { cm, readPlan, thresholds } from './plan.mjs';
import { blockedRooms, collidersOf, crowding, footprintsOf } from './rules.mjs';
import { tourOf } from './tour.mjs';

const FLOORS = { kitchen: 'tile', bath: 'tile', utility: 'tile', store: 'stone', hall: 'wood' };
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');

const id = process.argv[2];
if (!/^[a-z][\w-]*$/.test(id ?? '') || id === 'house') throw new Error('Give the name of a traced plan, for example: node tools/house/build.mjs farmhouse');
const plan = JSON.parse(fs.readFileSync(path.join(ROOT, `tools/house/plans/${id}.json`), 'utf8'));
const shape = readPlan(plan);
const { walls, rooms, porches } = shape;

// Inside the front door, looking in.
function entrance() {
  for (const { r, open = [] } of walls) {
    const door = open.find(o => o.front);
    if (!door) continue;
    const alongX = r[1] - r[0] > r[3] - r[2];
    const along = (door.from + door.to) / 2;
    const into = door.swing ?? 1; // a front door opens inwards
    const across = (alongX ? (into > 0 ? r[3] : r[2]) : (into > 0 ? r[1] : r[0])) + into * 0.9;
    return { x: cm(alongX ? along : across), y: cm(alongX ? across : along), facing: alongX ? into * 90 : (into > 0 ? 0 : 180) };
  }
  throw new Error('One door needs "front": true');
}

// Spaces with a divider between them are one open-plan space.
function openPlan(room) {
  const { unit, origin } = plan;
  const linked = (plan.dividers ?? []).flatMap(d => {
    const [x, y] = d.x !== undefined ? [d.x, (d.from + d.to) / 2] : [(d.from + d.to) / 2, d.y];
    const [wx, wy] = [origin[0] + x * unit, origin[1] + y * unit];
    const beside = rooms.filter(q => q.rects.some(r => wx > r[0] - 0.05 && wx < r[1] + 0.05 && wy > r[2] - 0.05 && wy < r[3] + 0.05));
    return beside.includes(room) ? beside : [];
  });
  return linked.length ? { open: [...new Set(linked)].map(r => r.name ?? r.label).join(' + ') } : {};
}

for (const room of rooms) Object.assign(room, openPlan(room));

const floor = {
  name: 'Ground Floor',
  elevation: 0,
  ...(plan.drawing ? { plan: { image: plan.drawing.image, area: [...shape.at(plan.drawing.area[0], plan.drawing.area[2]), ...shape.at(plan.drawing.area[1], plan.drawing.area[3])].map((v, i, a) => a[[0, 2, 1, 3][i]]) } } : {}),
  start: entrance(),
  walls,
  rooms: rooms.map(r => ({
    ...(r.label ? { label: r.label } : {}), ...(r.name ? { name: r.name } : {}), ...(r.open ? { open: r.open } : {}), floor: r.floor ?? FLOORS[r.use] ?? 'wood', rects: r.rects,
    // The name stands in the biggest part of the room.
    ...(r.label ? { labelAt: [cm((r.rects[0][0] + r.rects[0][1]) / 2), cm((r.rects[0][2] + r.rects[0][3]) / 2)] } : {}),
  })),
  patches: [{ floor: 'stone', rects: thresholds(walls) }],
  ...(porches.length ? { porch: { rects: porches.map(p => p.r) } } : {}),
  outside: drawOutside(plan, shape),
};
const params = { ...plan.defaults, drawnCeiling: plan.defaults.ceiling, raisedSill: 0, raisedHead: 0 };
// Before any furniture, so that a door missing from the plan is not mistaken for a crowded room.
const shut = blockedRooms(floor, { ...footprintsOf([]), colliders: collidersOf(walls) }, plan.site);
if (shut.length) throw new Error(`No way in, or one narrower than 0.6 m: ${shut.join(', ')}. Is a door missing in the plan?`);
floor.furniture = [...furnish({ ...floor, rooms }, plan.site, params), ...porchSeats(shape)];

const built = { ...footprintsOf(floor.furniture), colliders: collidersOf(walls) };
const problems = [...blockedRooms(floor, built, plan.site), ...crowding(floor, built, params)];
if (problems.length) throw new Error(`The layout breaks these rules:\n${problems.join('\n')}`);

const house = { name: plan.name, about: plan.about, source: plan.source, ...(plan.style ? { style: plan.style } : {}), site: plan.site, defaults: plan.defaults, tour: tourOf(rooms, plan), floors: [floor] };
// One line for each wall, room and piece, so changes are easy to read.
const text = JSON.stringify(house, null, 2).replace(/\[[^[\]{}]*\]|\{[^[\]{}]*\}/g, part => part.replace(/\s*\n\s*/g, ' '));
fs.writeFileSync(path.join(ROOT, `data/${id}.json`), `${text}\n`);
console.log(`data/${id}.json: ${walls.length} walls, ${rooms.length} rooms, ${floor.furniture.length} pieces of furniture, no layout problems`);

// Pictures of two houses in the same place and light look alike, so say when that would happen.
const sceneOf = file => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', file), 'utf8')).floors?.[0].outside?.scene ?? 'rain';
const scene = sceneOf(`${id}.json`);
const alike = fs.readdirSync(path.join(ROOT, 'data')).filter(f => f.endsWith('.json') && f !== `${id}.json` && sceneOf(f) === scene);
if (alike.length) console.warn(`Its pictures would look like those of ${alike.join(', ')}: all use the scene "${scene}". Give the plan another \`scene\`, or add one in tools/render/scenes.py.`);
