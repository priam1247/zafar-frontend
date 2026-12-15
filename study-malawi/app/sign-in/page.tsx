'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail } from 'lucide-react';
import { Logo, TextField, PasswordField, Spinner, GoogleIcon, ErrorLine, AlertMark } from '../_ui';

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

const emailValid = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export default function SignIn() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [checking, setChecking] = useState(false);

  // Restore an existing session: straight to the dashboard.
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

  async function tryGoogle() {
    setNotice('Connecting to Google…');
    try {
      const res = await fetch('/api/auth/social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'google' }),
      });
      const data = (await res.json()) as { error?: string };
      setNotice(data.error || "Google sign-in isn't available in this preview.");
    } catch {
      setNotice("Google sign-in couldn't be reached. Use your email below.");
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const errs: Errors = {};
    if (!emailValid(email)) errs.email = 'That email doesn’t look right — check the spelling.';
    if (!password) errs.password = 'Enter the password you created your account with.';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setBusy(true);
    try {
      const res = await fetch('/api/auth/sign-in', {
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
      <div className="hero">
        <img src="/students.jpg" alt="Students choosing books from library shelves" />
        <div className="hero-scrim" />
        <div className="topbar">
          <div className="brand">
            <Logo mono />
            Study Malawi
          </div>
        </div>
      </div>

      <section className="panel anim">
        <h1 className="h2">Welcome back</h1>
        <p className="sub">Sign in with the email you used to create your account.</p>

        {notice && (
          <p className="notice" role="status">
            <AlertMark />
            <span>{notice}</span>
          </p>
        )}

        <button type="button" className="btn btn-outline mt20" onClick={tryGoogle}>
          <GoogleIcon />
          Continue with Google
        </button>

        <div className="divider">or use email</div>

        <form onSubmit={submit} noValidate>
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
            label="Password"
            value={password}
            onChange={setPassword}
            error={errors.password}
          />
          <div className="link-row">
            <span />
            <Link href="/forgot-password">Forgot your password?</Link>
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy && <Spinner />}
            {busy ? 'Signing you in…' : 'Sign in'}
          </button>
        </form>

        <div className="panel-foot">
          New to Study Malawi? <Link href="/sign-up">Create your account</Link>
        </div>
      </section>
    </main>
  );
}
