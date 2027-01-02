// review.html: the owner reads requests here and approves or declines them.
// Requests are written by strangers: show them with textContent only.
import { $, el, press } from '../ui/dom.js';
import { FIELDS, inWords, isEmail, isSlow, titleOf } from './fields.js';
import { isPractice, openStore, StoreError } from './store.js';

const TABS = {
  new: { name: 'New', empty: 'No new requests.' },
  accepted: { name: 'Approved', empty: 'Nothing approved yet.' },
  declined: { name: 'Declined', empty: 'Nothing declined.' },
};
const KEEP_DECLINED = 6; // months. index.html promises this to people who ask
const ABOUT_THEM = ['name', 'email'];
const FACTS = Object.keys(FIELDS).filter(id => id !== 'plan' && !ABOUT_THEM.includes(id));

const store = await openStore();
let requests = [];
let tab = 'new';
let busy = false;
const opened = new Map(); // request id: its plan's files, while they are shown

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
    accepted: ['Your home in 3D: yes', `Hello ${request.name},\n\nThank you for your floor plan. Your home is approved, and I'll write again when you can walk through it.\n`],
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
      el('p', { textContent: `${status === 'accepted' ? 'Approved' : 'Declined'}. ${request.name} has not been told yet.` }),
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
      closePlan(request.id);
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

// The plan is only fetched when it is asked for, since it can be large.
function openPlan(request) {
  return run(async () => {
    const files = await store.files(request.id);
    opened.set(request.id, files.map(({ name, blob }) => ({ name, isPicture: blob.type.startsWith('image/'), address: URL.createObjectURL(blob) })));
  });
}

function closePlan(id) {
  opened.get(id)?.forEach(file => URL.revokeObjectURL(file.address));
  opened.delete(id);
}

// PDFs are downloaded, never shown in this page: a stranger made them.
const planFiles = request => (opened.get(request.id) ?? []).flatMap(({ name, isPicture, address }) => [
  isPicture ? el('img', { src: address, alt: `Floor plan: ${name}` }) : '',
  el('a', { className: 'button', href: address, download: name, textContent: `Download ${name}` }),
]).filter(Boolean);

const factsOf = request => FACTS.map(id => [titleOf(id), inWords(id, request[id])]).filter(([, words]) => words);

// What the builder needs, without who asked.
function copyBrief(request) {
  return run(async () => {
    const lines = factsOf(request).map(([title, words]) => `${title}: ${words}`);
    await navigator.clipboard.writeText([`Request ${request.id}`, ...lines].join('\n'));
    $('done').replaceChildren(el('p', { textContent: 'Copied, without the name and the email address. Send the plan’s files with it.' }));
  });
}

// Nothing is deleted by itself, so the owner is told when a declined request has been kept long enough.
function isDue(request) {
  const due = new Date(request.decidedAt);
  due.setMonth(due.getMonth() + KEEP_DECLINED);
  return request.status === 'declined' && due < new Date();
}

function card(request) {
  const facts = el('dl');
  for (const [title, words] of factsOf(request)) facts.append(el('dt', { textContent: title }), el('dd', { textContent: words }));
  const slow = FACTS.filter(id => isSlow(id, request[id])).map(id => `${titleOf(id).toLowerCase()}: ${inWords(id, request[id]).toLowerCase()}`);
  const actions = el('div', { className: 'actions' });
  if (request.status !== 'accepted') actions.append(button('Approve to build', () => decide(request, 'accepted'), 'main'));
  if (request.status !== 'declined') actions.append(button('Decline', () => decide(request, 'declined')));
  if (request.status !== 'new') actions.append(button('Move back to new', () => decide(request, 'new')));
  if (!opened.has(request.id)) actions.append(button('Open the plan', () => openPlan(request)));
  actions.append(button('Copy the brief', () => copyBrief(request)), writeLink(request), deleteButton(request));
  return el('article', {},
    el('div', { className: 'who' },
      el('h2', { textContent: inWords('name', request.name) }),
      el('p', { className: 'quiet', textContent: [inWords('email', request.email), dateOf(request.createdAt)].filter(Boolean).join(', ') })),
    slow.length ? el('p', { className: 'slow', textContent: `The building tools can’t do this yet (${slow.join(', ')}).` }) : '',
    isDue(request) ? el('p', { className: 'slow', textContent: `Declined more than ${KEEP_DECLINED} months ago. Delete it now, as the form promises.` }) : '',
    facts, el('div', { className: 'opened' }, ...planFiles(request)), actions);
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
    [...opened.keys()].forEach(closePlan);
    await store.restart();
    $('done').replaceChildren();
    await load();
  }));
  $('refresh').addEventListener('click', () => run(load));
  $('sign-out').addEventListener('click', () => {
    store.signOut();
    [...opened.keys()].forEach(closePlan);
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
