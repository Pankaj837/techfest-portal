// @ts-nocheck

import React from "react";

import { flushSync } from "react-dom";

import { cleanName, cleanPhone, cleanUtr, isEmail, isName } from "./fields.js";

import { compressImage } from "./image.js";

import Confirmation from "./Confirmation.jsx";

import InputField from "./InputField.jsx";

// Limits from firestore.rules, checked here so the form explains them. Images are stored in Firestore as data
// URLs; the rules allow 250000 characters for a proof, and this target stays below that.
const MAX_ADDRESS = 500;

const PROOF_IMAGE = { maxSide: 1280, maxChars: 200000 };

const loadOrganiserPanel = () => import("./OrganiserPanel.jsx");

const OrganiserPanel = React.lazy(loadOrganiserPanel);

const Toast = ({ message }) => (

    <div className="fixed top-5 right-5 z-50 bg-slate-900 text-white px-6 py-3 rounded-lg shadow-2xl animate-slide-in">{message}</div>

);

// --- Main App Component ---

export default function TechFestPortal() {

    const [firebase, setFirebase] = React.useState(null); // the ./firebase.js module, once it has loaded

    // --- Form State ---

    const [firstName, setFirstName] = React.useState("");

    const [middleName, setMiddleName] = React.useState("");

    const [lastName, setLastName] = React.useState("");

    const [phone, setPhone] = React.useState("");

    const [gender, setGender] = React.useState("");

    const [email, setEmail] = React.useState("");

    const [address, setAddress] = React.useState("");

    const [selectedZonal, setSelectedZonal] = React.useState("");

    const [paymentProof, setPaymentProof] = React.useState(null); // compressed JPEG data URL

    const [isPreparingProof, setIsPreparingProof] = React.useState(false);

    const [proofError, setProofError] = React.useState(""); // why the last picked screenshot could not be used

    const proofInputRef = React.useRef(null);

    const proofPickRef = React.useRef(0); // bumped on every pick or reset, so a slow, stale compression is ignored

    const [utr, setUtr] = React.useState("");

    // --- Validation State ---

    const [errors, setErrors] = React.useState({});

    const [isLoading, setIsLoading] = React.useState(false);

    const [isSlow, setIsSlow] = React.useState(false); // submitting is taking so long that the connection may be down

    const [submitted, setSubmitted] = React.useState(null); // the saved registration that the confirmation shows

    // --- Data from Firestore ---

    const [zonals, setZonals] = React.useState([]); // Admin data

    const [zonalsStatus, setZonalsStatus] = React.useState("loading"); // "loading" | "ready" | "error"

    const [isClosed, setIsClosed] = React.useState(false); // organisers have closed registration

    // --- Sign-in: visitors get an anonymous account when they submit; organisers sign in with email and password in the organiser panel ---

    const [user, setUser] = React.useState(null);

    const [organiser, setOrganiser] = React.useState("no"); // is the user an organiser: "checking" | "yes" | "no" | "error"

    // --- UI State (organiser panel, toasts) ---

    const [panelMounted, setPanelMounted] = React.useState(false); // true once the panel has been opened

    const [adminOpen, setAdminOpen] = React.useState(false);

    const [isOpeningPanel, setIsOpeningPanel] = React.useState(false);

    const [toast, setToast] = React.useState(null); // { message, kind: "status" | "error" }

    const toastTimerRef = React.useRef(null);

    const formRef = React.useRef(null);

    const showToast = React.useCallback((message, kind = "status") => {

        clearTimeout(toastTimerRef.current); // so an earlier toast's timer does not remove this one too soon

        setToast({ message, kind });

        toastTimerRef.current = setTimeout(() => setToast(null), kind === "error" ? 6000 : 3000);

    }, []);

    // The form's city list is the zonals organisers manage in the admin panel.
    const zonalAddresses = [...new Set(zonals.map((z) => z.name).filter((n) => typeof n === "string" && n))]
        .sort((a, b) => a.localeCompare(b));

    React.useEffect(() => {

        let isActive = true;

        let unsubscribe;

        import("./firebase.js").then((module) => {

            if (!isActive) return;

            setFirebase(module);

            unsubscribe = module.watchSession(setUser, setOrganiser);

        }).catch((error) => {

            console.error("Error initializing Firebase:", error);

            if (isActive) setZonalsStatus("error");

        });

        return () => { isActive = false; unsubscribe?.(); };

    }, []);

    // A zonal without a payment QR code cannot be registered for yet.
    const currentZonalQR = zonals.find((z) => z.name === selectedZonal)?.qr || null;

    React.useEffect(() => firebase?.watchRegistrationClosed(setIsClosed), [firebase]);

    React.useEffect(() => {

        if (!firebase) return;

        return firebase.watchZonals((zonalsData) => {

            setZonals(zonalsData);

            setZonalsStatus("ready");

        }, (error) => {

            console.error("Error fetching zonals:", error);

            setZonalsStatus("error");

        });

    }, [firebase]);

    React.useEffect(() => {

        // A zonal that was renamed or deleted can no longer be chosen.
        if (zonalsStatus !== "ready" || !selectedZonal || zonals.some((z) => z.name === selectedZonal)) return;

        setSelectedZonal("");

        showToast(`The organisers changed or removed ${selectedZonal}. Please choose your zone again. If you have already paid, do not pay twice.`, "error");

    }, [zonals, zonalsStatus, selectedZonal, showToast]);

    React.useEffect(() => {

        if (!isLoading) return;

        // Without a connection the submission waits for one, for as long as the page stays open.
        const timer = setTimeout(() => setIsSlow(true), 15000);

        const warn = (e) => e.preventDefault();

        window.addEventListener("beforeunload", warn);

        return () => { clearTimeout(timer); setIsSlow(false); window.removeEventListener("beforeunload", warn); };

    }, [isLoading]);

    React.useEffect(() => {

        // A proof and its UTR belong to the zone they were paid for.
        proofPickRef.current += 1;

        setPaymentProof(null); setIsPreparingProof(false); setProofError(""); setUtr("");

        if (proofInputRef.current) proofInputRef.current.value = "";

    }, [selectedZonal]);

    // Shows the errors and moves focus to the first field that has one.
    const showErrors = (newErrors) => {

        flushSync(() => setErrors(newErrors)); // the fields must be marked as invalid before one can be looked up

        formRef.current.querySelector('[aria-invalid="true"]:not(:disabled)')?.focus();

    };

    const validateAll = () => {

        const newErr = {};

        if (!isName(firstName)) newErr.firstName = "First name is required.";

        if (!isName(lastName)) newErr.lastName = "Last name is required.";

        if (phone.length !== 10) newErr.phone = "Enter a 10-digit mobile number.";

        if (!gender) newErr.gender = "Please select a gender.";

        if (!isEmail(email.trim())) newErr.email = "Enter a valid email address.";

        if (address.trim().length > MAX_ADDRESS) newErr.address = `Address can be at most ${MAX_ADDRESS} characters.`;

        if (!selectedZonal) newErr.zonal = "Please select your zonal city.";

        else if (!currentZonalQR) newErr.paymentProof = `Payment for ${selectedZonal} is not open yet (no payment QR code), so you cannot register for it right now.`;

        else if (isPreparingProof) newErr.paymentProof = "Your payment screenshot is still being prepared. Please try again in a moment.";

        else if (!paymentProof) newErr.paymentProof = proofError || "A screenshot of your payment is required.";

        if (currentZonalQR && !/^\d{12}$/.test(utr)) newErr.utr = "Enter the 12-digit number from your payment app. It may be called UTR, UPI transaction ID, UPI Ref. No. or Bank reference ID.";

        showErrors(newErr);

        return Object.keys(newErr).length === 0;

    };

    const handlePaymentProofUpload = async (file) => {

        const pick = ++proofPickRef.current;

        setPaymentProof(null); setProofError("");

        setErrors((current) => ({ ...current, paymentProof: undefined }));

        if (!file) { setIsPreparingProof(false); return; }

        setIsPreparingProof(true);

        try {

            const dataUrl = await compressImage(file, PROOF_IMAGE);

            if (pick === proofPickRef.current) setPaymentProof(dataUrl);

        } catch (error) {

            if (pick !== proofPickRef.current) return;

            setProofError(error.message);

            setErrors((current) => ({ ...current, paymentProof: error.message }));

            if (proofInputRef.current) proofInputRef.current.value = "";

        } finally {

            if (pick === proofPickRef.current) setIsPreparingProof(false);

        }

    };

    const handleSubmit = async (e) => {

        e.preventDefault();

        if (user && !user.isAnonymous) {

            showToast("You are signed in with an organiser account. Sign out in the organiser panel to submit a registration.", "error");

            return;

        }

        if (!validateAll()) {

            showToast("Please fix the highlighted fields.", "error");

            return;

        }

        setIsLoading(true);

        try {

            await firebase.submitRegistration({

                firstName: firstName.trim(), middleName: middleName.trim(), lastName: lastName.trim(),

                phone, gender, email: email.trim(), address: address.trim(), zonalAddress: selectedZonal, utr,

            }, paymentProof);

            setSubmitted({ firstName: firstName.trim(), zonal: selectedZonal, utr });

            setFirstName(""); setMiddleName(""); setLastName("");

            setPhone(""); setGender(""); setEmail(""); setAddress("");

            setSelectedZonal(""); setPaymentProof(null); setUtr(""); setErrors({});

            if (proofInputRef.current) proofInputRef.current.value = "";

        } catch (error) {

            console.error("Error submitting form:", error);

            if (error instanceof firebase.RegistrationClosedError) {

                showToast("Registration has just been closed, so this was not saved. If you have already paid, contact the organisers.", "error");

            } else if (error?.code === "permission-denied") {

                // The rules give no reason; a UTR that is already taken is by far the likeliest one.
                const message = "This UPI transaction ID may already have been used for a registration, or it is invalid. Please check it. If it is correct, contact the organisers.";

                showErrors({ utr: message });

                showToast(message, "error");

            } else if (error?.code === "auth/too-many-requests") {

                showToast("Too many people are registering from this network right now. Please switch to mobile data or try again later.", "error");

            } else {

                showToast("Submission failed. Please try again.", "error");

            }

        } finally {

            setIsLoading(false);

        }

    };

    // The button that had the focus goes away with the confirmation, so the new form's first field takes it.
    const startAnother = () => {

        flushSync(() => setSubmitted(null));

        window.scrollTo(0, 0);

        formRef.current?.querySelector("input")?.focus({ preventScroll: true });

    };

    const openOrganiserPanel = async () => {

        setIsOpeningPanel(true);

        try {

            await loadOrganiserPanel();

            setPanelMounted(true);

            setAdminOpen(true);

        } catch (error) {

            console.error("Error loading the organiser panel:", error);

            showToast("Could not open the organiser panel. Please reload the page and try again.", "error");

        } finally {

            setIsOpeningPanel(false);

        }

    };

    return (

        <>

            <div className="portal-container">

                <div className="max-w-5xl mx-auto">

                    <header className="mb-8 text-center">

                        <h1 className="text-4xl md:text-5xl font-extrabold text-white tracking-tight">Techfest Hospitality Portal</h1>

                        <p className="text-indigo-200 mt-2 text-lg">Register now for an unparalleled experience.</p>

                    </header>

                    <main>

                        {submitted ? (

                            <Confirmation {...submitted} onAnother={startAnother} />

                        ) : (

                            <form ref={formRef} onSubmit={handleSubmit} className="form-card" noValidate>

                                {isClosed && <p role="status" className="closed-notice">Registration is closed right now. Please do not pay.</p>}

                                <fieldset className="form-section">

                                    <legend>Personal Information</legend>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

                                        <InputField label="First Name*" autoComplete="given-name" maxLength={50} error={errors.firstName} value={firstName} onChange={(e) => setFirstName(cleanName(e.target.value))} />

                                        <InputField label="Middle Name" autoComplete="additional-name" maxLength={50} value={middleName} onChange={(e) => setMiddleName(cleanName(e.target.value))} />

                                        <InputField label="Last Name*" autoComplete="family-name" maxLength={50} error={errors.lastName} value={lastName} onChange={(e) => setLastName(cleanName(e.target.value))} hint="If you have only one name, enter it here too." />

                                    </div>

                                </fieldset>

                                <fieldset className="form-section">

                                    <legend>Contact & Personal Details</legend>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

                                        <InputField label="Phone Number*" placeholder="10-digit mobile" autoComplete="tel-national" inputMode="numeric" error={errors.phone} value={phone} onChange={(e) => setPhone(cleanPhone(e.target.value))} />

                                        <SelectField label="Gender*" value={gender} onChange={(e) => setGender(e.target.value)} error={errors.gender}>

                                            <option value="">-- Select --</option>

                                            <option value="Male">Male</option>

                                            <option value="Female">Female</option>

                                            <option value="Rather not Say">Rather not Say</option>

                                            <option value="Others">Others</option>

                                        </SelectField>

                                        <InputField label="Email Address*" type="email" placeholder="you@example.com" autoComplete="email" maxLength={254} error={errors.email} value={email} onChange={(e) => setEmail(e.target.value)} hint="The organisers may use this email to contact you about your registration." />

                                    </div>

                                </fieldset>

                                <fieldset className="form-section">

                                    <legend id="address-legend">Address</legend>

                                     <textarea aria-labelledby="address-legend" aria-invalid={Boolean(errors.address)} aria-describedby={errors.address ? "address-error" : undefined} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Enter your full mailing address..." autoComplete="street-address" rows={4} maxLength={MAX_ADDRESS} className={errors.address ? 'has-error' : ''} />

                                     {errors.address && <p id="address-error" className="error-text">{errors.address}</p>}

                                </fieldset>

                                <fieldset className="form-section">

                                    <legend>Zonal Details & Payment</legend>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">

                                        <div className="space-y-6">

                                            {/* Without a payment QR code there is no screenshot field, so the payment error belongs to the chosen zone. */}
                                            <SelectField label="Zonal City*" value={selectedZonal} onChange={(e) => setSelectedZonal(e.target.value)} disabled={zonalAddresses.length === 0} error={errors.zonal} describedBy={errors.paymentProof && !currentZonalQR ? "payment-proof-error" : undefined}>

                                                <option value="">{zonalsStatus === "loading" ? "Loading zones..." : zonalsStatus === "error" ? "Could not load zones. Check your connection." : zonalAddresses.length === 0 ? "No zones open yet" : "-- Select a Zone --"}</option>

                                                {zonalAddresses.map((zone) => <option key={zone} value={zone}>{zone}</option>)}

                                            </SelectField>

                                            {currentZonalQR && (

                                                <div className="input-field">

                                                    <label htmlFor="payment-proof">Payment Screenshot*</label>

                                                    <input id="payment-proof" ref={proofInputRef} type="file" accept="image/*" onChange={(e) => handlePaymentProofUpload(e.target.files[0])} aria-required="true" aria-invalid={Boolean(errors.paymentProof)} aria-describedby={errors.paymentProof ? "payment-proof-error" : "payment-proof-hint"} className={errors.paymentProof ? 'has-error' : ''} />

                                                    {!errors.paymentProof && <p id="payment-proof-hint" aria-live="polite" className="hint-text">{isPreparingProof ? "Preparing screenshot..." : paymentProof ? "Screenshot ready." : "A screenshot of the payment confirmation in your payment app."}</p>}

                                                </div>

                                            )}

                                            {errors.paymentProof && <p id="payment-proof-error" role="alert" className="error-text">{errors.paymentProof}</p>}

                                            {currentZonalQR && (

                                                <InputField label="UPI Transaction ID (UTR)*" placeholder="12-digit UTR" autoComplete="off" inputMode="numeric" error={errors.utr} value={utr} onChange={(e) => setUtr(cleanUtr(e.target.value))} hint="12 digits. Your app may call it UTR, UPI transaction ID, UPI Ref. No. or Bank reference ID." />

                                            )}

                                        </div>

                                        <div className="qr-container" aria-live="polite">

                                            {isClosed ? (

                                                <div className="qr-placeholder">Registration is closed right now. Please do not pay.</div>

                                            ) : currentZonalQR ? (

                                                <>

                                                    <img src={currentZonalQR} alt="Zonal QR Code" className="qr-code"/>

                                                    <p>Scan to pay for {selectedZonal}</p>

                                                </>

                                            ) : (

                                                <div className="qr-placeholder">{!selectedZonal ? 'Select a zone to see QR code.' : `No payment QR code has been added for ${selectedZonal} yet, so registration for it is not open.`}</div>

                                            )}

                                        </div>

                                    </div>

                                </fieldset>

                                <div className="form-footer">

                                     <p role="status" className="hint-text mr-4">{isSlow ? "Still sending. Check your connection and keep this page open." : isClosed ? "Registration is closed right now." : ""}</p>

                                     <button type="submit" disabled={isLoading || isClosed} className="submit-button">{isLoading ? "Submitting..." : "Submit Registration"}</button>

                                </div>

                            </form>

                        )}

                    </main>

                     <div className="text-center mt-8">

                        <button onClick={openOrganiserPanel} aria-busy={isOpeningPanel} className="admin-button">{isOpeningPanel ? "Opening..." : "Organiser Panel"}</button>

                    </div>

                </div>

            </div>

            {panelMounted && (

                <React.Suspense fallback={null}>

                    <OrganiserPanel open={adminOpen} onClose={() => setAdminOpen(false)} user={user} organiser={organiser} onCheckAgain={() => firebase.checkOrganiser(user, setOrganiser)} zonals={zonals} isClosed={isClosed} showToast={showToast} />

                </React.Suspense>

            )}

            {/* The live regions are always on the page: screen readers only announce changes inside a region they already know. */}
            <div role="status">{toast?.kind === "status" && <Toast message={toast.message} />}</div>

            <div role="alert">{toast?.kind === "error" && <Toast message={toast.message} />}</div>

        </>

    );

}

const SelectField = ({ label, value, onChange, disabled, error, describedBy, children }) => {
    const id = React.useId();
    const errorId = `${id}-error`;
    return (
        <div className="input-field">
            <label htmlFor={id}>{label}</label>
            <select id={id} value={value} onChange={onChange} disabled={disabled} aria-required="true"
                aria-invalid={Boolean(error || describedBy)} aria-describedby={error ? errorId : describedBy} className={error ? 'has-error' : ''}>
                {children}
            </select>
            {error && <p id={errorId} className="error-text">{error}</p>}
        </div>
    );
};
