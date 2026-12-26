// Unit tests for the registrations CSV export:
//   node --test tests/csv.test.js
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { BOM, REGISTRATION_COLUMNS, csvCell, csvFileName, formatDateTime, registrationsCsv, toCsv } from "../src/csv.js";

describe("csvCell", () => {
    test("quotes plain text and leaves it alone otherwise", () => {
        assert.equal(csvCell("Asha"), '"Asha"');
        assert.equal(csvCell("123456789012"), '"123456789012"');
    });

    test("turns missing values into empty cells", () => {
        assert.equal(csvCell(undefined), '""');
        assert.equal(csvCell(null), '""');
        assert.equal(csvCell(""), '""');
    });

    test("keeps commas, quotes and line breaks", () => {
        assert.equal(csvCell("Room 4, Hostel 2"), '"Room 4, Hostel 2"');
        assert.equal(csvCell('He said "hi"'), '"He said ""hi"""');
        assert.equal(csvCell("line 1\nline 2"), '"line 1\nline 2"');
        assert.equal(csvCell("line 1\r\nline 2"), '"line 1\r\nline 2"');
    });

    test("neutralises spreadsheet formulas", () => {
        for (const start of ["=", "+", "-", "@", "\t=", "\r=", "\n=", " =", "\u200b=", "\ufeff=", "\uff1d", "\uff0b", "\uff0d", "\uff20"]) {
            assert.ok(csvCell(`${start}1+1`).replace(/^"/, "").startsWith(`'${start}`), JSON.stringify(start));
        }
        assert.equal(csvCell("=HYPERLINK(\"http://x\",\"y\")"), '"\'=HYPERLINK(""http://x"",""y"")"');
        assert.equal(csvCell("a=b"), '"a=b"');
        // inside quotes, a semicolon does not start a new cell
        assert.equal(csvCell("a;=1+1"), '"a;=1+1"');
    });

    test("keeps Indian scripts as they are", () => {
        assert.equal(csvCell("आशा"), '"आशा"');
    });
});

describe("toCsv", () => {
    test("joins cells with commas and rows with CRLF", () => {
        assert.equal(toCsv([["a", "b"], ["c,d", ""]]), '"a","b"\r\n"c,d",""\r\n');
    });
});

describe("registrationsCsv", () => {
    const createdAt = new Date(2026, 11, 26, 9, 5, 7);
    const registration = {
        firstName: "Asha", middleName: "", lastName: "Verma", phone: "9876543210", gender: "Female",
        email: "asha@example.com", address: "Hostel 2, Room 4\nPowai", zonalAddress: "Mumbai", utr: "123456789012",
        status: "pending", uid: "visitor1", createdAt: { toDate: () => createdAt },
    };

    test("starts with a BOM and the header row", () => {
        const csv = registrationsCsv([]);
        assert.ok(csv.startsWith(BOM));
        assert.equal(csv, `${BOM}"${REGISTRATION_COLUMNS.join('","')}"\r\n`);
    });

    test("writes one row per registration in column order, without the uid", () => {
        const lines = registrationsCsv([registration]).slice(BOM.length).split("\r\n");
        assert.equal(lines[1],
            '"Asha","","Verma","9876543210","Female","asha@example.com","Hostel 2, Room 4\nPowai","Mumbai","123456789012","pending","2026-12-26 09:05:07"');
        assert.ok(!lines[1].includes("visitor1"));
    });

    test("leaves the date empty while the server time is pending", () => {
        const lines = registrationsCsv([{ ...registration, createdAt: null }]).slice(BOM.length).split("\r\n");
        assert.ok(lines[1].endsWith(',"pending",""'));
    });

    test("neutralises formulas typed into the form", () => {
        const lines = registrationsCsv([{ ...registration, address: "=cmd|' /C calc'!A0" }]).slice(BOM.length).split("\r\n");
        assert.ok(lines[1].includes(`,"'=cmd|' /C calc'!A0",`));
    });
});

test("formatDateTime pads every part", () => {
    assert.equal(formatDateTime(new Date(2027, 0, 2, 3, 4, 5)), "2027-01-02 03:04:05");
});

test("csvFileName uses the local date", () => {
    assert.equal(csvFileName(new Date(2026, 11, 26, 23, 59)), "registrations-2026-12-26.csv");
});
