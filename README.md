# Techfest Hospitality Portal

A web app for the hospitality team of a college tech fest that runs zonal rounds in several cities. Participants
pick their zonal city, pay with the zonal's UPI QR code and register for accommodation with their payment
screenshot and UPI transaction ID. Organisers manage the zonals (add, edit and delete them) and check the
registrations from an admin panel; the form's city list is those zonals, and a zonal without a payment QR code
cannot be registered for until one is added. Visitors are signed in anonymously with Firebase Auth.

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

`npm run build` writes a production build to `dist/`.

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

## Security

Visitors are signed in anonymously and can only submit registrations. Organisers sign in with email and password
through the "Manage Zonals" button, and only organisers can change zonals or see registrations, screenshots and
UTRs; they can change a registration's status but nothing else in it. The rules check each registration's
fields, but not that its zonal exists or has a payment QR code; only the form checks that. The rules that
enforce all this are in
`firestore.rules`, and `tests/rules.test.js` checks them on the Firebase emulator (`npm run test:rules`, needs
Java; CI runs it on every push).

To make someone an organiser:

1. Firebase console, Authentication: add a user with their email and a password.
2. Firestore: create a document `admins/<that user's UID>` (any content, for example `{ "name": "..." }`).

Deploy the rules (the console's own default rules are replaced):

```
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules --project <your-project-id>
```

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
http://127.0.0.1:5000:

```
npm run build
npx --yes firebase-tools@16.0.1 emulators:start --only hosting --project demo-techfest
```

## Free plan limits

The Spark plan cannot be charged; if a daily limit is reached, the app stops working until the next day. The
limits that matter here are 1 GiB of stored data, 20,000 writes and 50,000 reads a day, and 10 GiB a month of
data sent out of Firestore. A screenshot is stored as up to about 600 KB of text (most are much smaller), so at
least about 1,700 registrations fit, and several thousand with typical screenshots. Every visit to the form
downloads all the zonals with their QR codes (up to about 250 KB each), so with ten zonals at about 100 KB each,
roughly 10,000 visits a month use the whole 10 GiB. The rules do not limit how many registrations one visitor
makes, so a script could fill the stored-data limit in about a day.

Hosting on the Spark plan includes 10 GB of storage for the site's files and 360 MB of data transfer a day (the
Hosting documentation gives the transfer limit as 10 GB a month). A first visit downloads about 250 KB from
Hosting (compressed) and later visits use the browser's cache, so this covers well over a thousand new visitors a
day; payment screenshots and QR codes come from Firestore, not from Hosting.

## Files

```
src/App.jsx           the app: registration form, zonal list, organiser panel, modals and toasts
src/image.js          shrinks a screenshot or QR image to a small JPEG before it is saved
src/main.jsx          entry point
firestore.rules       who may read and write what
firebase.json         Firestore rules, Hosting and emulator settings
.firebaserc           the Firebase project that deploy uses
tests/rules.test.js   tests for the rules (Firebase emulator)
index.html            page shell
```
