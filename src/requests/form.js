// The request form on the front page. What it asks is in fields.js.
import { $, el, press } from '../ui/dom.js';
import { FIELDS, isAsked, problemWith, toRequest } from './fields.js';
import { FileError, megabytes, MOST_BYTES, MOST_FILES, readyFile } from './files.js';
import { isPractice, openStore, StoreError } from './store.js';

const answers = {};
const rows = {}; // each field's { node, box, focus, warning }
let tried = false; // after the first Send, problems are shown while typing

function swatch(colours) {
  const node = el('span', { className: 'swatch' }, ...colours.map(c => {
    const stripe = el('i');
    stripe.style.background = c;
    return stripe;
  }));
  node.setAttribute('aria-hidden', 'true');
  return node;
}

function choiceBox(id, { options }) {
  const buttons = Object.entries(options).map(([value, { name, swatch: colours, picture }]) => {
    const button = el('button', { type: 'button' }, name);
    if (colours) button.prepend(swatch(colours));
    if (picture) button.prepend(el('img', { src: picture, alt: '', width: 1200, height: 675, loading: 'lazy' }));
    press(button, false);
    button.addEventListener('click', () => {
      answers[id] = answers[id] === value ? '' : value; // pressing it again takes it back
      buttons.forEach((b, i) => press(b, Object.keys(options)[i] === answers[id]));
      changed(id);
    });
    return button;
  });
  const visual = Object.values(options).some(o => o.swatch || o.picture);
  const box = el('div', { className: visual ? 'choices looks' : 'choices' }, ...buttons);
  box.setAttribute('role', 'group');
  return { box, focus: buttons[0], label: el('h4', { id: `${id}-label` }) };
}

function fileBox(id) {
  answers[id] = [];
  const list = el('ul', { className: 'files' });
  const input = el('input', { type: 'file', id: `${id}-box`, multiple: true, accept: '.pdf,image/*', className: 'sr' });
  const button = el('label', { className: 'button', htmlFor: input.id, textContent: 'Choose files' });
  const say = text => { rows[id].warning.textContent = text; };

  const show = () => {
    list.replaceChildren(...answers[id].map(file => {
      const remove = el('button', { type: 'button', className: 'button bare', textContent: 'Remove', ariaLabel: `Remove ${file.name}` });
      remove.addEventListener('click', () => {
        answers[id] = answers[id].filter(f => f !== file);
        show();
        changed(id);
        input.focus();
      });
      return el('li', {}, el('span', { textContent: file.name }), el('small', { className: 'quiet', textContent: megabytes(file.blob.size) }), remove);
    }));
    button.textContent = answers[id].length ? 'Add another file' : 'Choose files';
  };

  async function add(files) {
    button.textContent = 'Reading…';
    let problem = '';
    for (const file of files) {
      try {
        if (answers[id].length === MOST_FILES) throw new FileError(`You can add up to ${MOST_FILES} files.`);
        const ready = await readyFile(file);
        const total = answers[id].reduce((sum, f) => sum + f.blob.size, ready.blob.size);
        if (total > MOST_BYTES) throw new FileError(`${file.name} is too big: all files together can be ${megabytes(MOST_BYTES)}.`);
        answers[id] = [...answers[id], ready];
      } catch (error) {
        if (!(error instanceof FileError)) console.error(error);
        problem = error instanceof FileError ? error.message : `${file.name} can’t be read.`;
      }
    }
    show();
    changed(id);
    if (problem) say(problem);
  }
  input.addEventListener('change', async () => {
    const files = [...input.files];
    input.value = ''; // so the same file can be chosen again after removing it
    await add(files);
  });
  const box = el('div', { className: 'drop' }, input, button, el('span', { className: 'quiet', textContent: 'or drop them here' }), list);
  for (const [event, over] of [['dragover', true], ['dragleave', false], ['drop', false]]) {
    box.addEventListener(event, e => {
      e.preventDefault();
      box.classList.toggle('over', over);
      if (event === 'drop') add([...e.dataTransfer.files]);
    });
  }
  return { box, focus: input, label: el('h4', { id: `${id}-label` }) };
}

function typingBox(id, field) {
  const box = field.kind === 'long' ? el('textarea', { rows: 5 }) : el('input', { type: 'text' });
  Object.assign(box, { id: `${id}-box`, maxLength: field.most, autocomplete: field.autocomplete ?? 'off' });
  if (field.inputMode) box.inputMode = field.inputMode;
  box.addEventListener('input', () => {
    answers[id] = box.value.trim();
    changed(id);
  });
  return { box, focus: box, label: el('label', { id: `${id}-label`, htmlFor: box.id }) };
}

const KINDS = { files: fileBox, one: choiceBox };

function build(id) {
  const field = FIELDS[id];
  const { box, focus, label } = (KINDS[field.kind] ?? typingBox)(id, field);
  const warning = el('p', { id: `${id}-warning`, className: 'warning' });
  const hint = el('p', { id: `${id}-hint`, className: 'quiet', textContent: field.hint ?? '' });
  label.append(field.label);
  if (!field.needed) label.append(el('small', { className: 'quiet', textContent: ' (optional)' }));
  focus.setAttribute('aria-describedby', `${hint.id} ${warning.id}`);
  if (box !== focus) box.setAttribute('aria-labelledby', label.id);
  if (field.kind === 'files') focus.setAttribute('aria-labelledby', label.id);
  const node = document.querySelector(`[data-field="${id}"]`);
  rows[id] = { node, box, focus, warning };
  node.append(label, ...(field.hint ? [hint] : []), box, warning);
}

function check(id) {
  const problem = tried ? problemWith(id, answers) : null;
  const { box, focus, warning } = rows[id];
  box.classList.toggle('wrong', !!problem);
  if (focus === box) box.setAttribute('aria-invalid', String(!!problem));
  warning.textContent = problem ?? '';
  return !problem;
}

// Some questions only make sense after a certain answer to another one.
function showAsked() {
  for (const id of Object.keys(FIELDS)) rows[id].node.hidden = !isAsked(id, answers);
}

function changed(id) {
  check(id);
  showAsked();
}

function finish(title, text) {
  $('request-form').hidden = true;
  $('after-title').textContent = title;
  $('after-text').textContent = text;
  $('after').hidden = false;
}

function sent() {
  finish('Your request is in', `Thank you, ${answers.name}. The answer will go to ${answers.email}.`);
  $('after').focus({ preventScroll: true });
  $('after').scrollIntoView({ block: 'center' });
}

async function send(store) {
  tried = true;
  $('problem').textContent = '';
  const wrong = Object.keys(FIELDS).filter(id => !check(id));
  if (wrong.length) {
    $('problem').textContent = wrong.length === 1 ? 'One answer still needs a look.' : `${wrong.length} answers still need a look.`;
    rows[wrong[0]].focus.focus({ preventScroll: true });
    rows[wrong[0]].node.scrollIntoView({ block: 'center' });
    return;
  }
  if ($('website').value) return sent(); // a program: let it think that it worked
  const button = $('send');
  button.disabled = true;
  button.textContent = 'Sending your plan…';
  try {
    await store.send(toRequest(answers), answers.plan);
    sent();
  } catch (error) {
    if (!(error instanceof StoreError)) console.error(error);
    const why = error instanceof StoreError ? error.message : 'Your request could not be sent. Please try again later.';
    $('problem').textContent = `${why} Your answers are still here.`;
  }
  button.disabled = false;
  button.textContent = 'Send request';
}

const store = await openStore();
if (store) {
  Object.keys(FIELDS).forEach(build);
  showAsked();
  $('request-form').hidden = false;
  $('practice').hidden = !isPractice;
  $('request-form').addEventListener('submit', e => {
    e.preventDefault();
    if (!$('send').disabled) send(store);
  });
} else {
  $('have-ready').hidden = true;
  $('ask-link').hidden = true;
  $('request-title').textContent = 'Requests open soon';
  finish('Not open yet', 'You can’t send a floor plan yet. Until then, the example homes are open to walk through and furnish.');
}
