// The page's own layout rules, for use in Node, so a house that is arranged here passes
// the same check in the page (`app.validate()`).
import { registerHooks } from 'node:module';

const THREE = new URL('../../vendor/three/three.module.js', import.meta.url).href;
// What index.html's import map does, and the one thing the modules ask a browser at the start.
registerHooks({ resolve: (name, context, next) => (name === 'three' ? { url: THREE, shortCircuit: true } : next(name, context)) });
globalThis.matchMedia ??= () => ({ matches: false });

export const { CATALOG, curtainWidth } = await import('../../src/catalog.js');
export const { footprintsOf } = await import('../../src/furnish.js');
export const { footprintOf } = await import('../../src/furniture.js');
export const { openingHeights, solidStretches, wallFrame } = await import('../../src/walls.js');
export const { blockedRooms, crowding } = await import('../../src/validate.js');

// What a visitor cannot walk through: walls and windows, as src/walls.js reports them.
export const collidersOf = walls => walls.flatMap(wall => {
  const f = wallFrame(wall);
  const windows = f.openings.filter(o => o.type === 'window').map(o => [o.from, o.to]);
  return [...solidStretches(f), ...windows].map(([from, to]) => f.rect(from, to, f.c[0], f.c[1]));
});
