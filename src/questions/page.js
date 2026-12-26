// The questionnaire: boxes on the floor plan, and the same questions as a list beside it.
import { loadAnswers, problemWith, readMetres, saveAnswers } from './answers.js';
import { GROUPS } from './questions.js';
import { $, el, press } from '../ui/dom.js';

const PLOT = { width: 19.4, depth: 25.6 }; // of the plan picture, in plan metres
const questions = GROUPS.flatMap(g => g.questions);
const fields = questions.flatMap(q => q.fields);
const boxes = new Map(fields.map(f => [f.id, []])); // every input for a field: on the plan and in the list
const answers = await loadAnswers();

// The drawing is turned: plan y runs across the picture and plan x runs down it.
function putAt(node, [x, y]) {
  node.style.left = `${y / PLOT.depth * 100}%`;
  node.style.top = `${x / PLOT.width * 100}%`;
}

// Saving

let timer;
function saveSoon() {
  $('progress').textContent = 'Saving…';
  clearTimeout(timer);
  timer = setTimeout(save, 400);
}
async function save() {
  clearTimeout(timer);
  timer = null;
  const place = await saveAnswers(answers);
  const where = { file: 'Saved', browser: 'Saved in this browser only' }[place] ?? 'Could not save. Download a copy';
  showProgress(where);
}
function showProgress(where) {
  const done = fields.filter(f => answers[f.id]).length;
  $('progress').textContent = `${done} of ${fields.length} answered${where ? `. ${where}` : ''}`;
}

function answer(field, text, from) {
  if (text) answers[field.id] = text;
  else delete answers[field.id];
  for (const box of boxes.get(field.id)) if (box.input !== from) box.show();
  check();
  saveSoon();
}

// One answer can make another wrong (a window above the ceiling), so all are checked.
function check() {
  for (const field of fields) {
    const problem = problemWith(field, answers[field.id], answers);
    for (const { input, warning } of boxes.get(field.id)) {
      input.classList.toggle('wrong', !!problem);
      input.classList.toggle('filled', !!answers[field.id]);
      if (warning) warning.textContent = problem ?? '';
      else input.title = problem ?? '';
    }
  }
  for (const q of questions) {
    const done = q.fields.every(f => answers[f.id]);
    for (const node of document.querySelectorAll(`[data-question="${q.id}"]`)) node.classList.toggle('done', done);
  }
}

// Boxes

function textBox(field, label) {
  const input = el('input', { type: 'text', value: answers[field.id] ?? '' });
  if (field.kind === 'metres') {
    input.inputMode = 'decimal';
    input.placeholder = field.id === 'H.steps' ? String(field.guess) : field.guess.toFixed(2);
  } else input.placeholder = field.placeholder;
  input.setAttribute('aria-label', label);
  input.addEventListener('input', () => answer(field, input.value.trim(), input));
  // "220 cm" becomes "2.20" once the box is left.
  input.addEventListener('change', () => {
    const value = field.kind === 'metres' && field.id !== 'H.steps' ? readMetres(input.value) : null;
    if (value !== null) answer(field, value.toFixed(2), null);
  });
  return { input, show: () => { input.value = answers[field.id] ?? ''; } };
}

function choices(field, label) {
  const box = el('div', { className: 'choices' });
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', label);
  const buttons = field.options.map(option => {
    const b = el('button', { type: 'button', textContent: option });
    // Pressing the chosen one again takes the answer back.
    b.addEventListener('click', () => answer(field, answers[field.id] === option ? '' : option));
    return b;
  });
  box.append(...buttons);
  const show = () => buttons.forEach(b => press(b, b.textContent === answers[field.id]));
  show();
  return { input: box, show };
}

function fieldRow(question, field) {
  const label = `${question.title}: ${field.label}`;
  const made = field.kind === 'choice' ? choices(field, label) : textBox(field, label);
  const warning = el('small', { className: 'warning' });
  boxes.get(field.id).push({ ...made, warning });
  const guess = field.kind === 'choice' && field.guess ? el('small', { className: 'quiet', textContent: `Now: ${field.guess}` }) : '';
  return el('div', { className: `field ${field.kind}` }, el('span', {}, field.label, ' ', guess), made.input, warning);
}

function card(question) {
  const badge = el('b', { className: 'badge', textContent: question.id });
  const head = el('h3', {}, badge, question.title);
  const node = el('article', { id: `q-${question.id}` }, head);
  node.dataset.question = question.id;
  if (question.note) node.append(el('p', { className: 'quiet', textContent: question.note }));
  node.append(...question.fields.map(f => fieldRow(question, f)));
  if (question.id === 'W1') node.append(copyButton());
  // The pin or label on the plan lights up with its question.
  for (const [event, on] of [['focusin', true], ['focusout', false], ['pointerenter', true], ['pointerleave', false]]) {
    node.addEventListener(event, () => mark(question.id, on));
  }
  return node;
}

// Most houses use one height for all their big windows.
function copyButton() {
  const button = el('button', { type: 'button', className: 'button', textContent: 'Use these heights for all the big windows' });
  button.addEventListener('click', () => {
    for (const q of GROUPS[1].questions) {
      if (q.fields.length > 2) continue; // the small bathroom windows
      for (const part of ['sill', 'top']) if (answers[`W1.${part}`]) answers[`${q.id}.${part}`] = answers[`W1.${part}`];
    }
    for (const list of boxes.values()) for (const box of list) box.show();
    check();
    saveSoon();
  });
  return button;
}

const mark = (id, on) => document.querySelector(`#plan [data-question="${id}"]`)?.classList.toggle('active', on);

function goTo(id) {
  const target = $(`q-${id}`);
  target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  target.querySelector('input, button').focus({ preventScroll: true });
}

// The plan

// Windows get their two heights right on the drawing; other questions get a lettered pin.
function planLabel(question) {
  const badge = el('button', { type: 'button', className: 'badge', textContent: question.id, title: question.title });
  badge.setAttribute('aria-label', `${question.id}, ${question.title}: go to the question`);
  badge.addEventListener('click', () => goTo(question.id));
  const node = el('div', { className: 'label' }, badge);
  node.dataset.question = question.id;
  if (question.id.startsWith('W')) {
    const [sill, top] = question.fields;
    for (const [field, word] of [[sill, 'to'], [top, 'm']]) {
      const made = textBox(field, `${question.title}: ${field.label}`);
      boxes.get(field.id).push(made);
      node.append(made.input, el('span', { textContent: word }));
    }
  }
  putAt(node, question.tag ?? question.at);
  return node;
}

// A thin line from a label to the thing it is about.
function pointer(question) {
  const NS = 'http://www.w3.org/2000/svg';
  const line = document.createElementNS(NS, 'line');
  const [[x0, y0], [x1, y1]] = [question.tag, question.at];
  for (const [k, v] of Object.entries({ x1: y0, y1: x0, x2: y1, y2: x1 })) line.setAttribute(k, v);
  return line;
}

const onPlan = questions.filter(q => q.at);
const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
lines.setAttribute('viewBox', `0 0 ${PLOT.depth} ${PLOT.width}`);
lines.setAttribute('aria-hidden', 'true');
lines.append(...onPlan.filter(q => q.tag).map(pointer));
$('plan').append(lines, ...onPlan.map(planLabel));

$('list').append(...GROUPS.map(g => el('section', {}, el('h2', { textContent: g.title }), el('p', { className: 'quiet', textContent: g.intro }), ...g.questions.map(card))));
$('list').addEventListener('submit', e => e.preventDefault());

$('download').addEventListener('click', () => {
  const link = el('a', { download: 'villa-answers.json', href: URL.createObjectURL(new Blob([JSON.stringify(answers, null, 2)], { type: 'application/json' })) });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
});
// Leaving straight after typing should not lose the last answer.
addEventListener('pagehide', () => { if (timer) save(); });

check();
showProgress();
