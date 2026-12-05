"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HeroHeader } from "./HeroHeader";
import { FloatingField } from "./FloatingField";
import { PasswordField } from "./PasswordField";
import { useToast } from "./ToastProvider";
import type { SuccessResult } from "./SuccessScreen";
import { setPendingAuth } from "@/lib/pending-auth";
import { cn, wait } from "@/lib/utils";

export type AuthMode = "login" | "signup";

type AuthErrors = {
  username?: string;
  email?: string;
  password?: string;
  terms?: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-zA-Z0-9_]+$/;

/**
 * The shared Login / Sign Up screen. Mode differences follow the original
 * preview exactly: username field, terms consent and password hint exist only
 * in Sign Up; "Forgot password?" exists only in Login.
 */
export function AuthScreen({
  mode,
  onSuccess,
}: {
  mode: AuthMode;
  onSuccess: (result: SuccessResult) => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const isLogin = mode === "login";

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<AuthErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [googlePending, setGooglePending] = useState(false);

  const usernameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  // Clear a field's error as soon as the user starts fixing it
  function clearFieldError(field: keyof AuthErrors) {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  }

  // Enter key should move to the next field, matching the enterkeyhint labels
  function handleUsernameKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      emailRef.current?.focus();
    }
  }

  function handleEmailKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      passwordRef.current?.focus();
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;

    const trimmedUsername = username.trim();
    const trimmedEmail = email.trim();

    const nextErrors: AuthErrors = {};
    if (mode === "signup") {
      if (trimmedUsername.length < 3) {
        nextErrors.username = "Username must be at least 3 characters";
      } else if (!USERNAME_RE.test(trimmedUsername)) {
        nextErrors.username = "Only letters, numbers, and underscores";
      }
      if (!terms) {
        nextErrors.terms = "Please agree to the Terms to continue";
      }
    }
    if (!EMAIL_RE.test(trimmedEmail)) {
      nextErrors.email = "Enter a valid email address";
    }
    if (password.length < 8) {
      nextErrors.password = "Password must be at least 8 characters";
    }

    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSubmitting(true);
    await wait(420); // simulated auth request

    if (mode === "login") {
      setSubmitting(false);
      onSuccess({
        title: "Welcome back!",
        detail: `Signed in to STUDYMW as ${trimmedEmail}`,
      });
    } else {
      // Hand the email/username to the verification route
      setPendingAuth({ email: trimmedEmail, username: trimmedUsername });
      showToast(
        "Code sent — check your email inbox! (Any 6 digits work in this preview.)",
      );
      router.push("/verify");
    }
  }

  async function handleGoogle() {
    if (googlePending) return;
    setGooglePending(true);
    showToast("Simulating Google OAuth PKCE flow...");
    await wait(550);
    setGooglePending(false);
    onSuccess({
      title: "Signed in with Google",
      detail: "Welcome back to STUDYMW.",
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <HeroHeader title={isLogin ? "Login" : "Sign Up"} />

      {/* Overlapping Rounded Bottom Sheet */}
      <section className="relative z-20 -mt-6 flex flex-1 flex-col overflow-y-auto rounded-t-[28px] bg-white px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {/* Spacing note: the original form used v3 `space-y-3`, which puts
            margin-top on every child after the first DOM sibling — the Login
            mode's hidden username group included. v4's space-y flips to
            margin-block-end on preceding siblings, which would drop the 12px
            gap above the Email field in Login mode. Explicit mt-3 on each
            child reproduces the original's rendered spacing exactly. */}
        <form noValidate onSubmit={handleSubmit} className="flex flex-col">
          {/* Username (Sign Up only) */}
          {mode === "signup" && (
            <FloatingField
              id="username"
              label="Username"
              name="username"
              value={username}
              onChange={(v) => {
                setUsername(v);
                clearFieldError("username");
              }}
              autoComplete="username"
              enterKeyHint="next"
              error={errors.username}
              errorId="usernameError"
              ariaDescribedBy="usernameError"
              inputRef={usernameRef}
              onKeyDown={handleUsernameKeyDown}
            />
          )}

          {/* Email — mt-3 in both modes: in Sign Up it follows the username
              field, in Login it follows the hidden username group; either
              way the original rendered a 12px gap above it. */}
          <FloatingField
            id="email"
            label="Email"
            name="email"
            type="email"
            value={email}
            onChange={(v) => {
              setEmail(v);
              clearFieldError("email");
            }}
            inputMode="email"
            autoComplete="email"
            enterKeyHint="next"
            error={errors.email}
            errorId="emailError"
            ariaDescribedBy="emailError"
            inputRef={emailRef}
            onKeyDown={handleEmailKeyDown}
            wrapperClassName="mt-3"
          />

          {/* Password */}
          <PasswordField
            value={password}
            onChange={(v) => {
              setPassword(v);
              clearFieldError("password");
            }}
            autoComplete={isLogin ? "current-password" : "new-password"}
            error={errors.password}
            showHint={!isLogin}
            errorId="passwordError"
            hintId="passwordHint"
            inputRef={passwordRef}
            wrapperClassName="mt-3"
          />

          {/* Forgot password (Login only) */}
          {isLogin && (
            <div className="mt-3 text-right">
              <button
                type="button"
                onClick={() =>
                  showToast("Password reset is not part of this preview.")
                }
                className="text-xs font-semibold text-brand-700 hover:underline"
              >
                Forgot password?
              </button>
            </div>
          )}

          {/* Terms consent (Sign Up only) */}
          {mode === "signup" && (
            <div className="mt-3">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  id="termsCheckbox"
                  type="checkbox"
                  checked={terms}
                  onChange={(e) => {
                    setTerms(e.target.checked);
                    clearFieldError("terms");
                  }}
                  aria-describedby="termsError"
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-brand-700"
                />
                <span className="text-xs leading-relaxed text-neutral-600">
                  I agree to the{" "}
                  <button
                    type="button"
                    onClick={() =>
                      showToast(
                        "Terms of Service page is a placeholder in this preview.",
                      )
                    }
                    className="font-semibold text-brand-700 hover:underline"
                  >
                    Terms of Service
                  </button>{" "}
                  and{" "}
                  <button
                    type="button"
                    onClick={() =>
                      showToast(
                        "Privacy Policy page is a placeholder in this preview.",
                      )
                    }
                    className="font-semibold text-brand-700 hover:underline"
                  >
                    Privacy Policy
                  </button>
                </span>
              </label>
              <p
                id="termsError"
                role="alert"
                className={cn(
                  "mt-1 px-1 text-xs text-red-600",
                  !errors.terms && "hidden",
                )}
              >
                {errors.terms ?? ""}
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-3 w-full rounded-full bg-linear-to-r from-brand-900 to-brand-500 py-3 text-[15px] font-semibold text-white shadow-md shadow-brand-700/20 transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
          >
            {submitting ? "Please wait..." : isLogin ? "Login" : "Sign up"}
          </button>
        </form>

        {/* Divider */}
        <div className="my-2.5 flex items-center gap-3">
          <div className="h-px flex-1 bg-neutral-200" />
          <span className="text-xs font-medium text-gray-500">or</span>
          <div className="h-px flex-1 bg-neutral-200" />
        </div>

        {/* Google OAuth Button */}
        <button
          type="button"
          onClick={handleGoogle}
          className="flex w-full items-center justify-center gap-2.5 rounded-full border border-neutral-300 bg-white py-3 text-[15px] font-medium text-neutral-800 transition hover:bg-neutral-50 active:scale-[0.99]"
        >
          <svg
            className="h-5 w-5 shrink-0"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          Continue with Google
        </button>

        {/* Mode Toggle */}
        <p className="mt-auto pt-2.5 text-center text-xs text-neutral-700">
          <span>
            {isLogin ? "Don't have an account?" : "Already have an account?"}
          </span>{" "}
          <Link
            href={isLogin ? "/signup" : "/login"}
            className="ml-1 font-semibold text-brand-700 hover:underline"
          >
            {isLogin ? "Sign up" : "Login"}
          </Link>
        </p>

        {/* Brand promise (STUDYMW) — hidden on short phones in Sign Up mode */}
        <p
          className={cn(
            "mt-2 border-t border-neutral-100 pt-2 text-center text-[11px] leading-relaxed text-neutral-500",
            mode === "signup" && "short-screen:hidden",
          )}
        >
          Real past papers, marking keys, books and notes.{" "}
          <span className="font-semibold text-brand-700">Free, every day.</span>
        </p>
      </section>
    </div>
  );
}
