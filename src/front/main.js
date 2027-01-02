// index.html: the picture that turns from drawing to home, and the list of example homes.
// The request form on the same page is src/requests/form.js.
import { $, el } from '../ui/dom.js';
import { addressOf, EXAMPLES } from '../houses.js';

const range = $('compare-range');
const compare = () => $('compare').style.setProperty('--at', range.value / 100);
range.addEventListener('input', compare);
compare(); // a browser can bring back an earlier position

$('example-list').append(...EXAMPLES.map(({ id, name, text, picture, renders }) => {
  const address = `house.html${addressOf(id)}`;
  const walk = el('a', { className: 'button main', href: address, textContent: `Open the ${name.toLowerCase()}` });
  const pictures = renders ? el('a', { className: 'button', href: `renders.html${addressOf(id)}`, textContent: 'See pictures' }) : '';
  return el('li', {},
    el('a', { href: address, tabIndex: -1, ariaHidden: 'true' }, el('img', { src: picture, width: 1200, height: 675, alt: '', loading: 'lazy' })),
    el('h3', { textContent: name }),
    el('p', { textContent: text }),
    el('div', { className: 'actions' }, walk, pictures));
}));
