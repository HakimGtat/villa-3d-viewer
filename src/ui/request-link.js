// Links to the request form. They only show when requests can be stored: see src/requests/config.js.
import { requestsOpen } from '../requests/store.js';

export function initRequestLinks() {
  for (const link of document.querySelectorAll('[data-request-link]')) link.hidden = !requestsOpen;
}
