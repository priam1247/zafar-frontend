"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { ApiError, authPostJSON, type DriveDoc } from "@/lib/api";
import { useFocusTrap } from "@/lib/use-focus-trap";
import { useToast } from "./ToastProvider";

const REASONS = [
  "The PDF won't open",
  "Wrong paper, subject or year",
  "Pages are missing",
  "Blurred or unreadable scan",
  "Other problem",
] as const;

function errorText(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case "report_file_missing":
        return "This file was removed from the library since the list loaded. Refresh the shelf and try again.";
      case "report_validation_unavailable":
        return "We can't check the file right now. Please try again shortly.";
      case "rate_limited":
        return "Too many reports in a short time. Try again in 2 minutes.";
      case "maintenance":
        return "The library is under maintenance. Try again when we're back.";
      default:
        return err.message || "The report could not be sent. Please try again.";
    }
  }
  return "Could not reach the server. Check your connection and try again.";
}

/** Student "report a broken file" path that feeds /admin/reports (V19/M4). */
export function ReportFileDialog({
  doc,
  onClose,
}: {
  doc: DriveDoc | null;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const trapRef = useFocusTrap(Boolean(doc));
  const [reason, setReason] = useState<string>(REASONS[0]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!doc || busy) return;
    setBusy(true);
    setError("");
    try {
      // The API looks the name up from file_id; sending file_name is a 422.
      const payload: Record<string, unknown> = {
        file_id: doc.id,
        reason: reason.slice(0, 160),
      };
      const cleanNote = note.trim();
      if (cleanNote) payload.note = cleanNote.slice(0, 2000);
      await authPostJSON("/reports", payload);
      showToast("Thanks — the library team will check this file.");
      setReason(REASONS[0]);
      setNote("");
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AnimatePresence>
      {doc && (
        <div
          className="modal-wrap"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reportFileTitle"
        >
          <motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => { if (!busy) onClose(); }}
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
              <h2 id="reportFileTitle">Report a problem with this file</h2>
              <button
                type="button"
                aria-label="Close"
                className="modal-close"
                disabled={busy}
                onClick={onClose}
              >
                <X size={17} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
            <p className="modal-text" style={{ overflowWrap: "anywhere" }}>
              {doc.name.replace(/\.pdf$/i, "").replace(/_/g, " ")}
            </p>
            <form onSubmit={submit} className="stack-sm" style={{ marginTop: 14 }}>
              <div className="field">
                <label htmlFor="report-reason">What went wrong?</label>
                <div className="control">
                  <select
                    id="report-reason"
                    className="inp select-clean"
                    value={reason}
                    onChange={(e) => { setReason(e.target.value); setError(""); }}
                  >
                    {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="report-note">
                  Extra note <span style={{ fontWeight: 400, color: "var(--ink-3)" }}>(optional)</span>
                </label>
                <div className="control">
                  <textarea
                    id="report-note"
                    rows={3}
                    maxLength={2000}
                    value={note}
                    onChange={(e) => { setNote(e.target.value); setError(""); }}
                    placeholder="Anything that helps us find the problem…"
                    className="inp"
                    style={{ height: "auto", padding: "12px 14px", borderRadius: 15 }}
                  />
                </div>
              </div>
              {error && <p role="alert" className="field-err-box">{error}</p>}
              <div className="modal-actions">
                <button type="button" className="btn btn-outline" disabled={busy} onClick={onClose}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? "Sending…" : "Send report"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
