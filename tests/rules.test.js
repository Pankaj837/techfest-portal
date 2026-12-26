// Security-rule tests. They run against the Firestore emulator:
//   npm run test:rules
// (needs Java; firebase-tools downloads the emulator on first use).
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
    writeBatch,
} from "firebase/firestore";

let env;

const visitor = () => env.authenticatedContext("visitor1");
const otherVisitor = () => env.authenticatedContext("visitor2");
const admin = () => env.authenticatedContext("organiser1");
const nobody = () => env.unauthenticatedContext();

const UTR = "123456789012";
const SEEDED_UTR = "999999999999";

// A data URL of exactly `length` characters.
function dataUrl(length, type = "jpeg") {
    const prefix = `data:image/${type};base64,`;
    return prefix + "A".repeat(length - prefix.length);
}

function registration(uid, utr, extra = {}) {
    return {
        firstName: "Asha", middleName: "", lastName: "Rao",
        phone: "9876543210", gender: "Female", email: "asha@example.com",
        address: "12 MG Road", zonalAddress: "Mumbai",
        utr, uid, createdAt: serverTimestamp(), status: "pending",
        ...extra,
    };
}

function proof(uid, extra = {}) {
    return { image: dataUrl(2000), uid, createdAt: serverTimestamp(), ...extra };
}

function claim(regId, uid, extra = {}) {
    return { registrationId: regId, uid, createdAt: serverTimestamp(), ...extra };
}

// The app's submit: one batch with the UTR claim, the payment proof and the registration.
// Options change one piece so a test can check that the rules refuse it.
function register(ctx, opts = {}) {
    const db = ctx.firestore();
    const owner = opts.owner ?? "visitor1";
    const regId = opts.regId ?? owner;
    const utr = opts.utr ?? UTR;
    const batch = writeBatch(db);
    if (!opts.skipClaim) {
        batch.set(doc(db, "utrs", opts.claimUtr ?? utr),
            claim(opts.claimRegId ?? regId, owner, opts.claimExtra));
    }
    if (!opts.skipProof) {
        batch.set(doc(db, "payment_proofs", opts.proofId ?? regId), proof(owner, opts.proofExtra));
    }
    if (!opts.skipRegistration) {
        batch.set(doc(db, "registrations", regId), registration(owner, utr, opts.regExtra));
    }
    return { regId, commit: batch.commit() };
}

before(async () => {
    env = await initializeTestEnvironment({
        projectId: "demo-techfest",
        firestore: { rules: readFileSync("firestore.rules", "utf8") },
    });
});

after(async () => {
    await env?.cleanup();
});

beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, "admins/organiser1"), { note: "added by hand in the console" });
        await setDoc(doc(db, "zonals/z1"), { name: "Mumbai", qr: null });
        await setDoc(doc(db, "registrations/r1"), {
            ...registration("visitor1", SEEDED_UTR), createdAt: new Date(0),
        });
        await setDoc(doc(db, "payment_proofs/r1"), { image: dataUrl(2000), uid: "visitor1", createdAt: new Date(0) });
        await setDoc(doc(db, `utrs/${SEEDED_UTR}`), { registrationId: "r1", uid: "visitor1", createdAt: new Date(0) });
    });
});

describe("registering (one batch: UTR claim + payment proof + registration)", () => {
    test("a signed-in visitor can register", async () => {
        await assertSucceeds(register(visitor()).commit);
    });

    test("a payment screenshot of up to 250000 characters is accepted, as JPEG, PNG or WebP", async () => {
        await assertSucceeds(register(visitor(), { proofExtra: { image: dataUrl(200000) } }).commit);
        await assertSucceeds(register(otherVisitor(), {
            owner: "visitor2", utr: "123456789013", proofExtra: { image: dataUrl(250000, "png") },
        }).commit);
        await assertSucceeds(register(env.authenticatedContext("visitor3"), {
            owner: "visitor3", utr: "123456789014", proofExtra: { image: dataUrl(5000, "webp") },
        }).commit);
    });

    test("one account can register only once, and only under its own uid", async () => {
        await assertFails(register(visitor(), { regId: "someOtherId123" }).commit);
        await assertSucceeds(register(visitor()).commit);
        await assertFails(register(visitor(), { utr: "123456789013" }).commit);
    });

    test("a deleted registration cannot be brought back around its leftover proof", async () => {
        await assertSucceeds(register(visitor()).commit);
        await assertSucceeds(deleteDoc(doc(admin().firestore(), "registrations/visitor1")));
        await assertFails(register(visitor(), { utr: "123456789013" }).commit);
        await assertFails(register(visitor(), { utr: "123456789013", skipProof: true }).commit);
    });

    test("after an organiser deletes all three documents, the same visitor and UTR can register again", async () => {
        await assertSucceeds(register(visitor()).commit);
        const db = admin().firestore();
        const batch = writeBatch(db);
        for (const p of ["registrations/visitor1", "payment_proofs/visitor1", `utrs/${UTR}`]) batch.delete(doc(db, p));
        await assertSucceeds(batch.commit());
        await assertSucceeds(register(visitor()).commit);
    });

    test("nobody can register while registration is closed", async () => {
        const closed = doc(admin().firestore(), "settings/registrationClosed");
        await assertSucceeds(setDoc(closed, { closedAt: serverTimestamp() }));
        await assertFails(register(visitor()).commit);
        await assertSucceeds(deleteDoc(closed));
        await assertSucceeds(register(visitor()).commit);
    });

    test("middleName and address may be left out", async () => {
        const db = visitor().firestore();
        const regId = "visitor1";
        const batch = writeBatch(db);
        batch.set(doc(db, "utrs", "555555555555"), claim(regId, "visitor1"));
        batch.set(doc(db, "payment_proofs", regId), proof("visitor1"));
        const reg = registration("visitor1", "555555555555");
        delete reg.middleName;
        delete reg.address;
        batch.set(doc(db, "registrations", regId), reg);
        await assertSucceeds(batch.commit());
    });

    test("a name may have 50 letters of any script (the rules count characters, not bytes)", async () => {
        // Devanagari KA, three bytes in UTF-8
        const name = "\u0915".repeat(50);
        await assertFails(register(visitor(), { regExtra: { firstName: name + "\u0915" } }).commit);
        await assertSucceeds(register(visitor(), { regExtra: { firstName: name, middleName: name, lastName: name } }).commit);
    });

    test("signed-out users cannot register", async () => {
        await assertFails(register(nobody()).commit);
    });

    test("a registration without its payment proof is refused", async () => {
        await assertFails(register(visitor(), { skipProof: true }).commit);
    });

    test("a registration without its UTR claim is refused", async () => {
        await assertFails(register(visitor(), { skipClaim: true }).commit);
    });

    test("a proof and a claim without the registration are refused", async () => {
        await assertFails(register(visitor(), { skipRegistration: true }).commit);
        await assertFails(register(visitor(), { skipRegistration: true, skipClaim: true }).commit);
        await assertFails(register(visitor(), { skipRegistration: true, skipProof: true }).commit);
    });

    test("the UTR claim must be for the registration's own UTR", async () => {
        await assertFails(register(visitor(), { claimUtr: "111111111111" }).commit);
    });

    test("the UTR claim must point at this registration", async () => {
        await assertFails(register(visitor(), { claimRegId: "someOtherId123" }).commit);
        await assertFails(register(visitor(), { claimRegId: "r1" }).commit);
    });

    test("the proof must have the registration's id", async () => {
        await assertFails(register(visitor(), { proofId: "someOtherId123" }).commit);
    });

    test("every document must carry the visitor's own uid", async () => {
        await assertFails(register(visitor(), { owner: "visitor2" }).commit);
        await assertFails(register(visitor(), { regExtra: { uid: "visitor2" } }).commit);
        await assertFails(register(visitor(), { proofExtra: { uid: "visitor2" } }).commit);
        await assertFails(register(visitor(), { claimExtra: { uid: "visitor2" } }).commit);
    });

    test("the UTR must be exactly 12 digits", async () => {
        for (const bad of ["12345", "12345678901", "1234567890123", "12345678901a", "ABCDEFGHIJKL", " 12345678901"]) {
            await assertFails(register(visitor(), { utr: bad }).commit);
        }
    });

    test("the status must start as pending", async () => {
        for (const status of ["verified", "rejected", "paid", ""]) {
            await assertFails(register(visitor(), { regExtra: { status } }).commit);
        }
        const db = visitor().firestore();
        const regId = "visitor1";
        const batch = writeBatch(db);
        batch.set(doc(db, "utrs", UTR), claim(regId, "visitor1"));
        batch.set(doc(db, "payment_proofs", regId), proof("visitor1"));
        const reg = registration("visitor1", UTR);
        delete reg.status;
        batch.set(doc(db, "registrations", regId), reg);
        await assertFails(batch.commit());
    });

    test("extra keys are refused in each document", async () => {
        await assertFails(register(visitor(), { regExtra: { isPaid: true } }).commit);
        await assertFails(register(visitor(), { proofExtra: { note: "hi" } }).commit);
        await assertFails(register(visitor(), { claimExtra: { amount: 500 } }).commit);
    });

    test("invalid registration fields are refused", async () => {
        for (const bad of [
            { phone: "12345" },
            { phone: "98765432100" },
            { email: "not-an-email" },
            { email: "a@b.c".padStart(255, "x") },
            { firstName: "" },
            { lastName: "" },
            { firstName: "x".repeat(51) },
            { gender: "" },
            { address: "x".repeat(501) },
            { zonalAddress: "" },
            { utr: 123456789012 },
            { createdAt: new Date(0) },
        ]) {
            await assertFails(register(visitor(), { regExtra: bad }).commit);
        }
    });

    test("an oversize payment screenshot is refused", async () => {
        await assertFails(register(visitor(), { proofExtra: { image: dataUrl(250001) } }).commit);
    });

    test("the payment proof must be a JPEG, PNG or WebP data URL", async () => {
        for (const image of [
            "https://example.com/proof.png",
            "data:text/html;base64,PHNjcmlwdD4=",
            "data:image/svg+xml;base64,PHN2Zz4=",
            "data:image/jpeg;base64,",
            "data:image/jpeg;base64,not base64!",
            "",
            12345,
        ]) {
            await assertFails(register(visitor(), { proofExtra: { image } }).commit);
        }
        await assertFails(register(visitor(), { proofExtra: { createdAt: new Date(0) } }).commit);
        await assertFails(register(visitor(), { claimExtra: { createdAt: new Date(0) } }).commit);
    });

    test("a UTR cannot be used twice, by the same visitor or by another one", async () => {
        await assertSucceeds(register(visitor()).commit);
        await assertFails(register(visitor()).commit);
        await assertFails(register(otherVisitor(), { owner: "visitor2" }).commit);
        // the UTR seeded for r1 is taken too
        await assertFails(register(otherVisitor(), { owner: "visitor2", utr: SEEDED_UTR }).commit);
        // and the failed attempts saved nothing
        await env.withSecurityRulesDisabled(async (ctx) => {
            const all = await getDocs(collection(ctx.firestore(), "registrations"));
            if (all.size !== 2) throw new Error(`expected 2 registrations, found ${all.size}`);
        });
    });

    test("another visitor can register with a different UTR", async () => {
        await assertSucceeds(register(visitor()).commit);
        await assertSucceeds(register(otherVisitor(), { owner: "visitor2", utr: "210987654321" }).commit);
    });

    test("a deleted registration cannot be recreated from the proof and UTR claim it left behind", async () => {
        await assertSucceeds(register(visitor()).commit);
        await assertSucceeds(deleteDoc(doc(admin().firestore(), "registrations/visitor1")));
        await assertFails(setDoc(doc(visitor().firestore(), "registrations/visitor1"), registration("visitor1", UTR)));
    });

    test("a visitor cannot add a proof or a UTR claim to an existing registration", async () => {
        const db = visitor().firestore();
        await assertFails(setDoc(doc(db, "payment_proofs/r1"), proof("visitor1")));
        await assertFails(setDoc(doc(db, "utrs/123123123123"), claim("r1", "visitor1")));
    });

    test("a registration cannot reuse the UTR claim left behind when only it and its proof were deleted", async () => {
        await assertSucceeds(register(visitor()).commit);
        const adb = admin().firestore();
        const batch = writeBatch(adb);
        batch.delete(doc(adb, "registrations/visitor1"));
        batch.delete(doc(adb, "payment_proofs/visitor1"));
        await assertSucceeds(batch.commit());
        await assertFails(register(visitor(), { skipClaim: true }).commit);
    });

    test("a visitor cannot put back a payment proof an organiser deleted", async () => {
        await assertSucceeds(register(visitor()).commit);
        await assertSucceeds(deleteDoc(doc(admin().firestore(), "payment_proofs/visitor1")));
        await assertFails(setDoc(doc(visitor().firestore(), "payment_proofs/visitor1"), proof("visitor1")));
    });

    test("after an organiser frees a UTR, a new registration can use it but the old one cannot reclaim it", async () => {
        await assertSucceeds(deleteDoc(doc(admin().firestore(), `utrs/${SEEDED_UTR}`)));
        await assertFails(setDoc(doc(visitor().firestore(), `utrs/${SEEDED_UTR}`), claim("r1", "visitor1")));
        await assertSucceeds(register(otherVisitor(), { owner: "visitor2", utr: SEEDED_UTR }).commit);
    });
});

describe("reading and changing registrations, proofs and UTR claims", () => {
    const paths = ["registrations/r1", "payment_proofs/r1", `utrs/${SEEDED_UTR}`];
    const collections = ["registrations", "payment_proofs", "utrs"];

    test("visitors and signed-out users cannot read registrations or proofs, or list any of them", async () => {
        for (const ctx of [visitor(), otherVisitor(), nobody()]) {
            const db = ctx.firestore();
            for (const p of ["registrations/r1", "payment_proofs/r1"]) await assertFails(getDoc(doc(db, p)));
            for (const c of collections) await assertFails(getDocs(collection(db, c)));
        }
    });

    test("a visitor cannot read back their own fresh registration or its proof", async () => {
        const { regId, commit } = register(visitor());
        await assertSucceeds(commit);
        const db = visitor().firestore();
        await assertFails(getDoc(doc(db, "registrations", regId)));
        await assertFails(getDoc(doc(db, "payment_proofs", regId)));
    });

    test("a visitor can read their own UTR claim, but not another visitor's", async () => {
        const { commit } = register(visitor());
        await assertSucceeds(commit);
        const db = visitor().firestore();
        await assertSucceeds(getDoc(doc(db, "utrs", UTR)));
        // a UTR nobody has claimed
        await assertFails(getDoc(doc(db, "utrs", "111111111111")));
        const otherDb = otherVisitor().firestore();
        await assertFails(getDoc(doc(otherDb, "utrs", UTR)));
        await assertFails(getDoc(doc(otherDb, `utrs/${SEEDED_UTR}`)));
        await assertFails(getDoc(doc(nobody().firestore(), "utrs", UTR)));
    });

    test("visitors cannot change or delete them", async () => {
        const db = visitor().firestore();
        await assertFails(updateDoc(doc(db, "registrations/r1"), { status: "verified" }));
        await assertFails(updateDoc(doc(db, "registrations/r1"), { firstName: "x" }));
        await assertFails(updateDoc(doc(db, "payment_proofs/r1"), { image: dataUrl(100) }));
        await assertFails(updateDoc(doc(db, `utrs/${SEEDED_UTR}`), { registrationId: "r2" }));
        for (const p of paths) await assertFails(deleteDoc(doc(db, p)));
    });

    test("organisers can read and list them", async () => {
        const db = admin().firestore();
        for (const p of paths) await assertSucceeds(getDoc(doc(db, p)));
        for (const c of collections) await assertSucceeds(getDocs(collection(db, c)));
    });

    test("organisers can set the status to verified, rejected or back to pending", async () => {
        const db = admin().firestore();
        await assertSucceeds(updateDoc(doc(db, "registrations/r1"), { status: "verified" }));
        await assertSucceeds(updateDoc(doc(db, "registrations/r1"), { status: "rejected" }));
        await assertSucceeds(updateDoc(doc(db, "registrations/r1"), { status: "pending" }));
    });

    test("organisers cannot set any other status or change other fields", async () => {
        const db = admin().firestore();
        await assertFails(updateDoc(doc(db, "registrations/r1"), { status: "paid" }));
        await assertFails(updateDoc(doc(db, "registrations/r1"), { firstName: "Changed" }));
        await assertFails(updateDoc(doc(db, "registrations/r1"), { utr: "111111111111" }));
        await assertFails(updateDoc(doc(db, "registrations/r1"), { status: "verified", phone: "1111111111" }));
        await assertFails(updateDoc(doc(db, "registrations/r1"), { note: "looks fine" }));
    });

    test("organisers cannot change proofs or UTR claims", async () => {
        const db = admin().firestore();
        await assertFails(updateDoc(doc(db, "payment_proofs/r1"), { image: dataUrl(100) }));
        await assertFails(updateDoc(doc(db, `utrs/${SEEDED_UTR}`), { registrationId: "r2" }));
    });

    test("organisers can delete them", async () => {
        const db = admin().firestore();
        for (const p of paths) await assertSucceeds(deleteDoc(doc(db, p)));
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
        await assertFails(updateDoc(doc(db, "zonals/z1"), { qr: dataUrl(1000, "png") }));
        await assertFails(deleteDoc(doc(db, "zonals/z1")));
        await assertFails(addDoc(collection(nobody().firestore(), "zonals"), { name: "Pune", qr: null }));
    });

    test("organisers can add, change and delete them, with a QR image up to 300000 characters", async () => {
        const db = admin().firestore();
        await assertSucceeds(addDoc(collection(db, "zonals"), { name: "Pune", qr: null }));
        await assertSucceeds(addDoc(collection(db, "zonals"), { name: "Delhi" }));
        await assertSucceeds(updateDoc(doc(db, "zonals/z1"), { name: "Mumbai West" }));
        await assertSucceeds(updateDoc(doc(db, "zonals/z1"), { qr: dataUrl(250000, "png") }));
        await assertSucceeds(updateDoc(doc(db, "zonals/z1"), { qr: dataUrl(300000) }));
        await assertSucceeds(updateDoc(doc(db, "zonals/z1"), { qr: null }));
        await assertSucceeds(deleteDoc(doc(db, "zonals/z1")));
    });

    test("organisers cannot store an oversize or non-image QR", async () => {
        const db = admin().firestore();
        await assertFails(updateDoc(doc(db, "zonals/z1"), { qr: dataUrl(300001) }));
        await assertFails(updateDoc(doc(db, "zonals/z1"), { qr: "https://example.com/qr.png" }));
        await assertFails(updateDoc(doc(db, "zonals/z1"), { qr: "data:image/svg+xml;base64,PHN2Zz4=" }));
    });

    test("organisers cannot store malformed zonals", async () => {
        const db = admin().firestore();
        await assertFails(addDoc(collection(db, "zonals"), { name: "" }));
        await assertFails(addDoc(collection(db, "zonals"), { name: "x".repeat(61) }));
        await assertFails(addDoc(collection(db, "zonals"), { qr: null }));
        await assertFails(addDoc(collection(db, "zonals"), { name: "Pune", extra: true }));
    });
});

describe("settings", () => {
    test("anyone can see whether registration is closed, but only organisers can change it", async () => {
        const path = "settings/registrationClosed";
        await assertSucceeds(getDoc(doc(nobody().firestore(), path)));
        await assertFails(setDoc(doc(visitor().firestore(), path), { closedAt: serverTimestamp() }));
        await assertFails(setDoc(doc(nobody().firestore(), path), { closedAt: serverTimestamp() }));
        await assertFails(setDoc(doc(admin().firestore(), path), { closedAt: serverTimestamp(), note: "x" }));
        await assertSucceeds(setDoc(doc(admin().firestore(), path), { closedAt: serverTimestamp() }));
        await assertFails(deleteDoc(doc(visitor().firestore(), path)));
        await assertFails(setDoc(doc(admin().firestore(), "settings/other"), { closedAt: serverTimestamp() }));
    });
});

describe("admins", () => {
    test("a user can check their own entry but not list or create entries", async () => {
        await assertSucceeds(getDoc(doc(admin().firestore(), "admins/organiser1")));
        await assertSucceeds(getDoc(doc(visitor().firestore(), "admins/visitor1")));
        await assertFails(getDoc(doc(visitor().firestore(), "admins/organiser1")));
        await assertFails(getDoc(doc(nobody().firestore(), "admins/organiser1")));
        await assertFails(getDocs(collection(visitor().firestore(), "admins")));
        await assertFails(getDocs(collection(admin().firestore(), "admins")));
        await assertFails(setDoc(doc(visitor().firestore(), "admins/visitor1"), {}));
        await assertFails(setDoc(doc(admin().firestore(), "admins/visitor1"), {}));
        await assertFails(deleteDoc(doc(admin().firestore(), "admins/organiser1")));
    });
});
