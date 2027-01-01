"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  type LucideIcon,
  BookOpen,
  CircleHelp,
  FileText,
  GraduationCap,
  House,
  KeyRound,
  LogOut,
  Menu,
  NotebookPen,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  type QuotaSection,
  type SiteConfig,
  fetchAdminWhoami,
  fetchCurrentUserProfile,
  fetchSiteConfig,
  fullName,
  getMe,
  getToken,
  initials,
  isAdminRole,
  jwtPayload,
  maybeRefreshSession,
  signOut,
  tokenIsExpired,
} from "@/lib/api";
import { isDemoMode } from "@/lib/demo-host";
import { useFocusTrap } from "@/lib/use-focus-trap";
import { useToast } from "./ToastProvider";
import { Logo } from "./Logo";

let sessionBootstrapped = false;
let cachedSiteConfigMem: SiteConfig | null = null;
let profileSyncedForToken: string | null = null;

export function resetAppShellSessionCache() {
  sessionBootstrapped = false;
  cachedSiteConfigMem = null;
  profileSyncedForToken = null;
}

export type NavTabId =
  | "home"
  | "books"
  | "papers"
  | "primary-papers"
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

const SHELF_LINKS: Array<{
  id: NavTabId;
  label: string;
  shortLabel: string;
  href: string;
  Icon: LucideIcon;
}> = [
  { id: "home", label: "Home", shortLabel: "Home", href: "/home", Icon: House },
  { id: "books", label: "Books", shortLabel: "Books", href: "/books", Icon: BookOpen },
  {
    id: "papers",
    label: "Past Papers",
    shortLabel: "Papers",
    href: "/dashboard",
    Icon: FileText,
  },
  {
    id: "primary-papers",
    label: "Primary Papers",
    shortLabel: "Primary",
    href: "/primary-papers",
    Icon: GraduationCap,
  },
  { id: "notes", label: "Notes", shortLabel: "Notes", href: "/notes", Icon: NotebookPen },
  {
    id: "marking-keys",
    label: "Marking Keys",
    shortLabel: "Keys",
    href: "/marking-keys",
    Icon: KeyRound,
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
  eyebrow,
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
  const [isAdmin, setIsAdmin] = useState(false);
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(
    cachedSiteConfigMem,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [quotaModalOpen, setQuotaModalOpen] = useState(false);

  const { showToast } = useToast();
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

  // Auth gate + cached site config & admin probe
  useEffect(() => {
    const demo = isDemoMode();
    setDemoActive(demo);

    const params = new URLSearchParams(window.location.search);
    const preserved = new URLSearchParams();
    if (demo && params.get("demo") === "1") preserved.set("demo", "1");
    if (demo && params.get("admin") === "1") preserved.set("admin", "1");
    // Match PREVIEW_PARAMS in lib/navigation.ts so the maintenance preview
    // flag survives shell/tabbar navigation as well as usePreviewHref() links.
    if (demo && params.get("maintenance") === "1") {
      preserved.set("maintenance", "1");
    }
    const suffix = preserved.toString();
    setQuerySuffix(suffix ? `?${suffix}` : "");

    const tok = getToken();
    // An expired JWT must not pass the client gate and render the app until
    // the first 401; sign out immediately instead (M11).
    if (tok && tokenIsExpired(tok) && !demo) {
      signOut();
      resetAppShellSessionCache();
      router.replace("/login");
      return;
    }
    if (!tok && !demo) {
      resetAppShellSessionCache();
      setIsAdmin(false);
      setSiteConfig(null);
      router.replace("/login");
      return;
    }

    const me = getMe();
    setUserLabel(fullName());
    setUserInitials(initials());
    setUserEmail(me.email || "");

    const claims = jwtPayload(tok);
    setIsAdmin(isAdminRole(claims?.role as string | undefined));
    sessionBootstrapped = true;
    setAuthReady(true);

    // Silently renew aging 12h session token (`POST /auth/refresh`) if in final third of life
    void maybeRefreshSession();

    // Sync real user display name + canonical email from `/auth/me` once per token
    // (JWTs no longer contain `name` or `email` claims in `zafar-backend`)
    if (tok && profileSyncedForToken !== tok) {
      profileSyncedForToken = tok;
      fetchCurrentUserProfile()
        .then((profile) => {
          if (profile && getToken() === tok) {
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
        if (cfg && getToken() === tok) {
          cachedSiteConfigMem = cfg;
          setSiteConfig(cfg);
        }
      })
      .catch(() => {});

    // Verify admin capability via `/admin/whoami` (sessionStorage + inflight deduped)
    fetchAdminWhoami()
      .then((who) => {
        if (getToken() !== tok) return;
        setIsAdmin(isAdminRole(who?.role));
      })
      .catch(() => {});
  }, [router]);

  // Lock the document behind the mobile drawer (including iOS Safari, where
  // overflow:hidden alone still lets the page move under a fixed overlay).
  useEffect(() => {
    if (!drawerOpen) return;
    const scrollY = window.scrollY;
    const drawerPath = window.location.pathname;
    const html = document.documentElement;
    const body = document.body;
    const previousHtmlOverflow = html.style.overflow;
    const previousBody = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
    };

    html.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";

    return () => {
      html.style.overflow = previousHtmlOverflow;
      Object.assign(body.style, previousBody);
      if (window.location.pathname === drawerPath) {
        window.scrollTo(0, scrollY);
      }
    };
  }, [drawerOpen]);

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
    resetAppShellSessionCache();
    setIsAdmin(false);
    setSiteConfig(null);
    void signOut().then((outcome) => {
      showToast(
        outcome === "confirmed"
          ? "Signed out here and on your other devices."
          : "Signed out on this device. Other devices may still be signed in — sign out again when you're online.",
      );
    });
    setConfirmLogout(false);
    setDrawerOpen(false);
    router.replace("/login?switch=1");
  }

  if (!authReady) {
    return (
      <div className="boot">
        <div className="boot-inner" role="status">
          <span className="spinner" aria-hidden="true" />
          Loading Study Malawi…
        </div>
      </div>
    );
  }

  const initialsBadge = (
    <span className="avatar" aria-hidden="true">
      {userInitials}
    </span>
  );
  const quotaLabel = quotaBadge
    ? quotaBadge.left === 0
      ? `No ${quotaNoun(quotaBadge.section, 0)} remaining today`
      : `${quotaBadge.left} ${quotaNoun(quotaBadge.section, quotaBadge.left)} remaining today`
    : undefined;

  return (
    <div className="dash" data-active-tab={activeTab}>
      {/* Desktop sidebar navigation */}
      <aside className="dash-rail" aria-label="Study Malawi navigation">
        <Link href={withQuery("/home")} className="brand">
          <Logo size={22} />
          Study Malawi
        </Link>

        <p className="dash-rail-label">Library</p>
        <nav aria-label="Library sections">
          {SHELF_LINKS.map(({ id, label, href, Icon }) => (
            <Link
              key={id}
              href={withQuery(href)}
              aria-current={activeTab === id ? "page" : undefined}
              className="dash-rail-link"
            >
              <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>

        <p className="dash-rail-label">Account &amp; Support</p>
        <nav aria-label="Account links">
          <Link
            href={withQuery("/settings")}
            aria-current={activeTab === "settings" ? "page" : undefined}
            className="dash-rail-link"
          >
            <Settings size={18} strokeWidth={1.9} aria-hidden="true" />
            Settings
          </Link>
          <Link
            href={withQuery("/help")}
            aria-current={activeTab === "help" ? "page" : undefined}
            className="dash-rail-link"
          >
            <CircleHelp size={18} strokeWidth={1.9} aria-hidden="true" />
            Help &amp; FAQ
          </Link>
          {isAdmin && (
            <Link
              href={withQuery("/admin")}
              aria-current={activeTab === "admin" ? "page" : undefined}
              className="dash-rail-link"
            >
              <ShieldCheck size={18} strokeWidth={1.9} aria-hidden="true" />
              Admin Portal
            </Link>
          )}
        </nav>

        <div className="dash-rail-foot">
          <div className="dash-rail-user">
            {initialsBadge}
            <div style={{ minWidth: 0, flex: 1 }}>
              <p className="u-name">{userLabel}</p>
              {userEmail && <p className="u-mail">{userEmail}</p>}
            </div>
          </div>
          <button
            type="button"
            className="exit-link"
            onClick={() => setConfirmLogout(true)}
          >
            <LogOut size={18} strokeWidth={1.9} aria-hidden="true" />
            Log out
          </button>
        </div>
      </aside>

      <div className="dash-col">
        {/* Sticky flat top bar */}
        <header className="dash-top">
          <div className="dash-head">
            <button
              type="button"
              className="icon-btn desk-only"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={21} strokeWidth={1.9} aria-hidden="true" />
            </button>
            <Link href={withQuery("/home")} className="brand desk-only">
              <Logo size={22} />
              Study Malawi
            </Link>
            {demoActive && <span className="tag amber">Preview</span>}
            {headerActions}
          </div>

          <div className="row-wrap topbar-actions">
            {quotaBadge && (
              <button
                type="button"
                onClick={() => setQuotaModalOpen(true)}
                className="quota-pill"
                aria-label={quotaLabel}
                title={quotaLabel}
                data-low={quotaBadge.left === 0 ? "zero" : quotaBadge.left === 1 ? "one" : undefined}
              >
                <span className="dot" aria-hidden="true" />
                <span className="quota-count" aria-hidden="true">{quotaBadge.left}</span>
                <span className="quota-text">{quotaLabel}</span>
              </button>
            )}
            <Link
              href={withQuery("/settings")}
              aria-label="Account settings"
              className="icon-btn desk-only"
            >
              <Settings size={20} strokeWidth={1.9} aria-hidden="true" />
            </Link>
          </div>
        </header>

        <main className={wide ? "dash-body wide" : "dash-body"}>
          <div className="dash-head-row">
            <div>
              {eyebrow && <p className="dash-eyebrow">{eyebrow}</p>}
              <h1 className="dash-title">{title}</h1>
              {subtitle && <p className="dash-sub">{subtitle}</p>}
            </div>
          </div>

          {/* The root MaintenanceGate owns the full-page student experience;
              the owner keeps working and just gets a quiet heads-up here. */}
          {siteConfig?.maintenance && isAdmin && (
            <div role="status" className="banner warn">
              <strong>Maintenance mode is active.</strong> Everyone except the
              owner sees the full-page maintenance screen until you turn it off
              in Admin → Site settings.
            </div>
          )}

          {siteConfig?.announcement && (
            <div role="status" className="banner info">
              <span className="banner-label">Announcement</span>
              <span className="banner-text">{siteConfig.announcement}</span>
            </div>
          )}

          {children}
        </main>
      </div>

      {/* Mobile bottom tab bar (home + four library shelves) */}
      <nav aria-label="Primary navigation" className="tabbar">
        <div className="tabbar-inner">
          {SHELF_LINKS.map(({ id, label, shortLabel, href, Icon }) => (
            <Link
              key={id}
              href={withQuery(href)}
              aria-current={activeTab === id ? "page" : undefined}
              aria-label={label}
              className={`tabbar-link tabbar-link-${id}`}
            >
              <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
              <span>{shortLabel}</span>
            </Link>
          ))}
        </div>
      </nav>

      {/* Quota explanation sheet */}
      <AnimatePresence>
        {quotaModalOpen && quotaBadge && (
          <div
            className="modal-wrap"
            role="dialog"
            aria-modal="true"
            aria-labelledby="quotaSheetTitle"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="modal-backdrop"
              onClick={() => setQuotaModalOpen(false)}
            />
            <motion.div
              ref={quotaTrapRef}
              tabIndex={-1}
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="modal-sheet"
            >
              <div className="modal-head">
                <div>
                  <h2 id="quotaSheetTitle">Today&apos;s section allowance</h2>
                  <p style={{ fontSize: 11.5, color: "var(--ink-3)", marginTop: 2 }}>
                    Resets nightly at 02:00 Malawi (00:00 UTC)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuotaModalOpen(false)}
                  aria-label="Close"
                  className="modal-close"
                >
                  <X size={17} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
              <div className="modal-body">
                <p className="modal-text">
                  You have{" "}
                  <strong>
                    {quotaBadge.left} of {quotaBadge.limit}{" "}
                    {quotaNoun(quotaBadge.section, quotaBadge.limit)}
                  </strong>{" "}
                  remaining on this shelf today.
                </p>
                <p className="modal-text">
                  Allowances reset automatically every night at 02:00 Malawi
                  time (00:00 UTC), and each shelf has its own separate
                  allowance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuotaModalOpen(false)}
                className="btn btn-primary mt20"
              >
                Got it
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile slide-out navigation drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <div
            className="drawer-wrap"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="modal-backdrop"
              onClick={() => setDrawerOpen(false)}
            />
            <motion.div
              ref={drawerTrapRef}
              tabIndex={-1}
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="drawer-panel"
            >
              <div className="drawer-head">
                <div className="dash-rail-user" style={{ padding: 0 }}>
                  {initialsBadge}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <p className="u-name">{userLabel}</p>
                    <p className="u-mail">{userEmail || "Study Malawi learner"}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close menu"
                  className="modal-close"
                >
                  <X size={17} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>

              <div className="drawer-nav">
                <p className="dash-rail-label">Library</p>
                <nav aria-label="Library sections">
                  {SHELF_LINKS.map(({ id, label, href, Icon }) => (
                    <Link
                      key={id}
                      href={withQuery(href)}
                      onClick={() => setDrawerOpen(false)}
                      aria-current={activeTab === id ? "page" : undefined}
                      className="dash-rail-link"
                    >
                      <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
                      {label}
                    </Link>
                  ))}
                </nav>

                <p className="dash-rail-label">Account &amp; Support</p>
                <nav aria-label="Account links">
                  <Link
                    href={withQuery("/settings")}
                    onClick={() => setDrawerOpen(false)}
                    aria-current={activeTab === "settings" ? "page" : undefined}
                    className="dash-rail-link"
                  >
                    <Settings size={19} strokeWidth={1.9} aria-hidden="true" />
                    Settings
                  </Link>
                  <Link
                    href={withQuery("/help")}
                    onClick={() => setDrawerOpen(false)}
                    aria-current={activeTab === "help" ? "page" : undefined}
                    className="dash-rail-link"
                  >
                    <CircleHelp size={19} strokeWidth={1.9} aria-hidden="true" />
                    Help &amp; FAQ
                  </Link>
                  {isAdmin && (
                    <Link
                      href={withQuery("/admin")}
                      onClick={() => setDrawerOpen(false)}
                      aria-current={activeTab === "admin" ? "page" : undefined}
                      className="dash-rail-link"
                    >
                      <ShieldCheck size={19} strokeWidth={1.9} aria-hidden="true" />
                      Admin Portal
                    </Link>
                  )}
                </nav>
              </div>

              <div className="drawer-foot">
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    setConfirmLogout(true);
                  }}
                  className="exit-link"
                >
                  <LogOut size={19} strokeWidth={1.9} aria-hidden="true" />
                  Log out
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Logout confirmation sheet */}
      <AnimatePresence>
        {confirmLogout && (
          <div
            className="modal-wrap"
            role="dialog"
            aria-modal="true"
            aria-labelledby="logoutTitle"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="modal-backdrop"
              onClick={() => setConfirmLogout(false)}
            />
            <motion.div
              ref={logoutTrapRef}
              tabIndex={-1}
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="modal-sheet"
            >
              <div className="modal-head">
                <h2 id="logoutTitle">Log out of Study Malawi?</h2>
                <button
                  type="button"
                  onClick={() => setConfirmLogout(false)}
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
                  onClick={() => setConfirmLogout(false)}
                  className="btn btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleLogoutConfirmed}
                  className="btn btn-danger"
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
