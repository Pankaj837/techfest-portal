// How the registration form cleans up what is typed. Nothing is cut to the right length: a number that is too long is
// left for the form to refuse, because cutting it would turn it into a different, wrong number.

/** Letters of any script, spaces, dots, apostrophes and hyphens. */
export const cleanName = (value) => value.replace(/[^\p{L}\p{M}\p{Join_Control} .'\u2019-]/gu, "");

export const isName = (value) => /\p{L}/u.test(value);

/** The digits, without a leading 0 or the country code 91 in front of a full number. */
export function cleanPhone(value) {
    const digits = value.replace(/\D/g, "").replace(/^0+/, "");
    return (/^91\d{10}/.test(digits) ? digits.slice(2) : digits).slice(0, 15);
}

/** Only spaces and hyphens are removed: letters show that this is not the UTR but another ID from the payment app. */
export const cleanUtr = (value) => value.replace(/[\s-]/g, "").slice(0, 40);

/** One plain address only: a comma, semicolon or "?" could add recipients to an organiser's email. */
export const isEmail = (value) => /^[^\s@,;:?&<>()"[\]\\]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(value);
