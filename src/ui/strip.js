// The single line above the dock. It says what to do in the current state (measuring,
// or looking at the drawing), or gives a first-time hint that leaves for good once
// the visitor has done what it says.
import { $, isTouch, recall, remember } from './dom.js';
import { currentMode } from './nav.js';

const KEY = 'villa.hints';
const MOVED = 0.6; // metres walked before the walking hint has done its job
const TURNED = 60; // pixels dragged before the turning hint has

const HINTS = [
  { id: 'turn', mode: 'overview', mouse: 'Drag to turn the house, scroll to move closer', touch: 'Drag to turn the house, pinch to move closer' },
  { id: 'enter', mode: 'overview', mouse: 'Double-click a room to step inside', touch: 'Double-tap a room to step inside' },
  { id: 'walk', mode: 'walk', mouse: 'Press W A S D or the arrows to walk, drag to look around', touch: 'Walk with the round pad, drag to look around' },
  { id: 'zoom', mode: 'design', view: 'plan', mouse: 'Double-click a room to zoom in to it', touch: 'Double-tap a room to zoom in to it' },
  { id: 'carry', mode: 'design', view: 'walk', mouse: 'Drag furniture to move it, drag a wall or the floor to look around', touch: 'Drag furniture to move it, drag a wall to look around' },
  { id: 'select', mode: 'design', mouse: 'Drag any furniture to move it, click it for more', touch: 'Drag any furniture to move it, tap it for more' },
];

export function initStrip(app) {
  const done = new Set((recall(KEY) ?? '').split(','));
  let hint = null;
  let walkedFrom = null;

  const finish = id => {
    if (done.has(id)) return;
    done.add(id);
    remember(KEY, [...done].join(','));
    refresh();
  };

  // A state the visitor has switched on comes before any hint.
  const activeState = () => {
    if (app.tool === 'measure') {
      const clear = { label: 'Clear', run: () => { app.measure.clear(); app.notify(); } };
      return {
        text: isTouch() ? 'Tap two points to measure between them' : 'Click two points to measure between them',
        action: app.measure.count ? clear : null,
        close: 'Stop measuring',
        onClose: () => app.setTool('look'),
      };
    }
    if (app.overlayOn) return { text: "The architect's drawing under the walls", close: 'Hide the drawing', onClose: () => app.setOverlay(false) };
    return null;
  };

  const nextHint = () => {
    const mode = currentMode(app);
    return HINTS.find(h => h.mode === mode && (!h.view || (h.view === 'walk') === app.walking) && !done.has(h.id)) ?? null;
  };

  let shown = null;
  function refresh() {
    const state = activeState();
    const next = state ? null : nextHint();
    if (next !== hint) walkedFrom = null;
    hint = next;
    shown = state ?? (hint && { text: isTouch() ? hint.touch : hint.mouse, close: 'Hide this hint', onClose: () => finish(hint.id) });
    $('strip').hidden = !shown;
    if (!shown) return;
    $('strip-text').textContent = shown.text;
    $('strip-close').setAttribute('aria-label', shown.close);
    $('strip-action').hidden = !shown.action;
    $('strip-action').textContent = shown.action?.label ?? '';
  }
  $('strip-close').addEventListener('click', () => shown.onClose());
  $('strip-action').addEventListener('click', () => shown.action.run());

  watchTurning(app, () => finish('turn'));
  app.views.addEventListener('modechange', () => app.walking && finish('enter'));
  app.addEventListener('room', e => app.tool === 'design' && e.detail && finish('zoom'));
  app.editor.addEventListener('change', () => {
    if (!app.editor.selected) return;
    finish('select');
    if (app.walking) finish('carry');
  });
  app.addEventListener('frame', () => {
    if (hint?.id !== 'walk' || app.views.tween) return;
    const p = app.camera.position;
    walkedFrom ??= p.clone();
    if (p.distanceTo(walkedFrom) > MOVED) finish('walk');
  });
  return refresh;
}

function watchTurning(app, onTurned) {
  let start = null;
  app.surface.addEventListener('pointerdown', e => { start = app.walking ? null : e; });
  addEventListener('pointermove', e => {
    if (!start || Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < TURNED) return;
    start = null;
    onTurned();
  });
  addEventListener('pointerup', () => { start = null; });
}
