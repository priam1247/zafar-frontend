"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Mail } from "lucide-react";
import { HeroHeader } from "./HeroHeader";
import { OtpInput, OTP_CODE_LENGTH, type OtpInputHandle } from "./OtpInput";
import { ErrorLine, PasswordField, Spinner, TextField } from "./AuthFields";
import { SuccessScreen } from "./SuccessScreen";
import { useToast } from "./ToastProvider";
import { ApiError, friendlyAuthError, postJSON } from "@/lib/api";
import { EMAIL_RE, passwordError as validatePassword } from "@/lib/validation";
import { clearPendingAuth, getPendingEmail, setPendingAuth } from "@/lib/pending-auth";
import { usePreviewHref } from "@/lib/navigation";

/**
 * Self-service Forgot / Reset Password flow on the Study Malawi blueprint:
 *  Step 1: Enter account email -> `POST /auth/forgot-password` (always generic)
 *  Step 2: Enter 6-digit OTP + new password -> `POST /auth/reset-password`
 *  Step 3: SuccessScreen -> Continue to Login
 */
export function ForgotPasswordScreen() {
  const router = useRouter();
  const withPreview = usePreviewHref();
  const { showToast } = useToast();

  const [step, setStep] = useState<"request" | "reset" | "done">("request");
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | undefined>();

  const [digits, setDigits] = useState<string[]>(() =>
    Array<string>(OTP_CODE_LENGTH).fill(""),
  );
  const [codeError, setCodeError] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [confirmError, setConfirmError] = useState<string | undefined>();
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const otpRef = useRef<OtpInputHandle>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initial = params.get("email") || getPendingEmail();
    if (initial) setEmail(initial);
    // AU05: the address lives in session storage; do not leave it in the URL.
    params.delete("email");
    const query = params.toString();
    window.history.replaceState(
      null,
      "",
      window.location.pathname + (query ? `?${query}` : "") + window.location.hash,
    );
  }, []);

  async function handleRequestCode(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const trimmed = email.trim();
    if (!EMAIL_RE.test(trimmed)) {
      setEmailError("Enter a valid email address");
      return;
    }

    setEmailError(undefined);
    setBannerError(null);
    setSubmitting(true);

    try {
      await postJSON("/auth/forgot-password", { email: trimmed });
      setPendingAuth({ email: trimmed });
      setSubmitting(false);
      setStep("reset");
      showToast("If that address has an account, a reset code is on its way. Check your inbox.");
      setTimeout(() => otpRef.current?.focusFirst(), 60);
    } catch (err) {
      setSubmitting(false);
      setBannerError(friendlyAuthError(err));
    }
  }

  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;

    const code = digits.join("");
    let hasErr = false;

    if (code.length < OTP_CODE_LENGTH) {
      setCodeError("Enter the 6-digit code from your email");
      otpRef.current?.shake();
      hasErr = true;
    }
    const pwErr = validatePassword(newPassword);
    if (pwErr) {
      setPasswordError(pwErr);
      hasErr = true;
    }
    if (confirmPassword !== newPassword) {
      setConfirmError("Passwords don't match");
      hasErr = true;
    }
    if (hasErr) return;

    setBannerError(null);
    setSubmitting(true);

    try {
      await postJSON("/auth/reset-password", {
        email: email.trim(),
        code,
        new_password: newPassword,
      });
      setSubmitting(false);
      clearPendingAuth();
      setStep("done");
    } catch (err) {
      setSubmitting(false);
      const errCode = err instanceof ApiError ? err.code || "" : "";
      if (errCode === "code_invalid" || errCode === "code_expired") {
        // Wrong or timed-out code: clear the boxes and offer a new code right
        // here instead of leaving a dead end.
        setDigits(Array<string>(OTP_CODE_LENGTH).fill(""));
        otpRef.current?.shake();
        setCodeError(
          "That code is wrong or has expired. Send a fresh code and try again.",
        );
        return;
      }
      setBannerError(friendlyAuthError(err));
    }
  }

  if (step === "done") {
    return (
      <SuccessScreen
        title="Password updated!"
        detail="You can now sign in to Study Malawi with your new password."
        ctaLabel="Back to Login"
        // AU05: no address in browser history once recovery has finished.
        onAction={() => router.push(withPreview("/login"))}
      />
    );
  }

  const requesting = step === "request";

  function restartRequest() {
    clearPendingAuth();
    setBannerError(null);
    setCodeError(null);
    setDigits(Array<string>(OTP_CODE_LENGTH).fill(""));
    setStep("request");
  }

  return (
    <>
      <HeroHeader short backHref={withPreview("/login")} backLabel="Back to sign in" />

      <section className="panel anim">
        <h1 className="h2">
          {requesting ? "Reset your password" : "Choose a new password"}
        </h1>
        <p className="sub">
          {requesting ? (
            <>
              Enter the email you use for Study Malawi and we&apos;ll send you a
              6-digit reset code.
            </>
          ) : (
            <>
              Enter the 6-digit code sent to{" "}
              <strong style={{ color: "var(--ink)", wordBreak: "break-all" }}>
                {email}
              </strong>{" "}
              and choose a new password.
            </>
          )}
        </p>

        {/* Both return actions live at the top of the card so they stay visible
            on short phones instead of being pinned below the form. */}
        <p className="auth-prompt">
          {requesting ? (
            <>
              Remembered your password?{" "}
              <Link href={withPreview("/login")}>Back to sign in</Link>
            </>
          ) : (
            <>
              <span>Need another code?</span>{" "}
              <button type="button" className="linkish" onClick={restartRequest}>
                Change email or resend
              </button>
            </>
          )}
        </p>

        {bannerError && (
          <div style={{ marginTop: 0 }}>
            <ErrorLine>{bannerError}</ErrorLine>
          </div>
        )}

        {requesting ? (
          <>
            <form noValidate onSubmit={handleRequestCode} style={{ marginTop: 20 }}>
              <TextField
                id="forgotEmail"
                name="email"
                label="Email address"
                type="email"
                icon={Mail}
                value={email}
                onChange={(v) => {
                  setEmail(v);
                  if (emailError) setEmailError(undefined);
                }}
                inputMode="email"
                autoComplete="email"
                enterKeyHint="done"
                error={emailError}
              />
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting && <Spinner />}
                {submitting ? "Sending…" : "Send reset code"}
              </button>
            </form>

            <p className="small-note">
              <Check size={13} strokeWidth={2.6} aria-hidden="true" /> We never
              share your email with anyone.
            </p>
          </>
        ) : (
          <>
            <form noValidate onSubmit={handleResetSubmit} style={{ marginTop: 20 }}>
              <label htmlFor="reset-otp-1" className="otp-label">
                Enter 6-digit code
              </label>
              <OtpInput
                ref={otpRef}
                idPrefix="reset-otp"
                groupLabel="Reset code"
                digits={digits}
                onDigitsChange={(next) => {
                  setDigits(next);
                  setCodeError(null);
                }}
                error={codeError}
                disabled={submitting}
              />
              {codeError && <ErrorLine>{codeError}</ErrorLine>}

              <PasswordField
                id="newPassword"
                label="New password"
                value={newPassword}
                onChange={(v) => {
                  setNewPassword(v);
                  if (passwordError) setPasswordError(undefined);
                }}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                enterKeyHint="next"
                error={passwordError}
                wrapperClassName="mt20"
              />

              <PasswordField
                id="confirmNewPassword"
                label="Confirm new password"
                value={confirmPassword}
                onChange={(v) => {
                  setConfirmPassword(v);
                  if (confirmError) setConfirmError(undefined);
                }}
                autoComplete="new-password"
                enterKeyHint="done"
                error={confirmError}
              />

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting && <Spinner />}
                {submitting ? "Updating…" : "Reset password"}
              </button>
            </form>
          </>
        )}
      </section>
    </>
  );
}
