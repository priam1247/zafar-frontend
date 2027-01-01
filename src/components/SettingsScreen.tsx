"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, X } from "lucide-react";
import { AppShell, resetAppShellSessionCache } from "./AppShell";
import { usePreviewHref } from "@/lib/navigation";
import { useToast } from "./ToastProvider";
import { displayNameError, normalizeDisplayName } from "@/lib/validation";
import {
  type QuotaResponse,
  type QuotaSection,
  type RecentDownload,
  type ShelfSection,
  authGet,
  clearRecentDownloads,
  fetchAdminWhoami,
  fetchCurrentUserProfile,
  fullName,
  getMe,
  getRecentDownloads,
  initials,
  isAdminRole,
  readQuotaBucket,
  safeMessage,
  signOut,
  updateDisplayName,
} from "@/lib/api";
import { useFocusTrap } from "@/lib/use-focus-trap";
import { cn, formatWhen } from "@/lib/utils";

function quotaResourceLabel(section: QuotaSection, count: number): string {
  switch (section) {
    case "books":
      return count === 1 ? "book" : "books";
    case "papers":
      return count === 1 ? "paper" : "papers";
    case "notes":
      return count === 1 ? "note" : "notes";
    case "marking-keys":
      return count === 1 ? "marking key" : "marking keys";
  }
}

const BUCKET_META: Array<{
  key: QuotaSection;
  label: string;
  hint: string;
  href: string;
}> = [
  {
    key: "books",
    label: "Books",
    hint: "Textbooks & revision guides",
    href: "/books",
  },
  {
    key: "papers",
    label: "Past Papers",
    hint: "Secondary (MSCE/JCE) & Primary (PSLCE)",
    href: "/dashboard",
  },
  {
    key: "notes",
    label: "Study Notes",
    hint: "Topic summaries & pamphlets",
    href: "/notes",
  },
  {
    key: "marking-keys",
    label: "Marking Keys",
    hint: "MANEB & mock marking schemes",
    href: "/marking-keys",
  },
];

export function SettingsScreen() {
  const router = useRouter();
  const withPreview = usePreviewHref();
  const { showToast } = useToast();

  const [name, setName] = useState("Student");
  const [userInitials, setUserInitials] = useState("S");
  const [email, setEmail] = useState("");
  const [adminRole, setAdminRole] = useState<string | null>(null);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);

  const [quota, setQuota] = useState<QuotaResponse | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(true);
  const [recent, setRecent] = useState<RecentDownload[]>([]);
  // A Resume link points at the same signed proxy URL as a fresh download.
  // With no allowance left that URL answers with an error document, so do not
  // offer a link that would navigate away from the app.
  const canResume = (item: RecentDownload) => {
    const left = readQuotaBucket(quota, item.section as ShelfSection).left;
    return left === null || left > 0;
  };
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const signOutTrapRef = useFocusTrap(confirmSignOut);

  useEffect(() => {
    if (!confirmSignOut) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setConfirmSignOut(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmSignOut]);

  useEffect(() => {
    const me = getMe();
    setName(fullName());
    setUserInitials(initials());
    setEmail(me.email || "");
    setRecent(getRecentDownloads());

    fetchCurrentUserProfile()
      .then((profile) => {
        if (profile) {
          setName(fullName());
          setUserInitials(initials());
          setEmail(profile.email || "");
        }
      })
      .catch(() => {});

    authGet<QuotaResponse>("/auth/quota")
      .then((res) => setQuota(res))
      .catch(() => {})
      .finally(() => setQuotaLoading(false));

    fetchAdminWhoami()
      .then((who) => {
        if (who?.role && isAdminRole(who.role)) {
          setAdminRole(who.role);
        }
      })
      .catch(() => {});
  }, []);

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = normalizeDisplayName(nameDraft);
    const nameErr = displayNameError(cleaned);
    if (nameErr) {
      showToast(nameErr);
      return;
    }
    setSavingName(true);
    try {
      await updateDisplayName(cleaned);
      setName(fullName());
      setUserInitials(initials());
      setEditingName(false);
      showToast("Display name updated.");
    } catch (err) {
      showToast(safeMessage(err, "Could not update your display name."));
    } finally {
      setSavingName(false);
    }
  }

  function handleClearHistory() {
    clearRecentDownloads();
    setRecent([]);
    showToast("Cleared recent download history on this device.");
  }

  function handleSignOut() {
    resetAppShellSessionCache();
    void signOut().then((outcome) => {
      showToast(
        outcome === "confirmed"
          ? "Signed out here and on your other devices."
          : "Signed out on this device. Other devices may still be signed in — sign out again when you're online.",
      );
    });
    router.replace("/login?switch=1");
  }

  return (
    <AppShell
      activeTab="settings"
      title="Settings"
      subtitle="Your Study Malawi account, today's server download allowances, and recent download activity on this device."
    >
      <Link href={withPreview("/home")} className="settings-return btn btn-outline btn-sm">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to Home
      </Link>
      <div className="cols-2">
        {/* Account summary + session */}
        <div className="stack">
          <section className="card">
            <div className="row-wrap" style={{ gap: 14, flexWrap: "nowrap" }}>
              <span className="avatar lg" aria-hidden="true">
                {userInitials}
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <h2 style={{ overflowWrap: "anywhere" }}>{name}</h2>
                  {adminRole && (
                    <span className="tag primary" style={{ textTransform: "uppercase" }}>
                      {adminRole}
                    </span>
                  )}
                </div>
                <p
                  style={{
                    margin: "3px 0 0",
                    fontSize: 12.5,
                    color: "var(--ink-3)",
                    overflowWrap: "anywhere",
                  }}
                >
                  {email || "Signed in to Study Malawi"}
                </p>
              </div>
            </div>

            {editingName ? (
              <form
                onSubmit={(e) => void handleSaveName(e)}
                style={{
                  marginTop: 14,
                  paddingTop: 14,
                  borderTop: "1px solid var(--line)",
                }}
              >
                <label htmlFor="settingsDisplayName" className="sr-only">
                  Display name
                </label>
                <div className="row-wrap settings-name-actions">
                  <input
                    id="settingsDisplayName"
                    type="text"
                    maxLength={80}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    placeholder="Your display name"
                    className="inp inp-sm"
                    style={{ flex: 1, minWidth: 0 }}
                  />
                  <button
                    type="submit"
                    disabled={savingName}
                    className="btn btn-primary btn-sm"
                  >
                    {savingName ? "Saving…" : "Save"}
                  </button>
                  <button
                    type="button"
                    disabled={savingName}
                    onClick={() => setEditingName(false)}
                    className="btn btn-outline btn-sm"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}

            <div
              className="row-wrap"
              style={{
                marginTop: 14,
                paddingTop: 14,
                borderTop: "1px solid var(--line)",
              }}
            >
              {!editingName && (
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(name === "Student" ? "" : name);
                    setEditingName(true);
                  }}
                  className="btn btn-outline btn-sm"
                >
                  Edit display name
                </button>
              )}
              <Link
                href={withPreview(
                  email
                    ? `/forgot-password?email=${encodeURIComponent(email)}`
                    : "/forgot-password",
                )}
                className="btn btn-outline btn-sm"
              >
                Reset password
              </Link>
              <Link href={withPreview("/help")} className="btn btn-outline btn-sm">
                Help &amp; FAQ
              </Link>
              {adminRole && (
                <Link href={withPreview("/admin")} className="btn btn-primary btn-sm">
                  Open Admin Portal
                </Link>
              )}
            </div>
          </section>

          {/* Sign out card */}
          <section className="card">
            <h3>Session</h3>
            <p className="hint">
              Signing out ends the session on the server, so other devices using
              this account will need to sign in again. Your remaining daily
              download allowance stays safely tracked on the server.
            </p>
            <div style={{ marginTop: 14 }}>
              <button
                type="button"
                onClick={() => setConfirmSignOut(true)}
                className="btn btn-danger-soft btn-sm"
              >
                Log out of Study Malawi
              </button>
            </div>
          </section>
        </div>

        {/* Server allowances + device download history */}
        <div className="stack">
          <section className="card">
            <div>
              <h2>Today&apos;s download allowances</h2>
              <p className="hint">
                Read directly from the server. Resets automatically every night
                at 02:00 Malawi time (00:00 UTC).
              </p>
            </div>

            {quotaLoading ? (
              <div className="stack-sm" style={{ marginTop: 14 }}>
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="skel"
                    style={{ minHeight: 0, height: 62, padding: 12 }}
                    aria-hidden="true"
                  >
                    <i className="w45" />
                    <i style={{ width: "100%" }} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="stack-sm" style={{ marginTop: 14 }}>
                {BUCKET_META.map(({ key, label, hint, href }) => {
                  const b = readQuotaBucket(quota, key);
                  const known = b.left !== null && b.limit !== null && b.limit > 0;
                  const used =
                    b.used !== null
                      ? b.used
                      : known
                        ? Math.max(0, (b.limit as number) - (b.left as number))
                        : 0;
                  const pct =
                    known && b.limit
                      ? Math.min(100, Math.round((used / b.limit) * 100))
                      : 0;

                  return (
                    <div
                      key={key}
                      className="card paper"
                      style={{ padding: 12, borderRadius: 12 }}
                    >
                      <div className="row-between">
                        <div style={{ minWidth: 0 }}>
                          <Link
                            href={href}
                            style={{
                              fontSize: 13,
                              fontWeight: 700,
                              color: "var(--ink)",
                              textDecoration: "none",
                            }}
                          >
                            {label}
                          </Link>
                          <p
                            style={{
                              margin: "2px 0 0",
                              fontSize: 11.5,
                              color: "var(--ink-3)",
                            }}
                          >
                            {hint}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "tag",
                            !known
                              ? ""
                              : b.left === 0
                                ? "amber"
                                : "primary",
                          )}
                        >
                          {known
                            ? `${b.left} ${quotaResourceLabel(key, b.left as number)} remaining`
                            : "—"}
                        </span>
                      </div>
                      {known && (
                        <div className="meter">
                          <i
                            className={b.left === 0 ? "low" : undefined}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Recent downloads on this device */}
          <section className="card">
            <div className="row-between" style={{ alignItems: "flex-start" }}>
              <div style={{ minWidth: 0 }}>
                <h2>Downloads on this device ({recent.length})</h2>
                <p className="hint">
                  Stored privately on this device when you request a download
                  here; your browser handles the transfer itself. A
                  short-lived Resume link is kept for about 15 minutes so an
                  interrupted transfer does not need a new ticket.
                </p>
              </div>
              {recent.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="btn btn-outline btn-sm"
                  style={{ flexShrink: 0 }}
                >
                  Clear history
                </button>
              )}
            </div>

            {recent.length === 0 ? (
              <p
                style={{
                  margin: "14px 0 0",
                  padding: "20px 14px",
                  border: "1.5px dashed var(--line)",
                  borderRadius: 12,
                  background: "var(--paper)",
                  fontSize: 12.5,
                  textAlign: "center",
                  color: "var(--ink-3)",
                }}
              >
                Files you start downloading on this device will appear here.
              </p>
            ) : (
              <ul
                className="list"
                style={{ marginTop: 14, listStyle: "none", padding: 0 }}
              >
                {recent.slice(0, 20).map((item) => (
                  <li key={`${item.id}-${item.at}`}>
                    <div className="lr-main">
                      <p
                        className="lr-title"
                        title={item.name.replace(/\.pdf$/i, "")}
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {item.name.replace(/\.pdf$/i, "")}
                      </p>
                      <p className="lr-sub">
                        {item.section}
                        {item.category ? ` · ${item.category}` : ""}
                      </p>
                    </div>
                    <span className="lr-end">
                      {item.resumeUrl && canResume(item) && (
                        <a
                          href={item.resumeUrl}
                          className="btn btn-outline btn-sm"
                          style={{ marginRight: 8 }}
                          rel="noreferrer"
                        >
                          Resume
                        </a>
                      )}
                      {formatWhen(item.at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Consistent logout confirmation sheet */}
      <AnimatePresence>
        {confirmSignOut && (
          <div
            className="modal-wrap"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settingsLogoutTitle"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="modal-backdrop"
              onClick={() => setConfirmSignOut(false)}
            />
            <motion.div
              ref={signOutTrapRef}
              tabIndex={-1}
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="modal-sheet"
            >
              <div className="modal-head">
                <h2 id="settingsLogoutTitle">Log out of Study Malawi?</h2>
                <button
                  type="button"
                  onClick={() => setConfirmSignOut(false)}
                  aria-label="Close"
                  className="modal-close"
                >
                  <X size={17} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
              <p className="modal-text">
                You can sign back in any time with your email or Google account.
                Your remaining daily download allowance stays saved on the
                server.
              </p>
              <div className="modal-actions">
                <button
                  type="button"
                  onClick={() => setConfirmSignOut(false)}
                  className="btn btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="btn btn-danger"
                >
                  Log out
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}
