// The first thing a new visitor sees, over the live house: what this is, and three ways in.
import { $, recall, remember } from './dom.js';
import { goToMode } from './nav.js';

const KEY = 'villa.welcomed';

export function initWelcome(app) {
  const box = $('welcome');
  if (recall(KEY)) return;
  if (app.house.about) $('welcome-about').textContent = app.house.about;
  if (app.sharedName) $('welcome-title').textContent = `Welcome to ${app.sharedName}`;

  const leave = mode => {
    if (box.hidden) return;
    box.hidden = true;
    document.body.classList.remove('welcoming');
    remember(KEY, 'yes');
    removeEventListener('keydown', onKey, true);
    app.surface.removeEventListener('pointerdown', onTouchHouse);
    if (mode) goToMode(app, mode);
  };
  const onKey = e => {
    if (e.key === 'Escape') leave();
  };
  // Someone who starts turning the house has already chosen to look around.
  const onTouchHouse = () => leave();

  box.hidden = false;
  document.body.classList.add('welcoming');
  $('welcome-tour').addEventListener('click', () => leave('tour'));
  $('welcome-look').addEventListener('click', () => leave('overview'));
  $('welcome-design').addEventListener('click', () => leave('design'));
  addEventListener('keydown', onKey, true);
  app.surface.addEventListener('pointerdown', onTouchHouse);
  box.focus({ preventScroll: true });
}
