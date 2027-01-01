// The View menu: room names, the drawing, measuring, doors, heights and so on.
import { HEIGHTS } from '../design.js';
import { $, designSlider, el, press, releaseSlider } from './dom.js';
import { closeAll, makePanel } from './panels.js';

const metres = v => `${v.toFixed(2)} m`;

function heightRow(app, field) {
  const id = `height-${field.key}`;
  const badge = el('span', { className: 'badge' });
  const output = el('output');
  const slider = el('input', { id, type: 'range', min: field.min, max: field.max, step: 0.05 });
  const reset = el('button', { className: 'button small-text bare', textContent: 'Undo my change' });
  reset.setAttribute('aria-label', `Undo my change to the ${field.label.toLowerCase()}`);
  designSlider(slider, app.design, v => app.design.setHeight(field.key, v));
  reset.addEventListener('click', () => app.design.setHeight(field.key, null));

  const row = el('div', { className: 'height' }, el('label', { htmlFor: id, textContent: field.label }), badge, output, slider, reset);
  const refresh = () => {
    const value = app.design.heights()[field.key];
    const guess = app.design.isGuess(field.key);
    slider.value = value;
    output.textContent = metres(value);
    badge.textContent = !guess ? 'Yours' : field.guess ? 'Guess' : 'Drawing';
    badge.classList.toggle('yours', !guess);
    reset.hidden = guess;
  };
  return { row, refresh };
}

function initHeights(app) {
  const rows = HEIGHTS.map(field => heightRow(app, field));
  $('height-rows').append(...rows.map(r => r.row));
  $('heights-reset').addEventListener('click', () => app.design.resetHeights());
  return () => {
    rows.forEach(r => r.refresh());
    $('heights-reset').hidden = HEIGHTS.every(h => app.design.isGuess(h.key));
  };
}

// While looking down at the house: how tall the walls are drawn. While walking: how wide the view is.
function initViewSliders(app) {
  const cut = $('cut-range');
  const fov = $('fov-range');
  cut.addEventListener('input', () => app.setCut(parseFloat(cut.value)));
  fov.addEventListener('input', () => app.setFov(parseFloat(fov.value)));
  releaseSlider(cut);
  releaseSlider(fov);
  return () => {
    const { ceiling } = app.design.heights();
    const height = Math.min(app.cut, ceiling);
    $('cut-row').hidden = app.walking;
    $('fov-row').hidden = !app.walking;
    cut.max = ceiling;
    cut.value = height;
    $('cut-text').textContent = height >= ceiling ? 'Full' : metres(height);
    fov.value = app.fov;
    $('fov-text').textContent = `${Math.round(app.fov)}°`;
  };
}

export function initViewMenu(app) {
  const panel = makePanel($('view-button'), $('view-panel'), { onToggle: () => refresh() });
  const refreshHeights = initHeights(app);
  const refreshSliders = initViewSliders(app);

  // These are done in one press, so the menu gets out of the way.
  const onceOnly = (id, run) => $(id).addEventListener('click', () => {
    panel.close();
    run();
  });
  $('labels').addEventListener('click', () => app.setLabels(!app.labelsOn));
  $('doors').addEventListener('click', () => app.setAllDoors(!app.anyDoorOpen));
  onceOnly('roof', () => app.setRoof(!app.roofOn));
  $('overlay').hidden = !app.hasDrawing;
  onceOnly('overlay', () => {
    app.setTool('look');
    app.setOverlay(!app.overlayOn);
  });
  onceOnly('measure', () => app.setTool('measure'));
  onceOnly('reset-view', () => {
    app.setRoof(false, false);
    if (app.walking) app.views.exitWalk();
    else app.views.resetView();
  });
  onceOnly('cinematic', () => {
    closeAll();
    app.setCinematic(true);
  });

  function refresh() {
    if (!panel.isOpen) return;
    press($('labels'), app.labelsOn);
    press($('overlay'), app.overlayOn);
    press($('roof'), app.roofOn);
    // Names and the drawing only show from above.
    $('labels').disabled = app.walking || app.roofOn;
    $('overlay').disabled = app.walking;
    $('doors-text').textContent = app.anyDoorOpen ? 'Close all doors' : 'Open all doors';
    refreshSliders();
    refreshHeights();
  }
  return refresh;
}
