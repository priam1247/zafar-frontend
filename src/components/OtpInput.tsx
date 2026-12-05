"use client";

import { forwardRef, useImperativeHandle, useRef } from "react";
import { motion, useAnimationControls } from "motion/react";
import { cn } from "@/lib/utils";

export const OTP_CODE_LENGTH = 6;

export type OtpInputHandle = {
  focusFirst: () => void;
  shake: () => void;
};

type OtpInputProps = {
  idPrefix: string;
  groupLabel: string;
  digits: string[];
  onDigitsChange: (next: string[]) => void;
  onComplete?: (code: string) => void;
  error?: string | null;
  disabled?: boolean;
};

/**
 * Shared 6-digit OTP input row with auto-advance, Backspace step-back,
 * clipboard paste normalisation, and Motion horizontal error shake.
 */
export const OtpInput = forwardRef<OtpInputHandle, OtpInputProps>(
  function OtpInput(
    {
      idPrefix,
      groupLabel,
      digits,
      onDigitsChange,
      onComplete,
      error,
      disabled = false,
    },
    ref,
  ) {
    const shakeControls = useAnimationControls();
    const inputRefs = useRef<Array<HTMLInputElement | null>>(
      Array<HTMLInputElement | null>(OTP_CODE_LENGTH).fill(null),
    );

    useImperativeHandle(ref, () => ({
      focusFirst: () => {
        inputRefs.current[0]?.focus();
      },
      shake: () => {
        shakeControls.start(
          { x: [0, -1, 2, -3, 3, -3, 3, -2, 1, 0] },
          { duration: 0.4, ease: "easeOut" },
        );
      },
    }));

    function handleDigitChange(index: number, raw: string) {
      const digit = raw.replace(/\D/g, "").slice(-1);
      const next = [...digits];
      next[index] = digit;
      onDigitsChange(next);

      if (digit && index < OTP_CODE_LENGTH - 1) {
        inputRefs.current[index + 1]?.focus();
      }
      if (onComplete && next.every((d) => d.length === 1)) {
        onComplete(next.join(""));
      }
    }

    function handleKeyDown(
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
        .slice(0, OTP_CODE_LENGTH);
      if (!pasted) return;
      const next = Array<string>(OTP_CODE_LENGTH)
        .fill("")
        .map((_, idx) => pasted[idx] ?? "");
      onDigitsChange(next);
      const focusIdx = Math.min(pasted.length, OTP_CODE_LENGTH - 1);
      inputRefs.current[focusIdx]?.focus();
      if (onComplete && pasted.length === OTP_CODE_LENGTH) {
        onComplete(next.join(""));
      }
    }

    return (
      <motion.div
        animate={shakeControls}
        onPaste={handlePaste}
        role="group"
        aria-label={groupLabel}
        className="grid grid-cols-6 gap-2"
      >
        {digits.map((digit, i) => (
          <input
            key={i}
            id={`${idPrefix}-${i + 1}`}
            ref={(el) => {
              inputRefs.current[i] = el;
            }}
            type="text"
            inputMode="numeric"
            maxLength={1}
            disabled={disabled}
            value={digit}
            autoComplete={i === 0 ? "one-time-code" : undefined}
            aria-label={`Digit ${i + 1}`}
            onChange={(e) => handleDigitChange(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            className={cn(
              "h-13 w-full rounded-xl border bg-field text-center text-lg font-semibold text-neutral-900 transition focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-3 focus:ring-brand-700/15 disabled:opacity-60",
              error && !digit ? "border-red-500" : "border-line",
            )}
          />
        ))}
      </motion.div>
    );
  },
);
