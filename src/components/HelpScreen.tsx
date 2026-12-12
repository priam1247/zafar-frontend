"use client";

import { useEffect, useMemo, useState } from "react";
import { AppShell } from "./AppShell";
import { FloatingField } from "./FloatingField";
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
import { cn } from "@/lib/utils";

const FAQ_ITEMS: Array<{ id: string; q: string; a: string }> = [
  {
    id: "limits",
    q: "How many files can I download each day?",
    a: "Each shelf has its own daily allowance enforced by the server (see Today's allowances on this page). Secondary (MSCE/JCE) and Primary (PSLC) past papers share the Past Papers allowance. Everything is 100% free.",
  },
  {
    id: "reset",
    q: "When does my daily allowance reset?",
    a: "Allowances reset automatically every night at 02:00 Malawi time (00:00 UTC).",
  },
  {
    id: "interrupted",
    q: "What happens if my network drops mid-download?",
    a: "The browser's download manager handles the transfer. If your connection drops, retry or resume the same download when your browser supports it; the proxy charges the daily allowance once when the transfer starts, not when a ticket is requested."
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
  { value: "primary", label: "Past Papers — Primary (PSLC)" },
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
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Honest Live Allowances + Missing Paper Request Form */}
        <div className="space-y-5 lg:col-span-6">
          {/* Live Daily Allowances Table (never hardcodes guesses; reads GET /auth/quota) */}
          <section className="rounded-2xl border border-line bg-field/70 p-5">
            <h2 className="text-sm font-bold text-neutral-900">
              Daily download allowances
            </h2>
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-white">
              {QUOTA_SECTIONS.map((sec) => {
                const b = readQuotaBucket(quota, sec);
                return (
                  <li
                    key={sec}
                    className="flex items-center justify-between px-4 py-2.5 text-xs"
                  >
                    <span className="text-neutral-700">{LIMIT_LABELS[sec]}</span>
                    <strong className="font-bold text-brand-900">
                      {b.limit !== null ? `${b.limit} / day` : "—"}
                    </strong>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2.5 text-[11px] leading-relaxed text-neutral-500">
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
              className="flex items-center justify-between gap-3 rounded-2xl border border-brand-700/25 bg-brand-700/6 p-4 transition hover:bg-brand-700/12"
            >
              <div>
                <h3 className="text-sm font-bold text-brand-900">
                  Chat with STUDYMW Support
                </h3>
                <p className="mt-0.5 text-xs text-neutral-600">
                  Reach us on WhatsApp if you&apos;re stuck signing in.
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-brand-900 px-3.5 py-1.5 text-xs font-semibold text-white">
                WhatsApp →
              </span>
            </a>
          )}

          {/* Request a Missing Paper / Book Form (`POST /requests`) */}
          <section
            id="request"
            className="rounded-2xl border border-line bg-field/70 p-5 sm:p-6"
          >
            <h2 className="text-base font-bold text-neutral-900">
              Ask for a missing file
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-neutral-600">
              Tell us which MSCE, JCE, or PSLC paper, marking key, or textbook
              is missing. Requests go straight to the editors&apos; upload list.
            </p>

            {submittedDone ? (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
                <p className="text-sm font-bold text-emerald-950">
                  Request received!
                </p>
                <p className="mt-1 text-xs leading-relaxed text-emerald-900">
                  We&apos;ve added &ldquo;{title}&rdquo; to the library queue.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTitle("");
                    setNote("");
                    setSubmittedDone(false);
                  }}
                  className="mt-4 rounded-full border border-emerald-300 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100/50"
                >
                  Ask for another file
                </button>
              </div>
            ) : (
              <form noValidate onSubmit={handleSubmit} className="mt-4 space-y-3">
                <div>
                  <label
                    htmlFor="request-section"
                    className="mb-1.5 block text-xs font-semibold text-neutral-700"
                  >
                    Shelf
                  </label>
                  <select
                    id="request-section"
                    value={section}
                    onChange={(e) => setSection(e.target.value as ShelfSection)}
                    className="select-clean h-12 w-full rounded-xl border border-line bg-white pl-3.5 text-[16px] text-neutral-900 transition focus:border-brand-700 focus:outline-none sm:text-sm"
                  >
                    {SECTION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <FloatingField
                  id="request-title"
                  label="Which paper or book? (e.g. MSCE Agriculture 2024 Paper 2)"
                  name="title"
                  maxLength={160}
                  value={title}
                  onChange={(v) => {
                    setTitle(v);
                    if (titleError) setTitleError(undefined);
                    if (formError) setFormError(null);
                  }}
                  error={titleError}
                  errorId="requestTitleError"
                  ariaDescribedBy="requestTitleError"
                />

                <div>
                  <label
                    htmlFor="request-note"
                    className="mb-1.5 block text-xs font-semibold text-neutral-700"
                  >
                    Extra note{" "}
                    <span className="font-normal text-neutral-400">
                      (optional)
                    </span>
                  </label>
                  <textarea
                    id="request-note"
                    rows={3}
                    maxLength={2000}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Author, Form/Standard, MANEB or mock, Paper I or II…"
                    className="w-full rounded-xl border border-line bg-white p-3.5 text-[16px] text-neutral-900 placeholder:text-neutral-400 transition focus:border-brand-700 focus:outline-none sm:text-sm"
                  />
                </div>

                {formError && (
                  <p
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700"
                  >
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-full bg-linear-to-r from-brand-900 to-brand-500 py-3.5 text-sm font-semibold text-white shadow-md shadow-brand-700/20 transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
                >
                  {submitting ? "Sending…" : "Send request"}
                </button>
              </form>
            )}
          </section>
        </div>

        {/* Right Column: Live-Filtered FAQ + Keyboard Shortcut */}
        <section className="space-y-3.5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-neutral-900">
              Frequently asked questions
            </h2>
            <span className="text-xs text-neutral-500">
              {filteredFaq.length}{" "}
              {filteredFaq.length === 1 ? "answer" : "answers"}
            </span>
          </div>

          <input
            type="search"
            value={faqQuery}
            onChange={(e) => setFaqQuery(e.target.value)}
            placeholder="Filter questions…"
            aria-label="Search questions"
            className="h-11 w-full rounded-xl border border-line bg-field px-4 text-[16px] text-neutral-900 placeholder:text-neutral-400 transition focus:border-brand-700 focus:bg-white focus:outline-none sm:text-sm"
          />

          {filteredFaq.length === 0 ? (
            <div className="rounded-2xl border border-line bg-field p-6 text-center text-xs text-neutral-500">
              No FAQ matched &ldquo;{faqQuery}&rdquo;. Use the form to ask us
              directly!
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredFaq.map((item, idx) => (
                <details
                  key={item.id}
                  id={item.id}
                  open={idx === 0}
                  className={cn(
                    "group rounded-2xl border border-line bg-field/70 p-4 open:bg-white",
                  )}
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-neutral-900">
                    <span>{item.q}</span>
                    <span className="text-brand-700 transition group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="mt-2.5 text-xs leading-relaxed text-neutral-600">
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          )}

          <div className="rounded-2xl border border-line bg-field/60 p-4">
            <p className="text-xs font-semibold text-neutral-800">
              Keyboard shortcut
            </p>
            <p className="mt-1 text-xs text-neutral-600">
              Press{" "}
              <kbd className="rounded border border-line bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-brand-900">
                /
              </kbd>{" "}
              on any library shelf to jump straight to the search box.
            </p>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
