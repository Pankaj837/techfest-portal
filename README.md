# Techfest Hospitality Portal

A web app for the hospitality team of a college tech fest that runs zonal rounds in several cities. Participants
pick their zonal city and register for accommodation. Organisers manage the zonals (add, edit and delete them)
from an admin panel; the form's city list is those zonals, and a zonal without a payment QR code cannot be
registered for until one is added. Data lives in Firebase Firestore, and visitors are signed in anonymously
with Firebase Auth.

Built with React 19, Vite, Tailwind CSS and Firebase.

## Run it locally

1. Create a Firebase project with Firestore and Storage, and turn on two sign-in methods: Anonymous (for
   visitors) and Email/Password (for organisers).
2. Copy `.env.example` to `.env.local` and fill in your project's web-app settings.
3. Install and start:

```
npm install
npm run dev
```

`npm run build` writes a production build to `dist/`.

## Security

Visitors are signed in anonymously and can only submit registrations. Organisers sign in with email and password
through the "Manage Zonals" button, and only organisers can change zonals or see registrations and payment proofs.
The rules that enforce this are in `firestore.rules` and `storage.rules`, and `tests/rules.test.js` checks them on
the Firebase emulators (`npm run test:rules`, needs Java; CI runs it on every push).

To make someone an organiser:

1. Firebase console, Authentication: add a user with their email and a password.
2. Firestore: create a document `admins/<that user's UID>` (any content, for example `{ "name": "..." }`).

Deploy the rules (the console's own default rules are replaced; the first Storage deploy asks to let Storage read
Firestore, which the organiser check needs):

```
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules,storage --project <your-project-id>
```

Registrations store the path of the payment proof (`payment_proofs/<uid>/...`), not a public link; organisers open
it from the Storage page of the console.

## Files

```
src/App.jsx    the whole app: registration form, zonal list, admin panel, modals and toasts
src/main.jsx   entry point
firestore.rules, storage.rules   who may read and write what
tests/rules.test.js              tests for the rules (Firebase emulators)
index.html     page shell
```
