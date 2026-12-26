// A friendly full-screen message for when the 3D view cannot start.
// It stands alone on purpose, so it works even if nothing else loaded.

const DEFAULT = 'The 3D view could not start. Check your connection and try again. If it still fails, open this page in an up-to-date Chrome, Edge, Firefox or Safari.';

export function showError(message = DEFAULT) {
  document.getElementById('error')?.remove();
  const title = document.createElement('h1');
  title.textContent = 'The villa did not open';
  const text = document.createElement('p');
  text.textContent = message;
  const retry = document.createElement('button');
  retry.className = 'button main';
  retry.textContent = 'Try again';
  retry.addEventListener('click', () => location.reload());

  const box = document.createElement('div');
  box.id = 'error';
  box.setAttribute('role', 'alert');
  box.append(title, text, retry);
  document.body.append(box);
  document.getElementById('ui').hidden = true;
  retry.focus();
}
