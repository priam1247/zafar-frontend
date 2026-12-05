"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  type QuotaSection,
  type SiteConfig,
  fetchAdminWhoami,
  fetchCurrentUserProfile,
  fetchSiteConfig,
  flushConfirms,
  fullName,
  getMe,
  getToken,
  initials,
  isAdminRole,
  jwtPayload,
  maybeRefreshSession,
  signOut,
} from "@/lib/api";
import { isDemoMode } from "@/lib/demo";
import { useFocusTrap } from "@/lib/use-focus-trap";
import { cn } from "@/lib/utils";

let sessionBootstrapped = false;
let cachedSiteConfigMem: SiteConfig | null = null;
let cachedIsAdminMem = false;
let confirmsFlushedOnce = false;
let profileSyncedForToken: string | null = null;

export type NavTabId =
  | "books"
  | "papers"
  | "notes"
  | "marking-keys"
  | "settings"
  | "help"
  | "admin";

export type QuotaBadgeState = {
  section: QuotaSection;
  left: number;
  limit: number;
} | null;

type AppShellProps = {
  activeTab: NavTabId;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  quotaBadge?: QuotaBadgeState;
  wide?: boolean;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
};

function BooksIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.9}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25"
      />
    </svg>
  );
}

function PapersIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.9}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
      />
    </svg>
  );
}

function NotesIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.9}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10"
      />
    </svg>
  );
}

function KeysIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.9}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function SettingsIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.9}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 010 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 010-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
      />
    </svg>
  );
}

function HelpIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.9}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9 5.25h.008v.008H12v-.008z"
      />
    </svg>
  );
}

function ShieldIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.9}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
      />
    </svg>
  );
}

const SHELF_LINKS: Array<{
  id: NavTabId;
  label: string;
  shortLabel: string;
  href: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "books", label: "Books", shortLabel: "Books", href: "/books", Icon: BooksIcon },
  {
    id: "papers",
    label: "Past Papers",
    shortLabel: "Papers",
    href: "/dashboard",
    Icon: PapersIcon,
  },
  { id: "notes", label: "Notes", shortLabel: "Notes", href: "/notes", Icon: NotesIcon },
  {
    id: "marking-keys",
    label: "Marking Keys",
    shortLabel: "Keys",
    href: "/marking-keys",
    Icon: KeysIcon,
  },
];

function quotaNoun(section: QuotaSection, count: number): string {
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

export function AppShell({
  activeTab,
  eyebrow = "STUDYMW",
  title,
  subtitle,
  quotaBadge,
  wide = false,
  headerActions,
  children,
}: AppShellProps) {
  const router = useRouter();

  const [authReady, setAuthReady] = useState(sessionBootstrapped);
  const [demoActive, setDemoActive] = useState(false);
  const [querySuffix, setQuerySuffix] = useState("");
  const [userLabel, setUserLabel] = useState("Student");
  const [userInitials, setUserInitials] = useState("S");
  const [userEmail, setUserEmail] = useState("");
  const [isAdmin, setIsAdmin] = useState(cachedIsAdminMem);
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(
    cachedSiteConfigMem,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [quotaModalOpen, setQuotaModalOpen] = useState(false);

  const quotaTrapRef = useFocusTrap(Boolean(quotaModalOpen && quotaBadge));
  const drawerTrapRef = useFocusTrap(drawerOpen);
  const logoutTrapRef = useFocusTrap(confirmLogout);

  const withQuery = useCallback(
    (href: string) => {
      if (!querySuffix) return href;
      return href.includes("?")
        ? `${href}&${querySuffix.slice(1)}`
        : `${href}${querySuffix}`;
    },
    [querySuffix],
  );

  // Auth gate + one-time background confirm drain + cached site config & admin probe
  useEffect(() => {
    const demo = isDemoMode();
    setDemoActive(demo);

    const params = new URLSearchParams(window.location.search);
    const preserved = new URLSearchParams();
    if (params.get("demo") === "1") preserved.set("demo", "1");
    if (params.get("admin") === "1") preserved.set("admin", "1");
    const suffix = preserved.toString();
    setQuerySuffix(suffix ? `?${suffix}` : "");

    const tok = getToken();
    if (!tok && !demo) {
      sessionBootstrapped = false;
      cachedIsAdminMem = false;
      router.replace("/login");
      return;
    }

    const me = getMe();
    setUserLabel(fullName());
    setUserInitials(initials());
    setUserEmail(me.email || "");

    const claims = jwtPayload(tok);
    if (isAdminRole(claims?.role as string | undefined)) {
      cachedIsAdminMem = true;
      setIsAdmin(true);
    }
    sessionBootstrapped = true;
    setAuthReady(true);

    // Drain any interrupted download confirmations once per app boot
    if (!confirmsFlushedOnce) {
      confirmsFlushedOnce = true;
      void flushConfirms();
    }

    // Silently renew aging 12h session token (`POST /auth/refresh`) if in final third of life
    void maybeRefreshSession();

    // Sync real user display name + canonical email from `/auth/me` once per token
    // (JWTs no longer contain `name` or `email` claims in `zafar-backend`)
    if (tok && profileSyncedForToken !== tok) {
      profileSyncedForToken = tok;
      fetchCurrentUserProfile()
        .then((profile) => {
          if (profile) {
            setUserLabel(fullName());
            setUserInitials(initials());
            setUserEmail(profile.email || "");
          }
        })
        .catch(() => {});
    }

    // Site-wide announcement / maintenance banner (sessionStorage TTL cached)
    fetchSiteConfig()
      .then((cfg) => {
        if (cfg) {
          cachedSiteConfigMem = cfg;
          setSiteConfig(cfg);
        }
      })
      .catch(() => {});

    // Verify admin capability via `/admin/whoami` (sessionStorage + inflight deduped)
    fetchAdminWhoami()
      .then((who) => {
        if (isAdminRole(who?.role)) {
          cachedIsAdminMem = true;
          setIsAdmin(true);
        }
      })
      .catch(() => {});
  }, [router]);

  useEffect(() => {
    if (!drawerOpen && !confirmLogout && !quotaModalOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        setConfirmLogout(false);
        setQuotaModalOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen, confirmLogout, quotaModalOpen]);

  function handleLogoutConfirmed() {
    sessionBootstrapped = false;
    cachedIsAdminMem = false;
    cachedSiteConfigMem = null;
    confirmsFlushedOnce = false;
    signOut();
    setConfirmLogout(false);
    setDrawerOpen(false);
    router.replace("/login?switch=1");
  }

  if (!authReady) {
    return (
      <div className="flex min-h-dvh w-full items-center justify-center p-6">
        <div className="flex items-center gap-3 rounded-full bg-white/90 px-5 py-3 text-sm font-semibold text-brand-900 shadow-lg backdrop-blur">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-brand-700" />
          Loading STUDYMW…
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh w-full pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-10">
      <div
        className={cn(
          "mx-auto flex min-h-dvh w-full flex-col sm:px-6 sm:pt-5 lg:flex-row lg:items-start lg:gap-6",
          wide ? "max-w-[1260px]" : "max-w-[1120px]",
        )}
      >
        {/* Desktop Sidebar Navigation (`lg:flex`) */}
        <aside className="sticky top-5 hidden w-64 shrink-0 flex-col rounded-[28px] bg-white p-5 shadow-[0_14px_38px_rgba(15,23,42,0.06)] ring-1 ring-line lg:flex">
          <Link
            href={withQuery("/books")}
            className="flex items-center gap-3 px-2 py-1"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-linear-to-br from-brand-900 to-brand-500 text-sm font-bold text-white shadow-sm">
              S
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-brand-700">
                STUDYMW
              </p>
              <p className="text-xs text-neutral-500">Free daily library</p>
            </div>
          </Link>

          <p className="mt-6 px-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
            Library
          </p>
          <nav className="mt-2 flex flex-col gap-1" aria-label="Library sections">
            {SHELF_LINKS.map(({ id, label, href, Icon }) => {
              const active = activeTab === id;
              return (
                <Link
                  key={id}
                  href={withQuery(href)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition",
                    active
                      ? "bg-linear-to-r from-brand-900 to-brand-500 text-white shadow-md shadow-brand-700/20"
                      : "text-neutral-700 hover:bg-field",
                  )}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  {label}
                </Link>
              );
            })}
          </nav>

          <p className="mt-6 px-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
            Account &amp; Support
          </p>
          <nav className="mt-2 flex flex-col gap-1" aria-label="Account links">
            <Link
              href={withQuery("/settings")}
              aria-current={activeTab === "settings" ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition",
                activeTab === "settings"
                  ? "bg-linear-to-r from-brand-900 to-brand-500 text-white shadow-md shadow-brand-700/20"
                  : "text-neutral-700 hover:bg-field",
              )}
            >
              <SettingsIcon className="h-5 w-5 shrink-0" />
              Settings
            </Link>
            <Link
              href={withQuery("/help")}
              aria-current={activeTab === "help" ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition",
                activeTab === "help"
                  ? "bg-linear-to-r from-brand-900 to-brand-500 text-white shadow-md shadow-brand-700/20"
                  : "text-neutral-700 hover:bg-field",
              )}
            >
              <HelpIcon className="h-5 w-5 shrink-0" />
              Help &amp; FAQ
            </Link>
            {isAdmin && (
              <Link
                href={withQuery("/admin")}
                aria-current={activeTab === "admin" ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition",
                  activeTab === "admin"
                    ? "bg-linear-to-r from-brand-900 to-brand-500 text-white shadow-md shadow-brand-700/20"
                    : "text-brand-900 hover:bg-brand-700/8",
                )}
              >
                <ShieldIcon className="h-5 w-5 shrink-0" />
                Admin Portal
              </Link>
            )}
          </nav>

          <div className="mt-6 border-t border-line pt-4">
            <div className="flex items-center gap-3 px-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-700/12 text-xs font-bold text-brand-900">
                {userInitials}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-neutral-900">
                  {userLabel}
                </p>
                {userEmail && (
                  <p className="truncate text-[11px] text-neutral-500">
                    {userEmail}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              className="mt-3 w-full rounded-full border border-line bg-field py-2 text-xs font-semibold text-neutral-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              Log out
            </button>
          </div>
        </aside>

        {/* Main Card Shell (Hero photo header + overlapping rounded-[28px] white sheet) */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white sm:rounded-[34px] sm:shadow-[0_14px_42px_rgba(15,23,42,0.07)] sm:ring-1 sm:ring-line">
          {/* Compact Hero Photo Header — echoes HeroHeader from studymw-auth-next */}
          <header className="relative min-h-[168px] w-full shrink-0 overflow-hidden sm:min-h-[184px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/hero.webp"
              alt="STUDYMW library shelves"
              width={1200}
              height={480}
              fetchPriority="high"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
            <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/85 via-black/48 to-black/38" />

            <div className="relative z-10 flex h-full flex-col justify-between px-5 pt-4 pb-10 sm:px-7 sm:pt-5 sm:pb-11">
              {/* Top utility bar */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    aria-label="Open menu"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25 lg:hidden"
                  >
                    <svg
                      className="h-5 w-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2.2}
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5"
                      />
                    </svg>
                  </button>
                  <span className="text-[11px] font-bold uppercase tracking-[0.24em] text-white/95">
                    {eyebrow}
                  </span>
                  {demoActive && (
                    <span className="rounded-full bg-amber-400/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-neutral-950">
                      Preview
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {/* Honest server-reported daily allowance pill (tappable for details) */}
                  {quotaBadge && (
                    <button
                      type="button"
                      onClick={() => setQuotaModalOpen(true)}
                      className={cn(
                        "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold backdrop-blur-md transition",
                        quotaBadge.left === 0
                          ? "bg-red-500/90 text-white"
                          : quotaBadge.left === 1
                            ? "bg-amber-500/90 text-white"
                            : "bg-white/20 text-white ring-1 ring-white/25 hover:bg-white/30",
                      )}
                    >
                      <span
                        className={cn(
                          "h-2 w-2 rounded-full",
                          quotaBadge.left === 0
                            ? "bg-white"
                            : "bg-emerald-300",
                        )}
                      />
                      <span>
                        {quotaBadge.left === 0
                          ? `No ${quotaNoun(quotaBadge.section, 0)} left today`
                          : `${quotaBadge.left} ${quotaNoun(quotaBadge.section, quotaBadge.left)} left today`}
                      </span>
                    </button>
                  )}

                  {headerActions}

                  <Link
                    href={withQuery("/settings")}
                    aria-label="Account settings"
                    className="hidden h-9 w-9 items-center justify-center rounded-full bg-white/20 text-xs font-bold text-white ring-1 ring-white/25 backdrop-blur-md transition hover:bg-white/30 sm:flex"
                  >
                    {userInitials}
                  </Link>
                </div>
              </div>

              {/* Page Title & Subtitle */}
              <div className="mt-4">
                <h1 className="text-[28px] font-bold leading-tight tracking-tight text-white sm:text-[32px]">
                  {title}
                </h1>
                {subtitle && (
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-white/85 sm:text-sm">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>
          </header>

          {/* Overlapping Rounded White Sheet */}
          <main className="relative z-20 -mt-6 flex flex-1 flex-col rounded-t-[28px] bg-white px-4 pt-5 pb-8 sm:px-7 sm:pt-6">
            {/* Site-wide Maintenance or Announcement Banner from GET /site-config */}
            {siteConfig?.maintenance && !isAdmin && activeTab !== "admin" ? (
              <div className="my-6 flex flex-col items-center rounded-2xl border border-amber-300 bg-amber-50 px-6 py-10 text-center">
                <h2 className="text-base font-bold text-amber-950">
                  STUDYMW is briefly in maintenance
                </h2>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-amber-900">
                  {siteConfig.announcement ||
                    "We are updating the library right now. Check back in a few minutes — your daily allowance is safe."}
                </p>
              </div>
            ) : (
              <>
                {siteConfig?.maintenance && isAdmin && (
                  <div
                    role="status"
                    className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950"
                  >
                    <strong>Maintenance mode is active.</strong> Students see a
                    maintenance notice until you turn it off in Admin → Site
                    settings.
                  </div>
                )}

                {siteConfig?.announcement && (
                  <div
                    role="status"
                    className="mb-4 rounded-2xl border border-brand-700/20 bg-brand-700/6 px-4 py-3 text-xs leading-relaxed text-brand-900"
                  >
                    {siteConfig.announcement}
                  </div>
                )}

                {children}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Tab Bar (4 library shelves) */}
      <nav
        aria-label="Primary shelves"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(12,48,74,0.08)] backdrop-blur lg:hidden"
      >
        <div className="mx-auto grid max-w-[460px] grid-cols-4 gap-1">
          {SHELF_LINKS.map(({ id, shortLabel, href, Icon }) => {
            const active = activeTab === id;
            return (
              <Link
                key={id}
                href={withQuery(href)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] font-semibold transition",
                  active
                    ? "bg-brand-700/10 text-brand-900"
                    : "text-neutral-500 hover:text-neutral-800",
                )}
              >
                <Icon
                  className={cn(
                    "h-5 w-5",
                    active ? "text-brand-700" : "text-neutral-400",
                  )}
                />
                <span>{shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Quota Explanation Sheet */}
      <AnimatePresence>
        {quotaModalOpen && quotaBadge && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="quotaSheetTitle"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
              onClick={() => setQuotaModalOpen(false)}
            />
            <motion.div
              ref={quotaTrapRef}
              tabIndex={-1}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="relative z-10 w-full max-w-[390px] rounded-t-[28px] bg-white p-6 shadow-2xl sm:rounded-[28px]"
            >
              <h2
                id="quotaSheetTitle"
                className="text-base font-bold text-neutral-900"
              >
                Today&apos;s section allowance
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
                You have{" "}
                <strong className="text-neutral-900">
                  {quotaBadge.left} of {quotaBadge.limit}{" "}
                  {quotaNoun(quotaBadge.section, quotaBadge.limit)}
                </strong>{" "}
                remaining on this shelf today.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-neutral-500">
                Allowances reset automatically every night at 02:00 Malawi time
                (00:00 UTC), and each shelf has its own separate allowance.
              </p>
              <button
                type="button"
                onClick={() => setQuotaModalOpen(false)}
                className="mt-5 w-full rounded-full bg-linear-to-r from-brand-900 to-brand-500 py-3 text-sm font-semibold text-white shadow-sm"
              >
                Got it
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile Slide-Out Navigation Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <div
            className="fixed inset-0 z-40 lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
              onClick={() => setDrawerOpen(false)}
            />
            <motion.div
              ref={drawerTrapRef}
              tabIndex={-1}
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="relative z-10 flex h-full w-[min(84vw,310px)] flex-col bg-white p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-line pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-linear-to-br from-brand-900 to-brand-500 text-sm font-bold text-white">
                    {userInitials}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-neutral-900">
                      {userLabel}
                    </p>
                    <p className="truncate text-xs text-neutral-500">
                      {userEmail || "STUDYMW Learner"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close menu"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-field text-neutral-600"
                >
                  ✕
                </button>
              </div>

              <div className="mt-4 flex-1 space-y-1 overflow-y-auto">
                <p className="px-2.5 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                  Library
                </p>
                {SHELF_LINKS.map(({ id, label, href, Icon }) => {
                  const active = activeTab === id;
                  return (
                    <Link
                      key={id}
                      href={withQuery(href)}
                      onClick={() => setDrawerOpen(false)}
                      className={cn(
                        "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition",
                        active
                          ? "bg-linear-to-r from-brand-900 to-brand-500 text-white"
                          : "text-neutral-700 hover:bg-field",
                      )}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      {label}
                    </Link>
                  );
                })}

                <p className="px-2.5 pt-4 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                  Account &amp; Support
                </p>
                <Link
                  href={withQuery("/settings")}
                  onClick={() => setDrawerOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition",
                    activeTab === "settings"
                      ? "bg-linear-to-r from-brand-900 to-brand-500 text-white"
                      : "text-neutral-700 hover:bg-field",
                  )}
                >
                  <SettingsIcon className="h-5 w-5 shrink-0" />
                  Settings
                </Link>
                <Link
                  href={withQuery("/help")}
                  onClick={() => setDrawerOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition",
                    activeTab === "help"
                      ? "bg-linear-to-r from-brand-900 to-brand-500 text-white"
                      : "text-neutral-700 hover:bg-field",
                  )}
                >
                  <HelpIcon className="h-5 w-5 shrink-0" />
                  Help &amp; FAQ
                </Link>
                {isAdmin && (
                  <Link
                    href={withQuery("/admin")}
                    onClick={() => setDrawerOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition",
                      activeTab === "admin"
                        ? "bg-linear-to-r from-brand-900 to-brand-500 text-white"
                        : "text-brand-900 hover:bg-brand-700/8",
                    )}
                  >
                    <ShieldIcon className="h-5 w-5 shrink-0" />
                    Admin Portal
                  </Link>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setConfirmLogout(true);
                }}
                className="mt-4 w-full rounded-full border border-line bg-field py-3 text-sm font-semibold text-neutral-800 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                Log out
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Logout Confirmation Sheet */}
      <AnimatePresence>
        {confirmLogout && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="logoutTitle"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
              onClick={() => setConfirmLogout(false)}
            />
            <motion.div
              ref={logoutTrapRef}
              tabIndex={-1}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="relative z-10 w-full max-w-[390px] rounded-t-[28px] bg-white p-6 shadow-2xl sm:rounded-[28px]"
            >
              <h2
                id="logoutTitle"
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
                  onClick={() => setConfirmLogout(false)}
                  className="flex-1 rounded-full border border-line bg-field py-3 text-sm font-semibold text-neutral-800 transition hover:bg-neutral-200/70"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleLogoutConfirmed}
                  className="flex-1 rounded-full bg-red-600 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 active:scale-[0.99]"
                >
                  Log out
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
