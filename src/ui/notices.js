// Short messages that appear for a moment under the top bar.
import { $, el, isTouch } from './dom.js';

let timer;

// action: { label, run } adds a button, for example Undo.
export function notice(text, action) {
  const box = $('notice');
  box.replaceChildren(el('span', { textContent: text }));
  if (action) {
    const button = el('button', { className: 'button small-text bare', textContent: action.label });
    button.addEventListener('click', () => {
      box.replaceChildren();
      action.run();
    });
    box.append(button);
  }
  clearTimeout(timer);
  timer = setTimeout(() => box.replaceChildren(), action ? 7000 : 3500);
}

export function initNotices(app) {
  // An Undo button is about the latest change only, so the next change takes it away.
  app.design.addEventListener('change', () => {
    if ($('notice').querySelector('button')) $('notice').replaceChildren();
  });

  app.addEventListener('notice', e => {
    // Messages about removed furniture mention Ctrl+Z. An Undo button suits everyone.
    const undoable = e.detail.match(/^(.*?)\.? Ctrl\+Z/);
    if (undoable) notice(undoable[1], { label: 'Undo', run: () => app.design.undo() });
    else notice(e.detail);
  });

  app.addEventListener('prompt', e => {
    $('prompt').hidden = !e.detail;
    if (!e.detail) return;
    $('prompt-text').textContent = e.detail;
    // The key only helps for messages that are actions, not for "Step out of the doorway".
    $('prompt').querySelector('kbd').hidden = !/^(Open|Close)/.test(e.detail);
  });
  $('prompt').addEventListener('click', () => {
    if (isTouch() && app.aimed) app.toggleDoor(app.aimed);
  });

  const card = $('room-card');
  app.addEventListener('hover', e => {
    card.hidden = !e.detail;
    if (!e.detail) return;
    const { title, text, x, y } = e.detail;
    card.children[0].textContent = title;
    card.children[1].textContent = text;
    const left = Math.min(x + 16, innerWidth - card.offsetWidth - 8);
    const top = Math.min(y + 16, innerHeight - card.offsetHeight - 8);
    card.style.transform = `translate(${left}px, ${top}px)`;
  });
}
