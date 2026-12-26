// Small helpers for building and finding page elements.

export const $ = id => document.getElementById(id);

// el('button', { className: 'row' }, icon('walk'), 'Walk') makes a button with an icon and a word.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

// The icons are drawn once, at the end of index.html.
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  const use = document.createElementNS(NS, 'use');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

export const press = (button, on) => button.setAttribute('aria-pressed', String(on));

const smallScreen = matchMedia('(max-width: 719px), (max-height: 499px)');
export const isSmall = () => smallScreen.matches;
export const isTouch = () => document.body.classList.contains('touch');

// Laptops with a touch screen count as touch only once a finger is used. Phones always do.
export function watchTouch(onChange) {
  const set = on => {
    if (on === isTouch()) return;
    document.body.classList.toggle('touch', on);
    onChange();
  };
  const hasMouse = matchMedia('(any-pointer: fine)');
  set(matchMedia('(pointer: coarse)').matches);
  addEventListener('pointerdown', e => set(e.pointerType === 'touch' || !hasMouse.matches), true);
}

// A drag along a slider should be one undo step, so the design is told when it
// starts and ends. `apply` gets the slider's value.
export function designSlider(slider, design, apply) {
  const end = () => design.commit();
  slider.addEventListener('input', () => {
    design.begin();
    apply(parseFloat(slider.value));
  });
  slider.addEventListener('change', end);
  slider.addEventListener('blur', end);
  releaseSlider(slider, end);
}

// After a mouse or finger lets go, give the keyboard back to the house, so the
// arrow keys walk again instead of moving the slider.
export function releaseSlider(slider, done = () => {}) {
  slider.addEventListener('pointerup', () => {
    done();
    slider.blur();
  });
}

// Remembering small things, such as "has seen the welcome". `?fresh` saves nothing.
const FRESH = new URLSearchParams(location.search).has('fresh');
export function recall(key) {
  if (FRESH) return null;
  try { return localStorage.getItem(key); } catch { return null; }
}
export function remember(key, value) {
  if (FRESH) return;
  try { localStorage.setItem(key, value); } catch { /* Storage is blocked: nothing is remembered. */ }
}
