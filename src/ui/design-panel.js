// The design panel: undo and redo, the small menu, and the three tabs.
import { $, isSmall, press } from './dom.js';
import { initRoomFinishes, initStyles } from './finishes.js';
import { initFurnitureList } from './furniture-list.js';
import { notice } from './notices.js';
import { makePanel } from './panels.js';

// Folds the panel to just its top row, so the house can be seen.
function foldDesign(folded) {
  $('design-panel').classList.toggle('folded', folded);
  $('design-fold').setAttribute('aria-expanded', String(!folded));
}

function initTabs() {
  const tabs = [...document.querySelectorAll('.tabs button')];
  const choose = tab => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
    }
  };
  for (const tab of tabs) tab.addEventListener('click', () => {
    choose(tab);
    foldDesign(false);
  });
  // Left and right move between tabs. Stopped here so they do not also nudge furniture.
  document.querySelector('.tabs').addEventListener('keydown', e => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.stopPropagation();
    e.preventDefault();
    const next = tabs[(tabs.indexOf(e.target) + step + tabs.length) % tabs.length];
    choose(next);
    next.focus();
  });
  choose(tabs[0]);
}

// The big actions happen at once, each with an Undo button instead of a question.
function initMore(app) {
  const menu = makePanel($('more-button'), $('more-panel'));
  const action = (id, run, message) => $(id).addEventListener('click', () => {
    menu.close();
    run();
    notice(message, { label: 'Undo', run: () => app.design.undo() });
  });
  action('empty-house', () => app.design.clearItems(), 'The house is empty');
  action('furniture-back', () => app.design.resetItems(), 'The original furniture is back');
  action('start-over', () => app.design.reset(), 'Everything is back to the start');
  return menu;
}

export function initDesignPanel(app) {
  initTabs();
  // On a phone the list would hide the new piece, so it folds away.
  initFurnitureList(app, () => isSmall() && foldDesign(true));
  const more = initMore(app);
  const refreshStyles = initStyles(app);
  const refreshFinishes = initRoomFinishes(app);
  $('undo').addEventListener('click', () => app.design.undo());
  $('redo').addEventListener('click', () => app.design.redo());
  const views = { above: $('view-above'), '3d': $('view-3d'), walk: $('view-walk') };
  for (const [view, button] of Object.entries(views)) button.addEventListener('click', () => app.setDesignView(view));
  $('design-fold').addEventListener('click', () => foldDesign(!$('design-panel').classList.contains('folded')));

  return () => {
    const designing = app.tool === 'design';
    if (designing && $('design-panel').hidden) foldDesign(isSmall()); // a phone shows the house first
    if (!designing) more.close();
    $('design-panel').hidden = !designing;
    document.body.classList.toggle('designing', designing);
    $('undo').disabled = !app.design.canUndo;
    $('redo').disabled = !app.design.canRedo;
    for (const [view, button] of Object.entries(views)) press(button, view === app.designView);
    refreshStyles();
    refreshFinishes();
  };
}
