// What the guided tour says about each kind of room. A room with its own `text` in the
// traced plan uses that. {size} and {area} are filled in by src/tour.js.
const TEXTS = {
  living: 'This is the living room: {size}.',
  dining: 'This is the dining room: {size}.',
  kitchen: 'The kitchen has its worktop under the window: {size}.',
  bedroom: 'A bedroom of {area} m²: {size}.',
  utility: 'The {name} is where the washing is done, close to the back door: {size}.',
  bath: 'The bathroom is {size}.',
};
const OPEN = 'The {rooms} share one open space of {area} m².';
const ORDER = Object.keys(TEXTS);

export function tourOf(rooms, plan) {
  const told = new Set(); // open-plan spaces that already have a stop
  const stops = rooms.filter(r => r.text || TEXTS[r.use])
    .filter(r => !r.open || (!told.has(r.open) && told.add(r.open)))
    .sort((a, b) => ORDER.indexOf(a.use) - ORDER.indexOf(b.use))
    .map(r => ({
      room: r.name ?? r.label, title: r.name ?? r.label,
      text: (r.text ?? (r.open ? OPEN : TEXTS[r.use])).replace('{rooms}', (r.open ?? '').toLowerCase().replaceAll(' + ', ' and the ')).replace('{name}', (r.name ?? r.label).toLowerCase()),
    }));
  return { stops, end: `That was the ${plan.name.toLowerCase()}` };
}
