// The design: everything a visitor can change about the villa. It is the single
// source of truth. Views never edit meshes directly; they change the design and
// redraw when it says it changed. It also handles undo, saving and share links.

// Where this browser keeps the visitor's own design of a house.
const keyOf = house => `${house.id}.design`;
const OLD_KEY = 'villa.settings'; // from before there were other houses
const HISTORY = 80;
const MAX_ITEMS = 300;
const NAME_LENGTH = 40;
const MAX_CODE = 40_000; // characters in a share link; a full house needs far fewer
const MAX_UNPACKED = 400_000; // bytes

export const HEIGHTS = [
  { key: 'ceiling', label: 'Ceiling height', min: 2.1, max: 4.0 },
  { key: 'doorHead', label: 'Inner door height', min: 1.9, max: 2.8, guess: true },
  { key: 'windowSill', label: 'Window sill', min: 0.3, max: 1.5 },
  { key: 'windowHead', label: 'Window top', min: 1.5, max: 3.0 },
  { key: 'smallSill', label: 'Small window sill', min: 1.0, max: 2.0 },
];
export const TIME = { min: 5, max: 23, default: 15 };
export const DEFAULT_STYLE = 'mono'; // for a house that names no `style` of its own

export const roomId = room => room.name ?? room.label;

const clone = v => JSON.parse(JSON.stringify(v));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const LIFT = { min: -2.5, max: 3.5 }; // metres a piece may be moved up or down from where it rests
const cm = v => Math.round(v * 100) / 100;
const turn = deg => ((Math.round(deg) % 360) + 360) % 360;
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function baseItems(house) {
  return house.floors.flatMap((floor, f) => floor.furniture.map(item => ({
    ...item, rot: item.rot ?? 0, floor: f, id: `${f ? `${f}:` : ''}${item.type}@${item.x},${item.y}`,
  })));
}

export class Design extends EventTarget {
  // `known` says which ids are allowed, because share links are untrusted input:
  // { types, styles, floors, paints }, each a Set.
  constructor(house, known, { persist = true } = {}) {
    super();
    this.house = house;
    this.known = known;
    this.persist = persist;
    this.base = baseItems(house);
    this.rooms = new Set(house.floors.flatMap(f => f.rooms.map(roomId)));
    this.past = [];
    this.future = [];
    this.pending = null;
    this.state = this.blank();
  }

  blank() {
    return { name: '', style: this.known.styles.has(this.house.style) ? this.house.style : DEFAULT_STYLE, time: TIME.default, heights: {}, finishes: {}, items: clone(this.base) };
  }

  get items() { return this.state.items; }
  item(id) { return this.state.items.find(i => i.id === id) ?? null; }

  // Changing

  emit(kind) {
    this.dispatchEvent(new CustomEvent('change', { detail: { kind } }));
  }

  remember(before) {
    this.past.push(before);
    if (this.past.length > HISTORY) this.past.shift();
    this.future = [];
  }

  // Everything between begin and commit, such as a whole drag, is one undo step.
  begin() {
    this.pending ??= JSON.stringify(this.state);
  }

  commit() {
    const before = this.pending;
    this.pending = null;
    if (before === null || before === JSON.stringify(this.state)) return;
    this.remember(before);
    this.save();
    this.emit('history');
  }

  // Abandons the gesture and puts everything back.
  cancel() {
    if (this.pending === null) return;
    this.state = JSON.parse(this.pending);
    this.pending = null;
    this.emit('all');
  }

  change(kind, edit) {
    if (this.pending !== null) {
      edit(this.state);
      this.emit(kind);
      return;
    }
    const before = JSON.stringify(this.state);
    edit(this.state);
    // Choosing what is already chosen should not add an undo step that does nothing.
    if (JSON.stringify(this.state) === before) return;
    this.remember(before);
    this.save();
    this.emit(kind);
  }

  setName(name) { this.change('name', s => { s.name = String(name).trim().slice(0, NAME_LENGTH); }); }
  setTime(time) { this.change('time', s => { s.time = clamp(time, TIME.min, TIME.max); }); }

  // A style repaints everything, so per-room choices are cleared with it.
  setStyle(style) {
    if (!this.known.styles.has(style) || style === this.state.style) return;
    this.change('style', s => { s.style = style; s.finishes = {}; });
  }

  // patch: { floor?: floorId | null, wall?: paintId | null }. null goes back to the style's choice.
  setFinish(room, patch) {
    this.change('finishes', s => {
      const next = { ...s.finishes[room], ...patch };
      for (const k of Object.keys(next)) if (next[k] === null) delete next[k];
      if (Object.keys(next).length) s.finishes[room] = next;
      else delete s.finishes[room];
    });
  }

  setHeight(key, value) {
    const field = HEIGHTS.find(h => h.key === key);
    if (!field) return;
    this.change('heights', s => {
      if (value === null) delete s.heights[key];
      else s.heights[key] = clamp(value, field.min, field.max);
    });
  }

  resetHeights() { this.change('heights', s => { s.heights = {}; }); }

  addItem(item) {
    if (this.items.length >= MAX_ITEMS) return null;
    const id = `new:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    this.change('items', s => s.items.push({ rot: 0, floor: 0, ...item, id }));
    return id;
  }

  updateItem(id, patch) {
    if (!this.item(id)) return;
    this.change('items', s => Object.assign(s.items.find(i => i.id === id), patch, { id }));
  }

  removeItem(id) {
    if (!this.item(id)) return;
    this.change('items', s => { s.items = s.items.filter(i => i.id !== id); });
  }

  clearItems() { this.change('items', s => { s.items = []; }); }
  resetItems() { this.change('items', s => { s.items = clone(this.base); }); }
  reset() { this.change('all', s => Object.assign(s, this.blank())); }

  // Undo

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  undo() { this.step(this.past, this.future); }
  redo() { this.step(this.future, this.past); }

  step(from, to) {
    if (!from.length || this.pending) return;
    to.push(JSON.stringify(this.state));
    this.state = JSON.parse(from.pop());
    this.save();
    this.emit('all');
  }

  // Heights

  // Whether a height is still the house's own: read off the drawing, or a guess for the inner doors.
  isGuess(key) { return !(key in this.state.heights); }

  // Effective heights, clamped so doors and windows fit under the ceiling.
  heights() {
    const v = { ...this.house.defaults, ...this.state.heights };
    const top = v.ceiling - 0.05;
    const windowHead = Math.min(v.windowHead, top);
    return {
      ceiling: v.ceiling,
      drawnCeiling: this.house.defaults.ceiling,
      doorHead: Math.min(v.doorHead, top),
      windowHead,
      windowSill: Math.min(v.windowSill, windowHead - 0.3),
      smallSill: Math.min(v.smallSill, windowHead - 0.3),
      // How far the visitor moved them all, for openings with a height of their own.
      raisedSill: v.windowSill - this.house.defaults.windowSill,
      raisedHead: v.windowHead - this.house.defaults.windowHead,
    };
  }

  // Packing: only the differences from the architect's layout, so links stay short.

  pack() {
    const s = this.state;
    const now = new Map(s.items.map(i => [i.id, i]));
    const row = i => [i.type, cm(i.x), cm(i.y), turn(i.rot), i.w ?? 0, i.d ?? 0, i.color ?? 0, i.floor ?? 0, ...(i.lift ? [cm(i.lift)] : [])];
    const removed = [];
    const moved = {};
    for (const b of this.base) {
      const i = now.get(b.id);
      if (!i) removed.push(b.id);
      else if (JSON.stringify(row(i)) !== JSON.stringify(row(b))) moved[b.id] = row(i);
    }
    const bases = new Set(this.base.map(b => b.id));
    const added = s.items.filter(i => !bases.has(i.id)).map(row);
    const out = { v: 1, s: s.style, t: cm(s.time) };
    if (s.name) out.n = s.name;
    if (Object.keys(s.heights).length) out.h = s.heights;
    if (Object.keys(s.finishes).length) out.f = s.finishes;
    if (removed.length) out.r = removed;
    if (Object.keys(moved).length) out.m = moved;
    if (added.length) out.a = added;
    return out;
  }

  // Rebuilds a state from packed data, ignoring anything it does not recognise.
  unpack(p) {
    if (!isObject(p) || p.v !== 1) return null;
    const s = this.blank();
    if (typeof p.n === 'string') s.name = p.n.slice(0, NAME_LENGTH);
    if (this.known.styles.has(p.s)) s.style = p.s;
    if (Number.isFinite(p.t)) s.time = clamp(p.t, TIME.min, TIME.max);
    for (const { key, min, max } of HEIGHTS) {
      const v = isObject(p.h) ? p.h[key] : null;
      if (Number.isFinite(v)) s.heights[key] = clamp(v, min, max);
    }
    if (isObject(p.f)) {
      for (const [room, finish] of Object.entries(p.f)) {
        if (!this.rooms.has(room) || !isObject(finish)) continue;
        const clean = {};
        if (this.known.floors.has(finish.floor)) clean.floor = finish.floor;
        if (this.known.paints.has(finish.wall)) clean.wall = finish.wall;
        if (Object.keys(clean).length) s.finishes[room] = clean;
      }
    }
    const { width, depth } = this.house.site;
    const read = row => {
      if (!Array.isArray(row) || !this.known.types.has(row[0]) || !row.slice(1, 6).every(Number.isFinite)) return null;
      const [type, x, y, rot, w, d, color, floor, lift] = row;
      const item = { type, x: clamp(x, 0, width), y: clamp(y, 0, depth), rot: turn(rot), floor: Number.isInteger(floor) && this.house.floors[floor] ? floor : 0 };
      if (w > 0) item.w = clamp(w, 0.2, 8);
      if (d > 0) item.d = clamp(d, 0.2, 8);
      if (/^#[0-9a-f]{6}$/i.test(color)) item.color = color;
      if (Number.isFinite(lift) && lift) item.lift = clamp(lift, LIFT.min, LIFT.max);
      return item;
    };
    const removed = new Set(Array.isArray(p.r) ? p.r : []);
    s.items = this.base.flatMap(b => {
      if (removed.has(b.id)) return [];
      const change = isObject(p.m) && Object.hasOwn(p.m, b.id) ? read(p.m[b.id]) : null;
      return [{ ...(change ?? clone(b)), id: b.id }];
    });
    const added = Array.isArray(p.a) ? p.a.slice(0, MAX_ITEMS) : [];
    added.forEach((row, n) => {
      const item = read(row);
      if (item) s.items.push({ ...item, id: `new:${n}` });
    });
    return s;
  }

  // Saving

  save() {
    if (!this.persist) return;
    try {
      localStorage.setItem(keyOf(this.house), JSON.stringify(this.pack()));
    } catch {
      // Storage can be blocked; the design then lasts for this visit only.
    }
  }

  hasSaved() {
    try { return localStorage.getItem(keyOf(this.house)) !== null; } catch { return false; }
  }

  // Returns true if an earlier design was found.
  restore() {
    if (!this.persist) return false;
    try {
      const saved = this.unpack(JSON.parse(localStorage.getItem(keyOf(this.house))));
      if (saved) {
        this.state = saved;
        return true;
      }
      if (this.house.id !== 'villa') return false;
      const old = JSON.parse(localStorage.getItem(OLD_KEY));
      if (!isObject(old)) return false;
      this.state = this.unpack({ v: 1, h: old.values, r: old.removed });
      return true;
    } catch {
      return false;
    }
  }
}

// Share links: the packed design, compressed, after a `#d=` in the address. Browsers
// never send that part to the server, so a design is not stored anywhere online.

async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export async function encodeDesign(packed) {
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(packed)), new CompressionStream('deflate-raw'));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

// Reads a stream, but gives up if it is too long: a tiny link can unpack to gigabytes.
async function readAtMost(stream, limit) {
  const parts = [];
  let size = 0;
  for (const reader = stream.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) return new Uint8Array(await new Blob(parts).arrayBuffer());
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error('This design is too big to be real');
    }
    parts.push(value);
  }
}

export async function decodeDesign(text) {
  if (text.length > MAX_CODE) return null;
  try {
    const raw = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
    const packed = new Blob([Uint8Array.from(raw, c => c.charCodeAt(0))]);
    const bytes = await readAtMost(packed.stream().pipeThrough(new DecompressionStream('deflate-raw')), MAX_UNPACKED);
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}
