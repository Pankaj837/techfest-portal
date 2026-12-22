// Security-rule tests. They run against the Firebase emulators:
//   npm run test:rules
// (needs Java; firebase-tools downloads the emulators on first use).
import { after, before, beforeEach, describe, test } from "node:test";
import { readFileSync } from "node:fs";
import {
    assertFails,
    assertSucceeds,
    initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
    addDoc,
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    serverTimestamp,
    setDoc,
    updateDoc,
} from "firebase/firestore";
import { getBytes, ref, uploadBytes } from "firebase/storage";

let env;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const visitor = () => env.authenticatedContext("visitor1");
const otherVisitor = () => env.authenticatedContext("visitor2");
const admin = () => env.authenticatedContext("organiser1");
const nobody = () => env.unauthenticatedContext();

function registration(uid = "visitor1", extra = {}) {
    return {
        firstName: "Asha", middleName: "", lastName: "Rao",
        phone: "9876543210", gender: "Female", email: "asha@example.com",
        address: "12 MG Road", zonalAddress: "Mumbai",
        paymentProofPath: `payment_proofs/${uid}/1700000000000-proof.png`,
        uid, createdAt: serverTimestamp(),
        ...extra,
    };
}

before(async () => {
    env = await initializeTestEnvironment({
        projectId: "demo-techfest",
        firestore: { rules: readFileSync("firestore.rules", "utf8") },
        storage: { rules: readFileSync("storage.rules", "utf8") },
    });
});

after(async () => {
    await env?.cleanup();
});

beforeEach(async () => {
    await env.clearFirestore();
    await env.clearStorage();
    await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, "admins/organiser1"), { note: "added by hand in the console" });
        await setDoc(doc(db, "zonals/z1"), { name: "Mumbai", qr: null });
        await setDoc(doc(db, "registrations/r1"), { firstName: "Existing" });
        await uploadBytes(ref(ctx.storage(), "payment_proofs/visitor1/old.png"), PNG, { contentType: "image/png" });
        await uploadBytes(ref(ctx.storage(), "qrcodes/mumbai.png"), PNG, { contentType: "image/png" });
    });
});

describe("zonals", () => {
    test("anyone can read them", async () => {
        await assertSucceeds(getDocs(collection(nobody().firestore(), "zonals")));
        await assertSucceeds(getDoc(doc(visitor().firestore(), "zonals/z1")));
    });

    test("visitors cannot add, change or delete them", async () => {
        const db = visitor().firestore();
        await assertFails(addDoc(collection(db, "zonals"), { name: "Pune", qr: null }));
        await assertFails(updateDoc(doc(db, "zonals/z1"), { name: "Hacked" }));
        await assertFails(deleteDoc(doc(db, "zonals/z1")));
    });

    test("organisers can add, change and delete them", async () => {
        const db = admin().firestore();
        await assertSucceeds(addDoc(collection(db, "zonals"), { name: "Pune", qr: null }));
        await assertSucceeds(updateDoc(doc(db, "zonals/z1"), { name: "Mumbai West" }));
        await assertSucceeds(deleteDoc(doc(db, "zonals/z1")));
    });

    test("organisers cannot store malformed zonals", async () => {
        const db = admin().firestore();
        await assertFails(addDoc(collection(db, "zonals"), { name: "" }));
        await assertFails(addDoc(collection(db, "zonals"), { name: "Pune", extra: true }));
    });
});

describe("registrations", () => {
    test("a signed-in visitor can register", async () => {
        await assertSucceeds(addDoc(collection(visitor().firestore(), "registrations"), registration()));
    });

    test("signed-out users cannot register", async () => {
        await assertFails(addDoc(collection(nobody().firestore(), "registrations"), registration()));
    });

    test("invalid registrations are refused", async () => {
        const db = visitor().firestore();
        for (const bad of [
            { phone: "12345" },
            { email: "not-an-email" },
            { firstName: "" },
            { uid: "visitor2" },
            { paymentProofPath: "payment_proofs/visitor2/x.png" },
            { createdAt: new Date(0) },
            { isPaid: true },
        ]) {
            await assertFails(addDoc(collection(db, "registrations"), registration("visitor1", bad)));
        }
    });

    test("visitors cannot read, list, change or delete registrations", async () => {
        const db = visitor().firestore();
        await assertFails(getDoc(doc(db, "registrations/r1")));
        await assertFails(getDocs(collection(db, "registrations")));
        await assertFails(updateDoc(doc(db, "registrations/r1"), { firstName: "x" }));
        await assertFails(deleteDoc(doc(db, "registrations/r1")));
    });

    test("organisers can read registrations", async () => {
        await assertSucceeds(getDocs(collection(admin().firestore(), "registrations")));
    });
});

describe("admins", () => {
    test("a user can check their own entry but not list or create entries", async () => {
        await assertSucceeds(getDoc(doc(admin().firestore(), "admins/organiser1")));
        await assertSucceeds(getDoc(doc(visitor().firestore(), "admins/visitor1")));
        await assertFails(getDoc(doc(visitor().firestore(), "admins/organiser1")));
        await assertFails(getDocs(collection(admin().firestore(), "admins")));
        await assertFails(setDoc(doc(visitor().firestore(), "admins/visitor1"), {}));
        await assertFails(setDoc(doc(admin().firestore(), "admins/visitor1"), {}));
    });
});

describe("storage", () => {
    test("a visitor can upload a payment proof only into their own folder", async () => {
        const s = visitor().storage();
        await assertSucceeds(uploadBytes(ref(s, "payment_proofs/visitor1/new.png"), PNG, { contentType: "image/png" }));
        await assertFails(uploadBytes(ref(s, "payment_proofs/visitor2/new.png"), PNG, { contentType: "image/png" }));
        await assertFails(uploadBytes(ref(s, "payment_proofs/visitor1/run.html"), PNG, { contentType: "text/html" }));
        await assertFails(uploadBytes(ref(nobody().storage(), "payment_proofs/visitor1/x.png"), PNG, { contentType: "image/png" }));
    });

    test("payment proofs are readable only by organisers", async () => {
        await assertFails(getBytes(ref(visitor().storage(), "payment_proofs/visitor1/old.png")));
        await assertFails(getBytes(ref(otherVisitor().storage(), "payment_proofs/visitor1/old.png")));
        await assertSucceeds(getBytes(ref(admin().storage(), "payment_proofs/visitor1/old.png")));
    });

    test("QR codes are public to read and only organisers can upload them", async () => {
        await assertSucceeds(getBytes(ref(nobody().storage(), "qrcodes/mumbai.png")));
        await assertFails(uploadBytes(ref(visitor().storage(), "qrcodes/fake.png"), PNG, { contentType: "image/png" }));
        await assertSucceeds(uploadBytes(ref(admin().storage(), "qrcodes/pune.png"), PNG, { contentType: "image/png" }));
    });
});
