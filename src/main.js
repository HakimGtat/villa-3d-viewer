// Start-up: load the data, restore the design, then open the house.
//
// Address options: `#d=...` opens a shared design, `?fresh` ignores and never
// touches the design saved in this browser (useful for testing).
import { App } from './app.js';
import { CATALOG } from './catalog.js';
import { Design, decodeDesign } from './design.js';
import { FLOORS, PAINTS, STYLES } from './materials.js';
import { showError } from './ui/error.js';
import { initUI } from './ui/index.js';

async function loadHouse() {
  const answer = await fetch('data/house.json');
  if (!answer.ok) throw new Error('The house plan could not be loaded. Check your connection and try again.');
  return answer.json();
}

// Returns the design to show, and the name of the shared one if a link was opened.
async function openDesign(house) {
  const known = {
    types: new Set(Object.keys(CATALOG)),
    styles: new Set(Object.keys(STYLES)),
    floors: new Set(Object.keys(FLOORS).filter(id => !FLOORS[id].outdoor)),
    paints: new Set(Object.keys(PAINTS)),
  };
  const design = new Design(house, known, { persist: !new URLSearchParams(location.search).has('fresh') });
  const code = location.hash.match(/^#d=([\w-]+)$/)?.[1];
  const shared = code ? design.unpack(await decodeDesign(code)) : null;
  if (!shared) {
    design.restore();
    return { design, sharedName: null };
  }
  // A shared design opens without being saved, so it cannot overwrite the visitor's own.
  design.persist = false;
  design.state = shared;
  return { design, sharedName: shared.name || 'A shared home' };
}

async function start() {
  const house = await loadHouse();
  const { design, sharedName } = await openDesign(house);
  const app = new App(house, design, document.getElementById('stage'));
  app.sharedName = sharedName;
  window.app = app;
  initUI(app);
  app.start();
  document.body.classList.add('ready');
}

// Pasting a share link into an open tab changes only the part after `#`, which does not reload the page by itself.
addEventListener('hashchange', () => {
  if (location.hash.startsWith('#d=')) location.reload();
});

try {
  await start();
} catch (error) {
  console.error(error);
  showError(error.message);
}
