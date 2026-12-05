"use client";

import { useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";

export type LegalDocKind = "terms" | "privacy" | null;

export function LegalModal({
  open,
  onClose,
}: {
  open: LegalDocKind;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legalModalTitle"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="relative z-10 flex max-h-[82dvh] w-full max-w-[430px] flex-col rounded-t-[28px] bg-white p-6 shadow-2xl sm:rounded-[28px]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-neutral-100 pb-3.5">
              <h2
                id="legalModalTitle"
                className="text-base font-bold text-neutral-900"
              >
                {open === "terms" ? "Terms of Service" : "Privacy Policy"}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-field text-neutral-600 transition hover:bg-neutral-200"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-3 overflow-y-auto pr-1 text-xs leading-relaxed text-neutral-600">
              {open === "terms" ? (
                <>
                  <p>
                    <strong className="text-neutral-900">
                      1. Educational use.
                    </strong>{" "}
                    STUDYMW provides free access to MSCE, JCE, and PSLC past
                    papers, marking keys, textbooks, and summary notes for
                    personal study and classroom preparation in Malawi.
                  </p>
                  <p>
                    <strong className="text-neutral-900">
                      2. Fair daily allowances.
                    </strong>{" "}
                    To keep STUDYMW free and fast for every learner, each
                    account has a daily download allowance per section that
                    resets automatically at 02:00 Malawi time (00:00 UTC).
                    Automated scraping or sharing automated download scripts is
                    not permitted.
                  </p>
                  <p>
                    <strong className="text-neutral-900">
                      3. Account responsibility.
                    </strong>{" "}
                    Keep your password and verification codes private. Accounts
                    abusing the service may be suspended by an administrator.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong className="text-neutral-900">
                      1. What we store.
                    </strong>{" "}
                    STUDYMW stores your email address, display name/username,
                    encrypted password hash (when signing up with email), and
                    daily download counts needed to enforce fair-use limits.
                  </p>
                  <p>
                    <strong className="text-neutral-900">
                      2. Stored on your phone.
                    </strong>{" "}
                    Your sign-in token and the list of files you downloaded on
                    this device stay in your browser storage so cards can show
                    &ldquo;Downloaded&rdquo;. You can clear local history at any
                    time in Settings.
                  </p>
                  <p>
                    <strong className="text-neutral-900">
                      3. No selling of data.
                    </strong>{" "}
                    STUDYMW never sells student information or shares your
                    email address with advertisers.
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="mt-5 w-full rounded-full bg-linear-to-r from-brand-900 to-brand-500 py-3 text-sm font-semibold text-white shadow-md shadow-brand-700/20 transition hover:brightness-105 active:scale-[0.99]"
            >
              Got it
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
