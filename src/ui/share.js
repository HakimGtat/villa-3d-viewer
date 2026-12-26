// Naming the home, sharing its link, saving a picture, and visiting someone else's design.
import { $ } from './dom.js';
import { notice } from './notices.js';
import { closeAll, initDialog } from './panels.js';

const SAVED = 'villa.design'; // where src/design.js keeps the visitor's own design

const homeName = app => app.design.state.name || 'Villa';
const say = text => { $('share-status').textContent = text; };

async function copyLink() {
  const field = $('link-text');
  try {
    await navigator.clipboard.writeText(field.value);
    say('Link copied. Paste it in a message to a friend.');
  } catch {
    // Some browsers refuse; selecting the text lets the visitor copy it themselves.
    field.focus();
    field.select();
    say('Your browser blocked copying. The link is selected, so copy it yourself.');
  }
}

async function sendLink(app) {
  try {
    await navigator.share({ title: homeName(app), text: 'Come and see my home in 3D', url: $('link-text').value });
  } catch (e) {
    if (e.name !== 'AbortError') say('Sending did not work here. Copy the link instead.');
  }
}

async function savePicture(app) {
  // The picture is centred, wherever the open panels have pushed the view.
  app.camera.clearViewOffset();
  const blob = await app.engine.snapshot();
  dispatchEvent(new Event('resize')); // puts the shift back
  if (!blob) return say('The picture could not be made. Try again.');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  // Characters that file names cannot hold are left out.
  link.download = `${homeName(app).replace(/[\\/:*?"<>|]/g, '').trim() || 'Villa'}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  say('Picture saved to your downloads.');
}

function hasOwnDesign() {
  try { return localStorage.getItem(SAVED) !== null; } catch { return false; }
}

// Turns the design being visited into the visitor's own, saved in this browser.
function adopt(app) {
  app.design.persist = true;
  app.design.save();
  history.replaceState(null, '', location.pathname + location.search);
  app.sharedName = null;
  app.notify();
  notice('This home is yours now. Changes are saved in this browser.');
}

function initVisiting(app) {
  const dialog = $('replace-dialog');
  initDialog(dialog);
  $('make-mine').addEventListener('click', () => (hasOwnDesign() ? dialog.showModal() : adopt(app)));
  $('replace-cancel').addEventListener('click', () => dialog.close());
  $('replace-confirm').addEventListener('click', () => {
    dialog.close();
    adopt(app);
  });
}

export function initShare(app) {
  const dialog = $('share-dialog');
  initDialog(dialog);
  initVisiting(app);

  // The link follows the name as it is typed. It is always ready, because browsers only
  // allow copying at the very moment of the click.
  let latest = 0;
  const updateLink = async () => {
    const turn = ++latest;
    const link = await app.shareLink();
    if (turn === latest) $('link-text').value = link;
  };
  const typeName = () => {
    app.design.begin(); // so the whole name is one undo step
    app.design.setName($('name-input').value);
    updateLink();
  };
  $('share-button').addEventListener('click', async () => {
    closeAll();
    say('');
    $('name-input').value = app.design.state.name;
    await updateLink();
    dialog.showModal();
  });
  $('name-input').addEventListener('input', typeName);
  $('name-input').addEventListener('change', () => app.design.commit());
  dialog.addEventListener('close', () => app.design.commit());
  $('copy-link').addEventListener('click', copyLink);
  $('send-link').hidden = !navigator.share;
  $('send-link').addEventListener('click', () => sendLink(app));
  $('save-picture').addEventListener('click', () => savePicture(app));

  return () => {
    const name = app.design.state.name;
    $('home-name').textContent = name || 'Villa';
    document.title = name ? `${name} in 3D` : 'Villa in 3D';
    $('visiting').hidden = !app.sharedName;
    $('visiting-name').textContent = app.sharedName ?? '';
  };
}
