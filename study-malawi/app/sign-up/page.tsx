'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail } from 'lucide-react';
import { Logo, BackBtn, TextField, PasswordField, Spinner, ErrorLine } from '../_ui';

type FieldKey = 'email' | 'password' | 'form';
type Errors = Partial<Record<FieldKey, string>>;

type AuthResponse = {
  ok: boolean;
  token?: string;
  email?: string;
  error?: string;
  field?: 'email' | 'password';
  fieldErrors?: Partial<Record<'email' | 'password', string>>;
};

function strengthScore(pw: string): number {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}

const strengthNames = ['', 'Weak — keep going', 'Fair — add more', 'Good', 'Strong — nice one'];

const emailValid = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export default function SignUp() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);

  // If already signed in, go straight to the dashboard.
  useEffect(() => {
    const token = localStorage.getItem('sm_token');
    if (!token) return;
    setChecking(true);
    let live = true;
    fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('expired'))))
      .then((d: { ok: boolean }) => {
        if (!live) return;
        if (d.ok) router.replace('/dashboard');
        else {
          localStorage.removeItem('sm_token');
          localStorage.removeItem('sm_email');
          setChecking(false);
        }
      })
      .catch(() => {
        if (!live) return;
        localStorage.removeItem('sm_token');
        localStorage.removeItem('sm_email');
        setChecking(false);
      });
    return () => {
      live = false;
    };
  }, [router]);

  const score = strengthScore(password);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const errs: Errors = {};
    if (!emailValid(email)) errs.email = 'That email doesn’t look right — check the spelling.';
    if (password.length < 8) errs.password = 'Use at least 8 characters so your account stays safe.';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setBusy(true);
    try {
      const res = await fetch('/api/auth/sign-up', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as AuthResponse;
      if (res.ok && data.ok && data.token) {
        localStorage.setItem('sm_token', data.token);
        localStorage.setItem('sm_email', email.trim().toLowerCase());
        router.push('/dashboard');
        return;
      }
      if (data.fieldErrors) setErrors(data.fieldErrors);
      else if (data.field) setErrors({ [data.field]: data.error });
      else setErrors({ form: data.error || 'Something went wrong. Please try again.' });
    } catch {
      setErrors({ form: 'We couldn’t reach Study Malawi just now. Check your connection and try again.' });
    } finally {
      setBusy(false);
    }
  }

  if (checking) return null;

  return (
    <main>
      <div className="hero hero-short">
        <img src="/students.jpg" alt="Students choosing books from library shelves" />
        <div className="hero-scrim" />
        <div className="topbar">
          <BackBtn href="/" label="Back to sign in" />
          <div className="brand">
            <Logo mono />
            Study Malawi
          </div>
        </div>
      </div>

      <section className="panel anim">
        <h1 className="h2">Create your free account</h1>
        <p className="sub">All we need is an email and a password — the library is yours.</p>

        <form onSubmit={submit} noValidate style={{ marginTop: 20 }}>
          {errors.form && <ErrorLine>{errors.form}</ErrorLine>}

          <TextField
            id="email"
            label="Email address"
            type="email"
            icon={Mail}
            value={email}
            onChange={setEmail}
            error={errors.email}
            placeholder="you@example.mw"
            autoComplete="email"
          />

          <PasswordField
            id="password"
            label="Create a password"
            value={password}
            onChange={setPassword}
            error={errors.password}
            autoComplete="new-password"
            placeholder="At least 8 characters"
          />
          {password && (
            <div>
              <div className={`strength s${score}`} aria-hidden="true">
                <span /><span /><span /><span />
              </div>
              <p className="strength-label" aria-live="polite">
                <b>{strengthNames[score] || 'Weak'}</b>
              </p>
            </div>
          )}

          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy && <Spinner />}
            {busy ? 'Creating your account…' : 'Create my account'}
          </button>
        </form>

        <div className="panel-foot">
          Already have an account? <Link href="/">Sign in</Link>
        </div>
      </section>
    </main>
  );
}
