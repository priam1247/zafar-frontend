"use client";

import { useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useFocusTrap } from "@/lib/use-focus-trap";

export type LegalDocKind = "terms" | "privacy" | null;

export function LegalModal({
  open,
  onClose,
}: {
  open: LegalDocKind;
  onClose: () => void;
}) {
  const trapRef = useFocusTrap(Boolean(open));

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
            ref={trapRef}
            tabIndex={-1}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="relative z-10 flex max-h-[84dvh] w-full max-w-[450px] flex-col rounded-t-[28px] bg-white p-6 shadow-2xl sm:rounded-[28px]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-neutral-100 pb-3.5">
              <div>
                <h2
                  id="legalModalTitle"
                  className="text-base font-bold text-neutral-900"
                >
                  {open === "terms" ? "Terms of Service" : "Privacy Policy"}
                </h2>
                <p className="text-[11px] text-neutral-400">
                  Effective date: 5 December 2026
                </p>
              </div>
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
                      1. Educational Purpose &amp; Eligibility.
                    </strong>{" "}
                    STUDYMW provides free educational access to Malawian MSCE,
                    JCE, and PSLCE past examination papers, marking keys,
                    textbooks, and revision notes strictly for personal study,
                    teaching, and classroom preparation.
                  </p>
                  <p>
                    <strong className="text-neutral-900">
                      2. Fair Daily Allowances &amp; Acceptable Use.
                    </strong>{" "}
                    To keep bandwidth and hosting free for every learner, each
                    verified account receives a daily download allowance per
                    library shelf, resetting automatically at 02:00 Malawi time
                    (00:00 UTC). Automated scraping, bulk mirroring, account
                    reselling, or redistributing STUDYMW files for commercial
                    sale is prohibited.
                  </p>
                  <p>
                    <strong className="text-neutral-900">
                      3. Intellectual Property.
                    </strong>{" "}
                    Examination papers and marking schemes remain the property
                    of their respective examining bodies (including MANEB) and
                    authors, shared here for non-commercial educational revision.
                  </p>
                  <p>
                    <strong className="text-neutral-900">
                      4. Account Security &amp; Enforcement.
                    </strong>{" "}
                    You are responsible for safeguarding your login credentials
                    and verification codes. Administrators may suspend or
                    remove accounts that attempt to bypass fair-use limits,
                    abuse request queues, or disrupt the service.
                  </p>
                  <p>
                    <strong className="text-neutral-900">
                      5. Service Availability.
                    </strong>{" "}
                    STUDYMW is provided free of charge on an &ldquo;as
                    is&rdquo; basis without warranties of uninterrupted uptime.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong className="text-neutral-900">
                      1. Information We Collect.
                    </strong>{" "}
                    When you create or use a STUDYMW account, we collect your
                    Gmail address, chosen username or Google profile name, an
                    encrypted password hash (for email accounts), and minimal
                    operational logs (timestamped download counts per section
                    and missing-paper requests you submit).
                  </p>
                  <p>
                    <strong className="text-neutral-900">
                      2. How We Use Your Data.
                    </strong>{" "}
                    Your email is used solely to send verification and
                    password-reset codes and identify your account. Download
                    records are used exclusively to calculate your daily
                    fair-use allowance and aggregate library usage statistics.
                  </p>
                  <p>
                    <strong className="text-neutral-900">
                      3. Browser Storage on Your Device.
                    </strong>{" "}
                    STUDYMW stores your authentication token and a local list of
                    files downloaded on your device (scoped to your account) so
                    cards can display &ldquo;Downloaded&rdquo;. We do not use
                    advertising trackers or third-party analytics cookies. You
                    can clear local download history at any time in Settings.
                  </p>
                  <p>
                    <strong className="text-neutral-900">
                      4. Infrastructure &amp; Third Parties.
                    </strong>{" "}
                    STUDYMW never sells or rents student data. Requests are
                    processed by Cloudflare (edge delivery), Koyeb (API
                    hosting), and Google Identity Services (only when you choose
                    Continue with Google).
                  </p>
                  <p>
                    <strong className="text-neutral-900">
                      5. Data Retention &amp; Deletion.
                    </strong>{" "}
                    Account records remain active while you use STUDYMW. You may
                    request permanent account deletion through the Help &amp;
                    Support page at any time.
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
