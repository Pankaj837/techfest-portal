import React from "react";

export default function InputField({ label, type = "text", placeholder, value, onChange, error, hint, maxLength, inputMode, autoComplete }) {
    const id = React.useId();
    const noteId = `${id}-note`;
    return (
        <div className="input-field">
            <label htmlFor={id}>{label}</label>
            <input id={id} type={type} placeholder={placeholder || label.replace("*", "")} value={value} onChange={onChange}
                maxLength={maxLength} inputMode={inputMode} autoComplete={autoComplete}
                aria-required={label.endsWith("*")} aria-invalid={Boolean(error)} aria-describedby={error || hint ? noteId : undefined}
                className={error ? "has-error" : ""} />
            {error && <p id={noteId} className="error-text">{error}</p>}
            {hint && !error && <p id={noteId} className="hint-text">{hint}</p>}
        </div>
    );
}
