// The time-of-day slider. After sunset the controls switch to their dark colours.
import { TIME } from '../design.js';
import { $, designSlider } from './dom.js';

const SUNRISE = 6;
const SUNSET = 19;

function clock(time) {
  const minutes = Math.round(time * 60);
  const hour = Math.floor(minutes / 60);
  const past = String(minutes % 60).padStart(2, '0');
  return `${hour % 12 || 12}:${past} ${hour % 24 < 12 ? 'am' : 'pm'}`;
}

export function initTime(app) {
  const slider = $('time-range');
  Object.assign(slider, { min: TIME.min, max: TIME.max, step: 0.25 });
  designSlider(slider, app.design, hour => app.design.setTime(hour));

  let shown = null;
  return () => {
    const { time } = app.design.state;
    if (time === shown) return;
    shown = time;
    slider.value = time;
    slider.setAttribute('aria-valuetext', clock(time));
    $('time-text').textContent = clock(time);
    document.body.classList.toggle('night', time < SUNRISE || time >= SUNSET);
  };
}
