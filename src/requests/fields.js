// What a request asks for, and the checks on the answers. The form and the review page are
// both made from this list. firebase/firestore.rules has the same limits: change both together.
// What a build needs is in docs/new-house.md.
//
// The ids of fields and options are stored in requests, so add to them but never rename one.
//   needed: what to say when the answer is missing; without it, an answer is optional
//   when:   only asked after this answer to another field
//   slow:   shown to the owner when this answer is beyond what tools/house/ can build today
import { EXAMPLES } from '../houses.js';
import { MOST_BYTES, MOST_FILES } from './files.js';

const SIDES = { top: { name: 'Top' }, right: { name: 'Right' }, bottom: { name: 'Bottom' }, left: { name: 'Left' }, unsure: { name: 'Not sure' } };

export const FIELDS = {
  plan: { kind: 'files', label: 'Floor plan', needed: 'Add your floor plan', hint: `The architect’s PDF is best. A straight, sharp photo of the whole sheet works too. Up to ${MOST_FILES} files, ${MOST_BYTES / 1e6} MB together.` },
  measured: { kind: 'one', label: 'Are there measurements on the plan?', short: 'Measurements', needed: 'Choose one', options: { yes: { name: 'Yes' }, no: { name: 'No' } } },
  measure: { kind: 'text', label: 'Measure one wall and write its length', short: 'One wall', needed: 'One length is enough to work out all the others', most: 200, when: { measured: 'no' }, hint: 'For example: the kitchen wall with the window is 4.20 m.' },
  labelled: { kind: 'one', label: 'Are the rooms named on the plan?', short: 'Room names', needed: 'Choose one', options: { yes: { name: 'Yes' }, no: { name: 'No' } } },
  rooms: { kind: 'long', label: 'Which room is which?', short: 'Rooms', needed: 'Write what each room is', most: 1000, when: { labelled: 'no' }, hint: 'For example: the big room at the bottom left is the living room.' },
  storeys: { kind: 'one', label: 'How many floors does the home have?', short: 'Floors', needed: 'Choose one', hint: 'Homes with one floor and straight walls are the ones that can be built now. You can still ask for others.', options: {
    one: { name: 'One' }, two: { name: 'Two', slow: true }, more: { name: 'More', slow: true },
  } },
  street: { kind: 'one', label: 'Which side of the plan faces the street?', short: 'Street side', needed: 'Choose one', options: SIDES },
  north: { kind: 'one', label: 'Which side of the plan is north?', short: 'North', needed: 'Choose one', hint: 'It decides where the sun comes from.', options: SIDES },

  // The homes on the front page, so a new example can be chosen here as soon as it is listed.
  example: { kind: 'one', label: 'Which example is closest to what you want?', short: 'Closest example', options: {
    ...Object.fromEntries(EXAMPLES.map(e => [e.id, { name: e.name, picture: e.picture }])),
    other: { name: 'Something different' },
  } },
  // The ids, names and colours of STYLES in src/materials.js, which would load all of Three.js.
  style: { kind: 'one', label: 'Colours inside', options: {
    warm: { name: 'Warm modern', swatch: ['#f5f3ef', '#cdab7f', '#5a5149'] },
    scandi: { name: 'Scandinavian', swatch: ['#fbfbfa', '#dccbb0', '#a9b7b5'] },
    riad: { name: 'Moroccan riad', swatch: ['#b9714f', '#e6d9c3', '#2f6c86'] },
    coastal: { name: 'Coastal', swatch: ['#cfdde1', '#e2d4bb', '#6c8aa0'] },
    moody: { name: 'Dark and moody', swatch: ['#606367', '#6d4c37', '#b08d4f'] },
    japandi: { name: 'Japandi', swatch: ['#e8dfd0', '#b48f68', '#2f2b28'] },
  } },
  outside: { kind: 'text', label: 'Outside', most: 300, hint: 'The roof, the walls and their colours. For example: flat roof, white plaster, dark window frames.' },
  notes: { kind: 'long', label: 'Anything else', most: 2000, hint: 'Who will live there, furniture that must fit, ceiling height, garden, parking or a pool. Please leave out the address.' },

  name: { kind: 'text', label: 'Your name', needed: 'Write the name you go by', most: 60, autocomplete: 'name' },
  email: { kind: 'text', label: 'Your email address', needed: 'Write your email address', most: 120, autocomplete: 'email', inputMode: 'email' },
  sharing: { kind: 'one', label: 'May the finished home be shown here as an example?', short: 'Show as example', needed: 'Choose one', hint: 'Your name and your plan’s title block are never shown.', options: { yes: { name: 'Yes' }, no: { name: 'No, keep it private' } } },
};

const EMAIL = /^[^@\s<>"',;?&]+@[^@\s<>"',;?&]+\.[^@\s<>"',;?&]+$/;
export const isEmail = text => typeof text === 'string' && EMAIL.test(text);

// Whether a field applies, given the answers so far.
export const isAsked = (id, answers) => Object.entries(FIELDS[id].when ?? {}).every(([other, value]) => answers[other] === value);

const isEmpty = v => v === undefined || v === '' || v?.length === 0;

// What is wrong with an answer, in words, or null.
export function problemWith(id, answers) {
  if (!isAsked(id, answers)) return null;
  if (isEmpty(answers[id])) return FIELDS[id].needed ?? null;
  if (id === 'email' && !isEmail(answers[id])) return 'Write a full address, like name@example.com';
  return null;
}

// Turns checked answers into the request that is stored. Empty ones are left out. The plan's
// files travel beside it, so here only their number is kept.
export function toRequest(answers) {
  const request = {};
  for (const id of Object.keys(FIELDS)) {
    if (!isEmpty(answers[id]) && isAsked(id, answers)) request[id] = FIELDS[id].kind === 'files' ? answers[id].length : answers[id];
  }
  return request;
}

const optionOf = (id, value) => (Object.hasOwn(FIELDS[id].options ?? {}, value) ? FIELDS[id].options[value] : null);

// An answer in words. Requests come from strangers, so nothing is assumed about the value.
export const inWords = (id, value) => (value === undefined || value === null ? '' : optionOf(id, value)?.name ?? String(value));

export const isSlow = (id, value) => !!optionOf(id, value)?.slow;
export const titleOf = id => FIELDS[id].short ?? FIELDS[id].label;
