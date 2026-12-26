// The ready-written email an organiser can send after checking a payment. It opens in the organiser's own email app
// (a mailto link), so nothing is sent by the portal and no email service is needed.

// One plain address only. Visitors type it, and a comma, semicolon or "?" could add recipients or a hidden copy.
const ONE_ADDRESS = /^[^\s@,;:?&<>()"[\]\\]+@[A-Za-z0-9.-]+\.[A-Za-z0-9-]+$/;

const MESSAGES = {
    verified: {
        subject: "Techfest registration: payment verified",
        lines: (r) => [
            `We have received your payment (UTR ${r.utr}) and your registration for ${r.zonalAddress} is verified.`,
            "",
            "Please keep this email for your records.",
        ],
    },
    rejected: {
        subject: "Techfest registration: payment not verified",
        lines: (r) => [
            `We could not match your payment (UTR ${r.utr}) for ${r.zonalAddress}, so your registration has not been accepted.`,
            "",
            "If you did pay, please reply to this email with the payment screenshot and the 12-digit UTR from your payment app.",
        ],
    },
};

/** The mailto link for a verified or rejected registration, or null when there is nothing to send. */
export function statusEmailLink(registration) {
    const message = Object.hasOwn(MESSAGES, registration.status) ? MESSAGES[registration.status] : null;
    if (!message || typeof registration.email !== "string" || !ONE_ADDRESS.test(registration.email)) return null;
    const body = [`Hello ${registration.firstName},`, "", ...message.lines(registration), "", "Techfest Hospitality Team"].join("\r\n");
    return `mailto:${encodeURIComponent(registration.email).replace("%40", "@")}?subject=${encodeURIComponent(message.subject)}&body=${encodeURIComponent(body)}`;
}
