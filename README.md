# Techfest Hospitality Portal

A web app for the hospitality team of a college tech fest that runs zonal rounds in several cities. Participants
pick their zonal city, pay with the zonal's UPI QR code and register for accommodation with their payment
screenshot and UPI transaction ID. Organisers manage the zonals (add, edit and delete them) and check the
registrations from an organiser panel; the form's city list is those zonals, and a zonal without a payment QR code
cannot be registered for until one is added.

Built with React 19, Vite, Tailwind CSS and Firebase. It runs on Firebase's free Spark plan: everything,
including payment screenshots and QR codes, is stored in Firestore, so the project needs no billing account
and Cloud Storage is not used.

## Run it locally

1. Create a Firebase project (the free Spark plan is enough), add a Firestore database and a web app, and turn
   on two sign-in methods: Anonymous (for visitors) and Email/Password (for organisers).
2. Copy `.env.example` to `.env.local` and fill in your project's web-app settings.
3. Install and start:

```
npm install
npm run dev
```

The form works only after you have deployed the rules and added an organiser (both under Security below), and that
organiser has added a zonal with a payment QR code.

`npm run build` writes a production build to `dist/`.

To try everything without a Firebase project or real data, use the emulators (needs Java), each in its own terminal:

```
npm run emulators
npm run seed:emulators
npm run dev:local
```

The seed script adds two zonals and a local organiser, and prints that organiser's sign-in.

## How payments are checked

The portal does not take payments itself; participants pay the zonal's UPI QR code in their own payment app.
To register they then give:

- a screenshot of the payment, which the browser shrinks to a small JPEG before saving it;
- the 12-digit UPI transaction ID (UTR) from their payment app. Each UTR can be used for one registration only,
  so the same payment cannot be submitted twice.

Every registration starts as "pending". Organisers open it in the organiser panel's Registrations tab, look at
the screenshot, find the UTR in the bank account's statement and mark the registration verified or rejected. A
screenshot alone is easy to fake; the UTR on the statement is the real check. The tab can search by name, phone,
email or UTR, filter by status and zonal, and download the registrations it shows as a CSV file for a
spreadsheet (format the UTR column as a number to see all 12 digits in Excel).

Once a registration is verified or rejected, "Email participant" opens the organiser's own email app with a
ready-written message; the organiser checks it and presses Send. The portal sends no email itself. The button is
not shown when the stored email is not a single plain address, as with some registrations saved before the form
checked addresses more strictly; reach those participants another way.

If a participant's UTR is refused although it is theirs, someone else entered it first, perhaps by mistake. Find that
registration by its UTR and check it; deleting it from the panel frees the UTR. The same tab closes and reopens
registration.

## Security

Visitors get an anonymous account when they submit the form, and each account can register once. Organisers sign in with email and password
through the "Organiser Panel" button, and only organisers can change zonals or see registrations, screenshots and
UTRs (a visitor's account can read only the UTR claim it made, which holds no personal details, so the form can
tell whether a submission was saved before a lost connection); they can change a registration's status but nothing else in it, or delete it. The rules check each registration's
fields, but not that its zonal exists or has a payment QR code; only the form checks that. The rules that
enforce all this are in `firestore.rules`, and `tests/rules.test.js` checks them on the Firebase emulator
(`npm run test:rules`, needs Java; CI runs it on every push).

To make someone an organiser:

1. Firebase console, Authentication: add a user with their email and a password. If the console says the email
   already exists, delete that user and add it again: anyone can create an account with someone else's address, and
   the old password would keep working.
2. Firestore: create a document `admins/<that user's UID>` (any content, for example `{ "name": "..." }`).

An organiser who forgets the password can choose "Forgot password?" in the sign-in window; Firebase emails a reset
link.

Deploy the rules (the console's own default rules are replaced):

```
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules --project <your-project-id>
```

A project whose rules were deployed before visitors could read their own UTR claim must run the deploy command above
again, because the form now relies on that rule.

## Publish the site (free)

The site is served by Firebase Hosting, which is included in the free Spark plan. `firebase.json` holds the
Hosting settings (the `dist/` folder, a rewrite so every path opens the app, caching and security headers) and
`.firebaserc` names the project. Build and deploy:

```
npm run build
npx firebase-tools login
npx firebase-tools deploy --only hosting --project techfest-portal
```

The site is then live at https://techfest-portal.web.app and https://techfest-portal.firebaseapp.com. Run the
same commands again to publish a new version.

To try the built site locally first (no login needed), build it, start the Hosting emulator and open
http://127.0.0.1:5000. This still uses the real Firebase project from `.env.local`, so anything you submit is
saved there; use `npm run dev:local` for test data.

```
npm run build
npx --yes firebase-tools@16.0.1 emulators:start --only hosting --project demo-techfest
```

## Free plan limits

The Spark plan cannot be charged. If a daily limit is reached, the app stops working until the next day; if a
monthly limit is reached, until the next month. The limits that matter here are:

- 1 GiB of stored data. A screenshot takes at most about 200 KB, so roughly 5,000 registrations fit. Full storage does
  not reset the next day; delete old registrations in the organiser panel.
- 20,000 writes a day; a registration uses 3.
- 50,000 reads a day. Each page visit reads every zonal once, and opening the Registrations tab reads every
  registration once until the page is reloaded.
- 10 GiB a month of data sent out of Firestore. Every visit to the form downloads all the zonals with their QR codes
  (up to about 100 KB each), so with ten zonals roughly 10,000 visits a month use all of it.
- About 100 new anonymous accounts an hour from one network, so on a busy campus Wi-Fi some participants may be asked
  to switch to mobile data.

One account can register once and screenshots are small, which makes flooding the form slow, but no free setting stops
a determined attacker on many networks. If it happens, close registration in the organiser panel.

Hosting on the Spark plan includes 10 GB of storage for the site's files and 360 MB of data transfer a day (the
Hosting documentation gives the transfer limit as 10 GB a month). A first visit downloads about 250 KB from
Hosting (compressed) and later visits use the browser's cache, so this covers well over a thousand new visitors a
day; payment screenshots and QR codes come from Firestore, not from Hosting.

## Files

```
src/App.jsx           the registration form
src/Confirmation.jsx  shown after a registration has been saved
src/OrganiserPanel.jsx  sign-in, zonals and registrations for organisers; loaded when it is opened
src/firebase.js       Firebase setup, live data and saving a registration
src/InputField.jsx, src/Modal.jsx  shared form field and dialog
src/email.js          the ready-written email to a participant
src/fields.js         cleans up and checks what is typed into the form
src/registrations.js  checks that a UTR belongs to a registration before deleting it too
src/csv.js            the registrations CSV export
src/image.js          shrinks a screenshot or QR image to a small JPEG before it is saved
src/main.jsx          entry point
firestore.rules       who may read and write what
firebase.json         Firestore rules, Hosting and emulator settings
.firebaserc           the Firebase project that deploy uses
tests/                tests for the rules (Firebase emulator) and unit tests
scripts/seed-emulator.js  data for trying the app on the emulators
index.html            page shell
```
