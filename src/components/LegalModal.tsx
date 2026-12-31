"use client";

import { useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X } from "lucide-react";
import { useFocusTrap } from "@/lib/use-focus-trap";
import { SUPPORT_WHATSAPP } from "@/lib/api";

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
                    or use a Study Malawi account we collect your Gmail address
                    (registration is Gmail-only), a chosen display name or your
                    Google profile name, and a one-way password hash for email
                    accounts. If you choose Continue with Google, we receive a
                    Google ID token with your email and profile name. We also
                    keep minimal operational records: timestamped download
                    events with the file ID, file name and shelf; daily
                    allowance counts; missing-paper requests you submit;
                    search terms you type (not linked to your account); and
                    administrator audit entries.
                  </p>
                  <p>
                    <strong>2. How We Use Your Data.</strong> Your email
                    identifies your account and is used for verification and
                    password-reset codes, and for library announcement emails
                    sent by the owner to active accounts (including accounts
                    that have not finished verification). There is no in-app
                    opt-out for those announcements yet. Download records
                    enforce your daily fair-use allowance and produce aggregate
                    library statistics. Requests and search terms help the
                    team decide what to upload next; audit entries record
                    administrator actions.
                  </p>
                  <p>
                    <strong>3. Browser Storage on Your Device.</strong> Study
                    Malawi stores your sign-in token and a local list of files
                    you requested on this device (scoped to your account) so
                    cards can display &ldquo;Requested&rdquo;. The token is kept
                    in local storage if you choose Keep me signed in, otherwise
                    in session storage for this browser session only. Your
                    display name and email are cached in local storage on this
                    device regardless of that choice, and are cleared on
                    sign-out. We do not use advertising trackers or third-party
                    analytics cookies. You can clear local download history at
                    any time in Settings.
                  </p>
                  <p>
                    <strong>4. Infrastructure &amp; Third Parties.</strong> We
                    never sell or rent student data. Your data is processed by
                    Cloudflare (edge delivery and the signed download proxy),
                    Koyeb (API hosting and database), Drime (file storage and
                    delivery), Google Identity Services (its script loads when
                    the sign-in page opens; your Google account details are used
                    only if you choose Continue with Google), and the email delivery service used
                    for verification, reset and announcement messages.
                  </p>
                  <p>
                    <strong>5. Data Retention &amp; Deletion.</strong> Account
                    records remain while you use Study Malawi; download records
                    are retained for allowance enforcement and aggregate
                    statistics. There is no self-service delete button in the
                    app yet. {SUPPORT_WHATSAPP
                      ? "You can request permanent deletion through the support contact on the Help & FAQ page; the owner action is recorded in the audit log."
                      : "We have not published a support contact yet, so deletion requests cannot currently be submitted through the app."}
                  </p>
                  <p>
                    <strong>6. Contact.</strong> The service is operated by the
                    Study Malawi team. {SUPPORT_WHATSAPP
                      ? "The current support channel is shown on the Help & FAQ page."
                      : "We have not published a support contact yet."}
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
