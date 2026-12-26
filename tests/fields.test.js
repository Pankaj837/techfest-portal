// Unit tests for how the registration form cleans up what is typed:
//   node --test tests/fields.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanName, cleanPhone, cleanUtr, isEmail, isName } from "../src/fields.js";

test("names keep spaces, apostrophes, hyphens and any script", () => {
    for (const name of ["Mary Ann", "D'Souza", "Anne-Marie", "S. K.", "प्रिया", "José"]) assert.equal(cleanName(name), name);
    assert.equal(cleanName("As1ha<b>"), "Ashab");
    assert.equal(isName(" - "), false);
    assert.equal(isName("प्रिया"), true);
});

test("a phone number loses its leading 0 or country code, never its last digits", () => {
    for (const typed of ["9876543210", "09876543210", "+91 98765 43210", "0091-9876543210"]) assert.equal(cleanPhone(typed), "9876543210");
    assert.equal(cleanPhone("9123456789"), "9123456789");
    assert.equal(cleanPhone("98765432101"), "98765432101");
});

test("a phone number typed digit by digit ends up the same", () => {
    let value = "";
    for (const digit of "919876543210") value = cleanPhone(value + digit);
    assert.equal(value, "9876543210");
});

test("a UTR loses its spaces, and a longer or different ID is not cut down to 12 digits", () => {
    assert.equal(cleanUtr("4123 4567 8901"), "412345678901");
    assert.equal(cleanUtr("4123456789012345"), "4123456789012345");
    assert.equal(cleanUtr("T12345A67890B12"), "T12345A67890B12");
});

test("only one plain email address is accepted", () => {
    for (const email of ["asha@example.com", "asha.v+x@mail.iitb.ac.in", "o'neil@example.com", "r&d@example.com"]) {
        assert.equal(isEmail(email), true, email);
        // the email pattern in firestore.rules
        assert.match(email, /^[^@ ]+@[^@ ]+[.][^@ ]+$/);
    }
    for (const email of ["a@b", "a@b.com,", "a@b.com.", "a@b..com", "a@b.com;c@d.com", "a@b.com&c@d.com", "a b@c.com", ""]) assert.equal(isEmail(email), false, email);
});
