"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HeroHeader } from "./HeroHeader";
import { FloatingField } from "./FloatingField";
import { PasswordField } from "./PasswordField";
import { LegalModal, type LegalDocKind } from "./LegalModal";
import { useToast } from "./ToastProvider";
import {
  ApiError,
  BCRYPT_MAX_PASSWORD_BYTES,
  GOOGLE_CLIENT_ID,
  HOME_ROUTE,
  fetchCurrentUserProfile,
  forgetAdminHint,
  friendlyAuthError,
  getToken,
  googleClientEnabled,
  jwtPayload,
  postForm,
  postJSON,
  setMe,
  setToken,
  utf8ByteLength,
} from "@/lib/api";
import { setPendingAuth } from "@/lib/pending-auth";
import { cn } from "@/lib/utils";

export type AuthMode = "login" | "signup";

type AuthErrors = {
  username?: string;
  email?: string;
  password?: string;
  terms?: string;
  totp?: string;
};

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            ux_mode?: "popup" | "redirect";
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
            callback: (res: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: Record<string, string | number | boolean>,
          ) => void;
          prompt: () => void;
        };
      };
    };
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-zA-Z0-9_]+$/;
const GMAIL_RE = /@(?:gmail|googlemail)\.com$/i;

/**
 * The shared Login / Sign Up screen — 1:1 visual match with `studymw-auth-next`:
 * HeroHeader + overlapping rounded-[28px] white bottom sheet, FloatingField,
 * PasswordField with 8-char hint, Terms consent, gradient pill submit,
 * "or" divider, Google button, mode switch, and STUDYMW footer promise.
 *
 * Wired to the real Koyeb FastAPI backend (`/auth/login`, `/auth/register`,
 * `/auth/google`, `/auth/resend`, and admin `totp_code` 2FA step-up).
 */
export function AuthScreen({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const { showToast } = useToast();

  const isLogin = mode === "login";

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [terms, setTerms] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [pendingMfa, setPendingMfa] = useState<{
    kind: "password" | "google";
    credential?: string;
  } | null>(null);

  const [errors, setErrors] = useState<AuthErrors>({});
  const [banner, setBanner] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocKind>(null);

  const usernameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const totpRef = useRef<HTMLInputElement>(null);
  const googleOverlayRef = useRef<HTMLDivElement>(null);
  const googleHandlerRef = useRef<(cred: string) => void>(() => {});

  // Read URL banners (`?verified=1`, `?registered=1`) and redirect if already signed in
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const prefillEmail = params.get("email");
    if (prefillEmail) setEmail(prefillEmail);

    if (params.get("verified") === "1") {
      setBanner({
        text: "Email verified — sign in below to continue.",
        isError: false,
      });
    } else if (params.get("registered") === "1") {
      setBanner({
        text: "Account created — sign in below to continue.",
        isError: false,
      });
    }

    if (
      isLogin &&
      getToken() &&
      !params.get("switch") &&
      !params.get("verified")
    ) {
      router.replace(HOME_ROUTE);
    }
  }, [isLogin, router]);

  // Keep latest Google credential handler in a ref without mutating during render
  useEffect(() => {
    googleHandlerRef.current = (credential: string) => {
      void submitGoogleCredential(credential);
    };
  });

  // Load Google Identity Services SDK and mount an invisible clickable button
  // directly over the exact `studymw-auth-next` "Continue with Google" pill button
  // so the visual look is 100% preserved AND clicking triggers Google's real ID-token popup.
  // Skipped on preview/localhost origins unless explicitly requested so dev consoles stay clean.
  useEffect(() => {
    if (!googleClientEnabled(GOOGLE_CLIENT_ID)) return;
    const host = window.location.hostname;
    const isUnauthorisedPreviewOrigin =
      host.endsWith(".e2b.app") ||
      host === "127.0.0.1" ||
      host === "[::1]" ||
      host === "::1";
    if (isUnauthorisedPreviewOrigin) return;

    function initGis() {
      const api = window.google?.accounts?.id;
      const slot = googleOverlayRef.current;
      if (!api || !slot) return;
      try {
        api.initialize({
          client_id: GOOGLE_CLIENT_ID.trim(),
          ux_mode: "popup",
          auto_select: false,
          cancel_on_tap_outside: true,
          callback: (response) => {
            if (response?.credential) {
              googleHandlerRef.current(response.credential);
            }
          },
        });
        const width = Math.max(
          240,
          Math.min(380, Math.round(slot.clientWidth || 340)),
        );
        slot.innerHTML = "";
        api.renderButton(slot, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "pill",
          text: "continue_with",
          width: String(width),
        });
      } catch {
        // Ignore GIS init errors on restricted browsers
      }
    }

    if (window.google?.accounts?.id) {
      initGis();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (existing) {
      existing.addEventListener("load", initGis);
      return () => existing.removeEventListener("load", initGis);
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initGis;
    document.head.appendChild(script);
  }, [mode]);

  function clearFieldError(field: keyof AuthErrors) {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  }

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

  async function submitGoogleCredential(credential: string, totp?: string) {
    if (!credential || googlePending) return;
    setGooglePending(true);
    setBanner(null);

    try {
      const body: Record<string, unknown> = { credential };
      if (totp) body.totp_code = totp;
      const data = await postJSON<{ access_token?: string }>(
        "/auth/google",
        body,
      );
      if (!data?.access_token) {
        setBanner({
          text: "Google couldn't confirm that account. Try again, or use your email.",
          isError: true,
        });
        setGooglePending(false);
        return;
      }
      forgetAdminHint();
      setToken(data.access_token, true);
      const claims = jwtPayload(credential) || {};
      setMe({
        name: typeof claims.name === "string" ? claims.name : "",
        email: typeof claims.email === "string" ? claims.email : "",
      });
      void fetchCurrentUserProfile();
      showToast("Signed in with Google");
      router.replace(HOME_ROUTE);
    } catch (err) {
      setGooglePending(false);
      const code = err instanceof ApiError ? err.code || "" : "";
      if (code === "admin_totp_required") {
        setPendingMfa({ kind: "google", credential });
        setBanner({
          text: totp
            ? "That authenticator code isn't right. Enter the 6-digit code showing now."
            : "Enter the 6-digit code from your authenticator app to finish signing in.",
          isError: Boolean(totp),
        });
        setTimeout(() => totpRef.current?.focus(), 50);
        return;
      }
      if (code === "admin_mfa_unavailable") {
        setBanner({
          text: "This owner account has no authenticator enrolled. Re-enrol it on the server first.",
          isError: true,
        });
        return;
      }
      if (
        code === "google_not_configured" ||
        (err instanceof ApiError &&
          !code &&
          (err.status === 404 || err.status === 501 || err.status === 503))
      ) {
        setBanner({
          text: "Google sign-in isn't switched on yet. Use your email and password.",
          isError: true,
        });
        return;
      }
      if (code === "google_email_unsupported") {
        setBanner({
          text: "StudyMW works with Gmail addresses. Sign in with your @gmail.com Google account.",
          isError: true,
        });
        return;
      }
      if (code === "google_account_unavailable") {
        setBanner({
          text: "Google signed you in, but StudyMW couldn't finish setting up the account. Try again in a moment.",
          isError: true,
        });
        return;
      }
      if (
        code === "google_invalid_token" ||
        (err instanceof ApiError &&
          !code &&
          (err.status === 401 || err.status === 403))
      ) {
        setBanner({
          text: "Google couldn't confirm that account. Try again, or use your email.",
          isError: true,
        });
        return;
      }
      setBanner({ text: friendlyAuthError(err), isError: true });
    }
  }

  function handleFallbackGoogleClick() {
    if (!googleClientEnabled(GOOGLE_CLIENT_ID)) {
      showToast("Google sign-in isn't configured on this deployment.");
      return;
    }
    const api = window.google?.accounts?.id;
    if (api) {
      api.prompt();
    } else {
      showToast(
        "Google sign-in could not load. Check your connection or sign in with email.",
      );
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;

    // Handle 2FA step-up for a Google login that already succeeded at Google
    if (isLogin && pendingMfa?.kind === "google" && pendingMfa.credential) {
      const cleanedTotp = totpCode.replace(/\D/g, "").slice(0, 6);
      if (cleanedTotp.length !== 6) {
        setErrors({ totp: "Enter the 6-digit authenticator code" });
        return;
      }
      setSubmitting(true);
      await submitGoogleCredential(pendingMfa.credential, cleanedTotp);
      setSubmitting(false);
      return;
    }

    const trimmedUsername = username.trim();
    const trimmedEmail = email.trim();
    const nextErrors: AuthErrors = {};

    if (mode === "signup") {
      if (trimmedUsername.length < 3) {
        nextErrors.username = "Username must be at least 3 characters";
      } else if (!USERNAME_RE.test(trimmedUsername)) {
        nextErrors.username = "Only letters, numbers, and underscores";
      }
      if (!EMAIL_RE.test(trimmedEmail)) {
        nextErrors.email = "Enter a valid email address";
      } else if (!GMAIL_RE.test(trimmedEmail)) {
        nextErrors.email =
          "Use a @gmail.com address — that is where we send your verification code";
      }
      if (password.length < 8) {
        nextErrors.password = "Password must be at least 8 characters";
      } else if (
        password.length > 128 ||
        utf8ByteLength(password) > BCRYPT_MAX_PASSWORD_BYTES
      ) {
        nextErrors.password =
          "Password must be at most 72 characters (or 72 bytes)";
      }
      if (!terms) {
        nextErrors.terms = "Please agree to the Terms to continue";
      }
    } else {
      // Login accepts either email or legacy username (min 3 chars)
      if (!trimmedEmail || trimmedEmail.length < 3) {
        nextErrors.email = "Enter your email address or username";
      } else if (trimmedEmail.includes("@") && !EMAIL_RE.test(trimmedEmail)) {
        nextErrors.email = "Enter a valid email address";
      }
      if (password.length < 6) {
        nextErrors.password = "Enter your password";
      }
      if (pendingMfa?.kind === "password") {
        const cleanedTotp = totpCode.replace(/\D/g, "").slice(0, 6);
        if (cleanedTotp.length !== 6) {
          nextErrors.totp = "Enter the 6-digit authenticator code";
        }
      }
    }

    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setBanner(null);
    setSubmitting(true);

    if (isLogin) {
      try {
        const fields: Record<string, string> = {
          email: trimmedEmail,
          username: trimmedEmail,
          password,
        };
        const cleanedTotp = totpCode.replace(/\D/g, "").slice(0, 6);
        if (cleanedTotp) {
          fields.totp_code = cleanedTotp;
        }
        const data = await postForm<{ access_token: string }>(
          "/auth/login",
          fields,
        );
        forgetAdminHint();
        setToken(data.access_token, true);
        setMe({
          email: trimmedEmail.includes("@") ? trimmedEmail : "",
          name: !trimmedEmail.includes("@") ? trimmedEmail : "",
        });
        void fetchCurrentUserProfile();
        showToast("Welcome back!");
        router.replace(HOME_ROUTE);
      } catch (err) {
        setSubmitting(false);
        const code = err instanceof ApiError ? err.code || "" : "";
        const unverified =
          code === "email_not_verified" ||
          (err instanceof ApiError &&
            err.status === 403 &&
            /not verified/i.test(err.message));

        if (unverified) {
          setPendingAuth({ email: trimmedEmail });
          postJSON("/auth/resend", { email: trimmedEmail }).catch(() => {});
          showToast("Verify your email — we sent a fresh 6-digit code.");
          router.push("/verify");
          return;
        }

        if (code === "admin_totp_required") {
          setPendingMfa({ kind: "password" });
          setBanner({
            text: totpCode
              ? "That code isn't right. Enter the 6-digit code in your authenticator app."
              : "Enter the 6-digit code from your authenticator app to finish signing in.",
            isError: Boolean(totpCode),
          });
          setTimeout(() => totpRef.current?.focus(), 50);
          return;
        }

        if (code === "admin_mfa_unavailable") {
          setBanner({
            text: "This owner account has no authenticator enrolled. Re-enrol it from the server.",
            isError: true,
          });
          return;
        }

        setBanner({ text: friendlyAuthError(err), isError: true });
      }
    } else {
      try {
        await postJSON("/auth/register", {
          email: trimmedEmail,
          password,
          name: trimmedUsername,
        });
        setSubmitting(false);
        setPendingAuth({ email: trimmedEmail, username: trimmedUsername });
        showToast("Code sent — check your email inbox!");
        router.push("/verify");
      } catch (err) {
        setSubmitting(false);
        if (err instanceof ApiError && err.status === 409) {
          if (err.code === "unverified") {
            setPendingAuth({ email: trimmedEmail, username: trimmedUsername });
            postJSON("/auth/resend", { email: trimmedEmail }).catch(() => {});
            showToast("Account awaits verification — new code sent!");
            router.push("/verify");
            return;
          }
          showToast("That email already has an account — sign in below.");
          router.push(`/login?email=${encodeURIComponent(trimmedEmail)}`);
          return;
        }
        setBanner({ text: friendlyAuthError(err), isError: true });
      }
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <HeroHeader title={isLogin ? "Login" : "Sign Up"} />

      {/* Overlapping Rounded Bottom Sheet */}
      <section className="relative z-20 -mt-6 flex flex-1 flex-col overflow-y-auto rounded-t-[28px] bg-white px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {banner && (
          <div
            role="status"
            className={cn(
              "mb-1 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed",
              banner.isError
                ? "border-red-200 bg-red-50 text-red-700"
                : "border-brand-700/20 bg-brand-700/5 text-brand-900",
            )}
          >
            {banner.text}
          </div>
        )}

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

          {/* Email */}
          <FloatingField
            id="email"
            label="Email"
            name="email"
            type={isLogin ? "text" : "email"}
            value={email}
            onChange={(v) => {
              setEmail(v);
              clearFieldError("email");
            }}
            inputMode="email"
            autoComplete={isLogin ? "username" : "email"}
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

          {/* Admin 2FA TOTP field — hidden for students, revealed only when backend requests `admin_totp_required` */}
          {isLogin && pendingMfa && (
            <FloatingField
              id="totpCode"
              label="6-digit authenticator code"
              name="totp_code"
              value={totpCode}
              onChange={(v) => {
                setTotpCode(v.replace(/\D/g, "").slice(0, 6));
                clearFieldError("totp");
              }}
              inputMode="numeric"
              maxLength={6}
              autoComplete="one-time-code"
              enterKeyHint="done"
              error={errors.totp}
              errorId="totpError"
              ariaDescribedBy="totpError"
              inputRef={totpRef}
              wrapperClassName="mt-3"
            />
          )}

          {/* Forgot password (Login only) */}
          {isLogin && (
            <div className="mt-3 text-right">
              <Link
                href={
                  email.trim()
                    ? `/forgot-password?email=${encodeURIComponent(email.trim())}`
                    : "/forgot-password"
                }
                className="inline-block py-1 text-xs font-semibold text-brand-700 hover:underline"
              >
                Forgot password?
              </Link>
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
                    onClick={() => setLegalDoc("terms")}
                    className="font-semibold text-brand-700 hover:underline"
                  >
                    Terms of Service
                  </button>{" "}
                  and{" "}
                  <button
                    type="button"
                    onClick={() => setLegalDoc("privacy")}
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
        {!pendingMfa && (
          <>
            <div className="my-2.5 flex items-center gap-3">
              <div className="h-px flex-1 bg-neutral-200" />
              <span className="text-xs font-medium text-gray-500">or</span>
              <div className="h-px flex-1 bg-neutral-200" />
            </div>

            {/* Google OAuth Button — exact visual button from studymw-auth-next with GIS overlay */}
            <div className="relative w-full">
              <button
                type="button"
                disabled={googlePending}
                onClick={handleFallbackGoogleClick}
                className="flex w-full items-center justify-center gap-2.5 rounded-full border border-neutral-300 bg-white py-3 text-[15px] font-medium text-neutral-800 transition hover:bg-neutral-50 active:scale-[0.99] disabled:opacity-60"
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
                {googlePending ? "Signing in..." : "Continue with Google"}
              </button>
              {/* Transparent GIS iframe button positioned over the styled pill so one tap opens Google's real credential popup */}
              <div
                ref={googleOverlayRef}
                aria-hidden="true"
                className=" absolute inset-0 flex items-center justify-center overflow-hidden rounded-full opacity-[0.01]"
              />
            </div>
          </>
        )}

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

      <LegalModal open={legalDoc} onClose={() => setLegalDoc(null)} />
    </div>
  );
}
