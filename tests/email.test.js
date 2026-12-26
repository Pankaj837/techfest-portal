// Unit tests for the email that organisers can send after checking a payment:
//   node --test tests/email.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { statusEmailLink } from "../src/email.js";

const registration = {
    firstName: "Asha", email: "asha.verma+fest@example.com", zonalAddress: "Mumbai & Pune", utr: "123456789012", status: "verified",
};
const parse = (link) => {
    const url = new URL(link);
    return { to: decodeURIComponent(url.pathname), params: [...url.searchParams.keys()], subject: url.searchParams.get("subject"), body: url.searchParams.get("body") };
};

test("a verified registration gets the verified message, with special characters intact", () => {
    const mail = parse(statusEmailLink(registration));
    assert.equal(mail.to, "asha.verma+fest@example.com");
    assert.deepEqual(mail.params, ["subject", "body"]);
    assert.match(mail.subject, /payment verified$/);
    assert.match(mail.body, /^Hello Asha,\r\n\r\n.*UTR 123456789012.*Mumbai & Pune is verified\./);
});

test("a rejected registration gets the rejected message", () => {
    const mail = parse(statusEmailLink({ ...registration, status: "rejected" }));
    assert.match(mail.subject, /not verified$/);
    assert.match(mail.body, /could not match your payment \(UTR 123456789012\)/);
});

test("there is no email while the payment has not been checked", () => {
    assert.equal(statusEmailLink({ ...registration, status: "pending" }), null);
    assert.equal(statusEmailLink({ ...registration, status: "constructor" }), null);
});

test("an address that could add recipients or headers is refused", () => {
    for (const email of ["a@example.com,b@example.com", "a@example.com;b@example.com", "a@example.com?bcc=b@example.com",
        "a@example.com&bcc=b@example.com", "a@example.com\r\nbcc:b@example.com", "a%2Cb@example.com,c@example.com", "", undefined]) {
        assert.equal(statusEmailLink({ ...registration, email }), null, String(email));
    }
    assert.equal(parse(statusEmailLink({ ...registration, email: "a%2Cb@example.com" })).to, "a%2Cb@example.com");
    const ampersand = parse(statusEmailLink({ ...registration, email: "r&d@example.com" }));
    assert.equal(ampersand.to, "r&d@example.com");
    assert.deepEqual(ampersand.params, ["subject", "body"]);
});

test("a name cannot add fields to the link", () => {
    assert.deepEqual(parse(statusEmailLink({ ...registration, firstName: "A&bcc=b@example.com" })).params, ["subject", "body"]);
});
