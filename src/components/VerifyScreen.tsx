"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail } from "lucide-react";
import { HeroHeader } from "./HeroHeader";
import { OtpInput, OTP_CODE_LENGTH, type OtpInputHandle } from "./OtpInput";
import { ErrorLine, Spinner } from "./AuthFields";
import { useToast } from "./ToastProvider";
import type { SuccessResult } from "./SuccessScreen";
import { ApiError, friendlyAuthError, postJSON } from "@/lib/api";
import {
  getPendingEmail,
  getPendingUsername,
  setPendingAuth,
} from "@/lib/pending-auth";
import { preservePreviewParams, usePreviewHref } from "@/lib/navigation";

const RESEND_SECONDS = 30;

/**
 * 6-digit OTP Email Verification screen — Study Malawi blueprint hero + panel
 * frame, flat inbox card, 6 `.otp-box` inputs with auto-advance, backspace,
 * paste and auto-submit (Motion shake on error), and a 30 s resend countdown.
 *
 * Wired to `POST /auth/verify` and `POST /auth/resend` on the live backend.
 * Already-verified accounts are routed to sign-in (never shown an error).
 */
export function VerifyScreen({
  onVerified,
}: {
  onVerified: (result: SuccessResult) => void;
}) {
  const router = useRouter();
  const withPreview = usePreviewHref();
  const { showToast } = useToast();

  const [email, setEmail] = useState("");
  const [ready, setReady] = useState(false);

  const [digits, setDigits] = useState<string[]>(() =>
    Array<string>(OTP_CODE_LENGTH).fill(""),
  );
  const [otpError, setOtpError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [codeExpired, setCodeExpired] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);

  const otpRef = useRef<OtpInputHandle>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramEmail = params.get("email")?.trim() || "";
    const stored = getPendingEmail();
    const resolved = paramEmail || stored;
    if (!resolved) {
      router.replace(preservePreviewParams("/signup", window.location.search));
      return;
    }
    if (paramEmail) {
      // Only keep the draft name when the address still matches (AU03/AU05).
      setPendingAuth({
        email: paramEmail,
        username: paramEmail === stored ? getPendingUsername() : "",
      });
    }
    // `?resend=1` unlocks the button immediately instead of waiting out the
    // countdown, so someone returning from a lost code can ask right away.
    if (params.get("resend") === "1") {
      setSecondsLeft(0);
    }
    setEmail(resolved);
    if (params.get("resendFailed") === "1") {
      setOtpError("We couldn't send a fresh code. Earlier codes may have been replaced; wait a moment and try resending.");
    }
    // AU05: consume the address and one-shot resend flag; pending email is in
    // session storage, so a reload still works without leaking it in the URL.
    params.delete("email");
    params.delete("resendFailed");
    params.delete("resend");
    const query = params.toString();
    window.history.replaceState(
      null,
      "",
      window.location.pathname + (query ? `?${query}` : "") + window.location.hash,
    );
    setReady(true);
  }, [router]);

  // Focus the first digit when the screen opens
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => otpRef.current?.focusFirst(), 60);
    return () => clearTimeout(t);
  }, [ready]);

  // Resend countdown — one tick per second, self-cleaning on unmount
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [secondsLeft]);

  async function sendFreshCode() {
    if (resending || !email) return;
    setResending(true);
    setOtpError(null);
    try {
      await postJSON("/auth/resend", { email });
      showToast(`New 6-digit code sent to ${email}`);
      setCodeExpired(false);
      setDigits(Array<string>(OTP_CODE_LENGTH).fill(""));
      setSecondsLeft(RESEND_SECONDS);
      setTimeout(() => otpRef.current?.focusFirst(), 30);
    } catch (err) {
      const code = err instanceof ApiError ? err.code || "" : "";
      if (code === "resend_unavailable") {
        // The backend uses one neutral code for a missing account, an already
        // verified account and other non-resendable states. Never claim the
        // address is verified — a typo would send the student to a login that
        // cannot work with a false "verified" success banner.
        setOtpError(
          "We can't resend a code for this address. Check it, sign in, or create an account.",
        );
        showToast("Check the email address, or sign in if it's already verified.");
        return;
      }
      setOtpError(friendlyAuthError(err));
    } finally {
      setResending(false);
    }
  }

  async function submitCode(code: string) {
    if (verifying || !email) return;
    if (code.length < OTP_CODE_LENGTH) {
      setOtpError("Please enter all 6 digits from your email.");
      otpRef.current?.shake();
      return;
    }

    setVerifying(true);
    setOtpError(null);

    try {
      const data = await postJSON<{ message?: string }>("/auth/verify", {
        email,
        code,
      });
      const alreadyVerified =
        typeof data?.message === "string" &&
        /already verified/i.test(data.message);
      // AU03: repeat signup keeps the server's original name/password, so a
      // locally stored draft name is not a confirmed identity. Never echo it.
      onVerified({
        title: "Email verified!",
        detail: alreadyVerified
          ? "This email is already verified — sign in with your email and password to continue."
          : "Welcome to Study Malawi — sign in with your email and password to start downloading.",
        ctaLabel: "Continue to Login",
      });
    } catch (err) {
      setVerifying(false);
      setDigits(Array<string>(OTP_CODE_LENGTH).fill(""));
      setTimeout(() => otpRef.current?.focusFirst(), 30);
      otpRef.current?.shake();

      const code = err instanceof ApiError ? err.code || "" : "";
      if (code === "account_missing") {
        // Nothing to verify for that address — start over at sign-up.
        showToast("That email is not registered — create an account first.");
        router.replace(withPreview("/signup"));
        return;
      }
      if (code === "code_expired") {
        // Fixable: the 10-minute TTL ran out. Offer a fresh code instead of
        // leaving the student stuck with an error they cannot act on.
        setCodeExpired(true);
        setSecondsLeft(0);
        setOtpError(
          "That code expired. Send a fresh one — we'll email a new 6-digit code.",
        );
        return;
      }
      if (
        code === "rate_limited" ||
        (err instanceof ApiError && err.status === 429)
      ) {
        // A rate limit must not unlock the Resend button; keep the cooldown
        // running instead of inviting another throttled request (L1).
        setSecondsLeft((s) => Math.max(s, RESEND_SECONDS));
        setCodeExpired(false);
      }
      setOtpError(friendlyAuthError(err));
    }
  }

  if (!ready) {
    return (
      <div className="boot" role="status">
        Checking your verification link…
      </div>
    );
  }

  return (
    <>
      <HeroHeader short backHref={withPreview("/signup")} backLabel="Back to sign up" showBrand />

      <section className="panel anim">
        <h1 className="h2">Verify Email</h1>

        {/* Keep the account-switch action above the fold, not pinned to the
            bottom of the sheet where short phones can hide it. */}
        <p className="auth-prompt">
          <span>Wrong email?</span>{" "}
          <button
            type="button"
            className="linkish"
            onClick={() => router.push(withPreview("/signup"))}
          >
            Change email
          </button>
        </p>

        <div className="notice" style={{ marginTop: 0 }}>
          <Mail size={18} strokeWidth={1.9} aria-hidden="true" />
          <div style={{ minWidth: 0 }}>
            <strong style={{ display: "block", fontWeight: 700, color: "var(--ink)" }}>
              Check your email inbox
            </strong>
            <span>
              We sent a 6-digit verification code to{" "}
              <strong id="verifyEmailDisplay" style={{ wordBreak: "break-all" }}>
                {email || "…"}
              </strong>
              . It can take a minute to arrive — if you don&apos;t see it, check
              your spam folder.
            </span>
          </div>
        </div>

        {/* Registering the same email twice keeps the FIRST password on the
            backend. Say so plainly and offer the real remedy (V6). */}
        <p className="small-note" style={{ marginTop: 12, textAlign: "left" }}>
          Signed up before with a different password? The first password you
          chose still applies. If you can&apos;t remember it, verify this code
          and use{" "}
          <Link
            href={withPreview(
              email ? `/forgot-password?email=${encodeURIComponent(email)}` : "/forgot-password",
            )}
            style={{ color: "var(--primary-deep)", fontWeight: 600 }}
          >
            Forgot password?
          </Link>{" "}
          to set a new one.
        </p>

        {codeExpired && (
          <div className="notice ok" role="status" style={{ marginTop: 0 }}>
            <span>
              Need a new code? Use the resend button below and we&apos;ll send
              one right away.
            </span>
          </div>
        )}

        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (verifying) return;
            void submitCode(digits.join(""));
          }}
          style={{ marginTop: 20 }}
        >
          <label htmlFor="otp-1" className="otp-label">
            Enter 6-digit code
          </label>
          <OtpInput
            ref={otpRef}
            idPrefix="otp"
            groupLabel="Verification code"
            digits={digits}
            onDigitsChange={(next) => {
              setDigits(next);
              setOtpError(null);
            }}
            onComplete={(code) => {
              if (!verifying) void submitCode(code);
            }}
            error={otpError}
            disabled={verifying}
          />
          {otpError && <ErrorLine>{otpError}</ErrorLine>}

          <button
            type="submit"
            disabled={verifying}
            className="btn btn-primary"
            style={{ marginTop: 20 }}
          >
            {verifying && <Spinner />}
            {verifying ? "Verifying…" : "Verify Email"}
          </button>
        </form>

        {/* Resend Countdown */}
        <div className="small-note">
          <span>Didn&apos;t receive the code?</span>{" "}
          <button
            type="button"
            className="linkish"
            disabled={secondsLeft > 0 || resending}
            onClick={sendFreshCode}
          >
            {resending
              ? "Sending…"
              : secondsLeft > 0
                ? `Resend in ${secondsLeft}s`
                : "Resend code"}
          </button>
        </div>
      </section>
    </>
  );
}
