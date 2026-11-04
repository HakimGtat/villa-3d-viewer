// Wires the page controls to the viewer.
import { FIELDS } from './settings.js';

const $ = id => document.getElementById(id);
// Phones get a collapsed room list and touch wording; the walkthrough has no on-screen movement keys.
const NARROW = matchMedia('(max-width: 720px)').matches;
const TOUCH = matchMedia('(pointer: coarse)').matches;

function initSettings(app) {
  const rows = $('settings-rows');
  const controls = FIELDS.map(f => {
    const row = document.createElement('div');
    row.className = 'setting';
    row.innerHTML = `
      <label for="set-${f.key}">${f.label}</label>
      <span class="badge"></span>
      <input id="set-${f.key}" type="range" min="${f.min}" max="${f.max}" step="0.05">
      <span class="field"><input type="number" min="${f.min}" max="${f.max}" step="0.05" aria-label="${f.label} in metres"> m</span>
      <button class="reset" title="Use the guess" aria-label="Use the guess for ${f.label}">↺</button>`;
    rows.append(row);
    const range = row.querySelector('[type=range]');
    const number = row.querySelector('[type=number]');
    const commit = v => {
      const n = Math.min(f.max, Math.max(f.min, parseFloat(v)));
      if (Number.isNaN(n)) return;
      app.settings.set(f.key, n);
      app.applySettings();
    };
    range.addEventListener('input', () => commit(range.value));
    number.addEventListener('change', () => commit(number.value));
    row.querySelector('.reset').addEventListener('click', () => {
      app.settings.reset(f.key);
      app.applySettings();
    });
    return { f, row, range, number };
  });

  const refresh = () => {
    const values = app.settings.resolved();
    for (const { f, row, range, number } of controls) {
      const v = values[f.key];
      range.value = v;
      if (document.activeElement !== number) number.value = v.toFixed(2);
      const guess = app.settings.isGuess(f.key);
      const badge = row.querySelector('.badge');
      badge.textContent = guess ? 'Guess' : 'Yours';
      badge.classList.toggle('yours', !guess);
      row.querySelector('.reset').hidden = guess;
    }
  };
  $('guess-all').addEventListener('click', () => {
    app.settings.resetAll();
    app.applySettings();
  });
  $('settings').addEventListener('click', () => {
    const panel = $('settings-panel');
    panel.hidden = !panel.hidden;
    $('settings').classList.toggle('active', !panel.hidden);
  });
  return refresh;
}

function initRooms(app) {
  const list = $('room-list');
  const buttons = app.floor.rooms.map(room => {
    const b = document.createElement('button');
    b.textContent = room.name ?? room.label;
    b.addEventListener('click', () => app.goToRoom(room));
    list.append(b);
    return { room, b };
  });
  const setOpen = open => {
    list.hidden = !open;
    $('rooms-toggle').textContent = open ? 'Hide rooms' : 'Show rooms';
  };
  setOpen(!NARROW);
  $('rooms-toggle').addEventListener('click', () => setOpen(list.hidden));
  return room => buttons.forEach(x => x.b.classList.toggle('active', x.room === room));
}

export function initUI(app) {
  const tabs = $('floor-tabs');
  app.house.floors.forEach((f, i) => {
    const b = document.createElement('button');
    b.textContent = f.name;
    b.className = 'chip';
    b.addEventListener('click', () => app.showFloor(i));
    tabs.append(b);
  });

  const refreshSettings = initSettings(app);
  const markRoom = initRooms(app);
  if (TOUCH) $('cinema-hint').textContent = 'Tap to bring the controls back';

  const slider = $('mode-range');
  const sliderLabel = $('mode-label');
  const sliderValue = $('mode-value');
  const hint = $('hint');

  const refresh = () => {
    const walking = app.views.mode === 'walk';
    [...tabs.children].forEach((b, i) => b.classList.toggle('active', i === app.floorIndex));
    $('walk').textContent = walking ? 'Exit walkthrough' : 'Walk through';
    $('walk').classList.toggle('active', walking);
    $('labels').classList.toggle('active', app.labelsOn);
    $('overlay').classList.toggle('active', app.overlayOn);
    $('overlay').disabled = walking;
    $('reset-view').disabled = walking;
    $('measure').classList.toggle('active', app.measure.active);
    $('measure-clear').hidden = !app.measure.count && !app.measure.active;
    $('doors').textContent = app.built[app.floorIndex].doors.some(d => d.target) ? 'Close all doors' : 'Open all doors';
    $('crosshair').hidden = !walking;
    $('cinematic').classList.toggle('active', app.cinematic);
    const removed = app.settings.removed.length;
    $('restore').hidden = !removed;
    $('restore').textContent = `Restore furniture (${removed})`;

    if (walking) {
      sliderLabel.textContent = 'Field of view';
      slider.min = 50; slider.max = 120; slider.step = 1;
      slider.value = app.settings.fov;
      sliderValue.textContent = `${app.settings.fov}°`;
    } else {
      const max = app.settings.resolved().ceiling;
      sliderLabel.textContent = 'Wall height';
      slider.min = 0.3; slider.max = max; slider.step = 0.05;
      const cut = Math.min(app.cut, max);
      slider.value = cut;
      sliderValue.textContent = `${cut.toFixed(2)} m`;
    }
    if (app.measure.active) hint.textContent = TOUCH ? 'Tap two points to measure' : 'Click two points to measure · Esc to cancel';
    else if (TOUCH && walking) hint.textContent = 'Drag to look · tap a door · pick a room from the list to move there';
    else if (TOUCH) hint.textContent = 'Drag to orbit · pinch to zoom · tap a door · double-tap a room to walk in';
    else if (walking) hint.textContent = 'WASD or arrows to move · drag to look · click a door or press E · F twice removes furniture · Esc to exit';
    else hint.textContent = 'Drag to orbit · scroll to zoom · click a door · hover furniture and press F twice to remove · double-click a room to walk in';
    refreshSettings();
  };

  slider.addEventListener('input', () => {
    const v = parseFloat(slider.value);
    if (app.views.mode === 'walk') {
      app.settings.fov = v;
      app.settings.save();
      app.views.setFov(v);
    } else {
      app.setCut(v);
    }
    refresh();
  });
  $('walk').addEventListener('click', () => {
    if (app.views.mode === 'walk') app.views.exitWalk();
    else app.enterWalkDefault();
  });
  $('reset-view').addEventListener('click', () => app.views.resetView());
  $('cinematic').addEventListener('click', () => app.setCinematic(true));
  $('restore').addEventListener('click', () => app.restoreFurniture());
  $('labels').addEventListener('click', () => app.setLabels(!app.labelsOn));
  $('overlay').addEventListener('click', () => app.setOverlay(!app.overlayOn));
  $('doors').addEventListener('click', () => app.toggleAllDoors());
  $('measure').addEventListener('click', () => app.setMeasure(!app.measure.active));
  $('measure-clear').addEventListener('click', () => {
    app.measure.clear();
    app.notify();
  });
  $('map-toggle').addEventListener('click', () => {
    const map = $('minimap');
    map.hidden = !map.hidden;
    $('map-toggle').textContent = map.hidden ? 'Show map' : 'Hide map';
  });
  app.addEventListener('change', refresh);
  app.addEventListener('room', e => markRoom(e.detail));
  app.views.addEventListener('modechange', refresh);
  refresh();
}
