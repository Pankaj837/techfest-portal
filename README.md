# Techfest Hospitality Portal

A web app for the hospitality team of a college tech fest that runs zonal rounds in several cities. Participants
pick their zonal city and register for accommodation. Organisers manage the zonals (add, edit and delete them)
from an admin panel. Data lives in Firebase Firestore, and visitors are signed in anonymously with Firebase Auth.

Built with React 19, Vite and Firebase.

## Run it locally

1. Create a Firebase project with Firestore and anonymous sign-in turned on.
2. Copy `.env.example` to `.env.local` and fill in your project's web-app settings.
3. Install and start:

```
npm install
npm run dev
```

`npm run build` writes a production build to `dist/`.

## Files

```
src/App.jsx    the whole app: registration form, zonal list, admin panel, modals and toasts
src/main.jsx   entry point
index.html     page shell
```
