"use client";

import { motion } from "motion/react";

export type SuccessResult = {
  title: string;
  detail: string;
  ctaLabel?: string;
};

/** Authenticated / completed state (matching studymw-auth-next). */
export function SuccessScreen({
  title,
  detail,
  ctaLabel = "Continue to Library",
  onAction,
}: {
  title: string;
  detail: string;
  ctaLabel?: string;
  onAction: () => void;
}) {
  return (
    <motion.div
      className="flex flex-1 flex-col items-center justify-center px-8 text-center"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
    >
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand-700/10 text-brand-700">
        <svg
          className="h-7 w-7"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2.2}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M5 13l4 4L19 7"
          />
        </svg>
      </div>
      <h2 className="text-xl font-bold text-neutral-900">{title}</h2>
      <p className="mt-1.5 text-sm text-neutral-600">{detail}</p>
      <button
        type="button"
        onClick={onAction}
        className="mt-6 w-full max-w-[240px] rounded-full bg-linear-to-r from-brand-900 to-brand-500 py-3 text-sm font-semibold text-white shadow-md shadow-brand-700/20 transition hover:brightness-105 active:scale-[0.99]"
      >
        {ctaLabel}
      </button>
    </motion.div>
  );
}
