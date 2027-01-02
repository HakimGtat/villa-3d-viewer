// Practice mode: invented requests in this browser's own storage, on localhost only.
import { SAMPLE_PLAN, SAMPLES } from './samples.js';
import { StoreError } from './store.js';

const KEY = 'villa.requests.practice';
const PLANS = 'villa.requests.practice'; // files are too big for localStorage, so they go in the browser's cache
const addressOfFile = (id, n) => `/practice/${id}/${n}`;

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
    async send(request, files) {
      const id = crypto.randomUUID();
      const plans = await caches.open(PLANS);
      await Promise.all(files.map(({ name, blob }, n) => plans.put(addressOfFile(id, n), new Response(blob, { headers: { 'X-Name': encodeURIComponent(name) } }))));
      write([{ ...request, id, status: 'new', createdAt: new Date().toISOString() }, ...read()]);
    },
    async list() {
      return read().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async decide(id, status) {
      write(read().map(r => (r.id === id ? { ...r, status, decidedAt: new Date().toISOString() } : r)));
    },
    async files(id) {
      const sample = SAMPLES.find(r => r.id === id);
      if (sample) return [{ name: 'sample-plan.png', blob: await (await fetch(SAMPLE_PLAN)).blob() }];
      const plans = await caches.open(PLANS);
      const files = [];
      for (let n = 0, found; (found = await plans.match(addressOfFile(id, n))); n++) files.push({ name: decodeURIComponent(found.headers.get('X-Name')), blob: await found.blob() });
      return files;
    },
    async remove(id) {
      write(read().filter(r => r.id !== id));
    },
    // Only in practice mode.
    async restart() {
      await caches.delete(PLANS);
      write(structuredClone(SAMPLES));
    },
  };
}
