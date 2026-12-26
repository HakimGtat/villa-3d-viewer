// The answers: { fieldId: text }. They are saved in plans/answers.json by serve.py, which only
// runs on this computer, and in the browser as a spare copy.
const KEY = 'villa.answers';
const FILE = 'plans/answers.json';

const isAnswers = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export async function loadAnswers() {
  try {
    const reply = await fetch(FILE);
    const saved = reply.ok && await reply.json();
    if (isAnswers(saved)) return saved;
  } catch { /* Not on this computer's server: use the browser's copy. */ }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return isAnswers(saved) ? saved : {};
  } catch { return {}; }
}

// Returns 'file', 'browser' or null, for where the answers are now safe.
export async function saveAnswers(answers) {
  const text = JSON.stringify(answers, null, 2);
  let place = null;
  try {
    localStorage.setItem(KEY, text);
    place = 'browser';
  } catch { /* Storage is blocked. */ }
  try {
    const reply = await fetch(FILE, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: text });
    if (reply.ok) place = 'file';
  } catch { /* The server is not running. */ }
  return place;
}

// Reads what people really type: "2.8", "2,80 m", "280 cm" or just "280".
export function readMetres(text) {
  const match = text.trim().toLowerCase().match(/^(\d+(?:[.,]\d+)?)\s*(m|cm|mm)?$/);
  if (!match) return null;
  const value = parseFloat(match[1].replace(',', '.'));
  if (match[2] === 'cm' || (!match[2] && value >= 50)) return value / 100;
  return match[2] === 'mm' ? value / 1000 : value;
}

// What is wrong with an answer, in words, or null.
export function problemWith(field, text, answers) {
  if (!text || field.kind !== 'metres') return null;
  const value = readMetres(text);
  if (value === null) return 'Write a number, like 2.80';
  if (field.id === 'H.steps') return Number.isInteger(value) ? null : 'Write a whole number';
  if (value < field.min || value > field.max) return `That would be ${value} m. Is it right?`;
  if (!field.id.endsWith('.top')) return null;
  const sill = readMetres(answers[field.id.replace('.top', '.sill')] ?? '');
  const ceiling = readMetres(answers.ceiling ?? '');
  if (sill !== null && value <= sill) return 'The top is below the bottom';
  if (ceiling !== null && value > ceiling) return 'That is above the ceiling';
  return null;
}
