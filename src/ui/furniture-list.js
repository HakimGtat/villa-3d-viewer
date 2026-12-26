// The Furniture tab: search, kinds, and a card for everything in the catalogue.
import { CATALOG, CATEGORIES } from '../catalog.js';
import { $, el, press } from './dom.js';

const DRAG_START = 6; // pixels the mouse must move before a press becomes a drag

const size = ({ w, d }) => `${w.toFixed(1)} × ${d.toFixed(1)} m`;

// Without a picture, a card shows the piece from above, to scale, as an architect would draw it.
function footprint({ w, d }) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  const room = Math.max(w, d, 1.2) * 1.12;
  svg.setAttribute('viewBox', `${-room / 2} ${-room / 2} ${room} ${room}`);
  const draw = (x, y, width, height, fill) => {
    const r = document.createElementNS(NS, 'rect');
    for (const [k, v] of Object.entries({ x, y, width, height, fill, rx: room * 0.02 })) r.setAttribute(k, v);
    svg.append(r);
  };
  draw(-w / 2, -d / 2, w, d, '#a9c9c1');
  draw(-w / 2, -d / 2, w, Math.min(d * 0.22, 0.2), '#0d6153'); // its back edge
  return svg;
}

function picture(piece) {
  const box = el('span', { className: 'picture' });
  if (!piece.thumb) {
    box.append(footprint(piece));
    return box;
  }
  const img = el('img', { src: piece.thumb, alt: '', loading: 'lazy', draggable: false });
  img.addEventListener('error', () => img.replaceWith(footprint(piece)));
  box.append(img);
  return box;
}

// A click or tap adds the piece. With a mouse it can also be dragged straight into a room.
function makeCard(app, type, onAdded) {
  const piece = CATALOG[type];
  const card = el('button', { className: 'card' }, picture(piece), el('strong', { textContent: piece.name }), el('small', { textContent: size(piece) }));
  card.setAttribute('aria-label', `Add ${piece.name}, ${size(piece)}`);

  let dragged = false;
  card.addEventListener('pointerdown', e => {
    dragged = false;
    if (e.pointerType !== 'mouse' || e.button) return;
    const onMove = m => {
      if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < DRAG_START) return;
      stop();
      dragged = true;
      startDrag(app, type, m);
    };
    const stop = () => {
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', stop);
    };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', stop);
  });
  card.addEventListener('click', () => {
    if (!dragged && app.editor.add(type)) onAdded();
  });
  return card;
}

function startDrag(app, type, e) {
  document.body.classList.add('dragging-piece');
  app.editor.dragIn(type, e);
  // Letting go over the panel means "never mind". Captured so it runs before the editor's own handler.
  addEventListener('pointerup', up => {
    document.body.classList.remove('dragging-piece');
    if ($('design-panel').contains(up.target)) app.editor.abort();
  }, { capture: true, once: true });
}

// onAdded runs after a click or tap has placed a piece.
export function initFurnitureList(app, onAdded) {
  const cards = Object.keys(CATALOG).map(type => ({ type, card: makeCard(app, type, onAdded) }));
  const nothing = el('p', { className: 'empty', textContent: 'Nothing by that name. Try a simpler word, like chair.' });
  $('cards').append(...cards.map(c => c.card), nothing);

  let category = null; // null shows everything
  const filter = () => {
    const words = $('search').value.trim().toLowerCase();
    let found = 0;
    for (const { type, card } of cards) {
      const piece = CATALOG[type];
      const kind = CATEGORIES.find(c => c.id === piece.category)?.name ?? '';
      // A search looks everywhere, whatever kind is chosen.
      const match = words ? `${piece.name} ${kind}`.toLowerCase().includes(words) : !category || piece.category === category;
      card.hidden = !match;
      if (match) found++;
    }
    nothing.hidden = found > 0;
    for (const [id, b] of kinds) press(b, !words && id === category);
  };

  const kinds = [{ id: null, name: 'All' }, ...CATEGORIES].map(({ id, name }) => {
    const b = el('button', { textContent: name });
    b.addEventListener('click', () => {
      category = id;
      $('search').value = '';
      filter();
      $('cards').scrollTop = 0;
    });
    return [id, b];
  });
  $('categories').append(...kinds.map(([, b]) => b));
  $('search').addEventListener('input', filter);
  filter();
}
