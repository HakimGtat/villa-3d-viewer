// Values the plan does not give. Each is a guess until the user sets it.
const KEY = 'villa.settings';

export const FIELDS = [
  { key: 'ceiling', label: 'Ceiling height', min: 2.1, max: 4.0 },
  { key: 'doorHead', label: 'Door height', min: 1.9, max: 2.6 },
  { key: 'windowSill', label: 'Window sill', min: 0.3, max: 1.5 },
  { key: 'windowHead', label: 'Window top', min: 1.5, max: 3.0 },
  { key: 'smallSill', label: 'Small window sill', min: 1.0, max: 2.0 },
];

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

export class Settings {
  constructor(guesses) {
    this.guesses = guesses;
    const saved = load();
    this.values = saved.values ?? {};
    this.fov = saved.fov ?? 68;
    this.removed = saved.removed ?? [];
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ values: this.values, fov: this.fov, removed: this.removed }));
    } catch {
      // Storage can be blocked; values then last for this visit only.
    }
  }

  isGuess(key) {
    return !(key in this.values);
  }

  set(key, value) {
    this.values[key] = value;
    this.save();
  }

  reset(key) {
    delete this.values[key];
    this.save();
  }

  resetAll() {
    this.values = {};
    this.save();
  }

  // Effective heights, clamped so doors and windows fit under the ceiling.
  resolved() {
    const v = { ...this.guesses, ...this.values };
    const top = v.ceiling - 0.05;
    const windowHead = Math.min(v.windowHead, top);
    return {
      ceiling: v.ceiling,
      doorHead: Math.min(v.doorHead, top),
      windowHead,
      windowSill: Math.min(v.windowSill, windowHead - 0.3),
      smallSill: Math.min(v.smallSill, windowHead - 0.3),
    };
  }
}
