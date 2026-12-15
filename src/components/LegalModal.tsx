"use client";

import { useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X } from "lucide-react";
import { useFocusTrap } from "@/lib/use-focus-trap";

export type LegalDocKind = "terms" | "privacy" | null;

/**
 * Terms of Service / Privacy Policy sheet — flat Study Malawi styling
 * (`.modal-*` classes in globals.css): no shadows, hairline border, froth
 * sheet over a blaqua backdrop. Focus-trapped, Escape to close.
 */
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
          className="modal-wrap"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legalModalTitle"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="modal-backdrop"
            onClick={onClose}
          />
          <motion.div
            ref={trapRef}
            tabIndex={-1}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="modal-sheet"
          >
            <div className="modal-head">
              <div>
                <h2 id="legalModalTitle" className="h2" style={{ fontSize: 18 }}>
                  {open === "terms" ? "Terms of Service" : "Privacy Policy"}
                </h2>
                <p style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 2 }}>
                  Effective date: 5 December 2026
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="modal-close"
              >
                <X size={17} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            <div className="modal-body">
              {open === "terms" ? (
                <>
                  <p>
                    <strong>1. Educational Purpose &amp; Eligibility.</strong>{" "}
                    Study Malawi provides free educational access to Malawian
                    MSCE, JCE, and PSLCE past examination papers, marking keys,
                    textbooks, and revision notes strictly for personal study,
                    teaching, and classroom preparation.
                  </p>
                  <p>
                    <strong>2. Fair Daily Allowances &amp; Acceptable Use.</strong>{" "}
                    To keep bandwidth and hosting free for every learner, each
                    verified account receives a daily download allowance per
                    library shelf, resetting automatically at 02:00 Malawi time
                    (00:00 UTC). Automated scraping, bulk mirroring, account
                    reselling, or redistributing Study Malawi files for
                    commercial sale is prohibited.
                  </p>
                  <p>
                    <strong>3. Intellectual Property.</strong> Examination
                    papers and marking schemes remain the property of their
                    respective examining bodies (including MANEB) and authors,
                    shared here for non-commercial educational revision.
                  </p>
                  <p>
                    <strong>4. Account Security &amp; Enforcement.</strong> You
                    are responsible for safeguarding your login credentials and
                    verification codes. Administrators may suspend or remove
                    accounts that attempt to bypass fair-use limits, abuse
                    request queues, or disrupt the service.
                  </p>
                  <p>
                    <strong>5. Service Availability.</strong> Study Malawi is
                    provided free of charge on an &ldquo;as is&rdquo; basis
                    without warranties of uninterrupted uptime.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong>1. Information We Collect.</strong> When you create
                    or use a Study Malawi account, we collect your Gmail
                    address, chosen username or Google profile name, an
                    encrypted password hash (for email accounts), and minimal
                    operational logs (timestamped download counts per section
                    and missing-paper requests you submit).
                  </p>
                  <p>
                    <strong>2. How We Use Your Data.</strong> Your email is used
                    solely to send verification and password-reset codes and
                    identify your account. Download records are used exclusively
                    to calculate your daily fair-use allowance and aggregate
                    library usage statistics.
                  </p>
                  <p>
                    <strong>3. Browser Storage on Your Device.</strong> Study
                    Malawi stores your authentication token and a local list of
                    files downloaded on your device (scoped to your account) so
                    cards can display &ldquo;Downloaded&rdquo;. We do not use
                    advertising trackers or third-party analytics cookies. You
                    can clear local download history at any time in Settings.
                  </p>
                  <p>
                    <strong>4. Infrastructure &amp; Third Parties.</strong> Study
                    Malawi never sells or rents student data. Requests are
                    processed by Cloudflare (edge delivery), Koyeb (API hosting),
                    and Google Identity Services (only when you choose Continue
                    with Google).
                  </p>
                  <p>
                    <strong>5. Data Retention &amp; Deletion.</strong> Account
                    records remain active while you use Study Malawi. You may
                    request permanent account deletion through the Help &amp;
                    Support page at any time.
                  </p>
                </>
              )}
            </div>

            <button type="button" onClick={onClose} className="btn btn-primary mt20">
              Got it
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
