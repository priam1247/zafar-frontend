"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { AppShell } from "./AppShell";
import { OwnerBroadcastPanel } from "./OwnerBroadcastPanel";
import { useToast } from "./ToastProvider";
import {
  type AdminRole,
  type AdminWhoami,
  type DriveHealth,
  ApiError,
  adminRequest,
  clearToken,
  fetchDriveHealth,
  getToken,
  safeMessage,
} from "@/lib/api";
import { useFocusTrap } from "@/lib/use-focus-trap";
import {
  LIMIT_KEYS,
  changedSettingsPatch,
  type SettingsBaseline,
  type SettingsForm,
  type LimitKey,
} from "@/lib/settings-diff";
import {
  cn,
  formatAdminBytes,
  formatWhen,
  groupCount,
} from "@/lib/utils";

type AdminTab =
  | "overview"
  | "users"
  | "moderation"
  | "settings"
  | "security"
  | "ops";

const TABS: Array<{ id: AdminTab; label: string; roles: AdminRole[] }> = [
  { id: "overview", label: "Overview", roles: ["owner", "editor", "viewer"] },
  { id: "users", label: "Users", roles: ["owner"] },
  {
    id: "moderation",
    label: "Requests & reports",
    roles: ["owner", "editor"],
  },
  { id: "settings", label: "Site settings", roles: ["owner"] },
  { id: "security", label: "Roles & audit", roles: ["owner"] },
  { id: "ops", label: "Operations", roles: ["owner"] },
];

const ROLE_NAMES: Record<AdminRole, string> = {
  owner: "Owner",
  editor: "Editor",
  viewer: "Viewer",
};

/** `GET /drive/health` reports missing sections by key (Drime-only API). */
const SECTION_LABELS: Record<string, string> = {
  papers: "Past Papers",
  primary: "Primary",
  books: "Books",
  notes: "Notes",
  "marking-keys": "Marking Keys",
};

const CONFLICT_MESSAGES: Record<string, string> = {
  owner_mfa_not_enrolled:
    "That account needs an authenticator enrolled first. Run the owner bootstrap CLI (--enroll), then set the role again.",
  owner_account_suspended: "Restore the account before making it an owner.",
  last_owner: "There must always be one active owner, so that change was refused.",
  self_role_change:
    "You cannot remove your own owner role. Ask another owner to do it.",
  self_suspend: "You cannot suspend the session you are using.",
  self_delete: "You cannot delete the account you are signed in with.",
  admin_featured_file_missing:
    "One of those IDs is not a file in the library, so nothing was saved.",
  admin_featured_validation_unavailable:
    "The library could not be read just now, so the featured list was not saved.",
  admin_settings_unavailable: "The settings could not be saved. Try again.",
};

function describeAdminError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code && CONFLICT_MESSAGES[err.code]) {
      return CONFLICT_MESSAGES[err.code];
    }
    if (err.timeout) return err.message;
    if (!err.status) {
      return "Could not reach the server. Check your connection and try again.";
    }
    if (err.status >= 500) {
      return err.hasDetail && err.message
        ? err.message
        : "The API failed on its side. Try again in a moment.";
    }
    return safeMessage(err, "That request did not work.");
  }
  return "That request did not work.";
}

function isMissingAdminApi(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  return (
    err.code === "admin_not_configured" ||
    err.status === 404 ||
    err.status === 501
  );
}

type OverviewData = {
  users?: { total?: number; verified?: number; new_today?: number };
  downloads?: { today?: number; total?: number; failed_today?: number };
  daily?: Array<{ date: string; downloads?: number; failed?: number }>;
  top_files?: Array<{
    id: string;
    name?: string;
    section?: string;
    downloads?: number;
  }>;
  zero_result_searches?: Array<{ q?: string; query?: string; count?: number }>;
};

type AdminUserRow = {
  id: string | number;
  email: string;
  name?: string;
  role?: AdminRole | null;
  suspended?: boolean;
  is_active?: boolean;
  is_verified?: boolean;
  signup_method?: string;
  provider?: string;
  created_at?: string;
  last_active_at?: string;
  downloads?: number;
};

type AdminRequestRow = {
  id: string | number;
  email?: string;
  section?: string;
  title?: string;
  subject?: string;
  note?: string;
  created_at?: string;
};

type AdminReportRow = {
  id: string | number;
  email?: string;
  file_id?: string;
  file_name?: string;
  reason?: string;
  note?: string;
  created_at?: string;
};

type AdminSettingsPayload = {
  announcement?: string;
  maintenance?: boolean;
  featured?: string[];
  limits?: {
    papers?: number;
    books?: number;
    notes?: number;
    marking_keys?: number;
  };
};

type AuditRow = {
  id?: string | number;
  at?: string;
  created_at?: string;
  actor_email?: string;
  actor?: string;
  action?: string;
  target?: string;
  detail?: string;
};

type OpsData = {
  storage?: { used_bytes?: number; quota_bytes?: number; driver?: string };
  db?: { size_bytes?: number; kind?: string };
  backups?: Array<{ at?: string; bytes?: number }>;
  errors_today?: number;
  errors?: Array<{ at?: string; route?: string; status?: number; count?: number }>;
};

export function AdminScreen() {
  const router = useRouter();
  const { showToast } = useToast();

  const [gateState, setGateState] = useState<
    "checking" | "ready" | "signin" | "forbidden" | "missing" | "offline"
  >("checking");
  const [gateErr, setGateErr] = useState<string>("");
  const [adminMe, setAdminMe] = useState<AdminWhoami | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const panelLoadSeqRef = useRef(0);
  const activeAdminTabRef = useRef<HTMLButtonElement | null>(null);
  const adminTabsRef = useRef<HTMLDivElement | null>(null);
  const [showAdminTabsFade, setShowAdminTabsFade] = useState(false);

  // Panel states
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [panelLoading, setPanelLoading] = useState(false);

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [usersTotal, setUsersTotal] = useState<number | null>(null);
  const [userSearchInput, setUserSearchInput] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [userOffset, setUserOffset] = useState(0);

  type ConfirmActionState =
    | { kind: "role"; user: AdminUserRow; nextRole: AdminRole | "" }
    | { kind: "suspend"; user: AdminUserRow; nextSuspended: boolean }
    | { kind: "reset"; user: AdminUserRow }
    | { kind: "delete"; user: AdminUserRow }
    | null;

  const [confirmAction, setConfirmAction] = useState<ConfirmActionState>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const confirmTrapRef = useFocusTrap(Boolean(confirmAction));

  // 300 ms debounce on user search so typing doesn't fire a request per keystroke.
  // Clear commits an empty query immediately; the timer then becomes a no-op.
  useEffect(() => {
    const id = setTimeout(() => {
      const next = userSearchInput.trim();
      if (next !== userQuery) {
        setUserQuery(next);
        setUserOffset(0);
      }
    }, 300);
    return () => clearTimeout(id);
  }, [userSearchInput, userQuery]);

  useEffect(() => {
    if (!confirmAction) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !confirmBusy) setConfirmAction(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmAction, confirmBusy]);

  const [openRequests, setOpenRequests] = useState<AdminRequestRow[]>([]);
  const [openReports, setOpenReports] = useState<AdminReportRow[]>([]);

  const [announcement, setAnnouncement] = useState("");
  const [maintenance, setMaintenance] = useState(false);
  const [featuredText, setFeaturedText] = useState("");
  const [limits, setLimits] = useState<{
    papers: string;
    books: string;
    notes: string;
    marking_keys: string;
  }>({ papers: "", books: "", notes: "", marking_keys: "" });
  const [savingSettings, setSavingSettings] = useState(false);
  // Never let a Save on an unloaded/failed panel write blank defaults over the
  // live settings (V2). The baseline is the last successfully loaded object.
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const settingsBaseline = useRef<SettingsBaseline | null>(null);
  const [limitErrors, setLimitErrors] = useState<Partial<Record<LimitKey, string>>>({});

  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [opsData, setOpsData] = useState<OpsData | null>(null);
  const [driveHealth, setDriveHealth] = useState<DriveHealth | null>(null);

  const bootAdmin = useCallback(async () => {
    if (!getToken()) {
      setGateState("signin");
      return;
    }
    setGateState("checking");
    try {
      const r = await adminRequest<AdminWhoami>("/admin/whoami");
      const role = r.data?.role;
      if (!role) {
        setGateState("forbidden");
        return;
      }
      setAdminMe(r.data);
      setGateState("ready");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearToken();
        router.replace("/login?switch=1");
        setGateState("signin");
        return;
      }
      if (err instanceof ApiError && err.status === 403) {
        setGateState("forbidden");
        return;
      }
      if (isMissingAdminApi(err)) {
        setGateState("missing");
        return;
      }
      setGateErr(describeAdminError(err));
      setGateState("offline");
    }
  }, [router]);

  useEffect(() => {
    void bootAdmin();
  }, [bootAdmin]);

  const allowedTabs = TABS.filter(
    (t) => adminMe?.role && t.roles.includes(adminMe.role),
  );

  /** Complete the WAI-ARIA tabs pattern: arrow keys/Home/End move between tabs. */
  function handleTabKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const tabs = allowedTabs;
    if (tabs.length === 0) return;
    const current = tabs.findIndex((t) => t.id === activeTab);
    let next = -1;
    if (e.key === "ArrowRight") next = (current + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else return;
    e.preventDefault();
    setActiveTab(tabs[next].id);
    requestAnimationFrame(() => {
      document.getElementById(`admin-tab-${tabs[next].id}`)?.focus();
    });
  }

  const loadPanel = useCallback(
    async (tab: AdminTab) => {
      const requestId = ++panelLoadSeqRef.current;
      setPanelLoading(true);
      if (tab === "settings") setSettingsLoaded(false);
      try {
        if (tab === "overview") {
          const r = await adminRequest<OverviewData>("/admin/overview?days=14");
          if (requestId !== panelLoadSeqRef.current) return;
          setOverview(r.data || {});
        } else if (tab === "users") {
          const qs = new URLSearchParams({
            limit: "25",
            offset: String(userOffset),
          });
          if (userQuery.trim()) qs.set("q", userQuery.trim());
          const r = await adminRequest<AdminUserRow[]>(
            `/admin/users?${qs.toString()}`,
          );
          if (requestId !== panelLoadSeqRef.current) return;
          setUsers(Array.isArray(r.data) ? r.data : []);
          setUsersTotal(r.total);
        } else if (tab === "moderation") {
          const [reqs, reps] = await Promise.all([
            adminRequest<AdminRequestRow[]>(
              "/admin/requests?status=open&limit=50",
            ),
            adminRequest<AdminReportRow[]>(
              "/admin/reports?status=open&limit=50",
            ),
          ]);
          if (requestId !== panelLoadSeqRef.current) return;
          setOpenRequests(Array.isArray(reqs.data) ? reqs.data : []);
          setOpenReports(Array.isArray(reps.data) ? reps.data : []);
        } else if (tab === "settings") {
          const r = await adminRequest<AdminSettingsPayload>("/admin/settings");
          if (requestId !== panelLoadSeqRef.current) return;
          const s = r.data || {};
          setAnnouncement(s.announcement || "");
          setMaintenance(Boolean(s.maintenance));
          setFeaturedText(
            Array.isArray(s.featured) ? s.featured.join("\n") : "",
          );
          const featured = Array.isArray(s.featured) ? s.featured.map(String) : [];
          const loadedLimits: Partial<Record<LimitKey, number>> = {};
          LIMIT_KEYS.forEach((k) => {
            if (typeof s.limits?.[k] === "number") loadedLimits[k] = s.limits[k] as number;
          });
          setLimits({
            papers: loadedLimits.papers !== undefined ? String(loadedLimits.papers) : "",
            books: loadedLimits.books !== undefined ? String(loadedLimits.books) : "",
            notes: loadedLimits.notes !== undefined ? String(loadedLimits.notes) : "",
            marking_keys:
              loadedLimits.marking_keys !== undefined
                ? String(loadedLimits.marking_keys)
                : "",
          });
          settingsBaseline.current = {
            announcement: s.announcement || "",
            maintenance: Boolean(s.maintenance),
            featured,
            limits: loadedLimits,
          };
          setLimitErrors({});
          setSettingsLoaded(true);
        } else if (tab === "security") {
          const r = await adminRequest<AuditRow[]>("/admin/audit?limit=50");
          if (requestId !== panelLoadSeqRef.current) return;
          setAuditRows(Array.isArray(r.data) ? r.data : []);
        } else if (tab === "ops") {
          const [r, dh] = await Promise.all([
            adminRequest<OpsData>("/admin/ops"),
            fetchDriveHealth(),
          ]);
          if (requestId !== panelLoadSeqRef.current) return;
          setOpsData(r.data || {});
          setDriveHealth(dh);
        }
      } catch (err) {
        if (requestId !== panelLoadSeqRef.current) return;
        if (isMissingAdminApi(err)) {
          setGateState("missing");
          return;
        }
        showToast(describeAdminError(err));
      } finally {
        if (requestId === panelLoadSeqRef.current) setPanelLoading(false);
      }
    },
    [userOffset, userQuery, showToast],
  );

  useEffect(() => {
    if (gateState !== "ready") return;
    void loadPanel(activeTab);
    return () => {
      panelLoadSeqRef.current += 1;
    };
  }, [gateState, activeTab, loadPanel]);

  useEffect(() => {
    activeAdminTabRef.current?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: "smooth",
    });
  }, [activeTab, gateState]);

  useEffect(() => {
    const tabs = adminTabsRef.current;
    if (gateState !== "ready" || !tabs) {
      setShowAdminTabsFade(false);
      return;
    }

    const measureOverflow = () => {
      const hasMoreTabs =
        tabs.scrollWidth > tabs.clientWidth + 1 &&
        tabs.scrollLeft + tabs.clientWidth < tabs.scrollWidth - 2;
      setShowAdminTabsFade((current) =>
        current === hasMoreTabs ? current : hasMoreTabs,
      );
    };

    measureOverflow();
    tabs.addEventListener("scroll", measureOverflow, { passive: true });
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measureOverflow)
        : null;
    resizeObserver?.observe(tabs);
    for (const child of Array.from(tabs.children)) {
      resizeObserver?.observe(child);
    }
    window.addEventListener("resize", measureOverflow);

    return () => {
      tabs.removeEventListener("scroll", measureOverflow);
      resizeObserver?.disconnect();
      window.removeEventListener("resize", measureOverflow);
    };
  }, [allowedTabs.length, gateState]);

  async function executeConfirmedAction() {
    if (!confirmAction || confirmBusy) return;
    setConfirmBusy(true);
    try {
      if (confirmAction.kind === "role") {
        const { user, nextRole } = confirmAction;
        await adminRequest(
          `/admin/users/${encodeURIComponent(String(user.id))}`,
          {
            method: "PATCH",
            body: { role: nextRole === "" ? null : nextRole },
          },
        );
        showToast(
          `${user.email} is now ${nextRole ? ROLE_NAMES[nextRole] : "a student"}.`,
        );
      } else if (confirmAction.kind === "suspend") {
        const { user, nextSuspended } = confirmAction;
        await adminRequest(
          `/admin/users/${encodeURIComponent(String(user.id))}/suspend`,
          {
            method: "POST",
            body: { suspended: nextSuspended },
          },
        );
        showToast(nextSuspended ? "Account suspended." : "Account restored.");
      } else if (confirmAction.kind === "reset") {
        const { user } = confirmAction;
        await adminRequest(
          `/admin/users/${encodeURIComponent(String(user.id))}/reset-password`,
          { method: "POST", body: {} },
        );
        showToast(`Reset code sent to ${user.email}.`);
      } else if (confirmAction.kind === "delete") {
        const { user } = confirmAction;
        await adminRequest(
          `/admin/users/${encodeURIComponent(String(user.id))}`,
          { method: "DELETE" },
        );
        showToast("Account deleted.");
      }
      setConfirmAction(null);
      void loadPanel("users");
    } catch (err) {
      showToast(describeAdminError(err));
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleMarkRequestDone(id: string | number) {
    try {
      await adminRequest(
        `/admin/requests/${encodeURIComponent(String(id))}`,
        { method: "PATCH", body: { status: "done" } },
      );
      showToast("Marked request done.");
      void loadPanel("moderation");
    } catch (err) {
      showToast(describeAdminError(err));
    }
  }

  async function handleMarkReportResolved(id: string | number) {
    try {
      await adminRequest(
        `/admin/reports/${encodeURIComponent(String(id))}`,
        { method: "PATCH", body: { status: "resolved" } },
      );
      showToast("Marked report resolved.");
      void loadPanel("moderation");
    } catch (err) {
      showToast(describeAdminError(err));
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    // A slow or failed load must never expose a usable Save button.
    const baseline = settingsBaseline.current;
    if (!settingsLoaded || !baseline || panelLoading) {
      showToast("Settings haven't loaded yet. Try again in a moment.");
      return;
    }

    // Validate visibly and send only changed fields (no silent drops, no
    // clobbering another owner's maintenance toggle with stale values).
    const form: SettingsForm = { announcement, maintenance, featuredText, limits };
    const { patch, errors } = changedSettingsPatch(baseline, form);
    setLimitErrors(errors);
    if (errors && Object.keys(errors).length > 0) {
      showToast("Fix the highlighted daily limits before saving.");
      return;
    }
    if (!patch) {
      showToast("No changes to save.");
      return;
    }
    const body: Record<string, unknown> = patch;

    setSavingSettings(true);
    try {
      await adminRequest("/admin/settings", { method: "PATCH", body });
      showToast("Settings saved.");
      void loadPanel("settings");
    } catch (err) {
      showToast(describeAdminError(err));
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleExportCsv(kind: "users" | "files") {
    try {
      const r = await adminRequest<{ url?: string }>(
        `/admin/export/${encodeURIComponent(kind)}`,
        { method: "POST", body: {} },
      );
      if (r.data?.url) {
        const a = document.createElement("a");
        a.href = r.data.url;
        a.download = `study-malawi-${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
        a.rel = "noopener noreferrer";
        document.body.appendChild(a);
        a.click();
        a.remove();
        showToast(`Started ${kind} CSV download.`);
      } else {
        showToast("The API did not return an export link.");
      }
    } catch (err) {
      showToast(describeAdminError(err));
    }
  }

  return (
    <AppShell
      activeTab="admin"
      eyebrow="STUDY MALAWI ADMIN"
      title="Admin Portal"
      subtitle={
        adminMe?.role
          ? `Signed in as ${adminMe.email || adminMe.name || "administrator"} (${ROLE_NAMES[adminMe.role]}).`
          : "Role-gated administration for Study Malawi."
      }
      wide
    >
      {/* Honest Gate States (never invents fake numbers) */}
      {gateState === "checking" && (
        <div className="state" aria-busy="true">
          <span className="spinner" aria-hidden="true" />
          <p style={{ marginTop: 12 }}>Checking administrator access…</p>
        </div>
      )}

      {gateState === "signin" && (
        <div className="state">
          <h2>Sign in first</h2>
          <p>
            The admin portal uses your Study Malawi account. Sign in, then open
            this page again.
          </p>
          <div className="actions">
            <Link href="/login?switch=1" className="btn btn-primary btn-sm">
              Sign in
            </Link>
          </div>
        </div>
      )}

      {gateState === "forbidden" && (
        <div className="state">
          <h2>This area is for administrators</h2>
          <p>
            Your account does not have an admin role (owner, editor, or viewer).
          </p>
          <div className="actions">
            <Link href="/books" className="btn btn-outline btn-sm">
              Back to Library
            </Link>
          </div>
        </div>
      )}

      {gateState === "missing" && (
        <div className="state warn">
          <h2>The admin API isn&apos;t deployed on this server yet</h2>
          <p>
            Nothing on this screen is invented — when the backend deploys{" "}
            <code style={{ fontFamily: "ui-monospace, Menlo, monospace" }}>
              /admin/*
            </code>
            , live metrics, users, and requests appear automatically.
          </p>
          <div className="actions">
            <button
              type="button"
              onClick={() => void bootAdmin()}
              className="btn btn-primary btn-sm"
            >
              Check again
            </button>
            <Link href="/books" className="btn btn-outline btn-sm">
              Back to Library
            </Link>
          </div>
        </div>
      )}

      {gateState === "offline" && (
        <div className="state alert">
          <h2>Could not reach the admin API</h2>
          <p>{gateErr}</p>
          <div className="actions">
            <button
              type="button"
              onClick={() => void bootAdmin()}
              className="btn btn-primary btn-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {/* Ready state: role-filtered tabs */}
      {gateState === "ready" && (
        <>
          <div
            className={`admin-tabs-wrap${showAdminTabsFade ? " has-more-tabs" : ""}`}
          >
            <div
              ref={adminTabsRef}
              role="tablist"
              aria-label="Admin sections"
              className="dash-tabs scroll admin-tabs"
              tabIndex={-1}
              onKeyDown={handleTabKeyDown}
            >
              {allowedTabs.map((t) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    id={`admin-tab-${t.id}`}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-controls="admin-panel"
                    tabIndex={active ? 0 : -1}
                    ref={active ? activeAdminTabRef : null}
                    onClick={() => setActiveTab(t.id)}
                    className={active ? "on" : ""}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            id="admin-panel"
            role="tabpanel"
            aria-labelledby={`admin-tab-${activeTab}`}
            tabIndex={0}
          >
          {/* 1. OVERVIEW */}
          {activeTab === "overview" && (
            <div className="stack">
              <div className="kpi-grid">
                <div className="kpi">
                  <p className="k-label">Users</p>
                  <p className="k-value">
                    {typeof overview?.users?.total === "number"
                      ? groupCount(overview.users.total)
                      : "—"}
                  </p>
                  {typeof overview?.users?.verified === "number" && (
                    <p className="k-sub">
                      {groupCount(overview.users.verified)} verified
                    </p>
                  )}
                </div>

                <div className="kpi">
                  <p className="k-label">New Today</p>
                  <p className="k-value">
                    {typeof overview?.users?.new_today === "number"
                      ? groupCount(overview.users.new_today)
                      : "—"}
                  </p>
                </div>

                <div className="kpi">
                  <p className="k-label">Downloads Today</p>
                  <p className="k-value accent">
                    {typeof overview?.downloads?.today === "number"
                      ? groupCount(overview.downloads.today)
                      : "—"}
                  </p>
                </div>

                <div className="kpi">
                  <p className="k-label">Failed Today</p>
                  <p className="k-value warn">
                    {typeof overview?.downloads?.failed_today === "number"
                      ? groupCount(overview.downloads.failed_today)
                      : "—"}
                  </p>
                </div>
              </div>

              <div className="cols-2">
                <div className="card">
                  <h2>Top files (14 days)</h2>
                  {!overview?.top_files?.length ? (
                    <p className="hint">
                      {panelLoading ? "Loading…" : "No downloads recorded yet."}
                    </p>
                  ) : (
                    <ul
                      className="list"
                      style={{ marginTop: 12, listStyle: "none", padding: 0 }}
                    >
                      {overview.top_files.map((f) => (
                        <li key={f.id}>
                          <div className="lr-main">
                            <p className="lr-title">{f.name || f.id}</p>
                            {f.section && (
                              <p className="lr-sub">{f.section}</p>
                            )}
                          </div>
                          <span className="tag primary">
                            {typeof f.downloads === "number"
                              ? groupCount(f.downloads)
                              : "—"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="card">
                  <h2>Searches that found nothing</h2>
                  <p className="hint">
                    What students searched for and the library could not find.
                  </p>
                  {!overview?.zero_result_searches?.length ? (
                    <p className="hint" style={{ marginTop: 10 }}>
                      {panelLoading
                        ? "Loading…"
                        : "Nobody has searched for something missing."}
                    </p>
                  ) : (
                    <ul
                      className="list"
                      style={{ marginTop: 12, listStyle: "none", padding: 0 }}
                    >
                      {overview.zero_result_searches.map((z, idx) => (
                        <li key={idx}>
                          <span className="lr-main lr-title">
                            {z.q || z.query}
                          </span>
                          <span className="lr-end" style={{ color: "var(--ink)" }}>
                            {typeof z.count === "number"
                              ? groupCount(z.count)
                              : "—"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="card">
                <h2>Downloads over the last 14 days</h2>
                <p className="hint">
                  Daily totals and failures from the same overview request.
                </p>
                {!overview?.daily?.length ? (
                  <p className="hint" style={{ marginTop: 10 }}>
                    {panelLoading ? "Loading…" : "No daily records yet."}
                  </p>
                ) : (
                  <ul className="list" style={{ marginTop: 12, listStyle: "none", padding: 0 }}>
                    {overview.daily.map((d, idx) => (
                      <li key={`${d.date}-${idx}`}>
                        <span className="lr-main lr-title">{d.date}</span>
                        <span className="lr-end" style={{ color: "var(--ink)" }}>
                          {typeof d.downloads === "number" ? groupCount(d.downloads) : "—"} downloads
                          {typeof d.failed === "number" ? ` · ${groupCount(d.failed)} failed` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* 2. USERS */}
          {activeTab === "users" && (
            <div className="stack">
              <div
                className="row-wrap"
                style={{ flexWrap: "nowrap", alignItems: "stretch" }}
              >
                <input
                  type="search"
                  value={userSearchInput}
                  onChange={(e) => setUserSearchInput(e.target.value)}
                  placeholder="Search accounts by email or name…"
                  aria-label="Search accounts"
                  className="inp"
                  style={{ flex: 1, minWidth: 0 }}
                />
                {userSearchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setUserSearchInput("");
                      setUserQuery("");
                      setUserOffset(0);
                    }}
                    className="btn btn-outline btn-sm"
                    style={{ flexShrink: 0 }}
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Downloads</th>
                      <th>Joined</th>
                      <th style={{ textAlign: "right" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {panelLoading && users.length === 0 ? (
                      <tr className="empty-row">
                        <td colSpan={6}>Reading accounts…</td>
                      </tr>
                    ) : users.length === 0 ? (
                      <tr className="empty-row">
                        <td colSpan={6}>No matching accounts.</td>
                      </tr>
                    ) : (
                      users.map((u) => {
                        const suspended = Boolean(
                          u.suspended || u.is_active === false,
                        );
                        return (
                          <tr key={String(u.id)}>
                            <td data-label="Account">
                              <div>
                                <p className="cell-strong">{u.email}</p>
                                {u.name && <p className="cell-sub">{u.name}</p>}
                              </div>
                            </td>
                            <td data-label="Role">
                              <select
                                aria-label={`Role for ${u.email}`}
                                value={u.role || ""}
                                onChange={(e) => {
                                  const nextRole = e.target.value as
                                    | AdminRole
                                    | "";
                                  if (nextRole !== (u.role || "")) {
                                    setConfirmAction({
                                      kind: "role",
                                      user: u,
                                      nextRole,
                                    });
                                  }
                                }}
                                className="inp inp-sm select-clean"
                              >
                                <option value="">Student</option>
                                <option value="viewer">Viewer</option>
                                <option value="editor">Editor</option>
                                <option value="owner">Owner</option>
                              </select>
                            </td>
                            <td data-label="Status">
                              {suspended ? (
                                <span className="tag danger">Suspended</span>
                              ) : u.is_verified === false ? (
                                <span className="tag amber">Unverified</span>
                              ) : (
                                <span className="tag primary">Active</span>
                              )}
                            </td>
                            <td data-label="Downloads">
                              {typeof u.downloads === "number"
                                ? groupCount(u.downloads)
                                : "—"}
                            </td>
                            <td data-label="Joined">
                              {formatWhen(u.created_at)}
                            </td>
                            <td data-label="">
                              <div className="cell-actions">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmAction({
                                      kind: "suspend",
                                      user: u,
                                      nextSuspended: !suspended,
                                    })
                                  }
                                  className="btn btn-outline btn-sm"
                                >
                                  {suspended ? "Restore" : "Suspend"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmAction({
                                      kind: "reset",
                                      user: u,
                                    })
                                  }
                                  className="btn btn-outline btn-sm"
                                >
                                  Reset password
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmAction({
                                      kind: "delete",
                                      user: u,
                                    })
                                  }
                                  className="btn btn-danger-soft btn-sm"
                                >
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="pager">
                <span>
                  {usersTotal !== null && users.length > 0
                    ? `${userOffset + 1}–${userOffset + users.length} of ${usersTotal}`
                    : ""}
                </span>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <button
                    type="button"
                    disabled={userOffset === 0}
                    onClick={() => setUserOffset((o) => Math.max(0, o - 25))}
                    className="btn btn-outline btn-sm"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={
                      usersTotal !== null
                        ? userOffset + 25 >= usersTotal
                        : users.length < 25
                    }
                    onClick={() => setUserOffset((o) => o + 25)}
                    className="btn btn-outline btn-sm"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 3. MODERATION (requests & reports) */}
          {activeTab === "moderation" && (
            <div className="stack">
              <div className="card">
                <h2>Missing papers students asked for</h2>
                <p className="hint">
                  Open requests, newest first. Showing up to 50; older closed
                  requests are not loaded here.
                </p>
                {openRequests.length === 0 ? (
                  <p className="hint">Nothing open right now.</p>
                ) : (
                  <div className="stack-sm" style={{ marginTop: 12 }}>
                    {openRequests.map((r) => (
                      <div
                        key={String(r.id)}
                        className="admin-moderation-row"
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          padding: "12px 14px",
                          background: "var(--paper)",
                          border: "1.5px solid var(--line)",
                          borderRadius: 12,
                        }}
                      >
                        <div className="admin-moderation-content" style={{ minWidth: 0, flex: 1 }}>
                          <div className="row-wrap" style={{ gap: 8 }}>
                            {r.section && (
                              <span
                                className="tag primary"
                                style={{ textTransform: "uppercase" }}
                              >
                                {r.section}
                              </span>
                            )}
                            <p
                              style={{
                                margin: 0,
                                fontSize: 13,
                                fontWeight: 700,
                                color: "var(--ink)",
                                overflowWrap: "anywhere",
                              }}
                            >
                              {r.title || r.subject || "—"}
                            </p>
                          </div>
                          {r.note && (
                            <p
                              style={{
                                margin: "5px 0 0",
                                fontSize: 12.5,
                                lineHeight: 1.5,
                                color: "var(--ink-2)",
                              }}
                            >
                              {r.note}
                            </p>
                          )}
                          <p
                            className="admin-requester-email"
                            style={{
                              margin: "5px 0 0",
                              fontSize: 11.5,
                              color: "var(--ink-3)",
                            }}
                          >
                            {r.email || "Learner"} · {formatWhen(r.created_at)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleMarkRequestDone(r.id)}
                          className="btn btn-primary btn-sm"
                          style={{ flexShrink: 0 }}
                        >
                          Mark done
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="card">
                <h2>Broken or wrong file reports</h2>
                <p className="hint">
                  Open reports, newest first. Showing up to 50; older closed
                  reports are not loaded here.
                </p>
                {openReports.length === 0 ? (
                  <p className="hint">No open reports.</p>
                ) : (
                  <div className="stack-sm" style={{ marginTop: 12 }}>
                    {openReports.map((rep) => (
                      <div
                        key={String(rep.id)}
                        className="admin-moderation-row"
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          padding: "12px 14px",
                          background: "var(--paper)",
                          border: "1.5px solid var(--line)",
                          borderRadius: 12,
                        }}
                      >
                        <div className="admin-moderation-content" style={{ minWidth: 0, flex: 1 }}>
                          <p
                            style={{
                              margin: 0,
                              fontSize: 13,
                              fontWeight: 700,
                              color: "var(--ink)",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {rep.file_name || rep.file_id || "—"}
                          </p>
                          {rep.reason && (
                            <p
                              style={{
                                margin: "4px 0 0",
                                fontSize: 12.5,
                                color: "var(--ink-2)",
                              }}
                            >
                              {rep.reason}
                            </p>
                          )}
                          {rep.note && (
                            <p
                              style={{
                                margin: "4px 0 0",
                                fontSize: 12.5,
                                fontStyle: "italic",
                                color: "var(--ink-3)",
                              }}
                            >
                              &ldquo;{rep.note}&rdquo;
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleMarkReportResolved(rep.id)}
                          className="btn btn-outline btn-sm"
                          style={{ flexShrink: 0 }}
                        >
                          Resolved
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 4. SITE SETTINGS (`GET / PATCH /admin/settings`) */}
          {activeTab === "settings" && (
            <>
            {!settingsLoaded ? (
              <div className="card stack-sm" style={{ maxWidth: 680 }}>
                <h2>Site settings</h2>
                <p style={{ fontSize: 13, color: "var(--ink-2)" }}>
                  {panelLoading
                    ? "Loading current settings…"
                    : "Settings couldn't load, so nothing can be saved. Retry before changing anything."}
                </p>
                {!panelLoading && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => void loadPanel("settings")}
                    style={{ alignSelf: "flex-start" }}
                  >
                    Retry loading settings
                  </button>
                )}
              </div>
            ) : (
            <form
              onSubmit={handleSaveSettings}
              className="stack"
              style={{ maxWidth: 680 }}
            >
              <div className="card stack-sm">
                <h2>Announcement &amp; Maintenance</h2>

                <div>
                  <label htmlFor="adminAnnouncement" className="lbl">
                    Announcement banner (shown on all library pages)
                  </label>
                  <textarea
                    id="adminAnnouncement"
                    rows={2}
                    value={announcement}
                    onChange={(e) => setAnnouncement(e.target.value)}
                    placeholder="e.g. MSCE 2025 Past Papers and Marking Keys added!"
                    className="inp"
                    style={{ borderRadius: 10 }}
                  />
                </div>

                <div className="admin-maintenance-control">
                  <div className="admin-maintenance-copy">
                    <strong id="adminMaintenanceLabel">Maintenance mode</strong>
                    <p id="adminMaintenanceHelp">
                      Shows the full-page maintenance screen to everyone except the owner (including editors and viewers). Save settings to apply.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-labelledby="adminMaintenanceLabel"
                    aria-describedby="adminMaintenanceHelp"
                    aria-checked={maintenance}
                    onClick={() => setMaintenance((enabled) => !enabled)}
                    className="admin-maintenance-switch"
                  >
                    <span aria-hidden="true" />
                  </button>
                </div>

                <div>
                  <label htmlFor="adminFeatured" className="lbl">
                    Featured file IDs (one ID per line)
                  </label>
                  <textarea
                    id="adminFeatured"
                    rows={3}
                    value={featuredText}
                    onChange={(e) => setFeaturedText(e.target.value)}
                    placeholder="One Drime file ID per line"
                    className="inp"
                    style={{
                      borderRadius: 10,
                      fontFamily: "ui-monospace, Menlo, monospace",
                      fontSize: 12,
                    }}
                  />
                </div>
              </div>

              <div className="card">
                <h2>Daily download limits (per UTC day)</h2>
                <div className="kpi-grid" style={{ marginTop: 12 }}>
                  {(
                    [
                      ["papers", "Papers"],
                      ["books", "Books"],
                      ["notes", "Notes"],
                      ["marking_keys", "Marking Keys"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label htmlFor={`limit-${key}`} className="lbl">
                        {label} / day
                      </label>
                      <input
                        id={`limit-${key}`}
                        type="number"
                        min={0}
                        step={1}
                        value={limits[key]}
                        onChange={(e) =>
                          setLimits((prev) => ({
                            ...prev,
                            [key]: e.target.value,
                          }))
                        }
                        className="inp"
                        aria-invalid={Boolean(limitErrors[key])}
                        aria-describedby={limitErrors[key] ? `limit-${key}-error` : undefined}
                        style={{ fontWeight: 700 }}
                      />
                      {limitErrors[key] && (
                        <p
                          id={`limit-${key}-error`}
                          role="alert"
                          style={{ margin: "4px 0 0", fontSize: 11.5, color: "var(--danger)" }}
                        >
                          {limitErrors[key]}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="btn btn-primary btn-sm"
                  style={{ minHeight: 46, padding: "0 22px", fontSize: 14 }}
                >
                  {savingSettings ? "Saving…" : "Save settings"}
                </button>
              </div>
            </form>
            )}
            {adminMe?.role === "owner" && <OwnerBroadcastPanel />}
            </>
          )}

          {/* 5. ROLES & AUDIT */}
          {activeTab === "security" && (
            <div className="stack">
              <div
                className="card"
                style={{ fontSize: 12.5, lineHeight: 1.6, color: "var(--ink-2)" }}
              >
                <p style={{ margin: 0 }}>
                  <strong style={{ color: "var(--ink)" }}>Owner:</strong> Full
                  control including roles, users, and site settings (requires
                  authenticator TOTP).
                </p>
                <p style={{ margin: "4px 0 0" }}>
                  <strong style={{ color: "var(--ink)" }}>Editor:</strong>{" "}
                  Moderation queue for missing-paper requests and broken-file
                  reports.
                </p>
                <p style={{ margin: "4px 0 0" }}>
                  <strong style={{ color: "var(--ink)" }}>Viewer:</strong>{" "}
                  Read-only access to Overview analytics.
                </p>
              </div>

              <p className="hint" style={{ margin: 0 }}>
                Audit history shows the most recent 50 entries. Older entries
                are available through the signed admin export.
              </p>

              <div className="table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Who</th>
                      <th>Action</th>
                      <th>Target</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditRows.length === 0 ? (
                      <tr className="empty-row">
                        <td colSpan={4}>Nothing recorded yet.</td>
                      </tr>
                    ) : (
                      auditRows.map((row, idx) => (
                        <tr key={String(row.id ?? idx)}>
                          <td data-label="When">
                            {formatWhen(row.at || row.created_at)}
                          </td>
                          <td data-label="Who">
                            <span className="cell-strong">
                              {row.actor_email || row.actor || "—"}
                            </span>
                          </td>
                          <td data-label="Action">
                            <span className="cell-mono">{row.action || "—"}</span>
                          </td>
                          <td data-label="Target">
                            {row.target || row.detail || "—"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6. OPERATIONS */}
          {activeTab === "ops" && (
            <div className="stack">
              <div className="kpi-grid three">
                <div className="kpi">
                  <p className="k-label">Database</p>
                  <p className="k-value" style={{ fontSize: 20 }}>
                    {formatAdminBytes(opsData?.db?.size_bytes)}
                  </p>
                  {opsData?.db?.kind && (
                    <p className="k-sub">{opsData.db.kind}</p>
                  )}
                </div>

                <div className="kpi">
                  <p className="k-label">Errors Today</p>
                  <p className="k-value" style={{ fontSize: 20 }}>
                    {typeof opsData?.errors_today === "number"
                      ? groupCount(opsData.errors_today)
                      : "—"}
                  </p>
                </div>

                {driveHealth && (
                  <div className="kpi">
                    <p className="k-label">Drime Library</p>
                    <p className="k-value" style={{ fontSize: 20 }}>
                      {!driveHealth.connected
                        ? "Disconnected"
                        : typeof driveHealth.sections_found === "number" &&
                            typeof driveHealth.sections_expected === "number"
                          ? `${driveHealth.sections_found} / ${driveHealth.sections_expected} shelves`
                          : "Connected"}
                    </p>
                    <p className="k-sub">
                      {!driveHealth.connected
                        ? "Check the backend Drime settings & credentials"
                        : driveHealth.missing_sections &&
                            driveHealth.missing_sections.length > 0
                          ? `Missing shelves: ${driveHealth.missing_sections
                              .map((s) => SECTION_LABELS[s] ?? s)
                              .join(", ")}`
                          : "All 5 shelves verified"}
                    </p>
                  </div>
                )}

                {opsData?.storage && (
                  <div className="kpi">
                    <p className="k-label">Storage Used</p>
                    <p className="k-value" style={{ fontSize: 20 }}>
                      {formatAdminBytes(opsData.storage.used_bytes)}
                    </p>
                  </div>
                )}
              </div>

              {opsData?.errors && opsData.errors.length > 0 && (
                <div className="card">
                  <h2>Recent API Errors (Last 7 Days)</h2>
                  <div className="table-wrap" style={{ marginTop: 12 }}>
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Route</th>
                          <th>Status</th>
                          <th>Count</th>
                          <th>Last Seen</th>
                        </tr>
                      </thead>
                      <tbody>
                        {opsData.errors.map((err, idx) => (
                          <tr key={`${err.route || "r"}-${err.status || 0}-${idx}`}>
                            <td data-label="Route">
                              <span className="cell-mono">
                                {err.route || "—"}
                              </span>
                            </td>
                            <td data-label="Status">
                              <span className="cell-warn">
                                {err.status ?? "—"}
                              </span>
                            </td>
                            <td data-label="Count">
                              {typeof err.count === "number"
                                ? groupCount(err.count)
                                : "—"}
                            </td>
                            <td data-label="Last Seen">
                              {err.at ? formatWhen(err.at) : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="card">
                <h2>Signed CSV Exports</h2>
                <p className="hint">
                  Generates a short-lived signed link so admin tokens never
                  appear in query strings.
                </p>
                <div className="row-wrap" style={{ marginTop: 14 }}>
                  <button
                    type="button"
                    onClick={() => void handleExportCsv("users")}
                    className="btn btn-outline btn-sm"
                  >
                    Export Users CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportCsv("files")}
                    className="btn btn-outline btn-sm"
                  >
                    Export Files CSV
                  </button>
                </div>
              </div>
            </div>
          )}
          </div>
        </>
      )}

      {/* Custom confirmation sheet for role escalation, suspend, reset & delete */}
      <AnimatePresence>
        {confirmAction && (
          <div
            className="modal-wrap"
            role="dialog"
            aria-modal="true"
            aria-labelledby="adminConfirmTitle"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="modal-backdrop"
              onClick={() => {
                if (!confirmBusy) setConfirmAction(null);
              }}
            />
            <motion.div
              ref={confirmTrapRef}
              tabIndex={-1}
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="modal-sheet"
            >
              <div className="modal-head">
                <h2 id="adminConfirmTitle">
                  {confirmAction.kind === "role"
                    ? `Change role for ${confirmAction.user.email}?`
                    : confirmAction.kind === "suspend"
                      ? `${confirmAction.nextSuspended ? "Suspend" : "Restore"} ${confirmAction.user.email}?`
                      : confirmAction.kind === "reset"
                        ? `Send password reset code?`
                        : `Delete ${confirmAction.user.email}?`}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    if (!confirmBusy) setConfirmAction(null);
                  }}
                  aria-label="Close"
                  className="modal-close"
                >
                  <X size={17} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
              <p className="modal-text">
                {confirmAction.kind === "role" ? (
                  <>
                    This will set their access level to{" "}
                    <strong>
                      {confirmAction.nextRole
                        ? ROLE_NAMES[confirmAction.nextRole]
                        : "Student (no admin access)"}
                    </strong>{" "}
                    and record the change in the security audit log.
                  </>
                ) : confirmAction.kind === "suspend" ? (
                  confirmAction.nextSuspended ? (
                    "Suspended accounts cannot download files or submit paper requests until restored."
                  ) : (
                    "This account will immediately regain normal Study Malawi library access."
                  )
                ) : confirmAction.kind === "reset" ? (
                  <>
                    Study Malawi will email a fresh 6-digit password reset code
                    to <strong>{confirmAction.user.email}</strong>.
                  </>
                ) : (
                  "This permanently removes the account and its download history. This action cannot be undone."
                )}
              </p>
              <div className="modal-actions">
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={() => setConfirmAction(null)}
                  className="btn btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={() => void executeConfirmedAction()}
                  className={cn(
                    "btn",
                    confirmAction.kind === "delete" ||
                      (confirmAction.kind === "suspend" &&
                        confirmAction.nextSuspended)
                      ? "btn-danger"
                      : "btn-primary",
                  )}
                >
                  {confirmBusy
                    ? "Applying…"
                    : confirmAction.kind === "delete"
                      ? "Delete account"
                      : "Confirm"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}
