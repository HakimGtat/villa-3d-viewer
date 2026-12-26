// Opening and closing the panels that sit over the house (Rooms, View, the small
// design menu). Escape closes the one opened last.
import { isSmall } from './dom.js';

const open = []; // the last one is on top

// options.keepOpen: () => true while clicks outside should not close it.
export function makePanel(button, panel, { keepOpen = () => false, onToggle = () => {} } = {}) {
  const self = {
    button, panel, keepOpen,
    get isOpen() { return open.includes(self); },
    show() {
      if (self.isOpen) return;
      // Small screens have room for one panel at a time.
      if (isSmall()) closeAll();
      open.push(self);
      panel.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      onToggle(true);
      panel.focus({ preventScroll: true });
    },
    close() {
      if (!self.isOpen) return;
      open.splice(open.indexOf(self), 1);
      const hadFocus = panel.contains(document.activeElement);
      panel.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      onToggle(false);
      if (hadFocus) button.focus({ preventScroll: true });
    },
  };
  button.addEventListener('click', () => (self.isOpen ? self.close() : self.show()));
  panel.querySelector('[data-close]')?.addEventListener('click', () => self.close());
  return self;
}

export function closeAll() {
  for (const p of [...open]) p.close();
}

export function initPanels() {
  // Captured before the 3D view hears it, so Escape closes a panel first.
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !open.length || document.querySelector('dialog[open]')) return;
    e.stopImmediatePropagation();
    open.at(-1).close();
  }, true);
  addEventListener('pointerdown', e => {
    for (const p of [...open]) {
      if (p.keepOpen() || p.panel.contains(e.target) || p.button.contains(e.target)) continue;
      p.close();
    }
  }, true);
}

// Pop-up windows. The browser handles focus and Escape for these.
export function initDialog(dialog) {
  dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
  // A click on the dark area around the window lands on the dialog itself.
  dialog.addEventListener('click', e => {
    const r = dialog.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (e.target === dialog && !inside) dialog.close();
  });
}
