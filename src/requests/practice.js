// Practice mode: invented requests in this browser's own storage, on localhost only.
import { SAMPLES } from './samples.js';
import { StoreError } from './store.js';

const KEY = 'villa.requests.practice';

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved)) return saved;
  } catch { /* Blocked or damaged: start from the samples. */ }
  return structuredClone(SAMPLES);
}
function write(requests) {
  try {
    localStorage.setItem(KEY, JSON.stringify(requests));
  } catch {
    throw new StoreError('This browser does not allow the page to save anything.');
  }
}

export function practiceStore() {
  return {
    signedIn: () => true,
    async signIn() {},
    signOut() {},
    async send(request) {
      write([{ ...request, id: crypto.randomUUID(), status: 'new', createdAt: new Date().toISOString() }, ...read()]);
    },
    async list() {
      return read().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async decide(id, status) {
      write(read().map(r => (r.id === id ? { ...r, status, decidedAt: new Date().toISOString() } : r)));
    },
    async remove(id) {
      write(read().filter(r => r.id !== id));
    },
    // Only in practice mode.
    restart() { write(structuredClone(SAMPLES)); },
  };
}
