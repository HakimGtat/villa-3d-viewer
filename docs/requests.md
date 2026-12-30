# Requests: how they work and how to open them

People ask for a home of their own on `request.html`. The owner reads the requests on `review.html` and accepts or declines them. Nothing is generated: an accepted request is the starting point for making a model or pictures by hand.

**Right now requests are closed.** `FIREBASE` in `src/requests/config.js` is `null`, so on the public site the links to the form are hidden and the form says that requests aren't open. On localhost both pages work in **practice mode**, with invented people and changes that stay in that browser.

## Try it

Start the villa with `run.bat`, then open http://localhost:8000/request.html and send a request. It appears on http://localhost:8000/review.html. "Start over" there brings the samples back.

## Where requests are stored

A static site can't keep anything, so a service has to. Prices and limits were checked on 30 December 2026.

| Option | Cost for this site | Good | Less good |
| --- | --- | --- | --- |
| **Google Firebase** (chosen) | Free: 20,000 writes and 50,000 reads a day | Has the sign-in and the privacy rules built in. The site stays static. | Sends no email when a request arrives |
| Supabase | Free, or from $25 a month | An ordinary SQL database, also with sign-in and rules | A free project is paused after about a week with little use, and the form would stop working until someone restarts it |
| Cloudflare Workers and D1 | Free: 100,000 rows written a day | The most freedom, such as sending yourself a notification | Needs server code of our own, including the sign-in |
| Form service (Formspree) | Free: 50 requests a month | Quickest, and sends an email for each request | No accept or decline. The free plan only shows the last 30 days |

Firebase was chosen because a site with few requests must not stop working by itself, and because there is no server to look after. Changing later means writing one file with the same calls as `src/requests/firebase.js`.

Sources: [Firebase](https://firebase.google.com/pricing), [Supabase](https://supabase.com/pricing) and [its pausing](https://supabase.com/kb/faqs/platform/free-project-pausing), [Cloudflare D1](https://developers.cloudflare.com/d1/platform/pricing/), [Formspree](https://help.formspree.io/articles/account-management/account-limits).

## Opening requests

This takes about 15 minutes, once. Menu names in Firebase can change a little.

1. **Make a project** at https://console.firebase.google.com. Stay on the free Spark plan, which needs no payment card. Google Analytics is not needed.
2. **Make the database:** Firestore Database > Create database. Keep the name `(default)`, choose a location near you (it can't be changed later), and start in production mode.
3. **Set the rules:** in Firestore Database > Rules, replace everything with the contents of `firebase/firestore.rules` and publish. Without this step the form does not work, or worse, the requests are not private.
4. **Make your account:** in Authentication, turn on Email/Password. Under Users, add yourself with a long password you use nowhere else, then copy the User UID.
5. **Make that account the owner:** in Firestore Database > Data, start a collection called `owners` and add a document whose ID is that User UID. It needs no fields.
6. **Connect the site:** in Project settings, add a web app. Copy only its `projectId` and `apiKey` into `src/requests/config.js`. Both are [meant to be public](https://firebase.google.com/docs/projects/api-keys). Your password and any "service account" key are not: never put those in this repository. GitHub may still warn about the API key.
7. **Check it before you publish:** open the pages on localhost again, where they now use the real store. Send a request with an invented name. Open `review.html` in a private window: it must ask you to sign in. Sign in, find the request, and delete it.
8. **Publish** by merging the change into `main`, and repeat the check on https://3dfloorplans.kimo-g.workers.dev. The pages there are `/request` and `/review`. The review page is not linked anywhere on the public site, so bookmark it.

To close requests again, set `FIREBASE` back to `null` and publish. That only hides the form. To really stop new requests, also change `allow create` to `allow create: if false` in the rules.

## Privacy

- **What is asked:** a name, an email address, and facts about the home. The form asks people to leave out the address, and to keep their floor plan until they are accepted.
- **Who can read it:** only an account listed in `owners`. The rules in Firebase enforce this, not the page. `review.html` itself is public and holds nothing.
- **Signing in** lasts until the tab is closed.
- **Deleting** a request on `review.html` is permanent, and the free plan has no backup. Delete requests you no longer need.
- **Decide before opening:** how long you keep requests, and how someone can ask you to delete theirs. The form gives no contact address yet. If people in the EU or the UK may use it, look up what else a privacy notice needs there.

## Good to know

- Nobody is told anything automatically. New requests appear when you open `review.html`. "Write an email" there opens a ready-made answer in your own mail program, for you to change and send.
- Spam is only partly stopped, by a hidden box that programs fill in and by the limits in the rules. Someone determined could still send many requests or use up the free daily allowance, which would close the form until the next day. If that happens, look at Firebase App Check.
- The limits in `src/requests/fields.js` and `firebase/firestore.rules` must match. Ids of fields and options are stored in requests, so add but never rename them.
- On localhost, `?practice` brings practice mode back after the real store is connected.

## The files

| File | Job |
| --- | --- |
| `request.html`, `src/requests/form.js` | The form |
| `review.html`, `src/requests/review.js` | Reading, accepting, declining, deleting |
| `src/requests/fields.js` | The questions, their checks and their words |
| `src/requests/store.js` | Picks the store, and lists the calls every store has |
| `src/requests/firebase.js`, `src/requests/practice.js` | The two stores |
| `src/requests/config.js` | The switch: which Firebase project, or `null` |
| `src/ui/request-link.js` | Shows the links to the form while requests are open |
| `firebase/firestore.rules` | Who may do what. This is what keeps requests private |
