// The pictures on renders.html: one album for each house, in the order of its tour. `file` is the
// start of a name in the album's folder: <file>-<time>.jpg. tools/render/outside.py makes them, and
// tools/render/rooms.py the villa's rooms. Each text must fit every time of day it is shown at.
// The order for every house: four outside views first, then living rooms, kitchens and bedrooms.
export const TIMES = { morning: 'Morning', day: 'Day', sunset: 'Sunset', night: 'Night' };

const ALL = ['day', 'sunset', 'night'];

export const ALBUMS = {
  villa: {
    title: 'Pictures of the villa',
    folder: 'renders',
    note: 'The house, its heights and its outside follow the architect’s drawings. The planting and the black and white rooms are our own ideas. The furniture in the rooms here is not the furniture in the 3D villa.',
    views: [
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
    ],
  },
  farmhouse: {
    title: 'Pictures of the farmhouse',
    folder: 'renders/farmhouse',
    note: 'The rooms, doors and windows follow the 1934 drawing. The colours, the roof, the lane, the fence, the planting and the furniture are our own ideas. The furniture stands where it does in the 3D farmhouse, but is more detailed here.',
    views: [
      { file: 'front', times: ['sunset'], name: 'From the lane', text: 'White boards behind a white fence, in the last sun of the day.' },
      { file: 'corner', times: ['day'], name: 'The front corner', text: 'The gable end and the front porch at midday, with white clouds over the roof.' },
      { file: 'porch', times: ['night'], name: 'The front porch', text: 'Two wooden armchairs and a small olive tree by lamplight, under the stars.' },
      { file: 'garden', times: ['morning'], name: 'From the garden', text: 'The back of the house and its covered porch, early on a hazy morning.' },
      { file: 'living-room', times: ['sunset'], name: 'Living room', text: 'A rust-red sofa on a striped rug, with the evening sun on the walls.' },
      { file: 'kitchen', times: ['day'], name: 'Kitchen', text: 'Blue cupboards with brass handles, a marble top under two windows, and oak shelves.' },
      { file: 'bedroom-3', times: ['night'], name: 'Front bedroom', text: 'A double bed with a blue throw, by the light of one small lamp.' },
      { file: 'bedroom-2', times: ['day'], name: 'Middle bedroom', text: 'A single bed with an oak bedside table.' },
      { file: 'bedroom-1', times: ['morning'], name: 'Back bedroom', text: 'A single bed in the corner, between two windows.' },
    ],
  },
};
