// CSV export of registrations for the organiser panel. Pure functions, so they can be tested with node:test.

// A cell starting with one of these (or their full-width forms) is run as a formula by Excel, LibreOffice and Google
// Sheets (CSV injection). Leading spaces, line breaks and invisible characters are skipped, because some spreadsheets
// strip them and then see what follows.
const FORMULA_START = /^[\s\u200b]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/;

// Excel reads a file as UTF-8 only when it starts with a byte order mark; without it, names in Indian
// scripts and accented letters come out garbled.
export const BOM = "\uFEFF";

const pad = (n) => String(n).padStart(2, "0");

/**
 * A single CSV field, with spreadsheet formulas neutralised by a leading single quote. Always quoted, so a semicolon in a
 * field cannot start a new cell in spreadsheets that use semicolons as separators.
 */
export function csvCell(value) {
    let text = value === null || value === undefined ? "" : String(value);
    if (FORMULA_START.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
}

/** Rows (arrays of values) as CSV text with CRLF line endings, as RFC 4180 describes. */
export function toCsv(rows) {
    return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Local date and time as YYYY-MM-DD HH:MM:SS, which spreadsheets recognise and sort correctly. */
export function formatDateTime(date) {
    return `${formatDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Local date as YYYY-MM-DD. */
export function formatDate(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const REGISTRATION_COLUMNS = ["First name", "Middle name", "Last name", "Phone", "Gender", "Email", "Address",
    "Zonal", "UTR", "Status", "Registered at"];

// createdAt is a Firestore Timestamp (or null for a moment while the server time of a new registration is pending).
const toDate = (value) => (value?.toDate ? value.toDate() : value instanceof Date ? value : null);

/** The registrations as CSV text, with the BOM, ready to save. Payment screenshots are never included. */
export function registrationsCsv(registrations) {
    const rows = registrations.map((r) => {
        const createdAt = toDate(r.createdAt);
        return [r.firstName, r.middleName, r.lastName, r.phone, r.gender, r.email, r.address, r.zonalAddress, r.utr,
            r.status, createdAt ? formatDateTime(createdAt) : ""];
    });
    return BOM + toCsv([REGISTRATION_COLUMNS, ...rows]);
}

/** For example registrations-2026-12-26.csv, using the local date. */
export function csvFileName(date = new Date()) {
    return `registrations-${formatDate(date)}.csv`;
}
