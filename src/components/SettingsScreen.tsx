"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { AppShell } from "./AppShell";
import { useToast } from "./ToastProvider";
import {
  type QuotaResponse,
  type QuotaSection,
  type RecentDownload,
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
    hint: "Secondary (MSCE/JCE) & Primary (PSLC)",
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
    const cleaned = nameDraft.trim();
    if (!cleaned || cleaned.length > 80) {
      showToast("Enter a display name between 1 and 80 characters.");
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
    signOut();
    router.replace("/login?switch=1");
  }

  return (
    <AppShell
      activeTab="settings"
      title="Settings"
      subtitle="Your STUDYMW account, today's server download allowances, and recent download activity on this device."
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Account Summary + Password Security */}
        <section className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-line bg-field/80 p-5">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-brand-900 to-brand-500 text-base font-bold text-white shadow-sm">
                {userInitials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-base font-bold text-neutral-900">
                    {name}
                  </h2>
                  {adminRole && (
                    <span className="rounded-full bg-brand-700/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-900">
                      {adminRole}
                    </span>
                  )}
                </div>
                <p className="truncate text-xs text-neutral-600">
                  {email || "Signed in to STUDYMW"}
                </p>
              </div>
            </div>

            {editingName ? (
              <form
                onSubmit={(e) => void handleSaveName(e)}
                className="mt-4 flex flex-col gap-2 border-t border-line pt-4 sm:flex-row"
              >
                <label htmlFor="settingsDisplayName" className="sr-only">
                  Display name
                </label>
                <input
                  id="settingsDisplayName"
                  type="text"
                  maxLength={80}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  placeholder="Your display name"
                  className="min-w-0 flex-1 rounded-full border border-line bg-white px-4 py-2 text-xs text-neutral-900 focus:border-brand-700 focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={savingName}
                    className="rounded-full bg-linear-to-r from-brand-900 to-brand-500 px-4 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-60"
                  >
                    {savingName ? "Saving…" : "Save"}
                  </button>
                  <button
                    type="button"
                    disabled={savingName}
                    onClick={() => setEditingName(false)}
                    className="rounded-full border border-line bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}

            <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
              {!editingName && (
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(name === "Student" ? "" : name);
                    setEditingName(true);
                  }}
                  className="rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold text-neutral-800 transition hover:border-brand-700/40"
                >
                  Edit display name
                </button>
              )}
              <Link
                href={
                  email
                    ? `/forgot-password?email=${encodeURIComponent(email)}`
                    : "/forgot-password"
                }
                className="rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold text-neutral-800 transition hover:border-brand-700/40"
              >
                Reset password
              </Link>
              <Link
                href="/help"
                className="rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold text-neutral-800 transition hover:border-brand-700/40"
              >
                Help &amp; FAQ
              </Link>
              {adminRole && (
                <Link
                  href="/admin"
                  className="rounded-full bg-linear-to-r from-brand-900 to-brand-500 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105"
                >
                  Open Admin Portal
                </Link>
              )}
            </div>
          </div>

          {/* Sign Out Card */}
          <div className="rounded-2xl border border-line bg-field/60 p-5">
            <h3 className="text-sm font-bold text-neutral-900">Session</h3>
            <p className="mt-1 text-xs leading-relaxed text-neutral-600">
              Signing out removes your access token from this browser. Your
              remaining daily download allowance stays safely tracked on the
              server.
            </p>
            <button
              type="button"
              onClick={() => setConfirmSignOut(true)}
              className="mt-3.5 rounded-full border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50"
            >
              Log out of STUDYMW
            </button>
          </div>
        </section>

        {/* Honest Server Allowances + Device Download History */}
        <section className="space-y-5 lg:col-span-7">
          <div className="rounded-2xl border border-line bg-field/80 p-5">
            <div>
              <h2 className="text-sm font-bold text-neutral-900">
                Today&apos;s download allowances
              </h2>
              <p className="mt-0.5 text-xs text-neutral-600">
                Read directly from the server. Resets automatically every night
                at 02:00 Malawi time (00:00 UTC).
              </p>
            </div>

            {quotaLoading ? (
              <div className="mt-4 space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-14 animate-pulse rounded-xl bg-neutral-200/70"
                  />
                ))}
              </div>
            ) : (
              <div className="mt-4 space-y-3">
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
                      className="rounded-xl border border-line bg-white p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <Link
                            href={href}
                            className="text-xs font-bold text-neutral-900 hover:text-brand-700 hover:underline"
                          >
                            {label}
                          </Link>
                          <p className="text-[11px] text-neutral-500">{hint}</p>
                        </div>
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-1 text-[11px] font-bold",
                            !known
                              ? "bg-field text-neutral-500"
                              : b.left === 0
                                ? "bg-amber-100 text-amber-900"
                                : "bg-brand-700/10 text-brand-900",
                          )}
                        >
                          {known ? `${b.left} of ${b.limit} left` : "—"}
                        </span>
                      </div>
                      {known && (
                        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-field">
                          <div
                            style={{ width: `${pct}%` }}
                            className={cn(
                              "h-full rounded-full transition-all",
                              b.left === 0 ? "bg-amber-500" : "bg-brand-700",
                            )}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Downloads on This Device */}
          <div className="rounded-2xl border border-line bg-field/80 p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-neutral-900">
                  Download starts on this device ({recent.length})
                </h2>
                <p className="mt-0.5 text-xs text-neutral-600">
                  Stored privately after handing each file to your browser;
                  the download manager tracks when it finishes.
                </p>
              </div>
              {recent.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="shrink-0 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50"
                >
                  Clear history
                </button>
              )}
            </div>

            {recent.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-line bg-white px-4 py-6 text-center text-xs text-neutral-500">
                Files you start downloading on this device will appear here.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-white">
                {recent.slice(0, 20).map((item) => (
                  <li
                    key={`${item.id}-${item.at}`}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p
                        title={item.name.replace(/\.pdf$/i, "")}
                        className="truncate text-xs font-semibold text-neutral-900"
                      >
                        {item.name.replace(/\.pdf$/i, "")}
                      </p>
                      <p className="mt-0.5 text-[11px] text-neutral-500">
                        {item.section}
                        {item.category ? ` · ${item.category}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-neutral-400">
                      {formatWhen(item.at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Consistent Logout Confirmation Sheet */}
      <AnimatePresence>
        {confirmSignOut && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settingsLogoutTitle"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
              onClick={() => setConfirmSignOut(false)}
            />
            <motion.div
              ref={signOutTrapRef}
              tabIndex={-1}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="relative z-10 w-full max-w-[390px] rounded-t-[28px] bg-white p-6 shadow-2xl sm:rounded-[28px]"
            >
              <h2
                id="settingsLogoutTitle"
                className="text-lg font-bold text-neutral-900"
              >
                Log out of STUDYMW?
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
                You can sign back in any time with your email or Google account.
                Your remaining daily download allowance stays saved on the
                server.
              </p>
              <div className="mt-5 flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmSignOut(false)}
                  className="flex-1 rounded-full border border-line bg-field py-3 text-sm font-semibold text-neutral-800 transition hover:bg-neutral-200/70"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex-1 rounded-full bg-red-600 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 active:scale-[0.99]"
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
