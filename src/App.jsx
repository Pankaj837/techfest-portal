// @ts-nocheck

import React from "react";

// --- Firebase Imports ---

import { initializeApp } from "firebase/app";

import { getAuth, signInAnonymously, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";

import {

    getFirestore,

    collection,

    doc,
    getDoc,

    onSnapshot,

    addDoc,

    updateDoc,

    deleteDoc,

    query,

    serverTimestamp,

    where

} from "firebase/firestore";

import {

    getStorage,

    ref,

    uploadString,

    getDownloadURL,

    uploadBytes

} from "firebase/storage";

// --- Helper: Icon Components (as SVGs) ---

const IconPencil = () => ( <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg> );

const IconTrash = () => ( <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg> );

const IconPlus = () => ( <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg> );

const IconX = () => ( <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg> );

// --- Main App Component ---

export default function TechFestPortal() {

    // --- Firebase State ---

    const [db, setDb] = React.useState(null);

    const [storage, setStorage] = React.useState(null);

    const [isFirebaseReady, setIsFirebaseReady] = React.useState(false);

    // --- Form State ---

    const [firstName, setFirstName] = React.useState("");

    const [middleName, setMiddleName] = React.useState("");

    const [lastName, setLastName] = React.useState("");

    const [phone, setPhone] = React.useState("");

    const [gender, setGender] = React.useState("");

    const [email, setEmail] = React.useState("");

    const [address, setAddress] = React.useState("");

    const [selectedZonal, setSelectedZonal] = React.useState("");

    const [paymentProof, setPaymentProof] = React.useState(null);

    // --- Validation State ---

    const [errors, setErrors] = React.useState({});

    const [isLoading, setIsLoading] = React.useState(false);

    // --- Data from Firestore ---

    const [zonals, setZonals] = React.useState([]); // Admin data

    const [zonalsStatus, setZonalsStatus] = React.useState("loading"); // "loading" | "ready" | "error"

    const [currentZonalQR, setCurrentZonalQR] = React.useState(null);

    // --- UI State (Modals, Toasts) ---

    const [adminOpen, setAdminOpen] = React.useState(false);

    // --- Sign-in: visitors are anonymous; organisers sign in with email and password ---

    const [auth, setAuth] = React.useState(null);

    const [user, setUser] = React.useState(null);

    const [isAdmin, setIsAdmin] = React.useState(false);

    const [adminEmail, setAdminEmail] = React.useState("");

    const [adminPassword, setAdminPassword] = React.useState("");

    const [adminError, setAdminError] = React.useState("");

    const [editingZone, setEditingZone] = React.useState(null);

    const [zoneNameInput, setZoneNameInput] = React.useState("");

    const [zoneQRPreview, setZoneQRPreview] = React.useState(null);

    const [toastMessage, setToastMessage] = React.useState("");

    const [confirmModal, setConfirmModal] = React.useState({ isOpen: false, title: "", message: "", onConfirm: null });

    // The form's city list is the zonals organisers manage in the admin panel.
    const zonalAddresses = [...new Set(zonals.map((z) => z.name).filter((n) => typeof n === "string" && n))]
        .sort((a, b) => a.localeCompare(b));

    // Limits from firestore.rules and storage.rules, checked here so the form explains them.
    const MAX_ADDRESS = 500;

    const MAX_PROOF_BYTES = 5 * 1024 * 1024;

    const MAX_QR_BYTES = 2 * 1024 * 1024;

    const MAX_ZONAL_NAME = 60;

    React.useEffect(() => {

        try {

            const firebaseConfig = {
                apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
                authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
                projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
                storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
                messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
                appId: import.meta.env.VITE_FIREBASE_APP_ID,
                measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
            };

            if (!firebaseConfig.apiKey || firebaseConfig.apiKey === "YOUR_API_KEY") {

                alert("CRITICAL ERROR: Firebase is not configured.");

                return;

            }

            const app = initializeApp(firebaseConfig);

            const auth = getAuth(app);

            const firestore = getFirestore(app);

            const storageInstance = getStorage(app);

            setDb(firestore);

            setStorage(storageInstance);

            setAuth(auth);

            // Organisers are the users listed in /admins (see firestore.rules); everyone else is an anonymous visitor.
            onAuthStateChanged(auth, async (currentUser) => {
                if (!currentUser) {
                    signInAnonymously(auth).catch((error) => console.error("Anonymous sign-in failed:", error));
                    return;
                }
                setUser(currentUser);
                setIsFirebaseReady(true);
                if (currentUser.isAnonymous) {
                    setIsAdmin(false);
                    return;
                }
                try {
                    const entry = await getDoc(doc(firestore, "admins", currentUser.uid));
                    setIsAdmin(entry.exists());
                } catch {
                    setIsAdmin(false);
                }
            });

        } catch (error) { console.error("Error initializing Firebase:", error); }

    }, []);

    React.useEffect(() => {

        if (!isFirebaseReady || !db) return;

        const zonalsCollection = collection(db, "zonals");

        const q = query(zonalsCollection);

        const unsubscribe = onSnapshot(q, (querySnapshot) => {

            const zonalsData = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

            setZonals(zonalsData);

            setZonalsStatus("ready");

            // A zonal that was renamed or deleted can no longer be chosen.
            setSelectedZonal((current) => (zonalsData.some((z) => z.name === current) ? current : ""));

        }, (error) => {

            console.error("Error fetching zonals:", error);

            setZonalsStatus("error");

        });

        return () => unsubscribe();

    }, [isFirebaseReady, db]);

    React.useEffect(() => {

        setCurrentZonalQR(undefined); // undefined while loading, so the previous zone's QR is never shown under the new name

        setPaymentProof(null); // a proof belongs to the zone it was paid for

        if (!db || !selectedZonal) return;

        const q = query(collection(db, "zonals"), where("name", "==", selectedZonal));

        const unsubscribe = onSnapshot(q, (querySnapshot) => {

            if (!querySnapshot.empty) {

                setCurrentZonalQR(querySnapshot.docs[0].data().qr || null);

            } else {

                setCurrentZonalQR(null);

            }

        });

        return () => unsubscribe();

    }, [db, selectedZonal]);

    const validateAll = () => {

        const newErr = {};

        if (!firstName.trim()) newErr.firstName = "First name is required.";

        if (!lastName.trim()) newErr.lastName = "Last name is required.";

        if (phone.length !== 10) newErr.phone = "Enter exactly 10 digits.";

        if (!gender) newErr.gender = "Please select a gender.";

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) newErr.email = "Enter a valid email address.";

        if (address.trim().length > MAX_ADDRESS) newErr.address = `Address can be at most ${MAX_ADDRESS} characters.`;

        if (!selectedZonal) newErr.zonal = "Please select your zonal location.";

        else if (currentZonalQR === undefined) newErr.paymentProof = "The payment QR code is still loading. Please try again in a moment.";

        else if (!currentZonalQR) newErr.paymentProof = `Payment for ${selectedZonal} is not open yet (no payment QR code), so you cannot register for it right now.`;

        else if (!paymentProof) newErr.paymentProof = "Payment proof is required.";

        else if (!paymentProof.type.startsWith("image/")) newErr.paymentProof = "Payment proof must be an image file.";

        else if (paymentProof.size >= MAX_PROOF_BYTES) newErr.paymentProof = "Payment proof must be smaller than 5 MB.";

        setErrors(newErr);

        return Object.keys(newErr).length === 0;

    };

    const showToast = (message) => {

        setToastMessage(message);

        setTimeout(() => setToastMessage(""), 3000);

    };

    const handlePaymentProofUpload = (file) => {

        if (file) {

            setPaymentProof(file);

        }

    };

    const handleSubmit = async (e) => {

        e.preventDefault();

        if (!validateAll()) {

            showToast("Please fix the highlighted fields.");

            return;

        }

        setIsLoading(true);

        try {

            if (!user) {
                showToast("Still connecting, please try again in a moment.");
                return;
            }
            // Proofs go into the visitor's own folder and only organisers can read them (storage.rules),
            // so the registration stores the file's path, not a public download link.
            const safeName = paymentProof.name.replace(/[^A-Za-z0-9._-]/g, "_").slice(-100);
            const proofRef = ref(storage, `payment_proofs/${user.uid}/${Date.now()}-${safeName}`);
            await uploadBytes(proofRef, paymentProof, { contentType: paymentProof.type });

            await addDoc(collection(db, "registrations"), {

                firstName: firstName.trim(), middleName: middleName.trim(), lastName: lastName.trim(),

                phone, gender, email, address: address.trim(), zonalAddress: selectedZonal,

                paymentProofPath: proofRef.fullPath, uid: user.uid,

                createdAt: serverTimestamp(),

            });

            showToast("Registration successful!");

            setFirstName(""); setMiddleName(""); setLastName("");

            setPhone(""); setGender(""); setEmail(""); setAddress("");

            setSelectedZonal(""); setPaymentProof(null); setErrors({});

            document.getElementById('payment-proof-input').value = null;

        } catch (error) {

            console.error("Error submitting form:", error);

            showToast("Submission failed. Please try again.");

        } finally {

            setIsLoading(false);

        }

    };

    const openEditZoneModal = (zone) => {

        setEditingZone(zone);

        setZoneNameInput(zone.name);

        setZoneQRPreview(zone.qr || null);

    };

    const openAddZoneModal = () => {

        setEditingZone(null);

        setZoneNameInput("");

        setZoneQRPreview(null);

    };

    const saveZone = async () => {

        const nameTrim = zoneNameInput.trim();

        if (!nameTrim) return;

        if (nameTrim.length > MAX_ZONAL_NAME) {

            showToast(`Zonal name can be at most ${MAX_ZONAL_NAME} characters.`);

            return;

        }

        setIsLoading(true);

        try {

            let finalQrUrl = editingZone?.qr || null;

            if (zoneQRPreview && zoneQRPreview.startsWith('data:image')) {

                // "/" would make a sub-folder, which storage.rules does not allow under qrcodes/
                const storageRef = ref(storage, `qrcodes/${nameTrim.replace(/[\s/]+/g, '-')}-${Date.now()}`);

                const uploadResult = await uploadString(storageRef, zoneQRPreview, 'data_url');

                finalQrUrl = await getDownloadURL(uploadResult.ref);

            }

            const data = { name: nameTrim, qr: finalQrUrl };

            if (editingZone?.id) {

                await updateDoc(doc(db, "zonals", editingZone.id), data);

                showToast("Zonal updated.");

            } else {

                await addDoc(collection(db, 'zonals'), data);

                showToast("Zonal added.");

            }

            openAddZoneModal();

        } catch (error) {

            console.error("Error saving zone:", error);

            showToast("Could not save the zonal. Please try again.");

        } finally {

            setIsLoading(false);

        }

    };

    const handleDeleteZone = (zoneId) => {

        setConfirmModal({

            isOpen: true, title: "Delete Zone", message: "Are you sure? This cannot be undone.",

            onConfirm: async () => {

                try {

                    await deleteDoc(doc(db, "zonals", zoneId));

                    showToast("Zonal deleted.");

                } catch (error) {

                    console.error("Error deleting zone:", error);

                    showToast("Could not delete the zonal. Please try again.");

                }

                setConfirmModal({ isOpen: false });

            }

        });

    };

    const adminSignIn = async (e) => {
        e.preventDefault();
        setAdminError("");
        setIsLoading(true);
        try {
            await signInWithEmailAndPassword(auth, adminEmail.trim(), adminPassword);
            setAdminPassword("");
        } catch {
            setAdminError("Sign-in failed. Check the email and password.");
        } finally {
            setIsLoading(false);
        }
    };

    const adminSignOut = async () => {
        setAdminOpen(false);
        setIsAdmin(false);
        await signOut(auth); // onAuthStateChanged then signs the visitor in anonymously again
    };

    const handleQRUpload = (file) => {

        if (!file) return;

        if (!file.type.startsWith("image/") || file.size >= MAX_QR_BYTES) {

            showToast("The QR code must be an image smaller than 2 MB.");

            return;

        }

        const reader = new FileReader();

        reader.onload = (ev) => setZoneQRPreview(ev.target.result);

        reader.readAsDataURL(file);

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

                        <form onSubmit={handleSubmit} className="form-card" noValidate>

                            <fieldset className="form-section">

                                <legend>Personal Information</legend>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

                                    <InputField label="First Name*" maxLength={50} error={errors.firstName} value={firstName} onChange={(e) => setFirstName(e.target.value.replace(/[^A-Za-z]/g, ""))} />

                                    <InputField label="Middle Name" maxLength={50} value={middleName} onChange={(e) => setMiddleName(e.target.value.replace(/[^A-Za-z]/g, ""))} />

                                    <InputField label="Last Name*" maxLength={50} error={errors.lastName} value={lastName} onChange={(e) => setLastName(e.target.value.replace(/[^A-Za-z]/g, ""))} />

                                </div>

                            </fieldset>

                            <fieldset className="form-section">

                                <legend>Contact & Personal Details</legend>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

                                    <InputField label="Phone Number*" placeholder="10-digit mobile" error={errors.phone} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} />

                                    <div className="input-field">

                                        <label>Gender*</label>

                                        <select value={gender} onChange={(e) => setGender(e.target.value)} className={errors.gender ? 'has-error' : ''}>

                                            <option value="">-- Select --</option>

                                            <option value="Male">Male</option>

                                            <option value="Female">Female</option>

                                            <option value="Rather not Say">Rather not Say</option>

                                            <option value="Others">Others</option>

                                        </select>

                                        {errors.gender && <p className="error-text">{errors.gender}</p>}

                                    </div>

                                    <InputField label="Email Address*" type="email" placeholder="you@example.com" maxLength={254} error={errors.email} value={email} onChange={(e) => setEmail(e.target.value)} hint="Updates will be shared via this email." />

                                </div>

                            </fieldset>

                            <fieldset className="form-section">

                                <legend>Address</legend>

                                 <textarea value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Enter your full mailing address..." rows={4} maxLength={MAX_ADDRESS} className={errors.address ? 'has-error' : ''} />

                                 {errors.address && <p className="error-text">{errors.address}</p>}

                            </fieldset>

                            <fieldset className="form-section">

                                <legend>Zonal Details & Payment</legend>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">

                                    <div className="space-y-6">

                                        <div className="input-field">

                                            <label>Zonal Address*</label>

                                            <select value={selectedZonal} onChange={(e) => setSelectedZonal(e.target.value)} disabled={zonalAddresses.length === 0} className={errors.zonal ? 'has-error' : ''}>

                                                <option value="">{zonalsStatus === "loading" ? "Loading zones..." : zonalsStatus === "error" ? "Could not load zones" : zonalAddresses.length === 0 ? "No zones open yet" : "-- Select a Zone --"}</option>

                                                {zonalAddresses.map((zone) => <option key={zone} value={zone}>{zone}</option>)}

                                            </select>

                                            {errors.zonal && <p className="error-text">{errors.zonal}</p>}

                                        </div>

                                        {currentZonalQR && (

                                            <div className="input-field">

                                                <label>Upload Payment Proof*</label>

                                                <input id="payment-proof-input" type="file" accept="image/*" onChange={(e) => handlePaymentProofUpload(e.target.files[0])} className={errors.paymentProof ? 'has-error' : ''} />

                                            </div>

                                        )}

                                        {errors.paymentProof && <p className="error-text">{errors.paymentProof}</p>}

                                    </div>

                                    <div className="qr-container">

                                        {currentZonalQR ? (

                                            <>

                                                <img src={currentZonalQR} alt="Zonal QR Code" className="qr-code"/>

                                                <p>Scan to pay for {selectedZonal}</p>

                                            </>

                                        ) : (

                                            <div className="qr-placeholder">{!selectedZonal ? 'Select a zone to see QR code.' : currentZonalQR === undefined ? 'Loading QR code...' : `No payment QR code has been added for ${selectedZonal} yet, so registration for it is not open.`}</div>

                                        )}

                                    </div>

                                </div>

                            </fieldset>

                            <div className="form-footer">

                                 <button type="submit" disabled={isLoading} className="submit-button">{isLoading ? "Submitting..." : "Submit Registration"}</button>

                            </div>

                        </form>

                    </main>

                     <div className="text-center mt-8">

                        <button onClick={() => setAdminOpen(true)} className="admin-button">Manage Zonals (Admin)</button>

                    </div>

                </div>

            </div>

            {adminOpen && renderAdminModal()}

            {toastMessage && <Toast message={toastMessage} />}

            {confirmModal.isOpen && <ConfirmModal />}

            <style>{`

                @import url('https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700&family=Inter:wght@400;500&display=swap');

                body { background-color: #0a0519; }

                .portal-container {

                    min-height: 100vh; font-family: 'Inter', sans-serif;

                    background-image: radial-gradient(circle at 50% 0%, #1d1240, #0a0519 70%);

                    background-size: cover; background-position: center; background-attachment: fixed;

                    padding: 2rem 1rem;

                }

                header h1 { font-family: 'Orbitron', sans-serif; color: #e0e0ff; text-shadow: 0 0 5px #fff, 0 0 10px #fff, 0 0 15px #007bff, 0 0 20px #007bff; }

                header p { color: #a7a7ff; }

                .form-card {

                    background-color: rgba(20, 20, 30, 0.8); padding: 2.5rem; border-radius: 1.5rem;

                    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.4); border: 1px solid rgba(100, 100, 255, 0.2);

                    backdrop-filter: blur(10px);

                }

                .form-section { border-bottom: 1px solid rgba(100, 100, 255, 0.2); padding-bottom: 2rem; margin-bottom: 2rem; }

                .form-card > fieldset:last-of-type { border-bottom: none; margin-bottom: 0; }

                legend { font-size: 1.25rem; font-weight: 700; font-family: 'Orbitron', sans-serif; color: #e0e0ff; margin-bottom: 1.5rem; }

                .input-field label { display: block; font-weight: 500; color: #d1d5db; margin-bottom: 0.5rem; }

                input, select, textarea {

                    width: 100%; padding: 0.75rem 1rem; border-radius: 0.5rem;

                    border: 1px solid rgba(100, 100, 255, 0.3); background-color: rgba(10, 5, 25, 0.5);

                    transition: all 0.2s ease-in-out; color: #e0e0ff;

                }

                input:focus, select:focus, textarea:focus { outline: 2px solid transparent; outline-offset: 2px; border-color: #7c3aed; box-shadow: 0 0 0 2px rgba(124, 58, 237, 0.5); }

                input[type="file"] { padding: 0.5rem; }

                .light-panel { color: #0f172a; color-scheme: light; }
                .light-panel .input-field label { color: #334155; }
                .light-panel input { color: #0f172a; background-color: white; border-color: #cbd5e1; }
                .error-text { color: #f87171; font-size: 0.875rem; margin-top: 0.25rem; }

                .has-error { border-color: #f87171 !important; }

                .hint-text { color: #9ca3af; font-size: 0.75rem; margin-top: 0.25rem; }

                .qr-container { display: flex; flex-direction: column; align-items: center; justify-content: center; border: 2px dashed rgba(100, 100, 255, 0.3); border-radius: 1rem; padding: 1rem; min-height: 250px; text-align: center; color: #9ca3af; }

                .qr-code { width: 170px; height: 170px; object-fit: contain; border-radius: 0.5rem; background: white; padding: 5px; }

                .qr-container p { font-weight: 500; margin-top: 1rem; color: #d1d5db; }

                .form-footer { display: flex; justify-content: flex-end; padding-top: 1rem; }

                .submit-button {

                    background: linear-gradient(90deg, #7c3aed, #4f46e5); color: white;

                    font-family: 'Orbitron', sans-serif; font-weight: 700;

                    padding: 0.875rem 2rem; border-radius: 0.5rem; border: none;

                    box-shadow: 0 0 20px rgba(124, 58, 237, 0.5); transition: all 0.2s ease-in-out;

                }

                .submit-button:hover { transform: translateY(-3px) scale(1.05); box-shadow: 0 0 30px rgba(124, 58, 237, 0.8); }

                .submit-button:disabled { background: #374151; cursor: wait; box-shadow: none; }

                .admin-button { background-color: rgba(30, 30, 50, 0.5); color: white; border: 1px solid rgba(100, 100, 255, 0.3); padding: 0.5rem 1rem; border-radius: 0.5rem; font-weight: 500; transition: all 0.2s; }

                .admin-button:hover { background-color: rgba(50, 50, 70, 0.8); }

                @keyframes fade-in { from { opacity: 0; } to { opacity: 1; } } .animate-fade-in { animation: fade-in 0.2s ease-out; }

                @keyframes slide-in { from { transform: translateX(100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } } .animate-slide-in { animation: slide-in 0.3s ease-out forwards; }

            `}</style>

        </>

    );

    // Called as a function, not used as <Component />: a component defined inside App would be a new type on every
    // render, so React would remount it and the text fields would lose focus after each key press.
    function renderAdminModal() {

        if (!isAdmin) return renderAdminSignIn();

        return (

            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 animate-fade-in">

                <div className="light-panel bg-slate-50 rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col p-6 shadow-2xl">

                    <div className="flex justify-between items-center mb-4 pb-4 border-b">

                        <h2 className="text-xl font-bold">Manage Zonals</h2>

                        <button onClick={adminSignOut} className="ml-auto mr-2 px-3 py-1 text-sm border rounded-lg hover:bg-slate-200">Sign out</button>

                        <button onClick={() => { setAdminOpen(false); openAddZoneModal(); }} className="p-1 rounded-full hover:bg-slate-200"><IconX /></button>

                    </div>

                    <div className="grid md:grid-cols-2 gap-6 overflow-hidden flex-1">

                        <div className="flex flex-col">

                            <h3 className="font-semibold mb-2">Existing Zonals</h3>

                            <div className="space-y-2 overflow-y-auto pr-2 flex-1">

                                {zonals.map((z) => (

                                    <div key={z.id} className="flex items-center justify-between border rounded-lg p-3 bg-white shadow-sm">

                                        <div className="flex items-center gap-3">

                                            <div className="w-12 h-12 flex-shrink-0 flex items-center justify-center border rounded-md bg-slate-100 text-slate-500 text-xs">

                                                {z.qr ? <img src={z.qr} alt="qr" className="w-full h-full object-contain rounded-md" /> : "No QR"}

                                            </div>

                                            <div className="font-medium truncate">{z.name}</div>

                                        </div>

                                        <div className="flex gap-2">

                                            <button onClick={() => openEditZoneModal(z)} className="p-2 rounded border hover:bg-slate-100" title="Edit"><IconPencil /></button>

                                            <button onClick={() => handleDeleteZone(z.id)} className="p-2 rounded border hover:bg-red-50 text-red-600" title="Delete"><IconTrash /></button>

                                        </div>

                                    </div>

                                ))}

                            </div>

                        </div>

                        <div className="bg-white p-4 rounded-lg border flex flex-col">

                            <h3 className="font-semibold mb-2 flex items-center gap-2">

                                {editingZone ? <IconPencil /> : <IconPlus />}

                                {editingZone ? `Editing: ${editingZone.name}` : 'Add New Zonal'}

                            </h3>

                            <div className="space-y-4 mt-2">

                                <InputField label="Zonal Name (City)" maxLength={MAX_ZONAL_NAME} value={zoneNameInput} onChange={(e) => setZoneNameInput(e.target.value)} />

                                <div>

                                    <label className="block text-sm font-medium text-slate-700 mb-1">Payment QR Image</label>

                                    <input type="file" accept="image/*" onChange={(e) => handleQRUpload(e.target.files[0])} className="text-sm file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100" />

                                    {zoneQRPreview && <img src={zoneQRPreview} alt="preview" className="w-36 h-36 object-contain border rounded-lg mt-3" />}

                                </div>

                                <div className="flex gap-2 pt-2">

                                    <button onClick={saveZone} disabled={isLoading} className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 disabled:bg-indigo-300">{isLoading ? "Saving..." : "Save Zonal"}</button>

                                    <button onClick={openAddZoneModal} className="px-4 py-2 border rounded-lg font-semibold hover:bg-slate-100">Cancel</button>

                                </div>

                            </div>

                        </div>

                    </div>

                </div>

            </div>

        );

    }

    function renderAdminSignIn() {
        const signedInButNotAdmin = user && !user.isAnonymous;
        return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 animate-fade-in">
                <div className="light-panel bg-white rounded-xl max-w-sm w-full p-6 shadow-xl">
                    <div className="flex justify-between items-center mb-4">
                        <h2 className="text-lg font-bold">Organiser sign-in</h2>
                        <button onClick={() => setAdminOpen(false)} className="p-1 rounded-full hover:bg-slate-200"><IconX /></button>
                    </div>
                    {signedInButNotAdmin ? (
                        <div className="space-y-4">
                            <p className="text-sm text-slate-600">{user.email} is not an organiser account.</p>
                            <button onClick={adminSignOut} className="px-4 py-2 border rounded-lg font-semibold hover:bg-slate-100">Sign out</button>
                        </div>
                    ) : (
                        <form onSubmit={adminSignIn} className="space-y-4">
                            <InputField label="Email" type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} />
                            <InputField label="Password" type="password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} />
                            {adminError && <p className="error-text">{adminError}</p>}
                            <button type="submit" disabled={isLoading || !auth} className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 disabled:bg-indigo-300">{isLoading ? "Signing in..." : "Sign in"}</button>
                        </form>
                    )}
                </div>
            </div>
        );
    }

    function Toast({ message }) {

        return <div className="fixed top-5 right-5 z-50 bg-slate-900 text-white px-6 py-3 rounded-lg shadow-2xl animate-slide-in">{message}</div>

    }

    function ConfirmModal() {

        return (

            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 animate-fade-in">

                <div className="light-panel bg-white rounded-xl max-w-sm w-full p-6 shadow-xl">

                    <h3 className="text-lg font-bold">{confirmModal.title}</h3>

                    <p className="text-slate-600 mt-2 text-sm">{confirmModal.message}</p>

                    <div className="flex justify-end gap-3 mt-6">

                        <button onClick={() => setConfirmModal({ isOpen: false })} className="px-4 py-2 border rounded-lg font-semibold hover:bg-slate-100">Cancel</button>

                        <button onClick={confirmModal.onConfirm} className="px-4 py-2 bg-red-600 text-white rounded-lg font-semibold hover:bg-red-700">Confirm</button>

                    </div>

                </div>

            </div>

        );

    }

}

const InputField = ({ label, type = "text", placeholder, value, onChange, error, hint, maxLength }) => (

    <div className="input-field">

        <label>{label}</label>

        <input type={type} placeholder={placeholder || label.replace('*', '')} value={value} onChange={onChange} maxLength={maxLength} className={error ? 'has-error' : ''} />

        {error && <p className="error-text">{error}</p>}

        {hint && !error && <p className="hint-text">{hint}</p>}

    </div>

);
