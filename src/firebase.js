// Everything the registration form needs from Firebase. App.jsx imports this file on demand, so the form can be
// drawn before the Firebase SDK (most of the app's JavaScript) has downloaded.

import { initializeApp } from "firebase/app";
import { browserLocalPersistence, browserSessionPersistence, connectAuthEmulator, indexedDBLocalPersistence,
    initializeAuth, onAuthStateChanged, signInAnonymously, signOut } from "firebase/auth";
import { collection, connectFirestoreEmulator, doc, getDoc, getFirestore, onSnapshot, serverTimestamp,
    writeBatch } from "firebase/firestore";

const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

if (!firebaseConfig.apiKey || firebaseConfig.apiKey === "YOUR_API_KEY") {
    alert("CRITICAL ERROR: Firebase is not configured.");
    throw new Error("Firebase is not configured.");
}

const app = initializeApp(firebaseConfig);

// getAuth() would also set up pop-up sign-in, which this app does not use; on phones that downloads extra Google
// scripts on every visit. The persistence list is the one getAuth() uses, so existing sign-ins are kept.
export const auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
});

export const db = getFirestore(app);

// npm run dev:local uses the Firebase emulators, so the whole app can be tried without touching real data.
if (import.meta.env.DEV && import.meta.env.MODE === "emulator") {
    connectAuthEmulator(auth, "http://127.0.0.1:9099");
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
}

/** The document whose existence closes registration (see firestore.rules). */
export const registrationClosedRef = doc(db, "settings", "registrationClosed");

/** Reports whether this user is an organiser: "checking", then "yes", "no" or, without an answer, "error". */
export async function checkOrganiser(user, onOrganiser) {
    onOrganiser("checking");
    let answer;
    try {
        answer = (await getDoc(doc(db, "admins", user.uid))).exists() ? "yes" : "no";
    } catch (error) {
        console.error("Error checking for an organiser account:", error);
        answer = "error";
    }
    if (auth.currentUser?.uid === user.uid) onOrganiser(answer); // not if the user signed out meanwhile
}

/**
 * Reports every change of user. Organisers are the users listed in /admins (see firestore.rules). Visitors have no
 * account until they submit (see submitRegistration). Returns a function that stops watching.
 */
export function watchSession(onUser, onOrganiser) {
    return onAuthStateChanged(auth, (user) => {
        onUser(user);
        if (!user || user.isAnonymous) onOrganiser("no");
        else checkOrganiser(user, onOrganiser);
    });
}

/** Live list of all zonals. Returns a function that stops watching. */
export function watchZonals(onZonals, onError) {
    return onSnapshot(collection(db, "zonals"), (snapshot) => {
        // Without a connection Firestore answers with an empty list; that must not be shown as "no zones".
        if (snapshot.empty && snapshot.metadata.fromCache) onError(new Error("No connection to Firestore."));
        else onZonals(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    }, onError);
}

/** Live answer to "is registration closed?". Returns a function that stops watching. */
export function watchRegistrationClosed(onClosed) {
    return onSnapshot(registrationClosedRef, (snapshot) => onClosed(snapshot.exists()),
        (error) => console.error("Error checking whether registration is open:", error));
}

/**
 * Saves a registration in one batch, so firestore.rules can check all three documents together: the UTR doc makes
 * each UPI transaction usable once, and the screenshot is kept apart from the registration (only organisers can read
 * the screenshot).
 *
 * The visitor gets an anonymous account here and not on page load, because Firebase allows only about 100 new accounts
 * an hour from one network, and a campus shares one. Each account can register once, so it is signed out afterwards:
 * the next person on this device, or a corrected second try, then gets a new one.
 */
export async function submitRegistration(registration, paymentProof) {
    await auth.authStateReady();
    // An account still signed in from an earlier try may already have registered, perhaps someone else on this device.
    const leftOver = auth.currentUser;
    const { uid } = leftOver ?? (await signInAnonymously(auth)).user;
    const batch = writeBatch(db);
    batch.set(doc(db, "utrs", registration.utr), { registrationId: uid, uid, createdAt: serverTimestamp() });
    batch.set(doc(db, "payment_proofs", uid), { image: paymentProof, uid, createdAt: serverTimestamp() });
    batch.set(doc(db, "registrations", uid), { ...registration, uid, createdAt: serverTimestamp(), status: "pending" });
    try {
        await batch.commit();
    } catch (error) {
        if (error?.code !== "permission-denied") throw error;
        // If the connection dropped after an earlier try was saved, this account already holds this UTR's claim. A
        // visitor can read only their own claim, which has no personal data, and never a registration.
        const claim = await getDoc(doc(db, "utrs", registration.utr)).catch(() => null);
        await signOutQuietly();
        if (claim?.exists() && claim.data().uid === uid) return;
        if (await isRegistrationClosed()) throw new RegistrationClosedError();
        // A left-over account may have registered someone else earlier: try once more with a new account.
        if (!leftOver || auth.currentUser) throw error;
        return submitRegistration(registration, paymentProof);
    }
    await signOutQuietly();
}

export class RegistrationClosedError extends Error {}

const isRegistrationClosed = () => getDoc(registrationClosedRef).then((snapshot) => snapshot.exists(), () => false);

/** The registration is saved by now (or refused), so a failed sign-out must not be reported as a failed submission. */
const signOutQuietly = () => signOut(auth).catch((error) => console.error("Error signing out:", error));
