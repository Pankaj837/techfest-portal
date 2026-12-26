// Unit tests for what the organiser panel deletes with a registration:
//   node --test tests/registrations.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { ownsClaim } from "../src/registrations.js";

const registration = { id: "r1", utr: "999999999999" };

test("the registration's own UTR claim is deleted with it", () => {
    assert.equal(ownsClaim(registration, { registrationId: "r1", uid: "visitor1" }), true);
});

test("a claim on the same UTR that now belongs to a newer registration is kept", () => {
    assert.equal(ownsClaim(registration, { registrationId: "visitor2", uid: "visitor2" }), false);
});

test("nothing to delete when the claim is gone or the registration has no UTR", () => {
    assert.equal(ownsClaim(registration, undefined), false);
    assert.equal(ownsClaim({ id: "r1" }, { registrationId: "r1" }), false);
});
