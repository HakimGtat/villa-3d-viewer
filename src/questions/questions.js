// Everything the architect's drawing leaves out, and where on the plan each question belongs.
//
// at:  the spot the question is about, in plan metres [x, y] (see CLAUDE.md for the axes)
// tag: where its label goes, if that is not on the spot itself
// guess: what the villa uses today

const metres = (id, label, guess, min, max) => ({ id, label, guess, min, max, kind: 'metres' });
const choice = (id, label, options, guess) => ({ id, label, options, guess, kind: 'choice' });
const words = (id, label, placeholder = '') => ({ id, label, placeholder, kind: 'text' });

const SILL = 1.0;
const TOP = 2.8;
const SMALL_SILL = 1.0;

// The width is on the drawing for the big windows only.
const WINDOWS = [
  { id: 'W1', name: 'Women salon, side', at: [4.7, 5.6], tag: [3.95, 5.6] },
  { id: 'W2', name: 'Women salon W.C', at: [4.7, 9.3], tag: [3.2, 9.3], small: true },
  { id: 'W3', name: 'Women salon, front', at: [6.8, 2.5], tag: [8.9, 2] },
  { id: 'W4', name: 'Living room', at: [6.5, 15.4], tag: [5.75, 15.4] },
  { id: 'W5', name: 'Master bedroom', at: [5.0, 20.3], tag: [4.25, 20.3] },
  { id: 'W6', name: 'Master W.C', at: [10.3, 22.9], tag: [10.6, 23.55], small: true },
  { id: 'W7', name: 'Hall W.C', at: [12.7, 22.9], tag: [11.75, 23.55], small: true },
  { id: 'W8', name: 'Bedroom 2', at: [13.6, 24.2], tag: [12.75, 23.55] },
  { id: 'W9', name: 'Kitchen', at: [17.8, 11], tag: [18.75, 11] },
  { id: 'W10', name: 'Gents salon', at: [15.45, 3.5], tag: [16.6, 2] },
  { id: 'W11', name: 'Entrance W.C', at: [12.25, 4.7], tag: [12.25, 2], small: true },
  { id: 'W12', name: 'Eating hall', at: [16.1, 15.1], tag: [16.75, 15.1] },
  { id: 'W13', name: 'Bedroom 1', at: [17.7, 17.1], tag: [18.5, 18.6] },
];

const windowQuestion = w => ({
  id: w.id, at: w.at, tag: w.tag, title: w.name,
  note: w.small ? 'The drawing gives no width. 0.60 is measured off the lines.' : '',
  fields: [
    metres(`${w.id}.sill`, 'Floor to bottom', w.small ? SMALL_SILL : SILL, 0, 2.5),
    metres(`${w.id}.top`, 'Floor to top', TOP, 1, 4),
    ...(w.small ? [metres(`${w.id}.width`, 'Width', 0.6, 0.3, 2)] : []),
  ],
});

export const GROUPS = [
  {
    title: 'Heights', intro: 'These change the look of the whole house the most.',
    questions: [
      { id: 'H1', title: 'Rooms', fields: [
        metres('ceiling', 'Floor to ceiling', 3.2, 2.1, 6),
        metres('floorAboveGround', 'Indoor floor above the ground outside', 0.45, 0, 2),
      ] },
      { id: 'H2', title: 'Roof', note: 'The newer drawing shows flat roofs behind walls of different heights.', fields: [
        choice('roof', 'Kind of roof', ['Flat', 'Flat, and people can go up', 'Sloped', 'Another floor will go on top'], 'Flat'),
        metres('roofThickness', 'Thickness of the roof slab', 0.25, 0.1, 1),
        metres('parapet', 'Low wall around the roof edge (0 for none)', 1, 0, 2.5),
      ] },
      { id: 'H3', title: 'Doors and openings', fields: [
        metres('doorHead', 'Height of the indoor doors', 2.35, 1.8, 3.5),
        metres('archHead', 'Height of the openings without a door', 2.35, 1.8, 4),
      ] },
    ],
  },
  {
    title: 'Windows', intro: 'If the big ones are all the same, fill in W1 and use its button.',
    questions: WINDOWS.map(windowQuestion),
  },
  {
    title: 'Unclear on the drawing', intro: 'Lines that could mean more than one thing.',
    questions: [
      { id: 'A', title: 'Front door', at: [10.2, 5.7], note: 'Drawn 1.60 wide, with one wide and one narrow leaf.', fields: [
        metres('A.height', 'Height', 2.8, 1.8, 4), words('A.look', 'Material and colour', 'Dark wood, steel, glass panel…')] },
      { id: 'B', title: 'Opening beside the central hall', at: [7.5, 12.2], note: '1.10 wide, leading outside. It is a door in the villa now.', fields: [
        choice('B.kind', 'What is it?', ['Solid door', 'Glass door', 'Window'], 'Solid door')] },
      { id: 'C', title: 'Women salon to the hall', at: [8, 8.7], fields: [
        choice('C.kind', 'What is it?', ['Open', 'Sliding door', 'Hinged door'], 'Open')] },
      { id: 'D', title: 'Lobby to the hall', at: [9.9, 8.7], note: 'The two overlapping lines look like sliding panels.', fields: [
        choice('D.kind', 'What is it?', ['Open', 'Sliding door', 'Hinged door'], 'Open')] },
      { id: 'E', title: 'Eating hall to the bedrooms', at: [14, 17.7], fields: [
        choice('E.kind', 'What is it?', ['Open', 'Sliding door', 'Hinged door'], 'Open')] },
      { id: 'F', title: 'Indoor garden', at: [12.2, 10.9], fields: [
        choice('F.roof', 'What is above it?', ['Open to the sky', 'Glass roof', 'Normal ceiling'], 'Open to the sky'),
        choice('F.glass', 'The two blue sides', ['Glass, floor to ceiling', 'Glass on a low wall', 'Open, no glass'], 'Glass, floor to ceiling')] },
      { id: 'G', title: 'Garden by the eating hall', at: [17.7, 15.1], note: 'No door to it is drawn.', fields: [
        choice('G.roof', 'What is above it?', ['Open to the sky', 'Glass roof', 'Shade or pergola'], 'Open to the sky'),
        choice('G.way', 'How do you get in?', ['Only from outside', 'Through the eating hall window'], 'Only from outside')] },
      { id: 'H', title: 'Entrance steps and roof', at: [11, 3.7], tag: [10.4, 2.2], note: 'The solid lines look like steps, the dashed ones like something overhead.', fields: [
        metres('H.steps', 'Number of steps', 1, 0, 12),
        choice('H.cover', 'Is the entrance covered?', ['No', 'Yes, by a flat canopy', 'Yes, by a beam only'], 'No')] },
      { id: 'I', title: 'Box outside the kitchen window', at: [18.1, 11.9], tag: [18.3, 12.8], fields: [
        choice('I.kind', 'What is it?', ['Nothing special', 'Window that sticks out', 'Outdoor shelf or counter', 'Air conditioner'], 'Nothing special')] },
      { id: 'J', title: 'Two strips from the house to the edge', at: [2, 11.1], note: 'There is another pair further right, beside the master bedroom.', fields: [
        choice('J.kind', 'What are they?', ['Not sure', 'Garden walls', 'Steps', 'Paths'], 'Not sure'),
        metres('J.height', 'Height, if they are walls', 0, 0, 4)] },
      { id: 'K', title: 'Ledge around the bedrooms', at: [7.6, 23.1], fields: [
        choice('K.kind', 'What is it?', ['Not sure', 'Raised path', 'Edge of the foundation', 'Roof edge above'], 'Not sure')] },
    ],
  },
  {
    title: 'Outside', intro: 'Needed to show the house from the street, or on its real plot.',
    questions: [
      { id: 'O1', title: 'Which way is north?', note: 'The sun in the villa depends on this. The front door faces the left edge of the drawing.', fields: [
        choice('north', 'On the drawing, north is towards the', ['Top', 'Top right', 'Right', 'Bottom right', 'Bottom', 'Bottom left', 'Left', 'Top left'], null)] },
      { id: 'O2', title: 'Outer walls', fields: [
        words('outside.look', 'Material and colour', 'White render, stone, brick…'),
        metres('fence', 'Height of the wall around the plot (0 for none)', 0, 0, 5),
        words('gate', 'Where are the gates?', 'Middle of the front, 4 m wide…')] },
      { id: 'O3', title: 'Where will it be built?', note: 'Private: saved on this computer only, never in share links or on GitHub. In Google Maps, right-click the middle of the plot and click the two numbers to copy them.', fields: [
        words('location', 'Coordinates', '12.34567, 1.23456')] },
      { id: 'O4', title: 'Anything else?', fields: [
        words('notes', 'Mistakes you noticed, or things I should know')] },
    ],
  },
];
