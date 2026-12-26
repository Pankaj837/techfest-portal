import React from "react";

const FOCUSABLE = "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)";

// Dialogs are stacked in document order, so the last one is on top.
const topDialog = () => [...document.querySelectorAll('[role="dialog"]')].at(-1);

/**
 * A modal dialog: takes focus when it opens, keeps it inside, closes on Escape and gives focus back when it closes.
 * labelledBy is the id of its heading.
 */
export default function Modal({ labelledBy, describedBy, onClose, closeOnBackdrop = false, backdrop = "bg-black/60", className, children }) {
    const dialogRef = React.useRef(null);
    const onCloseRef = React.useRef(onClose);
    React.useEffect(() => { onCloseRef.current = onClose; });

    React.useEffect(() => {
        const dialog = dialogRef.current;
        const opener = document.activeElement;
        dialog.focus();

        const onKeyDown = (e) => {
            if (topDialog() !== dialog) return;
            if (e.key === "Escape") {
                onCloseRef.current();
            } else if (e.key === "Tab") {
                // Some controls are hidden at this screen size and cannot take focus.
                const controls = [...dialog.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
                const active = document.activeElement;
                if (e.shiftKey && (active === controls[0] || active === dialog)) {
                    e.preventDefault();
                    controls.at(-1)?.focus();
                } else if (!e.shiftKey && active === controls.at(-1)) {
                    e.preventDefault();
                    controls[0].focus();
                }
            }
        };
        // Catches focus that reaches the page behind in another way, for example after the focused button was disabled.
        const onFocusIn = (e) => {
            if (topDialog() === dialog && !dialog.contains(e.target)) dialog.focus();
        };
        document.addEventListener("keydown", onKeyDown);
        document.addEventListener("focusin", onFocusIn);
        return () => {
            document.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("focusin", onFocusIn);
            // The opener can be gone, for example the delete button of a zonal that has just been deleted.
            (opener?.isConnected ? opener : topDialog())?.focus();
        };
    }, []);

    return (
        <div className={`fixed inset-0 z-50 flex items-center justify-center ${backdrop} p-4 animate-fade-in`}
            onClick={closeOnBackdrop ? (e) => { if (e.target === e.currentTarget) onClose(); } : undefined}>
            <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={labelledBy} aria-describedby={describedBy}
                tabIndex={-1} className={`light-panel rounded-xl w-full outline-none ${className}`}>
                {children}
            </div>
        </div>
    );
}
