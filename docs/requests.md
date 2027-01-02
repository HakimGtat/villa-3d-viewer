# Requests: how they work and how to open them

People send their floor plan and answer what a build needs on the front page, `index.html`. The owner reads the requests on `review.html` and approves or declines them. An approval starts nothing by itself: download the plan, press "Copy the brief" and give both to whoever builds the home, as in [new-house.md](new-house.md).

**Requests are open**, stored in the Firebase project `vizualiz3`. `FIREBASE` in `src/requests/config.js` connects it. When that is `null`, the front page shows the examples and says that requests open soon.

On localhost the pages use the real store too. Add `?practice` for **practice mode**, with invented people and changes that stay in that browser.

## Try it

Start the villa with `run.bat`, then open http://localhost:8000/?practice and send a request. It appears on http://localhost:8000/review.html?practice. "Start over" there brings the samples back.

## Where the floor plans go

Plans are stored in the same free database as the answers. Firebase's own place for files, Cloud Storage, now [needs a billing account](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024), so it isn't used. The database keeps at most 1 MiB in one place, so `src/requests/firebase.js` cuts each file into pieces of 0.9 MB and stores them in the same step as the request: either all of it arrives or nothing does.

- A request can have 3 files, 9 MB together. Photos are redrawn in the browser at up to 4,000 pixels, which also drops hidden details such as where they were taken.
- The free plan stores 1 GB, which is about 100 requests of the largest size. Delete a request once its home is built; that deletes its plan too.
- Sending a plan uses at most about 15 of the 20,000 free writes a day. When a limit is reached, the form stops for the day and nothing is charged.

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

This was done for `vizualiz3` in January 2027. To set up another project, it takes about 15 minutes, once. Menu names in Firebase can change a little.

1. **Make a project** at https://console.firebase.google.com. Stay on the free Spark plan, which needs no payment card. Google Analytics is not needed.
2. **Make the database:** Firestore Database > Create database. Keep the name `(default)`, choose a location near you (it can't be changed later), and start in production mode.
3. **Set the rules:** in Firestore Database > Rules, replace everything with the contents of `firebase/firestore.rules` and publish. Without this step the form does not work, or worse, the requests are not private.
4. **Make your account:** in Authentication, turn on Email/Password. Under Users, add yourself with a long password you use nowhere else, then copy the User UID.
5. **Make that account the owner:** in Firestore Database > Data, start a collection called `owners` and add a document whose ID is that User UID. It needs no fields.
6. **Connect the site:** in Project settings, add a web app. Copy only its `projectId` and `apiKey` into `src/requests/config.js`. Both are [meant to be public](https://firebase.google.com/docs/projects/api-keys). Your password and any "service account" key are not: never put those in this repository. GitHub may still warn about the API key.
7. **Check it before you publish:** open the pages on localhost again, where they now use the real store. Send a request with an invented name and a large PDF, close to 9 MB. The test database on a computer takes only about 4 MB at once, so large plans can only be tried on the real one. A PDF of 8.8 MB arrived in 8 seconds on 2 January 2027. Open `review.html` in a private window: it must ask you to sign in. Sign in, find the request, open its plan, and delete it.
8. **Publish** by merging the change into `main`, and repeat the check on https://3dfloorplans.kimo-g.workers.dev. The review page there is `/review`. It is not linked anywhere on the public site, so bookmark it.

To close requests again, set `FIREBASE` back to `null` and publish. That only hides the form. To really stop new requests, also change `allow create` to `allow create: if false` in the rules.

## Privacy

- **What is asked:** a name, an email address, a floor plan and facts about the home. The form asks people to cover names, phone numbers and addresses on the drawing, and whether the finished home may be shown as an example. Some will forget to cover them, so never publish a plan as it arrived.
- **Who can read it:** only an account listed in `owners`. The rules in Firebase enforce this, not the page. `review.html` itself is public and holds nothing.
- **Signing in** lasts until the tab is closed.
- **Opening a plan:** pictures are shown on the review page and PDFs are only downloaded. Strangers made them, so open them in an up-to-date program.
- **Deleting** a request on `review.html` is permanent, and the free plan has no backup. Delete requests you no longer need.
- **How long requests are kept:** until the home is built, or 6 months after a decline. The form promises this, and nothing is deleted by itself: delete a request when its home is done, and delete declined ones when `review.html` says they are due. The time is `KEEP_DECLINED` in `src/requests/review.js`; change the words in `index.html` with it.
- **If people in the EU or the UK may use the form,** look up what else a privacy notice needs there.

## Good to know

- Nobody is told anything automatically. New requests appear when you open `review.html`. "Write an email" there opens a ready-made answer in your own mail program, for you to change and send.
- Spam is only partly stopped, by a hidden box that programs fill in and by the limits in the rules. Someone determined could still send many requests or use up the free daily allowance, which would close the form until the next day. If that happens, look at Firebase App Check.
- The limits in `src/requests/fields.js`, `src/requests/files.js` and `firebase/firestore.rules` must match. Ids of fields and options are stored in requests, so add but never rename them.
- On localhost, `?practice` brings practice mode back after the real store is connected.

## The files

| File | Job |
| --- | --- |
| `index.html`, `src/requests/form.js` | The form |
| `review.html`, `src/requests/review.js` | Reading, approving, declining, deleting |
| `src/requests/fields.js` | The questions, their checks and their words |
| `src/requests/files.js` | Checks the plan's files and makes photos small enough |
| `src/requests/store.js` | Picks the store, and lists the calls every store has |
| `src/requests/firebase.js`, `src/requests/practice.js` | The two stores |
| `src/requests/config.js` | The switch: which Firebase project, or `null` |
| `firebase/firestore.rules` | Who may do what. This is what keeps requests private |
