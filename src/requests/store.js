// Picks where requests are kept. Both stores have the same calls:
//
//   send(request, files)  save a new request with its plan, as [{ name, type, blob }]
//   signedIn()          may this browser read requests?
//   signIn(email, password), signOut()
//   list()              every request, newest first, as { id, status, createdAt, ...answers }
//   decide(id, status)  'new', 'accepted' or 'declined'
//   files(id)           its plan, as [{ name, blob }]
//   remove(id)          delete it and its plan for good
//
// They throw a StoreError, whose message can be shown to the person.
import { FIREBASE } from './config.js';

const ON_OWNERS_COMPUTER = ['localhost', '127.0.0.1'].includes(location.hostname);
// ?practice tries things out on localhost after the real store is connected.
const PRACTICE = ON_OWNERS_COMPUTER && (!FIREBASE || new URLSearchParams(location.search).has('practice'));

export const isPractice = PRACTICE;
export const requestsOpen = PRACTICE || !!FIREBASE;

export class StoreError extends Error {
  // `needsSignIn` is set when signing in again would help.
  constructor(message, { needsSignIn = false } = {}) {
    super(message);
    this.needsSignIn = needsSignIn;
  }
}

export async function openStore() {
  if (PRACTICE) return (await import('./practice.js')).practiceStore();
  if (FIREBASE) return (await import('./firebase.js')).firebaseStore(FIREBASE);
  return null;
}
