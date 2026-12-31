// The pictures on renders.html, in the order of the tour. `file` is the start of the name
// in renders/: <file>-<time>.jpg. tools/render/outside.py makes the
// outside ones and tools/render/rooms.py the rooms. Each text must fit every time of day.
export const TIMES = { day: 'Day', sunset: 'Sunset', night: 'Night' };

const ALL = Object.keys(TIMES);

export const VIEWS = [
  { file: 'front', times: ALL, name: 'From the street', text: 'White plaster, two tall windows in beige panels and a flat canopy over the way in.' },
  { file: 'corner', times: ALL, name: 'The kitchen side', text: 'Long white walls with pairs of lamps, and plants in a box under the kitchen window.' },
  { file: 'porch', times: ALL, name: 'The front door', text: 'A dark wooden double door, two steps up, with small lights in the canopy above it.' },
  { file: 'salon', times: ['day'], name: 'Women’s salon', text: 'White Moroccan seating around three sides, a brass lantern and a tray of tea.' },
  { file: 'gents', times: ['day'], name: 'Gents’ salon', text: 'A charcoal sofa, two white armchairs and a black and white photo of a lake.' },
  { file: 'kitchen', times: ['day'], name: 'Kitchen', text: 'White cupboards, pale marble and a black island with three stools.' },
  { file: 'eating', times: ['day'], name: 'Eating hall', text: 'An oak table with six black chairs, in front of a wide window.' },
  { file: 'living', times: ['day'], name: 'Living room', text: 'A pale sofa and two black leather chairs around a low black table.' },
  { file: 'bedroom', times: ['day'], name: 'Master bedroom', text: 'White bedding with a grey throw, against a low oak panel.' },
  { file: 'terrace', times: ALL, name: 'The terrace', text: 'Garden seats up three steps, beside a wall with upright lines of light.' },
  { file: 'garden', times: ALL, name: 'From the lawn', text: 'The bedrooms, the living room and the terrace, with three cypresses at the corner.' },
];
