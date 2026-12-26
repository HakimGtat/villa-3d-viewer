// Slides the picture so the house sits in the middle of the space the controls leave
// free, instead of hiding behind an open panel. Only the picture moves, not the camera,
// and pointing at things still works because Three.js knows about the shift.
import { $ } from './dom.js';

const SPEED = 9; // higher settles faster
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// How far the middle of the free space is from the middle of the screen, in pixels.
function wantedShift(app) {
  if (app.walking || app.cinematic) return { x: 0, y: 0 };
  const shown = id => ($(id).checkVisibility() ? $(id).getBoundingClientRect() : null);
  const panel = shown('design-panel');
  const beside = panel && panel.left > innerWidth * 0.4 && panel.height > innerHeight / 2;
  const right = beside ? panel.left : innerWidth;
  const top = shown('topbar')?.bottom ?? 0;
  // The one-line hint is left out, or the house would jump each time it comes and goes.
  const low = ['welcome', 'tour-bar', 'dock', ...(beside ? [] : ['design-panel'])].map(shown).filter(Boolean);
  const buttons = app.tool === 'design' ? 68 : 0; // room for the buttons of a selected piece
  const bottom = Math.min(innerHeight, ...low.map(r => r.top)) - buttons;
  if (app.tool === 'design') app.views.setFree(right / innerWidth * 0.94, Math.max(0.2, (bottom - top) / innerHeight * 0.96));
  return { x: (right - innerWidth) / 2, y: (top + bottom - innerHeight) / 2 };
}

export function initFraming(app) {
  const now = { x: 0, y: 0 };
  let wanted = now;
  let last = performance.now();

  const apply = () => {
    const [w, h] = [innerWidth, innerHeight];
    if (!now.x && !now.y) app.camera.clearViewOffset();
    else app.camera.setViewOffset(w, h, -now.x, -now.y, w, h);
  };
  app.addEventListener('frame', () => {
    const time = performance.now();
    const step = reduced.matches ? 1 : Math.min(1, (time - last) / 1000 * SPEED);
    last = time;
    if (now.x === wanted.x && now.y === wanted.y) return;
    for (const axis of ['x', 'y']) {
      now[axis] += (wanted[axis] - now[axis]) * step;
      if (Math.abs(wanted[axis] - now[axis]) < 0.5) now[axis] = wanted[axis];
    }
    apply();
  });
  // Runs whenever something that takes up space appears, leaves or changes size.
  const measure = () => { wanted = wantedShift(app); };
  const sizes = new ResizeObserver(measure);
  for (const id of ['design-panel', 'tour-bar', 'dock', 'welcome']) sizes.observe($(id));
  addEventListener('resize', () => {
    measure();
    apply();
  });
  return measure;
}
