"use client";

import { useState } from "react";
import type { ReactNode, RefObject } from "react";
import { CircleAlert, Eye, EyeOff, Lock } from "lucide-react";
import type { LucideIcon } from "lucide-react";

/**
 * Label-over-input fields — ported 1:1 from `study-malawi/app/_ui.tsx`
 * (`TextField` + `PasswordField`) and styled with the blueprint `.field` /
 * `.control` rules in `globals.css`.
 *
 * Behaviour (validation strings, error wiring, autocomplete) is owned by the
 * screens; these components are presentation + accessibility only.
 */

type TextFieldProps = {
  id: string;
  name?: string;
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  autoComplete?: string;
  inputMode?: "text" | "email" | "numeric";
  enterKeyHint?: "next" | "done" | "go" | "search";
  maxLength?: number;
  icon?: LucideIcon;
  inputRef?: RefObject<HTMLInputElement | null>;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  className?: string;
  wrapperClassName?: string;
};

export function TextField({
  id,
  name,
  label,
  type = "text",
  value,
  onChange,
  error,
  placeholder,
  autoComplete,
  inputMode,
  enterKeyHint,
  maxLength,
  icon: Icon,
  inputRef,
  onKeyDown,
  className,
  wrapperClassName,
}: TextFieldProps) {
  return (
    <div className={`field ${wrapperClassName ?? ""}`}>
      <label htmlFor={id}>{label}</label>
      <div className={`control ${error ? "has-error" : ""}`}>
        <input
          id={id}
          name={name}
          ref={inputRef}
          type={type}
          className={`${Icon ? "with-lead" : ""} ${className ?? ""}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          autoComplete={autoComplete}
          inputMode={inputMode}
          enterKeyHint={enterKeyHint}
          maxLength={maxLength}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
        />
        {Icon && (
          <span className="lead-icon" aria-hidden="true">
            <Icon size={20} strokeWidth={1.9} aria-hidden="true" />
          </span>
        )}
      </div>
      {error && (
        <p className="msg-error" id={`${id}-err`} role="alert">
          <CircleAlert size={15} strokeWidth={2} aria-hidden="true" /> {error}
        </p>
      )}
    </div>
  );
}

type PasswordFieldProps = {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  autoComplete: string;
  placeholder?: string;
  enterKeyHint?: "next" | "done" | "go";
  maxLength?: number;
  inputRef?: RefObject<HTMLInputElement | null>;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  wrapperClassName?: string;
  children?: ReactNode;
};

export function PasswordField({
  id = "password",
  label = "Password",
  value,
  onChange,
  error,
  autoComplete,
  placeholder = "Your password",
  enterKeyHint,
  maxLength,
  inputRef,
  onKeyDown,
  wrapperClassName,
  children,
}: PasswordFieldProps) {
  const [show, setShow] = useState(false);
  return (
    <div className={`field ${wrapperClassName ?? ""}`}>
      <label htmlFor={id}>{label}</label>
      <div className={`control ${error ? "has-error" : ""}`}>
        <input
          id={id}
          ref={inputRef}
          type={show ? "text" : "password"}
          className="with-lead with-trail"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          autoComplete={autoComplete}
          enterKeyHint={enterKeyHint}
          maxLength={maxLength}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
        />
        <span className="lead-icon" aria-hidden="true">
          <Lock size={20} strokeWidth={1.9} aria-hidden="true" />
        </span>
        <button
          type="button"
          className="eye"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? "Hide password" : "Show password"}
          aria-pressed={show}
        >
          {show ? (
            <EyeOff size={20} strokeWidth={1.9} aria-hidden="true" />
          ) : (
            <Eye size={20} strokeWidth={1.9} aria-hidden="true" />
          )}
        </button>
      </div>
      {error && (
        <p className="msg-error" id={`${id}-err`} role="alert">
          <CircleAlert size={15} strokeWidth={2} aria-hidden="true" /> {error}
        </p>
      )}
      {children}
    </div>
  );
}

/**
 * 4-bar password strength meter, ported from `study-malawi/app/sign-up/page.tsx`
 * (`strengthScore` + `.strength` CSS). Lives inside the password field so the
 * screen can show live strength feedback without moving the hint copy.
 */
export function strengthScore(pw: string): number {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}

export const STRENGTH_NAMES = [
  "",
  "Weak — keep going",
  "Fair — add more",
  "Good",
  "Strong — nice one",
];

export function StrengthMeter({ score }: { score: number }) {
  return (
    <div>
      <div className={`strength s${score}`} aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
      <p className="strength-label" aria-live="polite">
        <b>{STRENGTH_NAMES[score] || "Weak"}</b>
      </p>
    </div>
  );
}

export function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <p className="msg-error" role="alert" style={{ marginBottom: 14 }}>
      <CircleAlert size={15} strokeWidth={2} aria-hidden="true" /> {children}
    </p>
  );
}

export function AlertMark({ size = 15 }: { size?: number }) {
  return <CircleAlert size={size} strokeWidth={2} aria-hidden="true" />;
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}
