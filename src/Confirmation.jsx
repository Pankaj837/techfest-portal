import React from "react";

/** Shown in place of the form once a registration has been saved, until the visitor asks for a new form. */
export default function Confirmation({ firstName, zonal, utr, onAnother }) {
    const headingRef = React.useRef(null);

    // The submit button that had the focus is gone; moving it to the heading also makes screen readers read it.
    React.useEffect(() => {
        window.scrollTo(0, 0);
        headingRef.current?.focus({ preventScroll: true });
    }, []);

    return (
        <section aria-labelledby="confirmation-title" className="form-card text-center">
            <h2 id="confirmation-title" ref={headingRef} tabIndex={-1} className="confirmation-title">Registration received</h2>
            <p className="mt-6 text-lg text-gray-200">Thank you, {firstName}. We have your registration for <strong>{zonal}</strong>.</p>
            <p className="mt-2 text-gray-200">UTR: <strong>{utr}</strong></p>
            <p className="mt-6 font-semibold text-amber-300">Status: payment check pending</p>
            <p className="mt-2 text-gray-300 max-w-xl mx-auto">The organisers will match your UTR with the bank statement. Take a screenshot of this page for your records; it disappears when you close or refresh it.</p>
            <button type="button" onClick={onAnother} className="submit-button mt-8">Submit another registration</button>
        </section>
    );
}
