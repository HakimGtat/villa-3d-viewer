// The help window, with separate wording for fingers and for mouse and keyboard.
// Text between backticks is shown as a key.
import { $, el, isTouch } from './dom.js';
import { initDialog } from './panels.js';

const MOUSE = {
  'From above': [
    ['Drag', 'Turn the house'],
    ['Scroll', 'Move closer or further'],
    ['Right-drag', 'Slide the house sideways'],
    ['Double-click a room', 'Step inside it'],
    ['Click a door', 'Open or close it'],
  ],
  Walking: [
    ['`W` `A` `S` `D` or arrows', 'Move'],
    ['Drag', 'Look around'],
    ['`E`', 'Open the door in front of you'],
    ['`Esc`', 'Back to the view from above'],
  ],
  Designing: [
    ['Drag furniture', 'Move it. It lines up with walls; hold `Alt` to place it freely'],
    ['Double-click a room', 'Zoom in to it'],
    ['Drag the floor', 'Slide the view'],
    ['Walk, at the top', 'Arrange a room while standing in it. Drag a wall to look around'],
    ['Arrows above a piece', 'Drag them to lift or lower it, or press `Page Up` and `Page Down`'],
    ['`R`', 'Turn the selected piece'],
    ['Arrows', 'Nudge it a little'],
    ['`Delete`', 'Take it away'],
    ['`Ctrl` `Z`', 'Undo'],
  ],
  Anywhere: [
    ['`C`', 'Hide the controls for a clean picture'],
    ['`?`', 'Open this help'],
  ],
};

const TOUCH = {
  'From above': [
    ['Drag', 'Turn the house'],
    ['Pinch', 'Move closer or further'],
    ['Drag with two fingers', 'Slide the house sideways'],
    ['Double-tap a room', 'Step inside it'],
    ['Tap a door', 'Open or close it'],
  ],
  Walking: [
    ['Round pad, bottom left', 'Move'],
    ['Drag anywhere else', 'Look around'],
    ['Tap a door', 'Open or close it'],
    ['Overview', 'Back to the view from above'],
  ],
  Designing: [
    ['Tap a card', 'Add that piece to the house'],
    ['Double-tap a room', 'Zoom in to it'],
    ['Drag furniture', 'Move it. It lines up with walls'],
    ['Drag the floor', 'Slide the view'],
    ['Tap furniture', 'Turn, lift, copy, recolour or delete it'],
    ['Walk, at the top', 'Arrange a room while standing in it'],
  ],
};

function withKeys(text) {
  return text.split('`').map((part, i) => (i % 2 ? el('kbd', { textContent: part }) : part));
}

function section([title, lines]) {
  const list = el('dl');
  for (const [what, does] of lines) list.append(el('dt', {}, ...withKeys(what)), el('dd', {}, ...withKeys(does)));
  return [el('h3', { textContent: title }), list];
}

export function initHelp() {
  const dialog = $('help-dialog');
  initDialog(dialog);
  const show = () => {
    $('help-body').replaceChildren(...Object.entries(isTouch() ? TOUCH : MOUSE).flatMap(section));
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  $('help-button').addEventListener('click', show);
  addEventListener('keydown', e => {
    if (e.key !== '?' || e.target.closest?.('input, select')) return;
    if (!document.querySelector('dialog[open]') && !document.body.classList.contains('cinematic')) show();
  });
}
