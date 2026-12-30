// request.html: the form for asking for a home of your own.
import { $, el, press } from '../ui/dom.js';
import { FIELDS, problemWith, toRequest } from './fields.js';
import { isPractice, openStore, StoreError } from './store.js';

const answers = {};
const rows = {}; // each field's { node, focus, warning }
let tried = false; // after the first Send, problems are shown while typing

function choiceBox(id, field) {
  const several = field.kind === 'several';
  const buttons = Object.entries(field.options).map(([value, option]) => {
    const button = el('button', { type: 'button' }, option.name);
    if (option.swatch) button.prepend(swatch(option.swatch));
    press(button, false);
    button.addEventListener('click', () => {
      if (several) {
        const now = new Set(answers[id]);
        if (!now.delete(value)) now.add(value);
        answers[id] = [...now];
      } else answers[id] = answers[id] === value ? '' : value; // pressing it again takes it back
      buttons.forEach((b, i) => {
        const v = Object.keys(field.options)[i];
        press(b, several ? answers[id].includes(v) : answers[id] === v);
      });
      check(id);
    });
    return button;
  });
  const box = el('div', { className: field.options.warm ? 'choices looks' : 'choices' }, ...buttons);
  box.setAttribute('role', 'group');
  return { box, focus: buttons[0], label: el('h3', { id: `${id}-label` }) };
}

function swatch(colours) {
  const node = el('span', { className: 'swatch' }, ...colours.map(c => {
    const stripe = el('i');
    stripe.style.background = c;
    return stripe;
  }));
  node.setAttribute('aria-hidden', 'true');
  return node;
}

function typingBox(id, field) {
  const box = field.kind === 'long' ? el('textarea', { rows: 7 }) : el('input', { type: 'text' });
  box.id = `${id}-box`;
  if (field.kind === 'number') box.inputMode = 'numeric';
  else box.maxLength = field.most;
  if (field.inputMode) box.inputMode = field.inputMode;
  box.autocomplete = field.autocomplete ?? 'off';
  box.addEventListener('input', () => {
    answers[id] = box.value.trim();
    check(id);
  });
  return { box, focus: box, label: el('label', { id: `${id}-label`, htmlFor: box.id }) };
}

function build(id) {
  const field = FIELDS[id];
  const { box, focus, label } = field.options ? choiceBox(id, field) : typingBox(id, field);
  const warning = el('p', { id: `${id}-warning`, className: 'warning' });
  label.append(field.label);
  if (!field.needed && field.kind !== 'number') label.append(el('small', { className: 'quiet', textContent: ' (if you like)' }));
  box.setAttribute('aria-labelledby', label.id);
  box.setAttribute('aria-describedby', warning.id);
  rows[id] = { box, focus, warning };
  document.querySelector(`[data-field="${id}"]`).append(label, box, warning);
}

function check(id) {
  const problem = tried ? problemWith(id, answers[id]) : null;
  const { box, warning } = rows[id];
  box.classList.toggle('wrong', !!problem);
  if (!FIELDS[id].options) box.setAttribute('aria-invalid', String(!!problem));
  warning.textContent = problem ?? '';
  return !problem;
}

function finish(title, text) {
  $('request-form').hidden = true;
  $('after-title').textContent = title;
  $('after-text').textContent = text;
  $('after').hidden = false;
  $('after').focus({ preventScroll: true });
  $('after').scrollIntoView({ block: 'center' });
}

const sent = () => finish('Your request is in', `Thank you, ${answers.name}. The answer will go to ${answers.email}.`);

async function send(store) {
  tried = true;
  $('problem').textContent = '';
  const wrong = Object.keys(FIELDS).filter(id => !check(id));
  if (wrong.length) {
    $('problem').textContent = wrong.length === 1 ? 'One answer still needs a look.' : `${wrong.length} answers still need a look.`;
    rows[wrong[0]].focus.focus();
    return;
  }
  if ($('website').value) return sent(); // a program: let it think that it worked
  const button = $('send');
  button.disabled = true;
  button.textContent = 'Sending…';
  try {
    await store.send(toRequest(answers));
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
  $('request-form').hidden = false;
  $('practice').hidden = $('review-link').hidden = !isPractice;
  $('request-form').addEventListener('submit', e => {
    e.preventDefault();
    if (!$('send').disabled) send(store);
  });
} else finish('Requests aren’t open yet', 'Come back later. Until then, the villa is open to walk through and furnish.');
