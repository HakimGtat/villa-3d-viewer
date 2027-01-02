// The picture tour of renders.html: one big picture at a time, stepped through with the
// buttons, the strip, the arrow keys or a swipe. The address remembers the picture, and
// `?house=<id>` chooses the house.
import { addressOf, chosenHouse } from '../houses.js';
import { ALBUMS, TIMES } from './views.js';

const $ = id => document.getElementById(id);
const STAY = 6500; // milliseconds per picture while the tour plays
const SWIPE = 50; // pixels
const house = Object.hasOwn(ALBUMS, chosenHouse()) ? chosenHouse() : 'villa';
const { title, folder, note, views: VIEWS } = ALBUMS[house];

let at = 0;
let time = 'sunset';
let front = $('picture-a');
let back = $('picture-b');
let timer = null;
let request = 0;

const timeOf = view => (view.times.includes(time) ? time : view.times[0]);
const nameOf = view => `${view.file}-${timeOf(view)}`;
const source = view => `${folder}/${nameOf(view)}.jpg`;

function preload(view) {
  new Image().src = source(view);
}

async function show(n, { keepPlaying = false } = {}) {
  if (!keepPlaying) stop();
  at = (n + VIEWS.length) % VIEWS.length;
  const view = VIEWS[at];
  refresh(view);
  const mine = ++request;
  back.src = source(view);
  back.alt = `${view.name}, ${TIMES[timeOf(view)].toLowerCase()}`;
  $('stage').classList.add('waiting');
  const loaded = await back.decode().then(() => true, () => false);
  if (mine !== request) return; // the visitor has already moved on
  $('stage').classList.remove('waiting');
  $('missing').hidden = loaded;
  [front, back] = [back, front];
  front.classList.add('shown');
  back.classList.remove('shown');
  back.alt = '';
  preload(VIEWS[(at + 1) % VIEWS.length]);
  if (timer !== null) wait();
}

function refresh(view) {
  $('name').textContent = view.name;
  $('text').textContent = view.text;
  $('count').textContent = `${at + 1} of ${VIEWS.length}`;
  $('times').hidden = view.times.length < 2;
  for (const b of $('times').children) b.setAttribute('aria-pressed', String(b.dataset.time === timeOf(view)));
  [...$('strip').children].forEach((b, i) => {
    b.setAttribute('aria-current', String(i === at));
    b.firstElementChild.src = `${folder}/thumbs/${nameOf(VIEWS[i])}.webp`;
  });
  const { offsetLeft, offsetWidth } = $('strip').children[at];
  $('strip').scrollTo({ left: offsetLeft + offsetWidth / 2 - $('strip').clientWidth / 2, behavior: 'smooth' });
  history.replaceState(null, '', `#${nameOf(view)}`);
}

// Playing

function wait() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (at === VIEWS.length - 1) stop();
    else show(at + 1, { keepPlaying: true });
  }, STAY);
}

function play() {
  $('play').setAttribute('aria-pressed', 'true');
  $('play-text').textContent = 'Pause';
  document.body.classList.add('playing');
  wait();
  if (at === VIEWS.length - 1) show(0, { keepPlaying: true });
}

function stop() {
  clearTimeout(timer);
  timer = null;
  $('play').setAttribute('aria-pressed', 'false');
  $('play-text').textContent = 'Play tour';
  document.body.classList.remove('playing');
}

function build() {
  document.title = title;
  $('note').textContent = note;
  $('walk').href = `house.html${addressOf(house)}`;
  const choices = new Set(VIEWS.filter(v => v.times.length > 1).flatMap(v => v.times));
  for (const [id, name] of Object.entries(TIMES).filter(([id]) => choices.has(id))) {
    const b = document.createElement('button');
    b.dataset.time = id;
    b.textContent = name;
    b.addEventListener('click', () => {
      time = id;
      show(at);
    });
    $('times').append(b);
  }
  VIEWS.forEach((view, i) => {
    const b = document.createElement('button');
    const picture = document.createElement('img');
    picture.alt = '';
    const name = document.createElement('span');
    name.textContent = view.name;
    b.append(picture, name);
    b.addEventListener('click', () => show(i));
    $('strip').append(b);
  });
  $('before').addEventListener('click', () => show(at - 1));
  $('next').addEventListener('click', () => show(at + 1));
  $('play').addEventListener('click', () => (timer === null ? play() : stop()));
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowLeft') show(at - 1);
    else if (e.key === 'ArrowRight') show(at + 1);
  });
  let start = null;
  $('stage').addEventListener('pointerdown', e => { start = e.isPrimary ? { x: e.clientX, y: e.clientY } : null; });
  addEventListener('pointerup', e => {
    if (!start) return;
    const [dx, dy] = [e.clientX - start.x, e.clientY - start.y];
    start = null;
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.5) show(at + (dx < 0 ? 1 : -1));
  });
}

// Opens the picture named in the address, such as #terrace-night.
function fromAddress() {
  const [, file, wanted] = location.hash.slice(1).match(/^(.*?)(?:-(day|sunset|night))?$/) ?? [];
  if (Object.hasOwn(TIMES, wanted ?? '')) time = wanted;
  return Math.max(0, VIEWS.findIndex(v => v.file === file));
}

build();
show(fromAddress());
