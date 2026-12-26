// The bar shown during the guided tour. src/tour.js does the moving.
import { $, el } from './dom.js';

export function initTourBar(app) {
  const { tour } = app;
  $('tour-prev').addEventListener('click', () => tour.prev());
  $('tour-next').addEventListener('click', () => tour.next());
  $('tour-stop').addEventListener('click', () => tour.stop());

  const refresh = () => {
    const stop = tour.playing ? tour.stops[tour.index] : null;
    $('tour-bar').hidden = !stop;
    document.body.classList.toggle('touring', !!stop);
    if (!stop) return;
    const last = tour.index >= tour.stops.length - 1;
    $('tour-title').textContent = stop.title;
    $('tour-words').textContent = stop.text;
    $('tour-prev').disabled = tour.index === 0;
    $('tour-next').firstElementChild.textContent = last ? 'Finish' : 'Next';
    $('tour-progress').setAttribute('aria-label', `Stop ${tour.index + 1} of ${tour.stops.length}`);
    $('tour-progress').replaceChildren(...tour.stops.map((_, i) => el('i', { className: i <= tour.index ? 'done' : '' })));
  };
  tour.addEventListener('change', refresh);
  return refresh;
}
