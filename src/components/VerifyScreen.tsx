"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, useAnimationControls } from "motion/react";
import { HeroHeader } from "./HeroHeader";
import { useToast } from "./ToastProvider";
import type { SuccessResult } from "./SuccessScreen";
import { ApiError, friendlyAuthError, postJSON } from "@/lib/api";
import {
  getPendingEmail,
  getPendingUsername,
  setPendingAuth,
} from "@/lib/pending-auth";
import { cn } from "@/lib/utils";

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

/**
 * 6-digit OTP Email Verification screen — 1:1 visual match with `studymw-auth-next`:
 * HeroHeader ("Verify Email") + overlapping rounded-[28px] white sheet, inbox
 * card, 6 individual numeric OTP boxes with auto-advance, backspace, paste,
 * auto-submit, Motion shake on error, and 30s resend countdown.
 *
 * Wired to `POST /auth/verify` and `POST /auth/resend`.
 */
export function VerifyScreen({
  onVerified,
}: {
  onVerified: (result: SuccessResult) => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const [email, setEmail] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramEmail = params.get("email")?.trim() || "";
    const stored = getPendingEmail();
    const resolved = paramEmail || stored;
    if (!resolved) {
      router.replace("/signup");
      return;
    }
    if (paramEmail) {
      setPendingAuth({ email: paramEmail, username: getPendingUsername() });
    }
    if (params.get("resend") === "1") {
      postJSON("/auth/resend", { email: resolved }).catch(() => {});
    }
    setEmail(resolved);
    setReady(true);
  }, [router]);

  const [digits, setDigits] = useState<string[]>(() =>
    Array<string>(CODE_LENGTH).fill(""),
  );
  const [otpError, setOtpError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);

  const shakeControls = useAnimationControls();
  const inputRefs = useRef<Array<HTMLInputElement | null>>(
    Array<HTMLInputElement | null>(CODE_LENGTH).fill(null),
  );

  // Focus the first digit when the screen opens
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => inputRefs.current[0]?.focus(), 60);
    return () => clearTimeout(t);
  }, [ready]);

  // Resend countdown — one tick per second, self-cleaning on unmount
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [secondsLeft]);

  function triggerShake() {
    shakeControls.start(
      { x: [0, -1, 2, -3, 3, -3, 3, -2, 1, 0] },
      { duration: 0.4, ease: "easeOut" },
    );
  }

  async function submitCode(code: string) {
    if (verifying || !email) return;
    if (code.length < CODE_LENGTH) {
      setOtpError("Please enter all 6 digits from your email.");
      triggerShake();
      return;
    }

    setVerifying(true);
    setOtpError(null);

    try {
      await postJSON("/auth/verify", { email, code });
      const username = getPendingUsername();
      onVerified({
        title: "Email verified!",
        detail: username
          ? `Welcome to STUDYMW, ${username}! Sign in with your email and password to start downloading.`
          : "Welcome to STUDYMW — sign in with your email and password to start downloading.",
        ctaLabel: "Continue to Login",
      });
    } catch (err) {
      setVerifying(false);
      setDigits(Array<string>(CODE_LENGTH).fill(""));
      setTimeout(() => inputRefs.current[0]?.focus(), 30);
      triggerShake();

      if (err instanceof ApiError && (err.status === 429 || /expired/i.test(err.message))) {
        setSecondsLeft(0);
      }
      setOtpError(friendlyAuthError(err));
    }
  }

  function handleDigitChange(index: number, raw: string) {
    const digit = raw.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[index] = digit;
    setDigits(next);
    setOtpError(null);
    if (digit && index < CODE_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
    if (next.join("").length === CODE_LENGTH && !verifying) {
      void submitCode(next.join(""));
    }
  }

  function handleDigitKeyDown(
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, CODE_LENGTH);
    if (!pasted) return;
    const next = Array<string>(CODE_LENGTH)
      .fill("")
      .map((_, i) => pasted[i] ?? "");
    setDigits(next);
    setOtpError(null);
    inputRefs.current[Math.min(pasted.length, CODE_LENGTH - 1)]?.focus();
    if (pasted.length === CODE_LENGTH && !verifying) {
      void submitCode(pasted);
    }
  }

  async function handleResend() {
    if (secondsLeft > 0 || resending || !email) return;
    setResending(true);
    setOtpError(null);
    try {
      await postJSON("/auth/resend", { email });
      showToast(`New 6-digit code sent to ${email}`);
      setSecondsLeft(RESEND_SECONDS);
    } catch (err) {
      if (err instanceof ApiError && /already verified|cannot resend/i.test(err.message)) {
        showToast("That email is already verified — sign in below.");
        router.push(`/login?email=${encodeURIComponent(email)}&verified=1`);
        return;
      }
      setOtpError(friendlyAuthError(err));
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <HeroHeader title="Verify Email" />

      {/* Overlapping Rounded Bottom Sheet */}
      <section className="relative z-20 -mt-6 flex flex-1 flex-col overflow-y-auto rounded-t-[28px] bg-white px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-start gap-3.5 rounded-2xl border border-line bg-field p-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-700/10 text-brand-700">
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
              />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-neutral-900">
              Check your email inbox
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-neutral-600">
              We sent a 6-digit verification code to{" "}
              <span
                id="verifyEmailDisplay"
                className="break-all font-semibold text-neutral-900"
              >
                {email || "..."}
              </span>
              . It can take a minute to arrive — if you don&apos;t see it, check
              your spam folder.
            </p>
          </div>
        </div>

        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (verifying) return;
            void submitCode(digits.join(""));
          }}
          className="mt-6 flex flex-col"
        >
          <label
            htmlFor="otp-1"
            className="mb-2.5 text-xs font-medium text-neutral-600"
          >
            Enter 6-digit code
          </label>
          <motion.div
            animate={shakeControls}
            onPaste={handlePaste}
            role="group"
            aria-label="Verification code"
            aria-describedby="otpError"
            className="grid grid-cols-6 gap-2"
          >
            {digits.map((digit, i) => (
              <input
                key={i}
                id={`otp-${i + 1}`}
                ref={(el) => {
                  inputRefs.current[i] = el;
                }}
                type="text"
                inputMode="numeric"
                maxLength={1}
                value={digit}
                autoComplete={i === 0 ? "one-time-code" : undefined}
                aria-label={`Digit ${i + 1}`}
                onChange={(e) => handleDigitChange(i, e.target.value)}
                onKeyDown={(e) => handleDigitKeyDown(i, e)}
                className={cn(
                  "h-12 w-full rounded-xl border bg-field text-center text-lg font-semibold text-neutral-900 transition focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-3 focus:ring-brand-700/15",
                  otpError && !digit ? "border-red-500" : "border-line",
                )}
              />
            ))}
          </motion.div>
          <p
            id="otpError"
            role="alert"
            className={cn(
              "mt-2 text-xs text-red-600",
              !otpError && "hidden",
            )}
          >
            {otpError ?? ""}
          </p>

          <button
            type="submit"
            disabled={verifying}
            className="mt-5 w-full rounded-full bg-linear-to-r from-brand-900 to-brand-500 py-3.5 text-[15px] font-semibold text-white shadow-md shadow-brand-700/20 transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
          >
            {verifying ? "Verifying..." : "Verify Email"}
          </button>
        </form>

        {/* Resend Countdown */}
        <div className="mt-4 text-center text-xs text-neutral-600">
          <span>Didn&apos;t receive the code?</span>
          <button
            type="button"
            disabled={secondsLeft > 0 || resending}
            onClick={handleResend}
            className="ml-1 font-semibold text-brand-700 transition hover:underline disabled:cursor-not-allowed disabled:text-neutral-400"
          >
            {resending
              ? "Sending..."
              : secondsLeft > 0
                ? `Resend in ${secondsLeft}s`
                : "Resend code"}
          </button>
        </div>

        {/* Back to Sign Up */}
        <p className="mt-auto pt-5 text-center text-xs text-neutral-700">
          <span>Wrong email?</span>
          <button
            type="button"
            onClick={() => router.push("/signup")}
            className="ml-1 font-semibold text-brand-700 hover:underline"
          >
            Change email
          </button>
        </p>
      </section>
    </div>
  );
}
