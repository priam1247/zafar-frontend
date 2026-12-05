"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HeroHeader } from "./HeroHeader";
import { FloatingField } from "./FloatingField";
import { OtpInput, OTP_CODE_LENGTH, type OtpInputHandle } from "./OtpInput";
import { PasswordField } from "./PasswordField";
import { SuccessScreen } from "./SuccessScreen";
import { PhoneShell } from "./PhoneShell";
import { useToast } from "./ToastProvider";
import {
  BCRYPT_MAX_PASSWORD_BYTES,
  friendlyAuthError,
  postJSON,
  utf8ByteLength,
} from "@/lib/api";
import { getPendingEmail, setPendingAuth } from "@/lib/pending-auth";
import { cn } from "@/lib/utils";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Self-service Forgot / Reset Password flow matching `studymw-auth-next` design:
 *  Step 1: Enter account email -> `POST /auth/forgot-password`
 *  Step 2: Enter 6-digit OTP + new password -> `POST /auth/reset-password`
 *  Step 3: SuccessScreen -> Continue to Login
 */
export function ForgotPasswordScreen() {
  const router = useRouter();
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
      showToast("Reset code sent — check your email inbox.");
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
    if (newPassword.length < 8) {
      setPasswordError("Password must be at least 8 characters");
      hasErr = true;
    } else if (
      newPassword.length > 128 ||
      utf8ByteLength(newPassword) > BCRYPT_MAX_PASSWORD_BYTES
    ) {
      setPasswordError("Password must be at most 72 characters (or 72 bytes)");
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
      setStep("done");
    } catch (err) {
      setSubmitting(false);
      setBannerError(friendlyAuthError(err));
    }
  }

  return (
    <PhoneShell>
      {step === "done" ? (
        <SuccessScreen
          title="Password updated!"
          detail="You can now sign in to STUDYMW with your new password."
          ctaLabel="Back to Login"
          onAction={() =>
            router.push(`/login?email=${encodeURIComponent(email.trim())}`)
          }
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <HeroHeader
            title={step === "request" ? "Reset Password" : "New Password"}
          />

          <section className="relative z-20 -mt-6 flex flex-1 flex-col overflow-y-auto rounded-t-[28px] bg-white px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            {bannerError && (
              <div
                role="alert"
                className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-700"
              >
                {bannerError}
              </div>
            )}

            {step === "request" ? (
              <>
                <p className="text-xs leading-relaxed text-neutral-600">
                  Enter the email address on your STUDYMW account and we&apos;ll
                  send you a 6-digit reset code.
                </p>

                <form
                  noValidate
                  onSubmit={handleRequestCode}
                  className="mt-4 flex flex-col"
                >
                  <FloatingField
                    id="forgotEmail"
                    label="Email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(v) => {
                      setEmail(v);
                      if (emailError) setEmailError(undefined);
                    }}
                    inputMode="email"
                    autoComplete="email"
                    enterKeyHint="done"
                    error={emailError}
                    errorId="forgotEmailError"
                    ariaDescribedBy="forgotEmailError"
                  />

                  <button
                    type="submit"
                    disabled={submitting}
                    className="mt-4 w-full rounded-full bg-linear-to-r from-brand-900 to-brand-500 py-3.5 text-[15px] font-semibold text-white shadow-md shadow-brand-700/20 transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
                  >
                    {submitting ? "Sending code..." : "Send reset code"}
                  </button>
                </form>

                <p className="mt-auto pt-5 text-center text-xs text-neutral-700">
                  <span>Remembered your password?</span>{" "}
                  <Link
                    href="/login"
                    className="ml-1 font-semibold text-brand-700 hover:underline"
                  >
                    Back to Login
                  </Link>
                </p>
              </>
            ) : (
              <>
                <p className="text-xs leading-relaxed text-neutral-600">
                  Enter the 6-digit code sent to{" "}
                  <span className="break-all font-semibold text-neutral-900">
                    {email}
                  </span>{" "}
                  and choose a new password.
                </p>

                <form
                  noValidate
                  onSubmit={handleResetSubmit}
                  className="mt-4 flex flex-col"
                >
                  <label
                    htmlFor="reset-otp-1"
                    className="mb-2 text-xs font-medium text-neutral-600"
                  >
                    6-digit reset code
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
                  <p
                    role="alert"
                    className={cn(
                      "mt-1.5 text-xs text-red-600",
                      !codeError && "hidden",
                    )}
                  >
                    {codeError ?? ""}
                  </p>

                  <PasswordField
                    id="newPassword"
                    label="New password"
                    name="newPassword"
                    value={newPassword}
                    onChange={(v) => {
                      setNewPassword(v);
                      if (passwordError) setPasswordError(undefined);
                    }}
                    autoComplete="new-password"
                    showHint={true}
                    error={passwordError}
                    errorId="newPasswordError"
                    hintId="newPasswordHint"
                    enterKeyHint="next"
                    wrapperClassName="mt-3.5"
                  />

                  <PasswordField
                    id="confirmNewPassword"
                    label="Confirm new password"
                    name="confirmNewPassword"
                    value={confirmPassword}
                    onChange={(v) => {
                      setConfirmPassword(v);
                      if (confirmError) setConfirmError(undefined);
                    }}
                    autoComplete="new-password"
                    showHint={false}
                    error={confirmError}
                    errorId="confirmNewPasswordError"
                    hintId="confirmNewPasswordHint"
                    enterKeyHint="done"
                    wrapperClassName="mt-3"
                  />

                  <button
                    type="submit"
                    disabled={submitting}
                    className="mt-4 w-full rounded-full bg-linear-to-r from-brand-900 to-brand-500 py-3.5 text-[15px] font-semibold text-white shadow-md shadow-brand-700/20 transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
                  >
                    {submitting ? "Updating..." : "Reset password"}
                  </button>
                </form>

                <p className="mt-auto pt-4 text-center text-xs text-neutral-700">
                  <span>Need another code?</span>{" "}
                  <button
                    type="button"
                    onClick={() => setStep("request")}
                    className="ml-1 font-semibold text-brand-700 hover:underline"
                  >
                    Change email or resend
                  </button>
                </p>
              </>
            )}
          </section>
        </div>
      )}
    </PhoneShell>
  );
}
