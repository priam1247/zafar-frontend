'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, CircleAlert, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/* ---------- Brand mark: rising sun over an open book ----------
   The rising sun is Malawi's national symbol (the dawn of hope);
   here it rises over an open book — the dawn of knowledge.
   Kept as a custom flat two-colour mark (no gradients, no shadows);
   every UI icon around it comes from lucide. */

export function Logo({ size = 26, mono = false }: { size?: number; mono?: boolean }) {
  const sun = mono ? '#f8fcff' : '#c49172';
  const book = mono ? '#f8fcff' : '#013330';
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      {/* rising sun */}
      <path d="M17.5 26a6.5 6.5 0 0 1 13 0Z" fill={sun} />
      <g stroke={sun} strokeWidth="2.2" strokeLinecap="round">
        <line x1="24" y1="17" x2="24" y2="13.4" />
        <line x1="19.5" y1="18.2" x2="17.7" y2="15.1" />
        <line x1="28.5" y1="18.2" x2="30.3" y2="15.1" />
        <line x1="16.2" y1="21.5" x2="13.1" y2="19.7" />
        <line x1="31.8" y1="21.5" x2="34.9" y2="19.7" />
      </g>
      {/* open book */}
      <path
        d="M24 29.4c-3.8-3-9.4-4-15-2.9v12.2c5.6-1.1 11.2-.2 15 2.5 3.8-2.7 9.4-3.6 15-2.5V26.5c-5.6-1.1-11.2-.1-15 2.9Z"
        fill={book}
      />
    </svg>
  );
}

/* ---------- Google brand mark (lucide carries no brand logos) ---------- */

export function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

/* ---------- Buttons ---------- */

export function BackBtn({ href = '/', label = 'Back' }: { href?: string; label?: string }) {
  return (
    <Link href={href} className="icon-btn" aria-label={label}>
      <ArrowLeft size={20} strokeWidth={1.9} aria-hidden="true" />
    </Link>
  );
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

/* ---------- Form fields ---------- */

type TextFieldProps = {
  id: string;
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  autoComplete?: string;
  icon?: LucideIcon;
};

export function TextField({
  id,
  label,
  type = 'text',
  value,
  onChange,
  error,
  placeholder,
  autoComplete,
  icon: Icon,
}: TextFieldProps) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={`control ${error ? 'has-error' : ''}`}>
        <input
          id={id}
          type={type}
          className={Icon ? 'with-lead' : ''}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={error ? 'true' : undefined}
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
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  autoComplete?: string;
  placeholder?: string;
};

export function PasswordField({
  id,
  label,
  value,
  onChange,
  error,
  autoComplete = 'current-password',
  placeholder = 'Your password',
}: PasswordFieldProps) {
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={`control ${error ? 'has-error' : ''}`}>
        <input
          id={id}
          type={show ? 'text' : 'password'}
          className="with-lead with-trail"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
        />
        <span className="lead-icon" aria-hidden="true">
          <Lock size={20} strokeWidth={1.9} aria-hidden="true" />
        </span>
        <button
          type="button"
          className="eye"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? 'Hide password' : 'Show password'}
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
    </div>
  );
}

/* ---------- Small shared bits ---------- */

export function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <p className="msg-error" role="alert" style={{ marginBottom: 14 }}>
      <CircleAlert size={15} strokeWidth={2} aria-hidden="true" /> {children}
    </p>
  );
}

export function MailMark({ size = 30 }: { size?: number }) {
  return <Mail size={size} strokeWidth={1.9} aria-hidden="true" />;
}

export function CheckMark({ size = 12 }: { size?: number }) {
  return <Check size={size} strokeWidth={2.6} aria-hidden="true" />;
}

export function AlertMark({ size = 15 }: { size?: number }) {
  return <CircleAlert size={size} strokeWidth={2} aria-hidden="true" />;
}
