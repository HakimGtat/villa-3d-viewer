// What a request asks for, and the checks on the answers. The form and the review page are
// both made from this list. firebase/firestore.rules has the same limits: change both together.
//
// The ids of fields and options are stored in requests, so add to them but never rename one.

export const FIELDS = {
  wants: { kind: 'several', label: 'What would you like?', short: 'Would like', needed: 'Choose at least one', options: {
    model: { name: 'A 3D home to walk through' },
    outside: { name: 'Realistic pictures of the outside' },
    rooms: { name: 'Realistic pictures of the rooms' },
  } },
  plan: { kind: 'one', label: 'Do you have a floor plan?', short: 'Floor plan', needed: 'Choose one', options: {
    drawing: { name: 'Yes, an architect’s drawing' },
    sketch: { name: 'Yes, a sketch' },
    none: { name: 'Not yet' },
  } },
  area: { kind: 'number', label: 'Floor area, in m²', short: 'Floor area', unit: ' m²', most: 5000 },
  floors: { kind: 'number', label: 'Floors', most: 10 },
  bedrooms: { kind: 'number', label: 'Bedrooms', most: 30 },
  bathrooms: { kind: 'number', label: 'Bathrooms', most: 30 },
  // The ids, names and colours of STYLES in src/materials.js, which would load all of Three.js.
  style: { kind: 'one', label: 'Which look is closest?', short: 'Look', options: {
    warm: { name: 'Warm modern', swatch: ['#f5f3ef', '#cdab7f', '#5a5149'] },
    scandi: { name: 'Scandinavian', swatch: ['#fbfbfa', '#dccbb0', '#a9b7b5'] },
    riad: { name: 'Moroccan riad', swatch: ['#b9714f', '#e6d9c3', '#2f6c86'] },
    coastal: { name: 'Coastal', swatch: ['#cfdde1', '#e2d4bb', '#6c8aa0'] },
    moody: { name: 'Dark and moody', swatch: ['#606367', '#6d4c37', '#b08d4f'] },
    japandi: { name: 'Japandi', swatch: ['#e8dfd0', '#b48f68', '#2f2b28'] },
  } },
  story: { kind: 'long', label: 'Describe the home you have in mind', short: 'In their words', needed: 'Write a few words about the home', most: 2000 },
  name: { kind: 'text', label: 'Your name', needed: 'Write the name you go by', most: 60, autocomplete: 'name' },
  email: { kind: 'text', label: 'Your email address', needed: 'Write your email address', most: 120, autocomplete: 'email', inputMode: 'email' },
};

const EMAIL = /^[^@\s<>"',;?&]+@[^@\s<>"',;?&]+\.[^@\s<>"',;?&]+$/;
export const isEmail = text => typeof text === 'string' && EMAIL.test(text);

// "180", "180 m²" and "180m2" are all 180. Anything unclear is NaN.
function readWhole(text) {
  const match = text.trim().match(/^(\d{1,6})\s*(m²|m2)?$/i);
  return match ? Number(match[1]) : NaN;
}

const isEmpty = v => v === undefined || v === '' || v?.length === 0;

// What is wrong with an answer, in words, or null.
export function problemWith(id, value) {
  const field = FIELDS[id];
  if (isEmpty(value)) return field.needed ?? null;
  if (field.kind === 'number') {
    const n = readWhole(value);
    if (Number.isNaN(n)) return 'Write a whole number';
    return n < 1 || n > field.most ? `Write a number from 1 to ${field.most}` : null;
  }
  if (id === 'email' && !isEmail(value)) return 'Write a full address, like name@example.com';
  return null;
}

// Turns checked answers into the request that is stored. Empty ones are left out.
export function toRequest(answers) {
  const request = {};
  for (const [id, field] of Object.entries(FIELDS)) {
    if (isEmpty(answers[id])) continue;
    request[id] = field.kind === 'number' ? readWhole(answers[id]) : answers[id];
  }
  return request;
}

// An answer in words. Requests come from strangers, so nothing is assumed about the value.
export function inWords(id, value) {
  const field = FIELDS[id];
  if (value === undefined || value === null) return '';
  const nameOf = v => (Object.hasOwn(field.options ?? {}, v) ? field.options[v].name : String(v));
  if (Array.isArray(value)) return value.map(nameOf).join('\n');
  return nameOf(value) + (field.unit ?? '');
}
