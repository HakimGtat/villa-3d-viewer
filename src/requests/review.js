// review.html: the owner reads requests here and accepts or declines them.
// Requests are written by strangers: show them with textContent only.
import { $, el, press } from '../ui/dom.js';
import { FIELDS, inWords, isEmail } from './fields.js';
import { isPractice, openStore, StoreError } from './store.js';

const TABS = {
  new: { name: 'New', empty: 'No new requests.' },
  accepted: { name: 'Accepted', empty: 'Nothing accepted yet.' },
  declined: { name: 'Declined', empty: 'Nothing declined.' },
};
const FACTS = ['wants', 'plan', 'area', 'floors', 'bedrooms', 'bathrooms', 'style'];

const store = await openStore();
let requests = [];
let tab = 'new';
let busy = false;

// Runs one thing at a time, and shows what went wrong.
async function run(job) {
  if (busy) return;
  busy = true;
  document.body.classList.add('busy');
  $('problem').textContent = '';
  try {
    await job();
  } catch (error) {
    if (!(error instanceof StoreError)) console.error(error);
    $('problem').textContent = error instanceof StoreError ? error.message : 'Something went wrong. Refresh the page.';
    if (error.needsSignIn) requests = [];
  }
  busy = false;
  document.body.classList.remove('busy');
  show();
}

const load = async () => { requests = await store.list(); };

// The answer to the person opens in the owner's own mail program, ready to change and send.
function mailTo(request) {
  const texts = {
    accepted: ['Your home in 3D: yes', `Hello ${request.name},\n\nThank you for your request. I would be glad to take it on.\n\nCould you reply with your floor plan? Please cover any names and addresses on it first.\n`],
    declined: ['Your home in 3D', `Hello ${request.name},\n\nThank you for your request. I'm sorry, but I can't take it on.\n`],
    new: ['Your home in 3D', `Hello ${request.name},\n\nThank you for your request. I have a question first:\n`],
  };
  const [subject, body] = texts[request.status] ?? texts.new;
  return `mailto:${encodeURIComponent(request.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function button(text, onClick, look = '') {
  const node = el('button', { className: `button ${look}`, textContent: text });
  node.addEventListener('click', onClick);
  return node;
}

function writeLink(request, look = '') {
  return isEmail(request.email) ? el('a', { className: `button ${look}`, href: mailTo(request), textContent: 'Write an email' }) : '';
}

function decide(request, status) {
  const before = request.status;
  return run(async () => {
    await store.decide(request.id, status);
    request.status = status;
    if (status === 'new') return $('done').replaceChildren();
    $('done').replaceChildren(
      el('p', { textContent: `${status === 'accepted' ? 'Accepted' : 'Declined'}. ${request.name} has not been told yet.` }),
      writeLink(request, 'main'),
      button('Undo', () => decide(request, before)),
    );
  });
}

// Deleting can't be undone, so it asks once, in the same place.
function deleteButton(request) {
  const node = button('Delete', () => {
    if (!node.classList.contains('sure')) {
      node.classList.add('sure');
      node.textContent = 'Delete for good?';
      return;
    }
    run(async () => {
      await store.remove(request.id);
      requests = requests.filter(r => r !== request);
      $('done').replaceChildren(el('p', { textContent: 'Deleted.' }));
    });
  }, 'bare');
  node.addEventListener('blur', () => {
    node.classList.remove('sure');
    node.textContent = 'Delete';
  });
  return node;
}

function dateOf(text) {
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

function card(request) {
  const facts = el('dl');
  for (const id of FACTS) {
    const words = inWords(id, request[id]);
    if (words) facts.append(el('dt', { textContent: FIELDS[id].short ?? FIELDS[id].label }), el('dd', { textContent: words }));
  }
  const actions = el('div', { className: 'actions' });
  if (request.status !== 'accepted') actions.append(button('Accept', () => decide(request, 'accepted'), 'main'));
  if (request.status !== 'declined') actions.append(button('Decline', () => decide(request, 'declined')));
  if (request.status !== 'new') actions.append(button('Move back to new', () => decide(request, 'new')));
  actions.append(writeLink(request), deleteButton(request));
  return el('article', {},
    el('div', { className: 'who' },
      el('h2', { textContent: inWords('name', request.name) }),
      el('p', { className: 'quiet', textContent: [inWords('email', request.email), dateOf(request.createdAt)].filter(Boolean).join(', ') })),
    el('p', { className: 'story', textContent: inWords('story', request.story) }),
    facts, actions);
}

function show() {
  const open = !!store?.signedIn();
  $('sign-in').hidden = open || !store;
  $('requests').hidden = !open;
  $('sign-out').hidden = !open || isPractice;
  if (!open) return $('done').replaceChildren();
  $('tabs').replaceChildren(...Object.entries(TABS).map(([id, { name }]) => {
    const node = el('button', { textContent: `${name} (${requests.filter(r => r.status === id).length})` });
    press(node, id === tab);
    node.addEventListener('click', () => {
      tab = id;
      $('done').replaceChildren();
      show();
      $('tabs').children[Object.keys(TABS).indexOf(id)].focus();
    });
    return node;
  }));
  const shown = requests.filter(r => r.status === tab);
  $('list').replaceChildren(...(shown.length ? shown.map(card) : [el('p', { className: 'empty', textContent: busy ? 'Loading…' : TABS[tab].empty })]));
}

if (store) {
  $('practice').hidden = !isPractice;
  $('restart').addEventListener('click', () => run(async () => {
    store.restart();
    $('done').replaceChildren();
    await load();
  }));
  $('refresh').addEventListener('click', () => run(load));
  $('sign-out').addEventListener('click', () => {
    store.signOut();
    requests = [];
    show();
  });
  $('sign-in').addEventListener('submit', e => {
    e.preventDefault();
    run(async () => {
      await store.signIn($('owner-email').value.trim(), $('owner-password').value);
      $('owner-password').value = '';
      await load();
    });
  });
  if (store.signedIn()) run(load);
  show();
} else $('problem').textContent = 'Storage is not connected yet. docs/requests.md says how.';
