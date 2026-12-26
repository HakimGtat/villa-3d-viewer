// The Style tab (whole house) and the Rooms tab (floor and walls of one room).
import { roomId } from '../design.js';
import { FLOORS, PAINTS, STYLES } from '../materials.js';
import { $, el, icon, press } from './dom.js';

export function initStyles(app) {
  const cards = Object.entries(STYLES).map(([id, style]) => {
    const colors = el('span', { className: 'style-colors' }, ...style.swatch.map(c => {
      const i = el('i');
      i.style.background = c;
      return i;
    }));
    const card = el('button', { className: 'style-card' }, colors, el('span', {}, el('strong', { textContent: style.name }), el('small', { textContent: style.blurb })));
    card.addEventListener('click', () => app.design.setStyle(id));
    return { id, card };
  });
  $('styles').append(...cards.map(c => c.card));
  return () => cards.forEach(({ id, card }) => press(card, id === app.design.state.style));
}

// One picker of swatches. `part` is 'floor' or 'wall'; id null means "same as the style".
function swatches(box, choices, onPick) {
  const all = [{ id: null, name: 'Same as style', background: 'var(--sunken)' }, ...choices].map(({ id, name, background }) => {
    const color = el('i');
    color.style.background = background;
    if (id === null) color.append(icon('undo'));
    const button = el('button', { className: 'swatch' }, color, name);
    button.addEventListener('click', () => onPick(id));
    return { id, button };
  });
  box.append(...all.map(a => a.button));
  return current => all.forEach(({ id, button }) => press(button, id === current));
}

export function initRoomFinishes(app) {
  const select = $('finish-room');
  select.append(...app.floor.rooms.map(room => el('option', { value: roomId(room), textContent: roomId(room) })));

  const floors = Object.entries(FLOORS).filter(([, f]) => !f.outdoor).map(([id, f]) => ({ id, name: f.name, background: f.swatch }));
  const paints = Object.entries(PAINTS).map(([id, p]) => ({ id, name: p.name, background: p.color }));
  const markFloor = swatches($('floors'), floors, id => app.design.setFinish(select.value, { floor: id }));
  const markPaint = swatches($('paints'), paints, id => app.design.setFinish(select.value, { wall: id }));

  const refresh = () => {
    const own = app.design.state.finishes[select.value] ?? {};
    markFloor(own.floor ?? null);
    markPaint(own.wall ?? null);
  };
  const follow = room => {
    if (!room) return;
    select.value = roomId(room);
    refresh();
  };
  // Picking from the list also flies to that room, so the change can be seen.
  select.addEventListener('change', () => {
    app.goToRoom(app.floor.rooms.find(r => roomId(r) === select.value));
    refresh();
  });
  app.addEventListener('room', e => follow(e.detail));
  app.views.addEventListener('tap', e => {
    if (app.tool !== 'design' || app.editor.selected || e.detail.target !== app.surface) return;
    follow(app.pickRoom(app.ndcOf(e.detail))?.room);
  });
  return refresh;
}
