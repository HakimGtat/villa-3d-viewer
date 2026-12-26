// The Rooms panel: a map and a list. Pressing either takes you there.
import { roomId } from '../design.js';
import { $, el, isSmall, isTouch } from './dom.js';
import { Minimap } from './minimap.js';
import { makePanel } from './panels.js';

const roomSize = (app, room) => {
  const area = `${Math.round(app.roomInfo(room).area)} m²`;
  if (!room.open) return area;
  const others = app.floor.rooms.filter(r => r.open === room.open && r !== room).map(roomId);
  return `${area} with ${others.join(', ')}`;
};

export function initRooms(app) {
  const box = $('rooms-panel');
  const panel = makePanel($('rooms-button'), box, {
    keepOpen: () => !isSmall(),
    onToggle: () => refresh(),
  });

  // On a small screen the panel covers the house, so it leaves once a place is picked.
  const go = move => {
    if (isSmall()) panel.close();
    if (app.tour.playing) app.tour.stop();
    move();
  };

  const items = app.floor.rooms.map(room => {
    const button = el('button', { className: 'row' }, el('span', {}, roomId(room), el('small', { textContent: roomSize(app, room) })));
    button.addEventListener('click', () => go(() => app.goToRoom(room)));
    return { room, button };
  });
  $('room-list').append(...items.map(i => el('li', {}, i.button)));

  const say = room => {
    const tip = isTouch() ? 'Tap the map to stand there' : 'Click the map to stand there';
    $('map-caption').textContent = room ? `${roomId(room)}, ${roomSize(app, room)}` : tip;
  };
  const map = new Minimap($('minimap'), app, (x, y) => go(() => app.goTo(x, y)), say);
  app.addEventListener('frame', () => map.update());

  function refresh() {
    // While walking on a computer the map stays in the corner even when the panel is closed.
    const mapOnly = !panel.isOpen && app.walking && !isSmall() && !isTouch();
    box.classList.toggle('map-only', mapOnly);
    box.hidden = !panel.isOpen && !mapOnly;
    map.visible = !box.hidden;
    say(null);
    const room = app.currentRoom;
    for (const i of items) i.button.setAttribute('aria-current', String(i.room === room));
    $('rooms-button-text').textContent = app.walking && room ? roomId(room) : 'Rooms';
  }
  app.addEventListener('room', refresh);
  addEventListener('resize', refresh);
  return refresh;
}
