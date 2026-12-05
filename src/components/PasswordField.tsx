"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { inputBaseClass } from "./FloatingField";

function EyeOpenIcon() {
  return (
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
        d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.964-7.178z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
      />
    </svg>
  );
}

function EyeClosedIcon() {
  return (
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
        d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243"
      />
    </svg>
  );
}

type PasswordFieldProps = {
  id?: string;
  label?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  /** `current-password` on Login, `new-password` on Sign Up / Reset. */
  autoComplete: string;
  /** The "at least 8 characters" hint renders in Sign Up mode. */
  showHint: boolean;
  errorId: string;
  hintId: string;
  enterKeyHint?: "next" | "done" | "go";
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  wrapperClassName?: string;
};

/** Password field with visibility toggle and live 8-character hint. */
export function PasswordField({
  id = "password",
  label = "Password",
  name = "password",
  value,
  onChange,
  error,
  autoComplete,
  showHint,
  errorId,
  hintId,
  enterKeyHint = "done",
  inputRef,
  onKeyDown,
  wrapperClassName,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const meetsMinimum = value.length >= 8;
  const hintVisible = showHint && !error;

  return (
    <div className={cn("field", wrapperClassName)}>
      <div className="field-box">
        <input
          id={id}
          ref={inputRef}
          name={name}
          type={visible ? "text" : "password"}
          value={value}
          placeholder=" "
          autoComplete={autoComplete}
          enterKeyHint={enterKeyHint}
          aria-describedby={showHint ? `${errorId} ${hintId}` : errorId}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          className={cn(
            inputBaseClass,
            "pr-12",
            error ? "border-red-500" : "border-line",
          )}
        />
        <label className="float-label" htmlFor={id}>
          {label}
        </label>
        <button
          type="button"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
          className="absolute right-1.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-500 transition hover:text-neutral-700"
        >
          {visible ? <EyeClosedIcon /> : <EyeOpenIcon />}
        </button>
      </div>
      <p
        id={errorId}
        role="alert"
        className={cn("mt-1 px-1 text-xs text-red-600", !error && "hidden")}
      >
        {error ?? ""}
      </p>
      <p
        id={hintId}
        className={cn(
          "mt-1 px-1 text-xs",
          !hintVisible && "hidden",
          meetsMinimum ? "text-green-600" : "text-neutral-500",
        )}
      >
        {meetsMinimum
          ? "Meets the minimum of 8 characters"
          : "Use at least 8 characters"}
      </p>
    </div>
  );
}
