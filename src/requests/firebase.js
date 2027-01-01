// Keeps requests in Google Firebase, over its plain web addresses, so there is no library to
// load. firebase/firestore.rules decides who may do what; this file only asks.
import { StoreError } from './store.js';
import { TYPES } from './files.js';

const DATABASE = 'https://firestore.googleapis.com/v1';
const SIGN_IN = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword';
const REFRESH = 'https://securetoken.googleapis.com/v1/token';
const KEY = 'villa.requests.session'; // in sessionStorage, so closing the tab signs out
const WAIT = 15_000;
const WAIT_FILES = 180_000; // a slow phone needs time to send or open a plan
const PIECE = 900_000;      // bytes. Firestore keeps at most 1 MiB in one place, so files are cut up

// Firestore labels every value with its type.
const pack = v => {
  return typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v };
};
const unpack = v => {
  if ('integerValue' in v) return Number(v.integerValue);
  return v.timestampValue ?? v.stringValue ?? null;
};
const packAll = values => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, pack(v)]));

const base64 = blob => new Promise((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(reader.result.slice(reader.result.indexOf(',') + 1));
  reader.onerror = () => fail(new StoreError('A file could not be read. Add it again.'));
  reader.readAsDataURL(blob);
});
const fromBase64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

function toRequest(doc) {
  const answers = Object.fromEntries(Object.entries(doc.fields ?? {}).map(([k, v]) => [k, unpack(v)]));
  return { ...answers, id: doc.name.split('/').pop() };
}

async function ask(url, options = {}, wait = WAIT) {
  let reply;
  try {
    reply = await fetch(url, { ...options, signal: AbortSignal.timeout(wait) });
  } catch {
    throw new StoreError('No connection. Check your internet and try again.');
  }
  const body = await reply.json().catch(() => ({}));
  return { ok: reply.ok, code: reply.status, body, reason: body.error?.message ?? '' };
}
const postJson = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export function firebaseStore({ projectId, apiKey }) {
  const root = `projects/${projectId}/databases/(default)/documents`;
  const address = path => new URL(`${DATABASE}/${root}${path}`);
  let session = null; // { token, refresh, until }
  let unsent = null;  // the id of a request that may or may not have arrived
  try { session = JSON.parse(sessionStorage.getItem(KEY)); } catch { /* Sign in again. */ }

  function keep(next) {
    session = next;
    try {
      if (next) sessionStorage.setItem(KEY, JSON.stringify(next));
      else sessionStorage.removeItem(KEY);
    } catch { /* Storage is blocked: signed in until the page is left. */ }
  }
  const lasting = seconds => Date.now() + (Number(seconds) - 60) * 1000;

  function askToSignIn() {
    keep(null);
    return new StoreError('Please sign in again.', { needsSignIn: true });
  }

  async function token() {
    if (!session) throw askToSignIn();
    if (Date.now() < session.until) return session.token;
    const { ok, code, body } = await ask(`${REFRESH}?key=${apiKey}`, {
      method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: session.refresh }),
    });
    if (!ok && code < 500) throw askToSignIn();
    if (!ok) throw new StoreError('Firebase is not answering. Try again in a moment.');
    keep({ token: body.id_token, refresh: body.refresh_token, until: lasting(body.expires_in) });
    return session.token;
  }

  async function asOwner(url, options = {}, wait = WAIT) {
    const headers = { ...options.headers, Authorization: `Bearer ${await token()}` };
    const { ok, code, body } = await ask(url, { ...options, headers }, wait);
    if (ok) return body;
    if (code === 401) throw askToSignIn();
    if (code === 403) {
      keep(null);
      throw new StoreError('This account may not see the requests. Sign in as the owner.', { needsSignIn: true });
    }
    if (code === 404) throw new StoreError('That request is no longer there. Refresh the list.');
    if (code === 429) throw new StoreError('Today’s free Firebase allowance is used up. It starts again tomorrow.');
    throw new StoreError('Firebase could not do that. Try again in a moment.');
  }

  const nameOf = (id, piece) => `${root}/requests/${id}${piece ? `/plan/${piece}` : ''}`;

  // Each file as pieces called <file>-<piece>, stored under the request.
  async function piecesOf(id, files) {
    const writes = [];
    for (const [f, { name, type, blob }] of files.entries()) {
      for (let p = 0; p * PIECE < blob.size; p++) {
        const fields = { ...packAll({ name, type }), bytes: { bytesValue: await base64(blob.slice(p * PIECE, (p + 1) * PIECE)) } };
        writes.push({ update: { name: nameOf(id, `${f}-${p}`), fields }, currentDocument: { exists: false } });
      }
    }
    return writes;
  }

  // Every document under a request's plan. `only` leaves out the other fields.
  async function planOf(id, only) {
    const documents = [];
    let page = '';
    do {
      const url = address(`/requests/${id}/plan?pageSize=${only ? 100 : 4}${only ? `&mask.fieldPaths=${only}` : ''}${page}`);
      const body = await asOwner(url, {}, WAIT_FILES);
      documents.push(...body.documents ?? []);
      page = body.nextPageToken && `&pageToken=${encodeURIComponent(body.nextPageToken)}`;
    } while (page);
    return documents;
  }

  return {
    async send(request, files) {
      // The same id is used when someone presses Send again, so one request is never stored twice.
      const again = unsent !== null;
      unsent ??= crypto.randomUUID();
      const write = {
        update: { name: nameOf(unsent), fields: packAll({ ...request, status: 'new' }) },
        updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        currentDocument: { exists: false },
      };
      const url = address(':commit');
      url.searchParams.set('key', apiKey);
      const { ok, code } = await ask(url, postJson({ writes: [write, ...await piecesOf(unsent, files)] }), WAIT_FILES);
      // "Already exists" on a second try means that the first one did arrive.
      if (!ok && !(again && code === 409)) throw new StoreError('Your request could not be sent. Please try again later.');
      unsent = null;
    },

    signedIn: () => !!session,
    async signIn(email, password) {
      const { ok, code, body, reason } = await ask(`${SIGN_IN}?key=${apiKey}`, postJson({ email, password, returnSecureToken: true }));
      if (reason.startsWith('TOO_MANY_ATTEMPTS')) throw new StoreError('Too many tries. Wait a few minutes.');
      if (!ok && code === 400) throw new StoreError('The email address or password is not right.');
      if (!ok) throw new StoreError('Firebase could not sign you in. Check the values in src/requests/config.js.');
      keep({ token: body.idToken, refresh: body.refreshToken, until: lasting(body.expiresIn) });
    },
    signOut() { keep(null); },

    async list() {
      const requests = [];
      let page = '';
      do {
        // Written out, because searchParams would turn the space into a +, which Firestore refuses.
        const url = address('/requests?pageSize=300&orderBy=createdAt%20desc');
        if (page) url.search += `&pageToken=${encodeURIComponent(page)}`;
        const body = await asOwner(url);
        requests.push(...(body.documents ?? []).map(toRequest));
        page = body.nextPageToken;
      } while (page);
      return requests;
    },

    async decide(id, status) {
      const url = address(`/requests/${id}`);
      for (const field of ['status', 'decidedAt']) url.searchParams.append('updateMask.fieldPaths', field);
      url.searchParams.set('currentDocument.exists', 'true');
      const fields = { status: pack(status), decidedAt: { timestampValue: new Date().toISOString() } };
      await asOwner(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
    },

    async files(id) {
      const files = [];
      for (const doc of await planOf(id)) {
        const [f, p] = doc.name.split('/').pop().split('-').map(Number);
        const { name, type } = toRequest(doc);
        files[f] ??= { name, type, pieces: [] };
        files[f].pieces[p] = fromBase64(doc.fields.bytes.bytesValue);
      }
      // A stranger chose the type, so anything unexpected is a file to download, never a page to open.
      return files.map(({ name, type, pieces }) => ({ name, blob: new Blob(pieces, { type: Object.hasOwn(TYPES, type) ? type : 'application/octet-stream' }) }));
    },

    // Deleting a request alone would leave its plan behind.
    async remove(id) {
      const names = [...(await planOf(id, 'type')).map(doc => doc.name), nameOf(id)];
      await asOwner(address(':commit'), postJson({ writes: names.map(name => ({ delete: name })) }));
    },
  };
}
