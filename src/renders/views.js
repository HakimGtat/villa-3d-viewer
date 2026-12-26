// The pictures on renders.html, in the order of the tour. `file` is the start of the name
// in renders/: <file>-<time>.jpg. tools/render/villa.py makes the
// outside ones and tools/render/rooms.py the rooms. Each text must fit every time of day.
export const TIMES = { day: 'Day', sunset: 'Sunset', night: 'Night' };

const ALL = Object.keys(TIMES);

export const VIEWS = [
  { file: 'front', times: ALL, name: 'From the street', text: 'Split stone on one side, white plaster on the other, and a taller roof over the way in.' },
  { file: 'corner', times: ALL, name: 'The front garden', text: 'Lavender, tall grasses and clipped round bushes along a paved path.' },
  { file: 'porch', times: ALL, name: 'The front door', text: 'A wooden double door under a wood-lined roof, with upright boards beside it.' },
  { file: 'salon', times: ['day'], name: 'Women’s salon', text: 'White Moroccan seating around three sides, a brass lantern and a tray of tea.' },
  { file: 'gents', times: ['day'], name: 'Gents’ salon', text: 'A charcoal sofa, two white armchairs and a black and white photo of a lake.' },
  { file: 'kitchen', times: ['day'], name: 'Kitchen', text: 'White cupboards, pale marble and a black island with three stools.' },
  { file: 'eating', times: ['day'], name: 'Eating hall', text: 'An oak table with six black chairs, in front of a wide window.' },
  { file: 'living', times: ['day'], name: 'Living room', text: 'A pale sofa and two black leather chairs around a low black table.' },
  { file: 'bedroom', times: ['day'], name: 'Master bedroom', text: 'White bedding with a grey throw, against a low oak panel.' },
  { file: 'terrace', times: ALL, name: 'The terrace', text: 'A corner sofa and two armchairs on grey paving, beside a wall of upright boards.' },
];
