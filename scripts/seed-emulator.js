// Fills the running Firebase emulators with an organiser and two zonals, so the app can be tried locally:
//   npm run emulators        (in one terminal; needs Java)
//   npm run seed:emulators   (once they are up)
//   npm run dev:local
// It only ever talks to 127.0.0.1. The organiser below exists nowhere else.
const ORGANISER = { email: "organiser@example.com", password: "local-test-only" };

const QR = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

async function send(url, method, body) {
    const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json", Authorization: "Bearer owner" }, // the emulators' admin token
        body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${method} ${url}: ${response.status} ${await response.text()}`);
    return response.json();
}

const setDocument = (path, fields) => send(
    `http://127.0.0.1:8080/v1/projects/demo-techfest/databases/(default)/documents/${path}`, "PATCH",
    { fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value === null ? { nullValue: null } : { stringValue: value }])) },
);

const { localId } = await send("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key",
    "POST", { ...ORGANISER, returnSecureToken: true });
await setDocument(`admins/${localId}`, { name: "Local organiser" });
await setDocument("zonals/mumbai", { name: "Mumbai", qr: QR });
await setDocument("zonals/delhi", { name: "Delhi", qr: null });
console.log(`Ready. Organiser: ${ORGANISER.email} / ${ORGANISER.password}`);
