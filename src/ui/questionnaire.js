// The questionnaire about what the drawing leaves out, in a window over the house.
//
// It is only for the owner of the house. serve.py saves the answers and only runs on the
// owner's computer, so friends who visit the website never see any of this.
import { $, recall, remember } from './dom.js';

const KEY = 'villa.questioned';
const PLAN = 'plans/ground_floor.png';
const ON_OWNERS_COMPUTER = ['localhost', '127.0.0.1'].includes(location.hostname);

export function initQuestionnaire(app) {
  if (!ON_OWNERS_COMPUTER || !app.house.questions) return;
  const dialog = $('questions-dialog');
  const frame = $('questions-frame');

  const open = () => {
    if (!frame.src) frame.src = 'questions.html';
    if (!dialog.open) dialog.showModal();
  };
  // questions.html also works by itself, where this button is a plain link to the house.
  frame.addEventListener('load', () => {
    const page = frame.contentDocument;
    page.getElementById('back')?.addEventListener('click', e => {
      e.preventDefault();
      dialog.close();
    });
    page.addEventListener('keydown', e => {
      if (e.key === 'Escape') dialog.close();
    });
  });

  for (const id of ['questions-button', 'welcome-questions']) {
    $(id).hidden = false;
    $(id).addEventListener('click', open);
  }
  if (!app.sharedName) openForNewPlan(open);
}

// Opens by itself once for each plan. Putting a different drawing in plans/ asks again.
async function openForNewPlan(open) {
  if (new URLSearchParams(location.search).has('fresh')) return;
  try {
    const reply = await fetch(PLAN, { method: 'HEAD' });
    if (!reply.ok) return;
    const plan = `${reply.headers.get('Last-Modified')} ${reply.headers.get('Content-Length')}`;
    if (recall(KEY) === plan) return;
    remember(KEY, plan);
    open();
  } catch { /* No drawing to ask about. */ }
}
