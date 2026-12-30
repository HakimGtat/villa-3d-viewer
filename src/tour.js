// The guided tour: a look from above, a walk through the best rooms, and a last look.
//
// Where to stand and what to look at are worked out when the tour starts, from the
// rooms and the furniture as they are then, so it also works on a rearranged design.
//
// `Views` does all the moving. The tour asks it to go somewhere, waits until it has
// arrived, pauses, and goes on. If anything else moves the camera, the tour ends.
import { WalkMap, distanceTo, inside, lineHits } from './pathfinding.js';
import { yawTowards } from './controls.js';

const PACE = 1.6;          // walking speed, metres per second
const OVERVIEW_TIME = 8;   // seconds
const OVERVIEW_TURN = 1.2; // speed of the slow arc; 2 would be one round per 30 seconds
const LOOK_SWING = 0.35;   // how far the view swings to each side at a stop, in radians
const LOOK_DOWN = -0.1;
const TALL = 1.5;          // furniture this high hides what is behind it
const DOORWAY_GAP = 0.6;   // stop at least this far from a door or archway
const HEADINGS = 24;       // directions tried at each standing point

const roomId = room => room.name ?? room.label;
const metres = v => v.toFixed(1);

// The rooms in walking order, with what to say in each. Only what the plan shows.
// `size` is the room's own size line, for example "4.50 × 5.00 m, 22.5 m²".
const ROOMS = [
  { room: 'Lobby', atStart: true, title: 'The lobby', text: () => 'Come in! The double front door brings you here, with the gents salon to one side and the central hall straight ahead.' },
  { room: 'Gents Salon', title: 'Gents salon', text: size => `This is the gents salon, with its own door off the lobby: ${size}.` },
  { room: 'Women Salon', title: 'Women salon', text: size => `And this is the women salon, through the archway from the central hall. It has windows on two sides: ${size}.` },
  { room: 'Central Hall', title: 'Central hall', text: () => 'This is the central hall. The planted court beside it is walled in glass, so you can see the greenery as you walk past.' },
  { room: 'Living Room', title: 'Living and eating', text: (size, area) => `The living room and the eating hall share one open space of ${metres(area)} m², with nothing dividing them.` },
  { room: 'Kitchen', title: 'Kitchen', text: size => `The kitchen is open to the eating hall, so whoever is cooking can still join in: ${size}.` },
  { room: 'Master Bedroom', title: 'Master bedroom', text: (size, area) => `The master bedroom is ${metres(area)} m² and has its own bathroom through the inner door.` },
  { room: 'Bedroom 2', title: 'A bedroom', text: size => `Last stop: the larger of the two other bedrooms, at the far end of the hall. It is ${size}.` },
];

export class Tour extends EventTarget {
  constructor(app) {
    super();
    this.app = app;
    this.playing = false;
    this.index = 0;
    this.plan = null;
    this.phase = 'go';   // 'go' (set off), 'travel' or 'pause'
    this.time = 0;       // seconds spent at this stop
    this.move = null;    // the flight or walk this tour asked for
    this.toClose = new Set(); // ids of doors to close again afterwards

    const { views } = app;
    views.connect(app);
    views.addEventListener('dooropened', e => { if (this.playing) this.toClose.add(e.detail); });
    views.addEventListener('interrupt', () => {
      if (!this.playing) return;
      this.stop();
      app.notice('Tour ended. Look around as you like.');
    });
  }

  // The stops can be read before the tour starts, so they are planned on first use.
  get stops() { return this.plan ??= planStops(this.app); }

  notify() { this.dispatchEvent(new Event('change')); }

  // Controls

  start() {
    if (this.playing) return;
    this.app.setTool('look');
    this.app.setOverlay(false);
    this.app.setRoof(false, false);
    this.plan = planStops(this.app); // again, because furniture may have moved
    this.playing = true;
    this.goTo(0);
  }

  // Leaves the visitor where they are: walking, or looking from above.
  stop() {
    if (!this.playing) return;
    const { views } = this.app;
    this.playing = false;
    views.orbit.autoRotate = false;
    if (views.route && views.route === this.move) views.halt();
    this.move = null;
    this.notify();
  }

  next() {
    if (!this.playing) return;
    if (this.index + 1 < this.stops.length) this.goTo(this.index + 1);
    else this.stop();
  }

  prev() {
    if (this.playing) this.goTo(Math.max(0, this.index - 1));
  }

  goTo(index) {
    const { views } = this.app;
    this.index = index;
    this.phase = 'go';
    this.time = 0;
    views.orbit.autoRotate = false;
    if (views.route) views.halt();
    this.notify();
  }

  // Every frame

  update(dt) {
    if (!this.playing) return this.closeDoors();
    if (this.someoneElseMoved()) return this.stop();
    if (this.phase === 'pause') return this.pause(dt);
    if (this.app.views.tween) return; // let a landing finish first
    if (this.phase === 'go') this.setOff();
    else if (!this.app.views.route) this.arrive();
  }

  // For example a click in the room list, or the button that leaves the walk.
  someoneElseMoved() {
    const { views } = this.app;
    const move = views.tween ?? views.route;
    if (this.phase === 'go') return false;
    return (move && move !== this.move) || views.mode !== this.mode;
  }

  setOff() {
    const { views } = this.app;
    const stop = this.stops[this.index];
    if (stop.overview) {
      if (views.mode === 'walk' || !views.atHome) views.resetView();
    } else if (views.mode === 'orbit') {
      views.enterWalk(stop.x, stop.y, stop.yaw * 180 / Math.PI + 90);
    } else if (!views.walkTo(stop.x, stop.y, { within: stop.within, speed: PACE, facing: stop.yaw })) {
      views.moveTo(stop.x, stop.y, stop.yaw); // no way there on foot
    }
    this.move = views.tween ?? views.route;
    this.mode = views.mode;
    this.phase = 'travel';
  }

  arrive() {
    this.phase = 'pause';
    this.time = 0;
    this.move = null;
  }

  pause(dt) {
    const { views } = this.app;
    const stop = this.stops[this.index];
    this.time += dt;
    if (stop.overview) {
      views.orbit.autoRotate = !views.reduced;
      views.orbit.autoRotateSpeed = OVERVIEW_TURN;
    } else {
      // Look to one side, then the other, and end facing the middle again.
      const swing = views.reduced ? 0 : Math.sin(this.time / stop.time * Math.PI * 2) * LOOK_SWING;
      views.turnTowards(stop.yaw + swing, LOOK_DOWN, dt, 0.5);
    }
    if (this.time > stop.time) this.next();
  }

  // Closes the doors the tour opened, once nobody stands in them.
  closeDoors() {
    if (!this.toClose.size) return;
    const { app } = this;
    const before = this.toClose.size;
    for (const id of this.toClose) {
      const door = app.views.findDoor(id);
      if (door && app.blocksClosing(door)) continue;
      if (door) door.target = 0;
      this.toClose.delete(id);
    }
    if (this.toClose.size < before) app.notify();
  }
}

// Planning the stops

function planStops(app) {
  const { rooms } = app.floor;
  const { width, depth } = app.house.site;
  const stops = [{
    overview: true, time: OVERVIEW_TIME, title: 'Welcome',
    text: `Here is the whole ${app.floor.name.toLowerCase()} from above, on a plot of ${metres(width)} by ${metres(depth)} m. Let me show you round.`,
  }];

  const map = new WalkMap(app.views.walkable(), app.views.solidsWithoutDoors());
  const reachable = map.reachable(app.floor.start);
  const free = map.freePoints();
  const blockers = sightBlockers(app);
  for (const plan of ROOMS) {
    const room = rooms.find(r => roomId(r) === plan.room);
    if (!room) continue;
    const { text: size, area } = app.roomInfo(room);
    const rects = app.roomGroup(room).flatMap(r => r.rects);
    // A room whose way in is blocked by furniture is still shown, by hopping there.
    const view = bestView(app, plan, rects, reachable, blockers) ?? bestView(app, plan, rects, free, blockers);
    if (!view) continue; // the room is full, so there is nowhere to stand
    const text = plan.text(size, area);
    stops.push({ title: plan.title, text, within: rects, time: readingTime(text), ...view });
  }

  stops.push({
    overview: true, time: OVERVIEW_TIME, title: 'That was the villa',
    text: 'And that is the whole house again. Walk through it yourself, or start changing things.',
  });
  return stops;
}

// The best place to stand in one room, for the room list. Null if there is no way in.
export function viewOfRoom(app, room) {
  const map = new WalkMap(app.views.walkable(), app.views.solidsWithoutDoors());
  const { x, y } = app.views.position;
  return bestView(app, {}, room.rects, map.reachable({ x, y }), sightBlockers(app));
}

const readingTime = text => Math.max(6, 2.5 + text.split(' ').length * 0.28);

// The parts of the house you cannot see through: walls without their openings, doors,
// and tall furniture. Windows, archways and glass walls do not count.
function sightBlockers(app) {
  const blockers = app.current.doors.map(d => d.rect);
  for (const wall of app.floor.walls) {
    const { from: start, to: end, part } = wallRun(wall);
    let from = start;
    for (const o of [...(wall.open ?? [])].sort((a, b) => a.from - b.from)) {
      if (o.from > from) blockers.push(part(from, o.from));
      from = o.to;
    }
    if (end > from) blockers.push(part(from, end));
  }
  for (const f of app.current.footprints) if (f.height > TALL) blockers.push(f.rect);
  return blockers;
}

// The doors and archways, where a visitor should not stop to look around.
function doorways(app) {
  return app.floor.walls.flatMap(wall => (wall.open ?? [])
    .filter(o => o.type !== 'window')
    .map(o => wallRun(wall).part(o.from, o.to)));
}

// Where a wall begins and ends along its length, and a way to cut out a part of it.
function wallRun({ r: [x0, x1, y0, y1] }) {
  if (x1 - x0 > y1 - y0) return { from: x0, to: x1, part: (from, to) => [from, to, y0, y1] };
  return { from: y0, to: y1, part: (from, to) => [x0, x1, from, to] };
}

// Things worth seeing from a room, each with a weight.
function sights(app, rects) {
  const list = [];
  // The room itself, as evenly spread points, so that a wide view wins.
  for (const [x0, x1, y0, y1] of rects) {
    for (let x = x0 + 0.4; x < x1; x += 0.8) for (let y = y0 + 0.4; y < y1; y += 0.8) list.push({ x, y, weight: 1 });
  }
  for (const { rect: [x0, x1, y0, y1] } of app.current.footprints) {
    const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
    if (rects.some(r => inside(r, x, y))) list.push({ x, y, weight: 3 });
  }
  for (const { plant: [x, y] } of app.floor.courts ?? []) list.push({ x, y, weight: 6 });
  return list;
}

// The spot in a room, and the direction, from which the most can be seen.
function bestView(app, plan, rects, points, blockers) {
  const { start } = app.floor;
  let spots = points.filter(p => rects.some(r => inside(r, p.x, p.y)));
  if (plan.atStart && spots.length) return { ...nearestTo(start, spots), yaw: (start.facing - 90) * Math.PI / 180 };
  const openings = doorways(app);
  const inRoom = spots.filter(p => !openings.some(r => distanceTo(r, p.x, p.y) < DOORWAY_GAP));
  if (inRoom.length) spots = inRoom;
  // One spot every 40 cm is plenty, unless the room is very small or crowded.
  const sparse = spots.filter(p => Math.round(p.x * 10) % 4 === 0 && Math.round(p.y * 10) % 4 === 0);
  if (sparse.length > 5) spots = sparse;

  const targets = sights(app, rects);
  const halfWidth = halfViewWidth(app);
  let best = null;
  for (const spot of spots) {
    const seen = targets
      .filter(t => Math.hypot(t.x - spot.x, t.y - spot.y) < 9 && !blockers.some(r => lineHits(r, spot, t)))
      .map(t => ({ yaw: yawTowards(t.x - spot.x, t.y - spot.y), weight: t.weight * closeness(spot, t) }));
    for (let i = 0; i < HEADINGS; i++) {
      const yaw = i / HEADINGS * Math.PI * 2;
      // What is in the middle of the picture counts more than what is at its edge.
      let score = 0;
      for (const t of seen) score += t.weight * Math.max(0, Math.cos(t.yaw - yaw) - Math.cos(halfWidth));
      if (!best || score > best.score) best = { x: spot.x, y: spot.y, yaw, score };
    }
  }
  return best;
}

// Things right in front of your feet fill the view without showing much.
function closeness(spot, target) {
  return Math.min(1, Math.hypot(target.x - spot.x, target.y - spot.y) / 2);
}

function nearestTo({ x, y }, spots) {
  const gap = p => Math.hypot(p.x - x, p.y - y);
  return spots.reduce((best, p) => (gap(p) < gap(best) ? p : best));
}

// Half the angle the camera sees from side to side. Narrow on a phone held upright.
function halfViewWidth(app) {
  const halfHeight = app.fov / 2 * Math.PI / 180;
  return Math.min(0.9, Math.atan(Math.tan(halfHeight) * app.camera.aspect));
}
