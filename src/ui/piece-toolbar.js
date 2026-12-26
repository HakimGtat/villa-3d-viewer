// The small toolbar for the selected piece of furniture.
import { CATALOG } from '../catalog.js';
import { $, designSlider, el, icon, press } from './dom.js';

const COLORS = [
  ['Linen', '#e9e1d3'], ['Oatmeal', '#cbb898'], ['Clay', '#b5694c'], ['Mustard', '#c99a3b'], ['Olive', '#7b8154'],
  ['Forest', '#36594a'], ['Sea', '#5d8f97'], ['Navy', '#2d3f5e'], ['Plum', '#6b4257'], ['Charcoal', '#43464a'],
];

function initColors(app) {
  const color = ([name, hex]) => {
    const dot = el('i');
    dot.style.background = hex;
    const b = el('button', { title: name }, dot);
    b.setAttribute('aria-label', name);
    b.addEventListener('click', () => app.editor.restyle({ color: hex }));
    return b;
  };
  const buttons = COLORS.map(color);

  const original = el('button', { title: 'Original colour' }, el('i', { className: 'original' }, icon('undo')));
  original.setAttribute('aria-label', 'Original colour');
  original.addEventListener('click', () => app.editor.restyle({ color: undefined }));

  const any = el('input', { type: 'color', title: 'Any colour' });
  any.setAttribute('aria-label', 'Any colour');
  designSlider(any, app.design, () => app.editor.restyle({ color: any.value }));

  $('piece-colors').append(original, ...buttons, el('label', {}, any, el('i', { className: 'any' })));
  return item => {
    press(original, !item.color);
    COLORS.forEach(([, hex], i) => press(buttons[i], item.color === hex));
    any.value = item.color ?? '#cbb898';
  };
}

export function initPieceToolbar(app) {
  const { editor } = app;
  const box = $('piece');
  const refreshColors = initColors(app);
  const extras = [[$('piece-lift'), $('piece-lift-row')], [$('piece-color'), $('piece-colors')], [$('piece-width'), $('piece-width-row')]];
  let shownFor = null;

  // Height, Colour and Width each open a drawer under the buttons, one at a time.
  const openDrawer = button => {
    for (const [b, drawer] of extras) {
      drawer.hidden = b !== button;
      b.setAttribute('aria-expanded', String(b === button));
    }
  };
  for (const [button, drawer] of extras) button.addEventListener('click', () => openDrawer(drawer.hidden ? button : null));

  $('piece-turn').addEventListener('click', () => editor.rotate(90));
  $('piece-copy').addEventListener('click', () => editor.duplicate());
  $('piece-delete').addEventListener('click', () => editor.remove());
  const width = $('piece-width-range');
  designSlider(width, app.design, w => editor.restyle({ w }));

  const lift = $('piece-lift-range');
  // The slider shows the height above the floor; `rest` is where the piece is without a lift.
  let rest = 0;
  designSlider(lift, app.design, high => editor.setLift(high - rest));

  const refreshLift = item => {
    const range = editor.liftRange(item);
    $('piece-lift').hidden = !range;
    if (!range) return;
    const high = editor.levelOf(item);
    rest = high - (item.lift ?? 0);
    lift.min = rest + range.min;
    lift.max = rest + range.max;
    lift.value = high;
    $('piece-lift-text').textContent = `${Math.max(0, high).toFixed(2)} m above the floor`;
  };

  const refresh = () => {
    const { item } = editor;
    if (item?.id !== shownFor) openDrawer(null);
    shownFor = item?.id ?? null;
    if (!item) return;
    const piece = CATALOG[item.type];
    $('piece-color').hidden = !piece.tint;
    $('piece-width').hidden = !piece.sizes;
    refreshLift(item);
    if (piece.tint) refreshColors(item);
    if (piece.sizes) {
      [width.min, width.max] = piece.sizes;
      width.value = item.w ?? piece.w;
      $('piece-width-text').textContent = `${(item.w ?? piece.w).toFixed(1)} m`;
    }
  };

  // It sits just above the bottom bar, never over the room being arranged, and steps aside
  // while a piece is being dragged.
  const place = () => {
    const show = !!editor.item && app.tool === 'design' && !editor.drag?.moved && !app.views.tween;
    if (box.hidden === show) box.hidden = !show; // runs every frame, so only touch the page on a change
    if (!show) return;
    const { offsetWidth: w, offsetHeight: h } = box;
    const bar = $('bottom').getBoundingClientRect();
    const x = Math.max(8, Math.min(innerWidth - 8 - w, bar.left + (bar.width - w) / 2));
    const where = `translate(${Math.round(x)}px, ${Math.round(bar.top - 8 - h)}px)`;
    if (box.style.transform !== where) box.style.transform = where;
  };

  editor.addEventListener('change', refresh);
  app.addEventListener('frame', place);
  return refresh;
}
