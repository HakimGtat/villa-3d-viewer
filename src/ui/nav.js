// The dock: Overview, Walk, Tour and Design, one of them current.
import { addressOf } from '../houses.js';
import { $, press } from './dom.js';
import { notice } from './notices.js';
import { closeAll } from './panels.js';

export function currentMode(app) {
  if (app.tour.playing) return 'tour';
  if (app.tool === 'design') return 'design';
  return app.walking ? 'walk' : 'overview';
}

export function goToMode(app, mode) {
  closeAll();
  if (mode === 'tour') return startTour(app);
  if (app.tour.playing) app.tour.stop();
  if (mode === 'design') {
    app.setTool('design');
    return;
  }
  app.setTool('look');
  if (mode === 'walk' && !app.walking) app.enterWalkDefault();
  if (mode === 'overview') app.walking ? app.views.exitWalk() : app.setRoof(false);
}

function startTour(app) {
  if (!app.tour.stops.length) return notice('The tour is not ready yet. Try Walk instead.');
  app.setTool('look');
  app.setOverlay(false);
  app.tour.start();
}

export function initNav(app) {
  for (const id of ['renders-link', 'welcome-renders']) {
    $(id).hidden = !app.house.renders;
    $(id).href = `renders.html${addressOf(app.house.id)}`;
  }
  const buttons = [...$('dock').children];
  for (const b of buttons) b.addEventListener('click', () => goToMode(app, b.dataset.mode));
  return () => {
    const mode = currentMode(app);
    for (const b of buttons) press(b, b.dataset.mode === mode);
  };
}
