"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, Mail } from "lucide-react";
import { HeroHeader } from "./HeroHeader";
import { GoogleIcon } from "./Logo";
import {
  AlertMark,
  ErrorLine,
  PasswordField,
  Spinner,
  StrengthMeter,
  TextField,
  strengthScore,
} from "./AuthFields";
import type { LegalDocKind } from "./LegalModal";
import { useToast } from "./ToastProvider";
import {
  ApiError,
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
} from "@/lib/api";
import {
  DISPLAY_NAME_MAX,
  displayNameError,
  normalizeDisplayName,
  loginIdentifierError,
  passwordError,
  signupEmailError,
} from "@/lib/validation";
import { setPendingAuth } from "@/lib/pending-auth";
import { preservePreviewParams, usePreviewHref } from "@/lib/navigation";

export type AuthMode = "login" | "signup";

type AuthErrors = {
  username?: string;
  email?: string;
  password?: string;
  terms?: string;
  totp?: string;
};

type Banner = {
  text: string;
  tone: "ok" | "info" | "error";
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

// Keep the motion-heavy legal document modal out of the initial login bundle.
const LegalModal = dynamic(
  () => import("./LegalModal").then((module) => module.LegalModal),
  { ssr: false, loading: () => null },
);

/**
 * The shared Login / Sign Up screen — the Study Malawi blueprint
 * (`study-malawi/app/sign-in` + `sign-up`): flat hero photo with the plain
 * top bar, a `.panel` rising over it, label-over-input fields, the 4-bar
 * password strength meter, Terms consent, the open Google button, the flat
 * aquatic submit button, and the footer promise.
 *
 * Wired to the live Koyeb FastAPI backend (`POST /auth/login`,
 * `POST /auth/register`, `POST /auth/google`, `POST /auth/resend`, and the
 * admin `totp_code` 2FA step-up). No mock data, no client-side auth store.
 */
export function AuthScreen({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const withPreview = usePreviewHref();
  const { showToast } = useToast();

  const isLogin = mode === "login";

  const [username, setUsername] = useState("");
  // Shared phones: default to a session-only token (H3).
  const [keepSignedIn, setKeepSignedIn] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [terms, setTerms] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [pendingMfa, setPendingMfa] = useState<{
    kind: "password" | "google";
    credential?: string;
  } | null>(null);

  const [errors, setErrors] = useState<AuthErrors>({});
  const [banner, setBanner] = useState<Banner | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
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

    const successFlag = params.get("verified") === "1" ? "verified" : params.get("registered") === "1" ? "registered" : "";
    if (successFlag) {
      setBanner({
        text: successFlag === "verified"
          ? "Email verified — sign in below to continue."
          : "Account created — sign in below to continue.",
        tone: "ok",
      });
    }
    // AU04/AU05: a bookmarked or reloaded URL is not proof of a fresh success,
    // and the prefill address is session state, not something to leave in
    // browser history. Consume both kinds of flag once.
    params.delete("verified");
    params.delete("registered");
    params.delete("email");
    const query = params.toString();
    window.history.replaceState(
      null,
      "",
      window.location.pathname + (query ? `?${query}` : "") + window.location.hash,
    );

    if (
      getToken() &&
      !params.get("switch") &&
      !params.get("verified")
    ) {
      router.replace(preservePreviewParams(HOME_ROUTE, window.location.search));
    }
  }, [isLogin, router]);

  // Keep latest Google credential handler in a ref without mutating during render
  useEffect(() => {
    googleHandlerRef.current = (credential: string) => {
      void submitGoogleCredential(credential);
    };
  });

  // Mount Google's real, visible and keyboard-accessible sign-in button.
  // Restricted preview origins use the styled fallback button instead.
  useEffect(() => {
    let active = true;
    let resizeObserver: ResizeObserver | null = null;
    let resizeHandler: (() => void) | null = null;
    setGoogleReady(false);

    if (!googleClientEnabled(GOOGLE_CLIENT_ID)) return;
    const host = window.location.hostname;
    const isUnauthorisedPreviewOrigin =
      host === "localhost" ||
      host.endsWith(".e2b.app") ||
      host === "127.0.0.1" ||
      host === "[::1]" ||
      host === "::1";
    if (isUnauthorisedPreviewOrigin) return;

    function initGis() {
      const api = window.google?.accounts?.id;
      const slot = googleOverlayRef.current;
      if (!active || !api || !slot) return;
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

        let lastWidth = 0;
        const renderButton = () => {
          if (!active || !googleOverlayRef.current) return;
          const target = googleOverlayRef.current;
          const availableWidth = target.parentElement?.clientWidth || target.clientWidth || 340;
          const width = Math.max(240, Math.min(380, Math.round(availableWidth)));
          if (width === lastWidth) return;
          lastWidth = width;
          target.replaceChildren();
          api.renderButton(target, {
            type: "standard",
            theme: "outline",
            // Google's personalized "Continue as <name>" chip is never shown
            // at medium size (see GIS "Sign in with Google button UX").
            size: "medium",
            shape: "pill",
            text: "continue_with",
            width: String(width),
          });
          setGoogleReady(true);
        };

        renderButton();
        if (typeof ResizeObserver !== "undefined") {
          resizeObserver = new ResizeObserver(renderButton);
          resizeObserver.observe(slot);
        } else {
          resizeHandler = renderButton;
          window.addEventListener("resize", resizeHandler);
        }
      } catch {
        // Keep the accessible fallback button on restricted browsers.
      }
    }

    if (window.google?.accounts?.id) {
      initGis();
    } else {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src="https://accounts.google.com/gsi/client"]',
      );
      if (existing) {
        existing.addEventListener("load", initGis);
      } else {
        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;
        script.onload = initGis;
        document.head.appendChild(script);
      }
    }

    return () => {
      active = false;
      resizeObserver?.disconnect();
      if (resizeHandler) window.removeEventListener("resize", resizeHandler);
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src="https://accounts.google.com/gsi/client"]',
      );
      existing?.removeEventListener("load", initGis);
    };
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
          tone: "error",
        });
        setGooglePending(false);
        return;
      }
      forgetAdminHint();
      setToken(data.access_token, keepSignedIn);
      const claims = jwtPayload(credential) || {};
      setMe({
        name: typeof claims.name === "string" ? claims.name : "",
        email: typeof claims.email === "string" ? claims.email : "",
      });
      void fetchCurrentUserProfile();
      showToast("Signed in with Google");
      router.replace(withPreview(HOME_ROUTE));
    } catch (err) {
      setGooglePending(false);
      const code = err instanceof ApiError ? err.code || "" : "";
      if (code === "admin_totp_required") {
        setPendingMfa({ kind: "google", credential });
        setBanner({
          text: totp
            ? "That authenticator code isn't right. Enter the 6-digit code showing now."
            : "Enter the 6-digit code from your authenticator app to finish signing in.",
          tone: totp ? "error" : "info",
        });
        setTimeout(() => totpRef.current?.focus(), 50);
        return;
      }
      if (code === "admin_mfa_unavailable") {
        setBanner({
          text: "This owner account has no authenticator enrolled. Re-enrol it on the server first.",
          tone: "error",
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
          tone: "error",
        });
        return;
      }
      if (code === "google_email_unsupported") {
        setBanner({
          text: "Study Malawi works with Gmail addresses. Sign in with your @gmail.com Google account.",
          tone: "error",
        });
        return;
      }
      if (code === "google_account_unavailable") {
        setBanner({
          text: "Google signed you in, but Study Malawi couldn't finish setting up the account. Try again in a moment.",
          tone: "error",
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
          tone: "error",
        });
        return;
      }
      setBanner({ text: friendlyAuthError(err), tone: "error" });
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

  async function resendThenOpenVerification(
    address: string,
    successMessage: string,
  ) {
    setSubmitting(true);
    let resendFailed = false;
    try {
      await postJSON("/auth/resend", { email: address });
      showToast(successMessage);
    } catch (err) {
      resendFailed = true;
      showToast(`Could not send a fresh code: ${friendlyAuthError(err)}`);
    }
    const query = new URLSearchParams({ email: address });
    if (resendFailed) query.set("resendFailed", "1");
    router.push(withPreview(`/verify?${query.toString()}`));
    setSubmitting(false);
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

    // AU10: sign-up and Settings use the same normalized display-name rule.
    const trimmedUsername = normalizeDisplayName(username);
    const trimmedEmail = email.trim();
    const nextErrors: AuthErrors = {};

    if (mode === "signup") {
      const nameErr = displayNameError(trimmedUsername);
      if (nameErr) nextErrors.username = nameErr;
      const mailErr = signupEmailError(trimmedEmail);
      if (mailErr) nextErrors.email = mailErr;
      const pwErr = passwordError(password);
      if (pwErr) nextErrors.password = pwErr;
      if (!terms) {
        nextErrors.terms = "Please agree to the Terms to continue";
      }
    } else {
      // Login accepts either email or a legacy username (min 3 chars).
      const idErr = loginIdentifierError(trimmedEmail);
      if (idErr) nextErrors.email = idErr;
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
        setToken(data.access_token, keepSignedIn);
        setMe({
          email: trimmedEmail.includes("@") ? trimmedEmail : "",
          name: !trimmedEmail.includes("@") ? trimmedEmail : "",
        });
        void fetchCurrentUserProfile();
        showToast("Welcome back!");
        router.replace(withPreview(HOME_ROUTE));
      } catch (err) {
        setSubmitting(false);
        const code = err instanceof ApiError ? err.code || "" : "";
        const unverified =
          code === "email_not_verified" ||
          (err instanceof ApiError &&
            err.status === 403 &&
            /not verified/i.test(err.message));

        if (unverified) {
          // Fixable in-app: send a fresh code and go straight to verification.
          setPendingAuth({ email: trimmedEmail });
          await resendThenOpenVerification(
            trimmedEmail,
            "Verify your email — check your inbox for a fresh 6-digit code.",
          );
          return;
        }

        if (code === "admin_totp_required") {
          setPendingMfa({ kind: "password" });
          setBanner({
            text: totpCode
              ? "That code isn't right. Enter the 6-digit code in your authenticator app."
              : "Enter the 6-digit code from your authenticator app to finish signing in.",
            tone: totpCode ? "error" : "info",
          });
          setTimeout(() => totpRef.current?.focus(), 50);
          return;
        }

        if (code === "admin_mfa_unavailable") {
          setBanner({
            text: "This owner account has no authenticator enrolled. Re-enrol it from the server.",
            tone: "error",
          });
          return;
        }

        setBanner({ text: friendlyAuthError(err), tone: "error" });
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
        showToast("Check your inbox for your 6-digit code. You can request a new one on the next screen.");
        router.push(withPreview(`/verify?email=${encodeURIComponent(trimmedEmail)}`));
      } catch (err) {
        setSubmitting(false);
        if (err instanceof ApiError && err.status === 409) {
          if (err.code === "unverified") {
            setPendingAuth({ email: trimmedEmail, username: trimmedUsername });
            await resendThenOpenVerification(
              trimmedEmail,
              "Account awaits verification — check your inbox for a fresh code.",
            );
            return;
          }
          // `verified` means an existing verified account. Any other 409 is
          // a recoverable conflict, not proof that this address has an account.
          if (err.code === "verified") {
            showToast("That email already has an account — sign in below.");
          } else {
            setBanner({ text: friendlyAuthError(err), tone: "error" });
            return;
          }
          router.push(withPreview(`/login?email=${encodeURIComponent(trimmedEmail)}`));
          return;
        }
        setBanner({ text: friendlyAuthError(err), tone: "error" });
      }
    }
  }

  return (
    <>
      <div className="auth-viewport">
        <HeroHeader
          title={isLogin ? "Login" : "Sign Up"}
          priority
          showBrand
          backHref={isLogin ? undefined : withPreview("/")}
          backLabel="Back to sign in"
        />

        <section
          className={`panel anim auth-form-panel ${isLogin ? "auth-login-panel" : "auth-signup-panel"}`}
        >
          {/* Account switch sits at the top of the card: browser toolbars and
              short phones must never hide the way to the other auth screen. */}
          <p className="auth-prompt">
            {isLogin ? (
              <>
                New to Study Malawi? <Link href={withPreview("/signup")}>Create your account</Link>
              </>
            ) : (
              <>
                Already have an account? <Link href={withPreview("/login")}>Sign in</Link>
              </>
            )}
          </p>

          {banner && banner.tone === "error" && (
            <div style={{ marginTop: 0 }}>
              <ErrorLine>{banner.text}</ErrorLine>
            </div>
          )}
          {banner && banner.tone === "info" && (
            <p className="notice" role="status" style={{ marginTop: 0 }}>
              <AlertMark />
              <span>{banner.text}</span>
            </p>
          )}
          {banner && banner.tone === "ok" && (
            <p className="notice ok" role="status" style={{ marginTop: 0 }}>
              <CircleCheck size={16} strokeWidth={2} aria-hidden="true" />
              <span>{banner.text}</span>
            </p>
          )}

          <form noValidate onSubmit={handleSubmit}>
            {/* Display name (Sign Up only — the backend stores it as a name, not a login) */}
            {mode === "signup" && (
              <TextField
                id="username"
                name="username"
                label="Display name"
                value={username}
                onChange={(v) => {
                  setUsername(v);
                  clearFieldError("username");
                }}
                autoComplete="nickname"
                enterKeyHint="next"
                maxLength={DISPLAY_NAME_MAX}
                error={errors.username}
                inputRef={usernameRef}
                onKeyDown={handleUsernameKeyDown}
              />
            )}

            {/* Email / identifier */}
            <TextField
              id="email"
              name="email"
              label="Email address"
              type={isLogin ? "text" : "email"}
              icon={Mail}
              value={email}
              onChange={(v) => {
                setEmail(v);
                clearFieldError("email");
              }}
              inputMode="email"
              autoComplete={isLogin ? "username" : "email"}
              enterKeyHint="next"
              placeholder="you@gmail.com"
              error={errors.email}
              wrapperClassName={isLogin ? "mt20" : ""}
              inputRef={emailRef}
              onKeyDown={handleEmailKeyDown}
            />

            {/* Password */}
            <PasswordField
              id="password"
              label={isLogin ? "Password" : "Create a password"}
              value={password}
              onChange={(v) => {
                setPassword(v);
                clearFieldError("password");
              }}
              autoComplete={isLogin ? "current-password" : "new-password"}
              placeholder={isLogin ? "Your password" : "At least 8 characters"}
              enterKeyHint={isLogin ? "done" : "next"}
              error={errors.password}
              inputRef={passwordRef}
              wrapperClassName="auth-password-field"
            >
              {!isLogin && password && (
                <StrengthMeter score={strengthScore(password)} />
              )}
            </PasswordField>

            {/* Admin 2FA TOTP field — hidden for students, revealed only when the backend asks */}
            {isLogin && pendingMfa && (
              <TextField
                id="totpCode"
                name="totp_code"
                label="6-digit authenticator code"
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
                inputRef={totpRef}
              />
            )}

            {/* Forgot password (Login only) */}
            {isLogin && (
              <div className="link-row">
                <label className="keep-signed" htmlFor="keepSignedIn">
                  <input
                    id="keepSignedIn"
                    type="checkbox"
                    checked={keepSignedIn}
                    onChange={(e) => setKeepSignedIn(e.target.checked)}
                  />
                  Keep me signed in
                </label>
                <Link
                  href={withPreview(
                    email.trim()
                      ? `/forgot-password?email=${encodeURIComponent(email.trim())}`
                      : "/forgot-password",
                  )}
                >
                  Forgot password?
                </Link>
              </div>
            )}

            {/* Terms consent (Sign Up only) */}
            {mode === "signup" && (
              <div>
                <label className="terms" htmlFor="termsCheckbox">
                  <input
                    id="termsCheckbox"
                    type="checkbox"
                    checked={terms}
                    onChange={(e) => {
                      setTerms(e.target.checked);
                      clearFieldError("terms");
                    }}
                    aria-describedby="termsError"
                  />
                  <span>
                    I agree to the{" "}
                    <button
                      type="button"
                      className="linkish"
                      onClick={() => setLegalDoc("terms")}
                    >
                      Terms of Service
                    </button>{" "}
                    and{" "}
                    <button
                      type="button"
                      className="linkish"
                      onClick={() => setLegalDoc("privacy")}
                    >
                      Privacy Policy
                    </button>
                  </span>
                </label>
                {errors.terms && (
                  <p className="msg-error" id="termsError" role="alert">
                    <AlertMark /> {errors.terms}
                  </p>
                )}
              </div>
            )}

            <button
              className="btn btn-primary"
              type="submit"
              disabled={submitting}
              style={{ marginTop: mode === "signup" ? 12 : 0 }}
            >
              {submitting && <Spinner />}
              {submitting
                ? isLogin
                  ? "Signing you in…"
                  : "Creating your account…"
                : isLogin
                  ? "Sign in"
                  : "Create my account"}
            </button>
          </form>

          {!pendingMfa && (
            <>
              <div className="divider">or use Google</div>
              <div
                className="google-wrap"
                data-google-ready={googleReady ? "true" : undefined}
                data-google-pending={googlePending ? "true" : undefined}
                aria-busy={googlePending}
              >
                {!googleReady && (
                  <button
                    type="button"
                    disabled={googlePending}
                    onClick={handleFallbackGoogleClick}
                    className="btn btn-outline google-fallback"
                  >
                    <GoogleIcon />
                    {googlePending ? "Signing in…" : "Continue with Google"}
                  </button>
                )}
                <div
                  ref={googleOverlayRef}
                  className="google-slot"
                  role="group"
                  aria-label="Continue with Google"
                  aria-busy={googlePending}
                  inert={googlePending}
                />
                {googlePending && (
                  <span className="sr-only" role="status">
                    Signing in with Google…
                  </span>
                )}
              </div>
              <p className="google-consent">
                Continuing with Google creates or signs in to an account and
                means you agree to the{" "}
                <button type="button" className="linkish" onClick={() => setLegalDoc("terms")}>
                  Terms of Service
                </button>{" "}
                and{" "}
                <button type="button" className="linkish" onClick={() => setLegalDoc("privacy")}>
                  Privacy Policy
                </button>.
              </p>
            </>
          )}

          <p className="small-note">
            Real past papers, marking keys, books and notes.{" "}
            <span style={{ color: "var(--primary-deep)", fontWeight: 700 }}>
              Free, every day.
            </span>
          </p>
        </section>
      </div>

      <LegalModal open={legalDoc} onClose={() => setLegalDoc(null)} />
    </>
  );
}
