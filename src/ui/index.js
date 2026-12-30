// Starts every page control. Each init function wires up its own part of index.html
// and returns a refresh function, which runs whenever the app says something changed.
import { $, watchTouch } from './dom.js';
import { initDesignPanel } from './design-panel.js';
import { initFraming } from './framing.js';
import { initHelp } from './help.js';
import { initNav } from './nav.js';
import { initNotices } from './notices.js';
import { closeAll, initPanels } from './panels.js';
import { initPieceToolbar } from './piece-toolbar.js';
import { initQuestionnaire } from './questionnaire.js';
import { initRequestLinks } from './request-link.js';
import { initRooms } from './rooms.js';
import { initShare } from './share.js';
import { initStrip } from './strip.js';
import { initTime } from './time.js';
import { initTourBar } from './tour-bar.js';
import { initViewMenu } from './view-menu.js';
import { initWelcome } from './welcome.js';

export function initUI(app) {
  initPanels();
  initNotices(app);
  initHelp();
  const parts = [
    initBody(app), initNav(app), initTime(app), initRooms(app), initViewMenu(app),
    initDesignPanel(app), initPieceToolbar(app), initShare(app), initTourBar(app), initStrip(app),
    initFraming(app), // last, because it measures what the others have shown
  ];

  // Several changes can arrive at once, so the controls are redrawn once, just after.
  let waiting = false;
  const refresh = () => {
    if (waiting) return;
    waiting = true;
    queueMicrotask(() => {
      waiting = false;
      for (const part of parts) part();
    });
  };
  watchTouch(refresh);
  app.addEventListener('change', refresh);
  app.views.addEventListener('modechange', refresh);
  app.tour.addEventListener('change', refresh);
  refresh();
  initWelcome(app);
  initQuestionnaire(app);
  initRequestLinks();
}

// The state of the page as classes on <body>, which the style sheets use.
function initBody(app) {
  return () => {
    document.body.classList.toggle('walking', app.walking);
    document.body.classList.toggle('cinematic', app.cinematic);
    $('crosshair').hidden = !app.walking;
    if (app.cinematic) closeAll();
    $('cinema-hint').textContent = document.body.classList.contains('touch') ? 'Tap to bring the controls back' : 'Press C or Esc to bring the controls back';
  };
}
