'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { Mail } from 'lucide-react';
import { BackBtn, TextField, Spinner, ErrorLine, MailMark, CheckMark, AlertMark } from '../_ui';

type ForgotResponse = {
  ok: boolean;
  error?: string;
  fieldErrors?: Partial<Record<'email', string>>;
};

const emailValid = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [resent, setResent] = useState(false);

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!emailValid(email)) {
      setError('That email doesn’t look right — check the spelling.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/forgot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as ForgotResponse;
      if (res.ok && data.ok) {
        setSent(true);
      } else if (data.fieldErrors && data.fieldErrors.email) {
        setError(data.fieldErrors.email);
      } else {
        setError(data.error || 'Something went wrong. Please try again.');
      }
    } catch {
      setError('We couldn’t reach Study Malawi just now. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setResent(false);
    setBusy(true);
    try {
      await fetch('/api/auth/forgot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      setResent(true);
    } catch {
      /* the first attempt already went through; nothing more to do here */
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <main>
        <div className="hero hero-short">
          <img src="/students.jpg" alt="Students choosing books from library shelves" />
          <div className="hero-scrim" />
          <div className="topbar">
            <BackBtn href="/" label="Back to sign in" />
          </div>
        </div>

        <section className="panel anim">
          <div className="success">
            <span className="ic">
              <MailMark />
            </span>
            <h1 className="h2">Check your inbox</h1>
            <p className="sub">
              If <strong>{email.trim()}</strong> has an account with Study Malawi, a reset link is on its
              way now. It stays active for 30 minutes.
            </p>
            <p className="small-note" style={{ textAlign: 'center' }}>
              Nothing yet? Check your spam folder — or send it again.
            </p>
            <div className="btn-row">
              <button type="button" className="btn btn-outline" onClick={resend} disabled={busy}>
                {busy && <Spinner />}
                {busy ? 'Sending…' : 'Send it again'}
              </button>
              <Link href="/" className="btn btn-primary">
                Back to sign in
              </Link>
            </div>
            {resent && (
              <p className="small-note" role="status" style={{ color: 'var(--primary)', fontWeight: 700 }}>
                Sent again — check your inbox.
              </p>
            )}
          </div>
        </section>
      </main>
    );
  }

  return (
    <main>
      <div className="hero hero-short">
        <img src="/students.jpg" alt="Students choosing books from library shelves" />
        <div className="hero-scrim" />
        <div className="topbar">
          <BackBtn href="/" label="Back to sign in" />
        </div>
      </div>

      <section className="panel anim">
        <h1 className="h2">Reset your password</h1>
        <p className="sub">
          Enter the email you use for Study Malawi and we&rsquo;ll send you a reset link.
        </p>

        <form onSubmit={send} noValidate style={{ marginTop: 20 }}>
          <TextField
            id="email"
            label="Email address"
            type="email"
            icon={Mail}
            value={email}
            onChange={setEmail}
            error={error}
            placeholder="you@example.mw"
            autoComplete="email"
          />
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy && <Spinner />}
            {busy ? 'Sending…' : 'Send reset link'}
          </button>
        </form>

        <p className="small-note" style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
          <CheckMark /> We never share your email with anyone.
        </p>

        <div className="panel-foot">
          Remembered it after all? <Link href="/">Back to sign in</Link>
        </div>
      </section>
    </main>
  );
}
