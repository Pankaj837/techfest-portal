// The organiser panel: sign-in, zonal management, registrations with search and CSV export, and the screenshot
// viewer. App.jsx loads this file only when someone opens the panel.

import React from "react";
import { sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { addDoc, collection, deleteDoc, doc, getDoc, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc,
    writeBatch } from "firebase/firestore";
import { csvFileName, registrationsCsv } from "./csv.js";
import { auth, db, registrationClosedRef } from "./firebase.js";
import { statusEmailLink } from "./email.js";
import { isEmail } from "./fields.js";
import { compressImage } from "./image.js";
import InputField from "./InputField.jsx";
import Modal from "./Modal.jsx";
import { ownsClaim } from "./registrations.js";

// Limits from firestore.rules, which allow 300000 characters for a QR data URL; this target stays below that.
const MAX_ZONAL_NAME = 60;
// It is much smaller because every visitor downloads every zonal's QR code.
const QR_IMAGE = { maxSide: 600, maxChars: 100000 };

const STATUS_FILTERS = [["", "All statuses"], ["pending", "Pending"], ["verified", "Verified"], ["rejected", "Rejected"]];

const STATUS_STYLES = {
    pending: "bg-amber-100 text-amber-800",
    verified: "bg-green-100 text-green-800",
    rejected: "bg-red-100 text-red-800",
};

const Icon = ({ size = 16, children }) => (
    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);

const IconPencil = () => <Icon><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></Icon>;

const IconTrash = () => <Icon><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></Icon>;

const IconPlus = () => <Icon><path d="M5 12h14"/><path d="M12 5v14"/></Icon>;

const IconX = () => <Icon size={20}><path d="M18 6 6 18"/><path d="m6 6 12 12"/></Icon>;

const CloseButton = ({ onClick }) => (
    <button onClick={onClick} aria-label="Close" className="p-1 rounded-full hover:bg-slate-200"><IconX /></button>
);

const StatusBadge = ({ status }) => (
    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${STATUS_STYLES[status] || "bg-slate-100 text-slate-700"}`}>{status || "unknown"}</span>
);

const fullName = (r) => [r.firstName, r.middleName, r.lastName].filter(Boolean).join(" ");

// Case-insensitive match of the organiser's search text against the name, phone, email and UTR.
const matchesSearch = (r, search) => {
    const needle = search.trim().toLowerCase();
    if (!needle) return true;
    return [fullName(r), r.phone, r.email, r.utr].some((field) => typeof field === "string" && field.toLowerCase().includes(needle));
};

// createdAt is a Firestore Timestamp; it is null for a moment while a new registration's server time is pending.
const formatTime = (timestamp) => (timestamp?.toDate ? timestamp.toDate().toLocaleString() : "");

/** Stays mounted while closed (open is false), so the chosen tab, search and filters are kept until it is reopened. */
export default function OrganiserPanel({ open, onClose, user, organiser, onCheckAgain, zonals, isClosed, showToast }) {
    const isAdmin = organiser === "yes";
    const [tab, setTab] = React.useState("zonals"); // "zonals" | "registrations"
    const [regSearch, setRegSearch] = React.useState("");
    const [regStatusFilter, setRegStatusFilter] = React.useState(""); // "" means all statuses
    const [regZonalFilter, setRegZonalFilter] = React.useState(""); // "" means all zonals

    // Read from the first time the tab is opened until sign-out, not on every visit to the tab: each new listener reads
    // every registration again, and the free plan allows 50,000 reads a day.
    const [wantsRegistrations, setWantsRegistrations] = React.useState(false);
    const [registrations, setRegistrations] = React.useState([]);
    const [regLoad, setRegLoad] = React.useState("loading"); // "loading" | "ready" | "error"

    React.useEffect(() => {
        if (!isAdmin || !wantsRegistrations) return;
        return onSnapshot(query(collection(db, "registrations"), orderBy("createdAt", "desc")), (snapshot) => {
            if (snapshot.empty && snapshot.metadata.fromCache) return; // no connection yet, which is not "no registrations"
            setRegistrations(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
            setRegLoad("ready");
        }, (error) => {
            console.error("Error fetching registrations:", error);
            setRegLoad("error");
            setWantsRegistrations(false);
        });
    }, [isAdmin, wantsRegistrations]);

    const openRegistrations = () => {
        setTab("registrations");
        if (!wantsRegistrations) setRegLoad("loading");
        setWantsRegistrations(true);
    };

    const clearFilters = () => { setRegSearch(""); setRegStatusFilter(""); setRegZonalFilter(""); };

    const handleSignOut = async () => {
        onClose();
        clearFilters();
        setTab("zonals");
        setWantsRegistrations(false);
        setRegistrations([]);
        await signOut(auth);
    };

    if (!open) return null;

    if (!isAdmin) return <SignIn user={user} organiser={organiser} onCheckAgain={onCheckAgain} onClose={onClose} onSignOut={handleSignOut} />;

    return (
        <Modal labelledBy="organiser-panel-title" onClose={onClose} className="bg-slate-50 max-w-6xl 2xl:max-w-7xl max-h-[90vh] flex flex-col p-4 md:p-6 shadow-2xl">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-4 pb-4 border-b">
                <h2 id="organiser-panel-title" className="text-xl font-bold mr-4">Organiser Panel</h2>
                <div className="flex gap-1 rounded-lg bg-slate-200 p-1 text-sm">
                    {[["zonals", "Zonals", () => setTab("zonals")], ["registrations", "Registrations", openRegistrations]].map(([value, label, onClick]) => (
                        <button key={value} onClick={onClick} aria-pressed={tab === value} className={`px-3 py-1 rounded-md font-semibold ${tab === value ? "bg-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{label}</button>
                    ))}
                </div>
                <button onClick={handleSignOut} className="ml-auto mr-2 px-3 py-1 text-sm border rounded-lg hover:bg-slate-200">Sign out</button>
                <CloseButton onClick={onClose} />
            </div>
            <Zonals hidden={tab !== "zonals"} zonals={zonals} showToast={showToast} />
            {tab === "registrations" && (
                <Registrations registrations={registrations} status={regLoad} onRetry={openRegistrations} isClosed={isClosed} zonals={zonals} showToast={showToast} search={regSearch} setSearch={setRegSearch}
                    statusFilter={regStatusFilter} setStatusFilter={setRegStatusFilter}
                    zonalFilter={regZonalFilter} setZonalFilter={setRegZonalFilter} clearFilters={clearFilters} />
            )}
        </Modal>
    );
}

const signInMessage = (error, fallback) => ({
    "auth/network-request-failed": "No connection. Check your internet and try again.",
    "auth/too-many-requests": "Too many tries. Wait a few minutes and try again.",
    "auth/quota-exceeded": "Too many tries. Wait a few minutes and try again.",
})[error?.code] ?? fallback;

function SignIn({ user, organiser, onCheckAgain, onClose, onSignOut }) {
    const [email, setEmail] = React.useState("");
    const [password, setPassword] = React.useState("");
    const [error, setError] = React.useState("");
    const [notice, setNotice] = React.useState("");
    const [isLoading, setIsLoading] = React.useState(false);

    const handleReset = async () => {
        setNotice("");
        if (!isEmail(email.trim())) {
            setError("Enter your organiser email above first, then choose \"Forgot password?\" again.");
            return;
        }
        setError("");
        setIsLoading(true);
        try {
            // The answer is the same for an unknown address, so it does not tell anyone who has an account.
            await sendPasswordResetEmail(auth, email.trim()).catch((error) => {
                if (error?.code !== "auth/user-not-found") throw error;
            });
            setNotice(`If ${email.trim()} has an account, a reset link is on its way. Check the spam folder too.`);
        } catch (error) {
            console.error("Error sending the password reset email:", error);
            setError(signInMessage(error, "Could not send the reset email. Please try again."));
        } finally {
            setIsLoading(false);
        }
    };

    const handleSignIn = async (e) => {
        e.preventDefault();
        setError("");
        setNotice("");
        setIsLoading(true);
        try {
            await signInWithEmailAndPassword(auth, email.trim(), password);
            setPassword("");
        } catch (error) {
            setError(signInMessage(error, "Sign-in failed. Check the email and password."));
        } finally {
            setIsLoading(false);
        }
    };

    const signedInButNotAdmin = user && !user.isAnonymous;

    return (
        <Modal labelledBy="organiser-sign-in-title" onClose={onClose} className="bg-white max-w-sm p-6 shadow-xl">
            <div className="flex justify-between items-center mb-4">
                <h2 id="organiser-sign-in-title" className="text-lg font-bold">Organiser sign-in</h2>
                <CloseButton onClick={onClose} />
            </div>
            {signedInButNotAdmin ? (
                <div className="space-y-4">
                    <p role="status" className="text-sm text-slate-600">{organiser === "checking" ? "Checking your account..."
                        : organiser === "error" ? "Could not check your account. Check your connection and try again."
                        : `${user.email} is not an organiser account.`}</p>
                    {organiser === "error" && <button onClick={onCheckAgain} className="mr-2 px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700">Try again</button>}
                    <button onClick={onSignOut} className="px-4 py-2 border rounded-lg font-semibold hover:bg-slate-100">Sign out</button>
                </div>
            ) : (
                <form onSubmit={handleSignIn} className="space-y-4">
                    <InputField label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
                    <InputField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                    {error && <p role="alert" className="error-text">{error}</p>}
                    <p role="status" className="text-sm text-slate-600 empty:hidden">{notice}</p>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <button type="submit" disabled={isLoading} className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 disabled:bg-indigo-300">{isLoading ? "Please wait..." : "Sign in"}</button>
                        <button type="button" onClick={handleReset} disabled={isLoading} className="text-sm text-indigo-700 underline hover:text-indigo-900">Forgot password?</button>
                    </div>
                </form>
            )}
        </Modal>
    );
}

// Hidden instead of unmounted on the other tab, so a half-finished edit is still there afterwards.
function Zonals({ hidden, zonals, showToast }) {
    const [editingZone, setEditingZone] = React.useState(null);
    const [name, setName] = React.useState("");
    const [qrPreview, setQRPreview] = React.useState(null);
    const [isPreparingQR, setIsPreparingQR] = React.useState(false);
    const qrPickRef = React.useRef(0); // so a QR image that finishes late cannot end up on another zonal
    const [isSaving, setIsSaving] = React.useState(false);
    const [zoneToDelete, setZoneToDelete] = React.useState(null);
    const qrInputId = React.useId();
    const qrInputRef = React.useRef(null);

    const editZone = (zone) => {
        qrPickRef.current += 1;
        setIsPreparingQR(false);
        setEditingZone(zone);
        setName(zone?.name ?? "");
        setQRPreview(zone?.qr || null);
        qrInputRef.current.value = ""; // otherwise picking the same file for the next zonal would do nothing
    };

    const saveZone = async () => {
        const nameTrim = name.trim();
        if (!nameTrim) return;
        if (nameTrim.length > MAX_ZONAL_NAME) {
            showToast(`Zonal name can be at most ${MAX_ZONAL_NAME} characters.`, "error");
            return;
        }
        // The form shows one entry per name, so with two of the same name it could show the wrong QR code.
        if (zonals.some((z) => z.id !== editingZone?.id && z.name?.trim().toLowerCase() === nameTrim.toLowerCase())) {
            showToast(`${nameTrim} already exists. Edit that zonal instead.`, "error");
            return;
        }
        // firestore.rules only accept a data URL here; a QR saved as a link elsewhere has to be uploaded again.
        if (qrPreview && !qrPreview.startsWith("data:image/")) {
            showToast("Please upload the QR image again before saving.", "error");
            return;
        }
        setIsSaving(true);
        try {
            if (editingZone) {
                // Only what was changed here, so a QR code that another organiser has replaced meanwhile is kept.
                const changes = {};
                if (nameTrim !== editingZone.name) changes.name = nameTrim;
                if (qrPreview !== (editingZone.qr || null)) changes.qr = qrPreview;
                if (Object.keys(changes).length > 0) await updateDoc(doc(db, "zonals", editingZone.id), changes);
                showToast("Zonal updated.");
            } else {
                await addDoc(collection(db, "zonals"), { name: nameTrim, qr: qrPreview });
                showToast("Zonal added.");
            }
            editZone(null);
        } catch (error) {
            console.error("Error saving zone:", error);
            showToast("Could not save the zonal. Please try again.", "error");
        } finally {
            setIsSaving(false);
        }
    };

    const deleteZone = async () => {
        try {
            await deleteDoc(doc(db, "zonals", zoneToDelete.id));
            showToast("Zonal deleted.");
        } catch (error) {
            console.error("Error deleting zone:", error);
            showToast("Could not delete the zonal. Please try again.", "error");
        }
        setZoneToDelete(null);
    };

    const handleQRUpload = async (input) => {
        const file = input.files[0];
        if (!file) return;
        const pick = ++qrPickRef.current;
        setIsPreparingQR(true);
        try {
            const image = await compressImage(file, QR_IMAGE);
            if (pick === qrPickRef.current) setQRPreview(image);
        } catch (error) {
            if (pick !== qrPickRef.current) return;
            showToast(error.message, "error");
            input.value = "";
        } finally {
            if (pick === qrPickRef.current) setIsPreparingQR(false);
        }
    };

    return (
        <div className={`${hidden ? "hidden" : "grid"} md:grid-cols-2 gap-6 flex-1 min-h-0 overflow-y-auto md:overflow-hidden`}>
            <div className="flex flex-col md:min-h-0">
                <h3 className="font-semibold mb-2">Existing Zonals</h3>
                <div className="space-y-2 md:overflow-y-auto md:min-h-0 pr-2 flex-1">
                    {zonals.map((z) => (
                        <div key={z.id} className="flex items-center justify-between border rounded-lg p-3 bg-white shadow-sm">
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 flex-shrink-0 flex items-center justify-center border rounded-md bg-slate-100 text-slate-600 text-xs">
                                    {z.qr ? <img src={z.qr} alt={`Payment QR code for ${z.name}`} className="w-full h-full object-contain rounded-md" /> : "No QR"}
                                </div>
                                <div className="font-medium truncate">{z.name}</div>
                            </div>
                            <div className="flex gap-2">
                                <button onClick={() => editZone(z)} className="p-2 rounded border hover:bg-slate-100" title="Edit" aria-label={`Edit ${z.name}`}><IconPencil /></button>
                                <button onClick={() => setZoneToDelete(z)} className="p-2 rounded border hover:bg-red-50 text-red-600" title="Delete" aria-label={`Delete ${z.name}`}><IconTrash /></button>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
            <div className="bg-white p-4 rounded-lg border flex flex-col md:min-h-0 md:overflow-y-auto">
                <h3 className="font-semibold mb-2 flex items-center gap-2">
                    {editingZone ? <IconPencil /> : <IconPlus />}
                    {editingZone ? `Editing: ${editingZone.name}` : "Add New Zonal"}
                </h3>
                <div className="space-y-4 mt-2">
                    <InputField label="Zonal Name (City)" maxLength={MAX_ZONAL_NAME} value={name} onChange={(e) => setName(e.target.value)} />
                    <div>
                        <label htmlFor={qrInputId} className="block text-sm font-medium text-slate-700 mb-1">Payment QR Image</label>
                        <input id={qrInputId} ref={qrInputRef} type="file" accept="image/*" onChange={(e) => handleQRUpload(e.target)} className="text-sm file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100" />
                        {isPreparingQR && <p className="text-sm text-slate-500 mt-2">Preparing image...</p>}
                        {qrPreview && <img src={qrPreview} alt="Preview of the payment QR code" className="w-36 h-36 object-contain border rounded-lg mt-3" />}
                    </div>
                    <div className="flex gap-2 pt-2">
                        <button onClick={saveZone} disabled={isSaving || isPreparingQR} className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 disabled:bg-indigo-300">{isSaving ? "Saving..." : "Save Zonal"}</button>
                        <button onClick={() => editZone(null)} className="px-4 py-2 border rounded-lg font-semibold hover:bg-slate-100">Cancel</button>
                    </div>
                </div>
            </div>
            {zoneToDelete && (
                <Modal labelledBy="delete-zone-title" describedBy="delete-zone-message" onClose={() => setZoneToDelete(null)} className="bg-white max-w-sm p-6 shadow-xl">
                    <h3 id="delete-zone-title" className="text-lg font-bold">Delete Zone</h3>
                    <p id="delete-zone-message" className="text-slate-600 mt-2 text-sm">Are you sure? This cannot be undone.</p>
                    <div className="flex justify-end gap-3 mt-6">
                        <button onClick={() => setZoneToDelete(null)} className="px-4 py-2 border rounded-lg font-semibold hover:bg-slate-100">Cancel</button>
                        <button onClick={deleteZone} className="px-4 py-2 bg-red-600 text-white rounded-lg font-semibold hover:bg-red-700">Confirm</button>
                    </div>
                </Modal>
            )}
        </div>
    );
}

function Registrations({ registrations, status, onRetry, isClosed, zonals, showToast, search, setSearch, statusFilter, setStatusFilter, zonalFilter, setZonalFilter, clearFilters }) {
    const [toDelete, setToDelete] = React.useState(null);
    const [isTogglingClosed, setIsTogglingClosed] = React.useState(false);
    const [updatingId, setUpdatingId] = React.useState(null);
    // Rows marked while a status filter is on stay until the filter changes; otherwise the next person's buttons would
    // jump under the pointer.
    const [keptIds, setKeptIds] = React.useState([]);
    const [proofView, setProofView] = React.useState(null); // { id, name, utr, loading | image | error } while the screenshot modal is open

    const toggleClosed = async () => {
        setIsTogglingClosed(true);
        try {
            if (isClosed) await deleteDoc(registrationClosedRef);
            else await setDoc(registrationClosedRef, { closedAt: serverTimestamp() });
            showToast(isClosed ? "Registration is open." : "Registration is closed.");
        } catch (error) {
            console.error("Error opening or closing registration:", error);
            showToast("Could not change whether registration is open. Please try again.", "error");
        } finally {
            setIsTogglingClosed(false);
        }
    };

    const openOrClosed = (
        <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
            <span>Registration is <strong>{isClosed ? "closed" : "open"}</strong>.</span>
            <button onClick={toggleClosed} disabled={isTogglingClosed} className="px-3 py-1 border rounded-lg hover:bg-slate-100">{isClosed ? "Open registration" : "Close registration"}</button>
        </div>
    );

    if (status === "loading") return <p className="text-sm text-slate-500">Loading registrations...</p>;

    if (status === "error") return (
        <div role="alert" className="text-sm text-red-600">
            <p>Could not load registrations.</p>
            <button onClick={onRetry} className="mt-2 px-3 py-1 border rounded-lg hover:bg-slate-100">Try again</button>
        </div>
    );

    if (registrations.length === 0) return <div>{openOrClosed}<p className="text-sm text-slate-500">No registrations yet.</p></div>;

    // Zonals that were renamed or deleted since still appear, so their registrations can be found.
    const zonalOptions = [...new Set([...zonals.map((z) => z.name), ...registrations.map((r) => r.zonalAddress)].filter((n) => typeof n === "string" && n))]
        .sort((a, b) => a.localeCompare(b));

    // The registrations the organiser's search and filters leave, for the list and its count.
    const shown = registrations.filter((r) => (!statusFilter || r.status === statusFilter || keptIds.includes(r.id))
        && (!zonalFilter || r.zonalAddress === zonalFilter)
        && matchesSearch(r, search));

    const pendingCount = registrations.filter((r) => r.status === "pending").length;

    const downloadCsv = () => {
        const rows = shown.filter((r) => !statusFilter || r.status === statusFilter);
        const blob = new Blob([registrationsCsv(rows)], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = csvFileName();
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 0);
        showToast(`Downloaded ${rows.length} registration${rows.length === 1 ? "" : "s"}.`);
    };

    const updateStatus = async (registration, newStatus) => {
        if (updatingId === registration.id || registration.status === newStatus) return;
        setUpdatingId(registration.id);
        setKeptIds((ids) => [...ids, registration.id]);
        try {
            await updateDoc(doc(db, "registrations", registration.id), { status: newStatus });
            showToast(`${fullName(registration)} marked as ${newStatus}.`);
        } catch (error) {
            console.error("Error updating registration:", error);
            showToast("Could not update the registration. Please try again.", "error");
        } finally {
            setUpdatingId(null);
        }
    };

    // Deletes the registration, its proof and its UTR claim together, which also frees the UTR for a corrected
    // registration. The claim is deleted only if it still belongs to this registration (see registrations.js).
    const deleteRegistration = async () => {
        const registration = toDelete;
        try {
            const batch = writeBatch(db);
            batch.delete(doc(db, "registrations", registration.id));
            batch.delete(doc(db, "payment_proofs", registration.id));
            if (typeof registration.utr === "string") {
                const claimRef = doc(db, "utrs", registration.utr);
                const claim = await getDoc(claimRef);
                if (ownsClaim(registration, claim.data())) batch.delete(claimRef);
            }
            await batch.commit();
            showToast("Registration deleted.");
        } catch (error) {
            console.error("Error deleting registration:", error);
            showToast("Could not delete the registration. Please try again.", "error");
        }
        setToDelete(null);
    };

    const openProof = async (registration) => {
        const id = registration.id;
        const view = { id, name: fullName(registration), utr: registration.utr };
        setProofView({ ...view, loading: true });
        // Ignore the answer if the modal was closed or another screenshot was opened meanwhile.
        const show = (next) => setProofView((current) => (current?.id === id ? next : current));
        try {
            const proof = await getDoc(doc(db, "payment_proofs", id));
            show(proof.exists()
                ? { ...view, image: proof.data().image }
                : { ...view, error: "No payment screenshot was found for this registration." });
        } catch (error) {
            console.error("Error loading payment proof:", error);
            show(null);
            showToast("Could not load the payment screenshot.", "error");
        }
    };

    // aria-disabled instead of disabled: a disabled button would drop keyboard focus as soon as it is used.
    const renderStatusButton = (r, newStatus, label, colours) => (
        <button onClick={() => updateStatus(r, newStatus)} aria-disabled={updatingId === r.id || r.status === newStatus} aria-label={`${label}: ${fullName(r)}`}
            className={`px-2 py-1 rounded-lg border ${colours} aria-disabled:opacity-40 aria-disabled:hover:bg-transparent aria-disabled:cursor-default`}>{label}</button>
    );

    // Opens the organiser's own email app; only for registrations whose payment has been checked.
    const renderEmailLink = (r) => {
        const link = statusEmailLink(r);
        return link && <a href={link} aria-label={`Email participant: ${fullName(r)}`} className="px-2 py-1 border rounded-lg hover:bg-slate-100">Email participant</a>;
    };

    const renderActions = (r, className) => (
        <div className={className}>
            <button onClick={() => openProof(r)} aria-label={`View screenshot: ${fullName(r)}`} className="px-2 py-1 border rounded-lg hover:bg-slate-100">View screenshot</button>
            {renderStatusButton(r, "verified", "Mark verified", "border-green-600 text-green-700 hover:bg-green-50")}
            {renderStatusButton(r, "rejected", "Mark rejected", "border-red-600 text-red-700 hover:bg-red-50")}
            {renderEmailLink(r)}
            <button onClick={() => setToDelete(r)} aria-label={`Delete registration: ${fullName(r)}`} className="px-2 py-1 border rounded-lg hover:bg-slate-100">Delete</button>
        </div>
    );

    return (
        // The padding, cancelled by the margin, leaves room for the focus rings that overflow-hidden would cut off.
        <div className="flex flex-col overflow-hidden flex-1 min-h-0 p-1 -m-1">
            {openOrClosed}
            <div className="grid grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 mb-2">
                {/* Escape first clears the search, as browsers do in a search field, and only then closes the panel. */}
                <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && search) e.stopPropagation(); }} placeholder="Search name, phone, email or UTR" aria-label="Search registrations" className="col-span-2 lg:col-span-1" />
                <select value={statusFilter} onChange={(e) => { setKeptIds([]); setStatusFilter(e.target.value); }} aria-label="Filter by status" className="min-w-0">
                    {STATUS_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <select value={zonalFilter} onChange={(e) => setZonalFilter(e.target.value)} aria-label="Filter by zonal" className="min-w-0">
                    <option value="">All zonals</option>
                    {zonalOptions.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
                </select>
                <button onClick={downloadCsv} disabled={shown.length === 0} className="col-span-2 lg:col-span-1 px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 disabled:bg-indigo-300 whitespace-nowrap">Download CSV</button>
            </div>
            <p role="status" className="text-sm text-slate-500 mb-2">{shown.length} of {registrations.length} registration{registrations.length === 1 ? "" : "s"}, newest first. {pendingCount} pending in total.</p>
            {shown.length === 0 ? (
                <div className="border rounded-lg bg-white p-6 text-center text-sm text-slate-600">
                    <p>No registrations match the search and filters.</p>
                    <button onClick={() => { setKeptIds([]); clearFilters(); }} className="mt-3 px-3 py-1 border rounded-lg hover:bg-slate-100">Clear filters</button>
                </div>
            ) : (
                <>
                    {/* Phones get one card per registration, so nothing has to be scrolled sideways. */}
                    <div className="md:hidden overflow-y-auto flex-1 min-h-0 space-y-2">
                        {shown.map((r) => (
                            <div key={r.id} className="border rounded-lg bg-white p-3 shadow-sm">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="font-medium break-words min-w-0">{fullName(r)}</div>
                                    <StatusBadge status={r.status} />
                                </div>
                                <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
                                    {[["Phone", r.phone], ["Email", r.email], ["Zonal", r.zonalAddress], ["UTR", r.utr], ["Created", formatTime(r.createdAt)]].map(([label, value]) => (
                                        <React.Fragment key={label}>
                                            <dt className="text-slate-500">{label}</dt>
                                            <dd className={`break-all ${label === "UTR" ? "font-mono" : ""}`}>{value}</dd>
                                        </React.Fragment>
                                    ))}
                                </dl>
                                {renderActions(r, "mt-3 flex flex-wrap gap-2")}
                            </div>
                        ))}
                    </div>
                    <div className="hidden md:block overflow-auto flex-1 min-h-0 border rounded-lg bg-white">
                        <table className="min-w-full text-sm">
                            <thead className="bg-slate-100 text-left text-slate-600 sticky top-0">
                                <tr>
                                    {["Name", "Phone", "Email", "Zonal", "UTR", "Status", "Created"].map((h) => <th key={h} scope="col" className="px-3 py-2 font-semibold whitespace-nowrap">{h}</th>)}
                                    <th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {shown.map((r) => (
                                    <tr key={r.id} className="align-top">
                                        <td className="px-3 py-2 font-medium">{fullName(r)}</td>
                                        <td className="px-3 py-2 whitespace-nowrap">{r.phone}</td>
                                        <td className="px-3 py-2 break-all">{r.email}</td>
                                        <td className="px-3 py-2">{r.zonalAddress}</td>
                                        <td className="px-3 py-2 font-mono whitespace-nowrap">{r.utr}</td>
                                        <td className="px-3 py-2"><StatusBadge status={r.status} /></td>
                                        <td className="px-3 py-2 whitespace-nowrap text-slate-500">{formatTime(r.createdAt)}</td>
                                        <td className="px-3 py-2">{renderActions(r, "flex gap-2 whitespace-nowrap")}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
            {toDelete && (
                <Modal labelledBy="delete-registration-title" describedBy="delete-registration-message" onClose={() => setToDelete(null)} className="bg-white max-w-sm p-6 shadow-xl">
                    <h3 id="delete-registration-title" className="text-lg font-bold">Delete registration</h3>
                    <p id="delete-registration-message" className="text-slate-600 mt-2 text-sm">This deletes the registration of {fullName(toDelete)} and its payment screenshot, and lets UTR {toDelete.utr} be used again. It cannot be undone.</p>
                    <div className="flex justify-end gap-3 mt-6">
                        <button onClick={() => setToDelete(null)} className="px-4 py-2 border rounded-lg font-semibold hover:bg-slate-100">Cancel</button>
                        <button onClick={deleteRegistration} className="px-4 py-2 bg-red-600 text-white rounded-lg font-semibold hover:bg-red-700">Delete</button>
                    </div>
                </Modal>
            )}
            {proofView && (
                <Modal labelledBy="proof-title" describedBy="proof-details" onClose={() => setProofView(null)} closeOnBackdrop backdrop="bg-black/70" className="bg-white max-w-2xl max-h-[90vh] flex flex-col p-6 shadow-2xl">
                    <div className="flex justify-between items-start mb-4">
                        <div>
                            <h3 id="proof-title" className="text-lg font-bold">Payment screenshot</h3>
                            <p id="proof-details" className="text-sm text-slate-600">{proofView.name} - UTR <span className="font-mono">{proofView.utr}</span></p>
                        </div>
                        <CloseButton onClick={() => setProofView(null)} />
                    </div>
                    <div className="overflow-auto flex-1 flex items-center justify-center bg-slate-100 rounded-lg min-h-[200px]">
                        {proofView.loading ? <p className="text-sm text-slate-600">Loading...</p>
                            : proofView.error ? <p className="text-sm text-slate-600 p-4">{proofView.error}</p>
                            : <img src={proofView.image} alt={`Payment screenshot from ${proofView.name}`} className="max-w-full h-auto" />}
                    </div>
                </Modal>
            )}
        </div>
    );
}
