"use client";

import { useEffect, useMemo, useState } from "react";
import { CircleCheck, Mail, Search } from "lucide-react";
import { AppShell } from "./AppShell";
import { TextField } from "./AuthFields";
import { useToast } from "./ToastProvider";
import {
  type QuotaResponse,
  type QuotaSection,
  type ShelfSection,
  QUOTA_SECTIONS,
  SUPPORT_WHATSAPP,
  authGet,
  authPostJSON,
  readQuotaBucket,
  submitRequestErrorMessage,
} from "@/lib/api";

const FAQ_ITEMS: Array<{ id: string; q: string; a: string }> = [
  {
    id: "limits",
    q: "How many files can I download each day?",
    a: "Each shelf has its own daily allowance enforced by the server (see Daily download allowances on this page). Secondary (MSCE/JCE) and Primary (PSLCE) past papers share the Past Papers allowance. Everything is 100% free.",
  },
  {
    id: "reset",
    q: "When does my daily allowance reset?",
    a: "Allowances reset automatically every night at 02:00 Malawi time (00:00 UTC).",
  },
  {
    id: "interrupted",
    q: "What happens if my network drops mid-download?",
    a: "Your browser handles the download once the library issues a short-lived link. If the connection drops, use Resume in your browser's downloads list for that same file: resuming the same link does not spend another allowance. Tapping Download again requests a brand-new ticket and can spend another unit. The allowance is claimed when the transfer starts, not when the ticket is requested.",
  },
  {
    id: "gmail",
    q: "Why do I need a Gmail address to register?",
    a: "Verification and password-reset codes deliver fastest and most reliably to @gmail.com inboxes across Malawi mobile networks, and you can also sign in with one tap using Continue with Google.",
  },
  {
    id: "password",
    q: "How do I reset a forgotten password?",
    a: "Tap Forgot password? on the Login screen (or Reset password in Settings), enter your Gmail address, and use the 6-digit code sent to your inbox.",
  },
  {
    id: "saved",
    q: "Where are my downloaded PDFs saved?",
    a: "All files save directly into your phone or computer's Downloads folder as standard PDFs so you can study offline anytime without using extra data bundles.",
  },
];

const SECTION_OPTIONS: Array<{ value: ShelfSection; label: string }> = [
  { value: "papers", label: "Past Papers — Secondary (MSCE / JCE)" },
  { value: "primary", label: "Past Papers — Primary (PSLCE)" },
  { value: "books", label: "Books" },
  { value: "notes", label: "Notes" },
  { value: "marking-keys", label: "Marking Keys" },
];

const LIMIT_LABELS: Record<QuotaSection, string> = {
  papers: "Past Papers (Secondary & Primary)",
  books: "Books",
  notes: "Notes",
  "marking-keys": "Marking Keys",
};

export function HelpScreen() {
  const { showToast } = useToast();

  const [section, setSection] = useState<ShelfSection>("papers");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");

  const [titleError, setTitleError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedDone, setSubmittedDone] = useState(false);

  const [faqQuery, setFaqQuery] = useState("");
  const [quota, setQuota] = useState<QuotaResponse | null>(null);
  const [quotaFailed, setQuotaFailed] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const s = params.get("section");
    if (
      s === "papers" ||
      s === "primary" ||
      s === "books" ||
      s === "notes" ||
      s === "marking-keys"
    ) {
      setSection(s);
    } else if (s === "primary_papers") {
      setSection("primary");
    } else if (s === "marking_keys") {
      setSection("marking-keys");
    }
    const prefill = params.get("title") || params.get("subject");
    if (prefill) setTitle(prefill.slice(0, 160));

    authGet<QuotaResponse>("/auth/quota")
      .then((q) => setQuota(q))
      .catch(() => setQuotaFailed(true));
  }, []);

  const filteredFaq = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    if (!q) return FAQ_ITEMS;
    return FAQ_ITEMS.filter(
      (item) =>
        item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q),
    );
  }, [faqQuery]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;

    const cleanTitle = title.trim();
    const cleanNote = note.trim();

    if (!cleanTitle) {
      setTitleError("Tell us which paper, book, or marking key you need");
      return;
    }

    setTitleError(undefined);
    setFormError(null);
    setSubmitting(true);

    try {
      const payload: Record<string, unknown> = {
        section,
        title: cleanTitle.slice(0, 160),
      };
      if (cleanNote) payload.note = cleanNote.slice(0, 2000);

      await authPostJSON("/requests", payload);
      setSubmitting(false);
      setSubmittedDone(true);
      showToast("Request sent to the library team!");
    } catch (err) {
      setSubmitting(false);
      setFormError(submitRequestErrorMessage(err));
    }
  }

  return (
    <AppShell
      activeTab="help"
      title="Help & FAQ"
      subtitle="Answers about daily allowances, offline PDFs, and a direct form to ask for a missing paper or book."
    >
      <div className="cols-2">
        {/* Left column: live allowances + request form */}
        <div className="stack">
          {/* Live daily allowances (never hardcodes guesses; reads GET /auth/quota) */}
          <section className="card">
            <h2>Daily download allowances</h2>
            <ul
              className="list"
              style={{ marginTop: 12, listStyle: "none", padding: 0 }}
            >
              {QUOTA_SECTIONS.map((sec) => {
                const b = readQuotaBucket(quota, sec);
                return (
                  <li key={sec}>
                    <span className="lr-main" style={{ paddingTop: 1 }}>
                      {LIMIT_LABELS[sec]}
                    </span>
                    <strong className="lr-end" style={{ color: "var(--ink)" }}>
                      {b.limit !== null ? `${b.limit} / day` : "—"}
                    </strong>
                  </li>
                );
              })}
            </ul>
            <p
              style={{
                margin: "10px 0 0",
                fontSize: 11.5,
                lineHeight: 1.55,
                color: "var(--ink-3)",
              }}
            >
              {quotaFailed
                ? "Couldn't read the live limits right now — each shelf header pill shows your current allowance."
                : "Read directly from the server. Allowances refill every night at 02:00 Malawi time (00:00 UTC)."}
            </p>
          </section>

          {SUPPORT_WHATSAPP && (
            <a
              href={`https://wa.me/${encodeURIComponent(SUPPORT_WHATSAPP)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="quick-card"
              style={{ height: "auto", padding: "14px 16px", textDecoration: "none" }}
            >
              <Mail size={20} strokeWidth={1.8} aria-hidden="true" />
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: "block", fontWeight: 700 }}>
                  Chat with Study Malawi Support
                </span>
                <span
                  style={{
                    display: "block",
                    marginTop: 2,
                    fontSize: 12,
                    fontWeight: 400,
                    color: "var(--ink-2)",
                  }}
                >
                  Reach us on WhatsApp if you&apos;re stuck signing in.
                </span>
              </span>
              <span className="tag primary">WhatsApp →</span>
            </a>
          )}

          {/* Request a missing paper / book form (`POST /requests`) */}
          <section id="request" className="card paper">
            <h2>Ask for a missing file</h2>
            <p className="hint">
              Tell us which MSCE, JCE, or PSLCE paper, marking key, or textbook
              is missing. Requests go straight to the editors&apos; upload list.
            </p>

            {submittedDone ? (
              <div className="state" style={{ marginTop: 14 }}>
                <span className="ic">
                  <CircleCheck size={30} strokeWidth={1.7} aria-hidden="true" />
                </span>
                <h2>Request received!</h2>
                <p>
                  We&apos;ve added &ldquo;{title}&rdquo; to the library queue.
                </p>
                <div className="actions">
                  <button
                    type="button"
                    onClick={() => {
                      setTitle("");
                      setNote("");
                      setSubmittedDone(false);
                    }}
                    className="btn btn-outline btn-sm"
                  >
                    Ask for another file
                  </button>
                </div>
              </div>
            ) : (
              <form
                noValidate
                onSubmit={handleSubmit}
                className="stack-sm"
                style={{ marginTop: 14 }}
              >
                <div>
                  <label htmlFor="request-section" className="lbl">
                    Shelf
                  </label>
                  <select
                    id="request-section"
                    value={section}
                    onChange={(e) => setSection(e.target.value as ShelfSection)}
                    className="inp select-clean"
                  >
                    {SECTION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <TextField
                  id="request-title"
                  name="title"
                  label="Which paper or book? (e.g. MSCE Agriculture 2024 Paper 2)"
                  maxLength={160}
                  value={title}
                  onChange={(v) => {
                    setTitle(v);
                    if (titleError) setTitleError(undefined);
                    if (formError) setFormError(null);
                  }}
                  error={titleError}
                />

                <div className="field">
                  <label htmlFor="request-note">
                    Extra note <span style={{ fontWeight: 400, color: "var(--ink-3)" }}>(optional)</span>
                  </label>
                  <div className="control">
                    <textarea
                      id="request-note"
                      rows={3}
                      maxLength={2000}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Author, Form/Standard, MANEB or mock, Paper I or II…"
                      className="inp"
                      style={{ height: "auto", padding: "12px 14px", borderRadius: 15 }}
                    />
                  </div>
                </div>

                {formError && (
                  <p role="alert" className="field-err-box">
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-primary"
                  style={{ minHeight: 50, borderRadius: 14, fontSize: 15 }}
                >
                  {submitting ? "Sending…" : "Send request"}
                </button>
              </form>
            )}
          </section>

          <section className="card" id="delete-account">
            <h2>Request account deletion</h2>
            <p className="hint" style={{ marginTop: 6 }}>
              There is no self-service delete button in the app yet. The team
              can permanently delete your account and its records on request;
              the action is recorded in the administrator audit log.
            </p>
            {SUPPORT_WHATSAPP ? (
              <a
                className="btn btn-outline btn-sm"
                style={{ marginTop: 12, textDecoration: "none" }}
                target="_blank"
                rel="noopener noreferrer"
                href={`https://wa.me/${encodeURIComponent(SUPPORT_WHATSAPP)}?text=${encodeURIComponent("Hello Study Malawi, please permanently delete my account and its data.")}`}
              >
                Open support chat with a ready message
              </a>
            ) : (
              <p className="hint" style={{ marginTop: 10, color: "var(--danger)" }}>
                We have not published a support contact yet, so deletion
                requests cannot be sent through the app right now.
              </p>
            )}
          </section>
        </div>

        {/* Right column: live-filtered FAQ + keyboard shortcut */}
        <div className="stack">
          <section>
            <div className="row-between" style={{ marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--ink)" }}>
                Frequently asked questions
              </h2>
              <span style={{ fontSize: 12, color: "var(--ink-3)" }}>
                {filteredFaq.length}{" "}
                {filteredFaq.length === 1 ? "answer" : "answers"}
              </span>
            </div>

            <div className="dash-search" style={{ margin: 0 }}>
              <Search size={18} strokeWidth={1.9} aria-hidden="true" />
              <input
                type="search"
                value={faqQuery}
                onChange={(e) => setFaqQuery(e.target.value)}
                placeholder="Filter questions…"
                aria-label="Search questions"
              />
            </div>

            {filteredFaq.length === 0 ? (
              <div className="state" style={{ marginTop: 12 }}>
                <h2>No match</h2>
                <p>
                  No FAQ matched &ldquo;{faqQuery}&rdquo;. Use the form to ask us
                  directly!
                </p>
              </div>
            ) : (
              <div className="stack-sm" style={{ marginTop: 12 }}>
                {filteredFaq.map((item, idx) => (
                  <details
                    key={item.id}
                    id={item.id}
                    open={idx === 0}
                    className="faq-item"
                  >
                    <summary>
                      <span>{item.q}</span>
                      <span className="plus" aria-hidden="true">
                        +
                      </span>
                    </summary>
                    <p className="faq-a">{item.a}</p>
                  </details>
                ))}
              </div>
            )}
          </section>

          <div className="card">
            <p
              style={{
                margin: 0,
                fontSize: 13,
                fontWeight: 700,
                color: "var(--ink)",
              }}
            >
              Keyboard shortcut
            </p>
            <p className="hint">
              Press{" "}
              <kbd
                style={{
                  display: "inline-block",
                  padding: "1px 6px",
                  border: "1px solid var(--line)",
                  borderRadius: 6,
                  background: "var(--paper)",
                  fontFamily: "ui-monospace, Menlo, monospace",
                  fontSize: 11,
                  fontWeight: 700,
                  color: "var(--ink)",
                }}
              >
                /
              </kbd>{" "}
              on any library shelf to jump straight to the search box.
            </p>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
