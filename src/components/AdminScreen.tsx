"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { AppShell } from "./AppShell";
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
      return "The API failed on its side. Try again in a moment.";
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

  // 300 ms debounce on user search so typing doesn't fire a request per keystroke
  useEffect(() => {
    const id = setTimeout(() => {
      const next = userSearchInput.trim();
      setUserQuery((prev) => {
        if (prev !== next) setUserOffset(0);
        return next;
      });
    }, 300);
    return () => clearTimeout(id);
  }, [userSearchInput]);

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

  const loadPanel = useCallback(
    async (tab: AdminTab) => {
      setPanelLoading(true);
      try {
        if (tab === "overview") {
          const r = await adminRequest<OverviewData>("/admin/overview?days=14");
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
          setOpenRequests(Array.isArray(reqs.data) ? reqs.data : []);
          setOpenReports(Array.isArray(reps.data) ? reps.data : []);
        } else if (tab === "settings") {
          const r = await adminRequest<AdminSettingsPayload>("/admin/settings");
          const s = r.data || {};
          setAnnouncement(s.announcement || "");
          setMaintenance(Boolean(s.maintenance));
          setFeaturedText(
            Array.isArray(s.featured) ? s.featured.join("\n") : "",
          );
          setLimits({
            papers:
              typeof s.limits?.papers === "number"
                ? String(s.limits.papers)
                : "",
            books:
              typeof s.limits?.books === "number" ? String(s.limits.books) : "",
            notes:
              typeof s.limits?.notes === "number" ? String(s.limits.notes) : "",
            marking_keys:
              typeof s.limits?.marking_keys === "number"
                ? String(s.limits.marking_keys)
                : "",
          });
        } else if (tab === "security") {
          const r = await adminRequest<AuditRow[]>("/admin/audit?limit=50");
          setAuditRows(Array.isArray(r.data) ? r.data : []);
        } else if (tab === "ops") {
          const [r, dh] = await Promise.all([
            adminRequest<OpsData>("/admin/ops"),
            fetchDriveHealth(),
          ]);
          setOpsData(r.data || {});
          setDriveHealth(dh);
        }
      } catch (err) {
        if (isMissingAdminApi(err)) {
          setGateState("missing");
          return;
        }
        showToast(describeAdminError(err));
      } finally {
        setPanelLoading(false);
      }
    },
    [userOffset, userQuery, showToast],
  );

  useEffect(() => {
    if (gateState !== "ready") return;
    void loadPanel(activeTab);
  }, [gateState, activeTab, loadPanel]);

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
    setSavingSettings(true);
    try {
      const featured = featuredText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const parsedLimits: Record<string, number> = {};
      (["papers", "books", "notes", "marking_keys"] as const).forEach((k) => {
        if (limits[k] !== "") {
          const val = Number(limits[k]);
          if (Number.isFinite(val) && val >= 0) parsedLimits[k] = val;
        }
      });

      const body: Record<string, unknown> = {
        announcement,
        maintenance,
        featured,
      };
      if (Object.keys(parsedLimits).length > 0) body.limits = parsedLimits;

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
        a.download = `studymw-${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
        a.rel = "noopener noreferrer";
        a.target = "_blank";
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
      eyebrow="STUDYMW ADMIN"
      title="Admin Portal"
      subtitle={
        adminMe?.role
          ? `Signed in as ${adminMe.email || adminMe.name || "administrator"} (${ROLE_NAMES[adminMe.role]}).`
          : "Role-gated administration for STUDYMW."
      }
      wide
    >
      {/* Honest Gate States (never invents fake numbers) */}
      {gateState === "checking" && (
        <div className="py-12 text-center text-xs font-semibold text-neutral-500">
          Checking administrator access…
        </div>
      )}

      {gateState === "signin" && (
        <div className="mx-auto my-8 max-w-md rounded-2xl border border-line bg-field p-6 text-center">
          <h2 className="text-base font-bold text-neutral-900">
            Sign in first
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
            The admin portal uses your STUDYMW account. Sign in, then open this
            page again.
          </p>
          <Link
            href="/login?switch=1"
            className="mt-4 inline-block rounded-full bg-linear-to-r from-brand-900 to-brand-500 px-5 py-2.5 text-xs font-semibold text-white"
          >
            Sign in
          </Link>
        </div>
      )}

      {gateState === "forbidden" && (
        <div className="mx-auto my-8 max-w-md rounded-2xl border border-line bg-field p-6 text-center">
          <h2 className="text-base font-bold text-neutral-900">
            This area is for administrators
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
            Your account does not have an admin role (owner, editor, or viewer).
          </p>
          <Link
            href="/books"
            className="mt-4 inline-block rounded-full border border-line bg-white px-5 py-2.5 text-xs font-semibold text-neutral-800"
          >
            Back to Library
          </Link>
        </div>
      )}

      {gateState === "missing" && (
        <div className="mx-auto my-8 max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
          <h2 className="text-base font-bold text-amber-950">
            The admin API isn&apos;t deployed on this server yet
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-amber-900">
            Nothing on this screen is invented — when the backend deploys{" "}
            <code className="font-mono">/admin/*</code>, live metrics, users,
            and requests appear automatically.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => void bootAdmin()}
              className="rounded-full bg-brand-900 px-4 py-2 text-xs font-semibold text-white"
            >
              Check again
            </button>
            <Link
              href="/books"
              className="rounded-full border border-amber-300 bg-white px-4 py-2 text-xs font-semibold text-amber-950"
            >
              Back to Library
            </Link>
          </div>
        </div>
      )}

      {gateState === "offline" && (
        <div className="mx-auto my-8 max-w-md rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <h2 className="text-base font-bold text-red-900">
            Could not reach the admin API
          </h2>
          <p className="mt-1.5 text-xs text-red-700">{gateErr}</p>
          <button
            type="button"
            onClick={() => void bootAdmin()}
            className="mt-4 rounded-full bg-brand-900 px-5 py-2.5 text-xs font-semibold text-white"
          >
            Try again
          </button>
        </div>
      )}

      {/* Ready State: Role-Filtered Tabs */}
      {gateState === "ready" && (
        <>
          <div
            role="tablist"
            aria-label="Admin sections"
            className="no-scrollbar -mx-4 mb-6 flex items-center gap-2 overflow-x-auto border-b border-line px-4 pb-3 sm:mx-0 sm:px-0"
          >
            {allowedTabs.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(t.id)}
                  className={cn(
                    "shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition",
                    active
                      ? "bg-linear-to-r from-brand-900 to-brand-500 text-white shadow-sm"
                      : "border border-line bg-field text-neutral-700 hover:bg-white",
                  )}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* 1. OVERVIEW */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-line bg-field/80 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                    Users
                  </p>
                  <p className="mt-1 text-2xl font-bold text-neutral-900">
                    {typeof overview?.users?.total === "number"
                      ? groupCount(overview.users.total)
                      : "—"}
                  </p>
                  {typeof overview?.users?.verified === "number" && (
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      {groupCount(overview.users.verified)} verified
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-line bg-field/80 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                    New Today
                  </p>
                  <p className="mt-1 text-2xl font-bold text-neutral-900">
                    {typeof overview?.users?.new_today === "number"
                      ? groupCount(overview.users.new_today)
                      : "—"}
                  </p>
                </div>

                <div className="rounded-2xl border border-line bg-field/80 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                    Downloads Today
                  </p>
                  <p className="mt-1 text-2xl font-bold text-brand-700">
                    {typeof overview?.downloads?.today === "number"
                      ? groupCount(overview.downloads.today)
                      : "—"}
                  </p>
                </div>

                <div className="rounded-2xl border border-line bg-field/80 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                    Failed Today
                  </p>
                  <p className="mt-1 text-2xl font-bold text-amber-700">
                    {typeof overview?.downloads?.failed_today === "number"
                      ? groupCount(overview.downloads.failed_today)
                      : "—"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <div className="rounded-2xl border border-line bg-field/60 p-5">
                  <h2 className="text-sm font-bold text-neutral-900">
                    Top files (14 days)
                  </h2>
                  {!overview?.top_files?.length ? (
                    <p className="mt-3 text-xs text-neutral-500">
                      {panelLoading ? "Loading…" : "No downloads recorded yet."}
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-white">
                      {overview.top_files.map((f) => (
                        <li
                          key={f.id}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-neutral-900">
                              {f.name || f.id}
                            </p>
                            {f.section && (
                              <p className="text-[11px] text-neutral-500">
                                {f.section}
                              </p>
                            )}
                          </div>
                          <span className="shrink-0 rounded-full bg-brand-700/10 px-2.5 py-0.5 font-bold text-brand-900">
                            {typeof f.downloads === "number"
                              ? groupCount(f.downloads)
                              : "—"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-2xl border border-line bg-field/60 p-5">
                  <h2 className="text-sm font-bold text-neutral-900">
                    Searches that found nothing
                  </h2>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    What students searched for and the library could not find.
                  </p>
                  {!overview?.zero_result_searches?.length ? (
                    <p className="mt-3 text-xs text-neutral-500">
                      {panelLoading
                        ? "Loading…"
                        : "Nobody has searched for something missing."}
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-white">
                      {overview.zero_result_searches.map((z, idx) => (
                        <li
                          key={idx}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                        >
                          <span className="font-medium text-neutral-800">
                            {z.q || z.query}
                          </span>
                          <span className="font-bold text-neutral-600">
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
            </div>
          )}

          {/* 2. USERS */}
          {activeTab === "users" && (
            <div className="space-y-4">
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  type="search"
                  value={userSearchInput}
                  onChange={(e) => setUserSearchInput(e.target.value)}
                  placeholder="Search accounts by email or name…"
                  aria-label="Search accounts"
                  className="h-11 flex-1 rounded-xl border border-line bg-field px-4 text-[16px] text-neutral-900 focus:border-brand-700 focus:bg-white focus:outline-none sm:text-sm"
                />
                {userSearchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setUserSearchInput("");
                      setUserQuery("");
                      setUserOffset(0);
                    }}
                    className="h-11 rounded-full border border-line bg-field px-4 text-xs font-semibold text-neutral-700"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="overflow-x-auto rounded-2xl border border-line bg-white p-4">
                <table className="admin-table w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-[11px] uppercase tracking-wider text-neutral-500">
                      <th className="pb-2.5">Account</th>
                      <th className="pb-2.5">Role</th>
                      <th className="pb-2.5">Status</th>
                      <th className="pb-2.5">Downloads</th>
                      <th className="pb-2.5">Joined</th>
                      <th className="pb-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {panelLoading && users.length === 0 ? (
                      <tr className="empty-row">
                        <td
                          colSpan={6}
                          className="py-6 text-center text-neutral-500"
                        >
                          Reading accounts…
                        </td>
                      </tr>
                    ) : users.length === 0 ? (
                      <tr className="empty-row">
                        <td
                          colSpan={6}
                          className="py-6 text-center text-neutral-500"
                        >
                          No matching accounts.
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => {
                        const suspended = Boolean(
                          u.suspended || u.is_active === false,
                        );
                        return (
                          <tr key={String(u.id)}>
                            <td data-label="Account" className="py-3">
                              <div>
                                <p className="font-bold text-neutral-900">
                                  {u.email}
                                </p>
                                {u.name && (
                                  <p className="text-[11px] text-neutral-500">
                                    {u.name}
                                  </p>
                                )}
                              </div>
                            </td>
                            <td data-label="Role" className="py-3">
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
                                className="select-clean h-8 rounded-lg border border-line bg-field pl-2.5 text-xs font-semibold text-neutral-800"
                              >
                                <option value="">Student</option>
                                <option value="viewer">Viewer</option>
                                <option value="editor">Editor</option>
                                <option value="owner">Owner</option>
                              </select>
                            </td>
                            <td data-label="Status" className="py-3">
                              {suspended ? (
                                <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
                                  Suspended
                                </span>
                              ) : u.is_verified === false ? (
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                  Unverified
                                </span>
                              ) : (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                  Active
                                </span>
                              )}
                            </td>
                            <td data-label="Downloads" className="py-3">
                              {typeof u.downloads === "number"
                                ? groupCount(u.downloads)
                                : "—"}
                            </td>
                            <td
                              data-label="Joined"
                              className="py-3 text-neutral-500"
                            >
                              {formatWhen(u.created_at)}
                            </td>
                            <td data-label="" className="py-3 text-right">
                              <div className="flex flex-wrap justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmAction({
                                      kind: "suspend",
                                      user: u,
                                      nextSuspended: !suspended,
                                    })
                                  }
                                  className="rounded-full border border-line bg-field px-2.5 py-1 text-[11px] font-semibold text-neutral-800 hover:bg-white"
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
                                  className="rounded-full border border-line bg-field px-2.5 py-1 text-[11px] font-semibold text-neutral-800 hover:bg-white"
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
                                  className="rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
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

              <div className="flex items-center justify-between text-xs text-neutral-500">
                <span>
                  {usersTotal !== null && users.length > 0
                    ? `${userOffset + 1}–${userOffset + users.length} of ${usersTotal}`
                    : ""}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={userOffset === 0}
                    onClick={() => setUserOffset((o) => Math.max(0, o - 25))}
                    className="rounded-full border border-line bg-field px-3.5 py-1.5 font-semibold text-neutral-700 disabled:opacity-40"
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
                    className="rounded-full border border-line bg-field px-3.5 py-1.5 font-semibold text-neutral-700 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 3. MODERATION (Requests & Reports) */}
          {activeTab === "moderation" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-line bg-field/70 p-5">
                <h2 className="text-sm font-bold text-neutral-900">
                  Missing papers students asked for
                </h2>
                {openRequests.length === 0 ? (
                  <p className="mt-3 text-xs text-neutral-500">
                    Nothing open right now.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {openRequests.map((r) => (
                      <div
                        key={String(r.id)}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-white p-4 sm:flex-row sm:items-center"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            {r.section && (
                              <span className="rounded-full bg-brand-700/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-brand-900">
                                {r.section}
                              </span>
                            )}
                            <p className="text-xs font-bold text-neutral-900">
                              {r.title || r.subject || "—"}
                            </p>
                          </div>
                          {r.note && (
                            <p className="mt-1 text-xs text-neutral-600">
                              {r.note}
                            </p>
                          )}
                          <p className="mt-1 text-[11px] text-neutral-400">
                            {r.email || "Learner"} · {formatWhen(r.created_at)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleMarkRequestDone(r.id)}
                          className="shrink-0 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Mark done
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-line bg-field/70 p-5">
                <h2 className="text-sm font-bold text-neutral-900">
                  Broken or wrong file reports
                </h2>
                {openReports.length === 0 ? (
                  <p className="mt-3 text-xs text-neutral-500">
                    No open reports.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {openReports.map((rep) => (
                      <div
                        key={String(rep.id)}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-white p-4 sm:flex-row sm:items-center"
                      >
                        <div>
                          <p className="text-xs font-bold text-neutral-900">
                            {rep.file_name || rep.file_id || "—"}
                          </p>
                          {rep.reason && (
                            <p className="mt-0.5 text-xs text-neutral-600">
                              {rep.reason}
                            </p>
                          )}
                          {rep.note && (
                            <p className="mt-0.5 text-xs italic text-neutral-500">
                              &ldquo;{rep.note}&rdquo;
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleMarkReportResolved(rep.id)}
                          className="shrink-0 rounded-full border border-line bg-field px-3.5 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-white"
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
            <form onSubmit={handleSaveSettings} className="max-w-2xl space-y-5">
              <div className="rounded-2xl border border-line bg-field/70 p-5 space-y-4">
                <h2 className="text-sm font-bold text-neutral-900">
                  Announcement &amp; Maintenance
                </h2>

                <div>
                  <label
                    htmlFor="adminAnnouncement"
                    className="mb-1 block text-xs font-semibold text-neutral-700"
                  >
                    Announcement banner (shown on all library pages)
                  </label>
                  <textarea
                    id="adminAnnouncement"
                    rows={2}
                    value={announcement}
                    onChange={(e) => setAnnouncement(e.target.value)}
                    placeholder="e.g. MSCE 2025 Past Papers and Marking Keys added!"
                    className="w-full rounded-xl border border-line bg-white p-3 text-[16px] text-neutral-900 sm:text-sm"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-neutral-800">
                  <input
                    type="checkbox"
                    checked={maintenance}
                    onChange={(e) => setMaintenance(e.target.checked)}
                    className="h-4 w-4 accent-brand-700"
                  />
                  Maintenance mode (pauses library shelves for non-admins)
                </label>

                <div>
                  <label
                    htmlFor="adminFeatured"
                    className="mb-1 block text-xs font-semibold text-neutral-700"
                  >
                    Featured file IDs (one ID per line)
                  </label>
                  <textarea
                    id="adminFeatured"
                    rows={3}
                    value={featuredText}
                    onChange={(e) => setFeaturedText(e.target.value)}
                    placeholder="One Google Drive file ID per line"
                    className="w-full rounded-xl border border-line bg-white p-3 font-mono text-xs text-neutral-900"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-field/70 p-5">
                <h2 className="text-sm font-bold text-neutral-900">
                  Daily download limits (per UTC day)
                </h2>
                <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {(
                    [
                      ["papers", "Papers"],
                      ["books", "Books"],
                      ["notes", "Notes"],
                      ["marking_keys", "Marking Keys"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label
                        htmlFor={`limit-${key}`}
                        className="mb-1 block text-xs font-semibold text-neutral-700"
                      >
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
                        className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-bold text-neutral-900"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="rounded-full bg-linear-to-r from-brand-900 to-brand-500 px-6 py-3 text-sm font-semibold text-white shadow-md shadow-brand-700/20 transition hover:brightness-105 disabled:opacity-60"
              >
                {savingSettings ? "Saving…" : "Save settings"}
              </button>
            </form>
          )}

          {/* 5. ROLES & AUDIT */}
          {activeTab === "security" && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-line bg-field/70 p-5 text-xs leading-relaxed text-neutral-600">
                <p>
                  <strong className="text-neutral-900">Owner:</strong> Full
                  control including roles, users, and site settings (requires
                  authenticator TOTP).
                </p>
                <p className="mt-1">
                  <strong className="text-neutral-900">Editor:</strong>{" "}
                  Moderation queue for missing-paper requests and broken-file
                  reports.
                </p>
                <p className="mt-1">
                  <strong className="text-neutral-900">Viewer:</strong>{" "}
                  Read-only access to Overview analytics.
                </p>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-line bg-white p-4">
                <table className="admin-table w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-[11px] uppercase tracking-wider text-neutral-500">
                      <th className="pb-2.5">When</th>
                      <th className="pb-2.5">Who</th>
                      <th className="pb-2.5">Action</th>
                      <th className="pb-2.5">Target</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {auditRows.length === 0 ? (
                      <tr className="empty-row">
                        <td
                          colSpan={4}
                          className="py-6 text-center text-neutral-500"
                        >
                          Nothing recorded yet.
                        </td>
                      </tr>
                    ) : (
                      auditRows.map((row, idx) => (
                        <tr key={String(row.id ?? idx)}>
                          <td
                            data-label="When"
                            className="py-2.5 text-neutral-500"
                          >
                            {formatWhen(row.at || row.created_at)}
                          </td>
                          <td
                            data-label="Who"
                            className="py-2.5 font-semibold text-neutral-800"
                          >
                            {row.actor_email || row.actor || "—"}
                          </td>
                          <td
                            data-label="Action"
                            className="py-2.5 font-mono text-[11px] text-brand-900"
                          >
                            {row.action || "—"}
                          </td>
                          <td
                            data-label="Target"
                            className="py-2.5 text-neutral-600"
                          >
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
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-line bg-field/80 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                    Database
                  </p>
                  <p className="mt-1 text-lg font-bold text-neutral-900">
                    {formatAdminBytes(opsData?.db?.size_bytes)}
                  </p>
                  {opsData?.db?.kind && (
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      {opsData.db.kind}
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-line bg-field/80 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                    Errors Today
                  </p>
                  <p className="mt-1 text-lg font-bold text-neutral-900">
                    {typeof opsData?.errors_today === "number"
                      ? groupCount(opsData.errors_today)
                      : "—"}
                  </p>
                </div>

                {driveHealth && (
                  <div className="rounded-2xl border border-line bg-field/80 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                      Google Drive Library
                    </p>
                    <p className="mt-1 text-lg font-bold text-neutral-900">
                      {!driveHealth.connected
                        ? "Disconnected"
                        : typeof driveHealth.sections_found === "number" &&
                            typeof driveHealth.sections_expected === "number"
                          ? `${driveHealth.sections_found} / ${driveHealth.sections_expected} shelves`
                          : "Connected"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      {!driveHealth.connected
                        ? "Check GOOGLE_DRIVE_FOLDER_ID & credentials"
                        : driveHealth.missing_sections &&
                            driveHealth.missing_sections.length > 0
                          ? `Missing: ${driveHealth.missing_sections.join(", ")}`
                          : "All 5 section folders verified"}
                    </p>
                  </div>
                )}

                {opsData?.storage && (
                  <div className="rounded-2xl border border-line bg-field/80 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                      Storage Used
                    </p>
                    <p className="mt-1 text-lg font-bold text-neutral-900">
                      {formatAdminBytes(opsData.storage.used_bytes)}
                    </p>
                  </div>
                )}
              </div>

              {opsData?.errors && opsData.errors.length > 0 && (
                <div className="rounded-2xl border border-line bg-field/70 p-5">
                  <h2 className="text-sm font-bold text-neutral-900">
                    Recent API Errors (Last 7 Days)
                  </h2>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-line text-[11px] uppercase tracking-wider text-neutral-500">
                          <th className="pb-2 pr-4 font-semibold">Route</th>
                          <th className="pb-2 pr-4 font-semibold">Status</th>
                          <th className="pb-2 pr-4 font-semibold">Count</th>
                          <th className="pb-2 font-semibold">Last Seen</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/60">
                        {opsData.errors.map((err, idx) => (
                          <tr key={`${err.route || "r"}-${err.status || 0}-${idx}`}>
                            <td className="py-2 pr-4 font-mono text-[11px] text-neutral-800">
                              {err.route || "—"}
                            </td>
                            <td className="py-2 pr-4 font-semibold text-amber-800">
                              {err.status ?? "—"}
                            </td>
                            <td className="py-2 pr-4 text-neutral-700">
                              {typeof err.count === "number"
                                ? groupCount(err.count)
                                : "—"}
                            </td>
                            <td className="py-2 text-neutral-500">
                              {err.at ? formatWhen(err.at) : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-line bg-field/70 p-5">
                <h2 className="text-sm font-bold text-neutral-900">
                  Signed CSV Exports
                </h2>
                <p className="mt-1 text-xs text-neutral-600">
                  Generates a short-lived signed link so admin tokens never
                  appear in query strings.
                </p>
                <div className="mt-3.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleExportCsv("users")}
                    className="rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                  >
                    Export Users CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportCsv("files")}
                    className="rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                  >
                    Export Files CSV
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Custom Confirmation Sheet for Role Escalation, Suspend, Reset & Delete */}
      <AnimatePresence>
        {confirmAction && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="adminConfirmTitle"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
              onClick={() => {
                if (!confirmBusy) setConfirmAction(null);
              }}
            />
            <motion.div
              ref={confirmTrapRef}
              tabIndex={-1}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="relative z-10 w-full max-w-[400px] rounded-t-[28px] bg-white p-6 shadow-2xl sm:rounded-[28px]"
            >
              <h2
                id="adminConfirmTitle"
                className="text-base font-bold text-neutral-900"
              >
                {confirmAction.kind === "role"
                  ? `Change role for ${confirmAction.user.email}?`
                  : confirmAction.kind === "suspend"
                    ? `${confirmAction.nextSuspended ? "Suspend" : "Restore"} ${confirmAction.user.email}?`
                    : confirmAction.kind === "reset"
                      ? `Send password reset code?`
                      : `Delete ${confirmAction.user.email}?`}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
                {confirmAction.kind === "role" ? (
                  <>
                    This will set their access level to{" "}
                    <strong className="text-neutral-900">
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
                    "This account will immediately regain normal STUDYMW library access."
                  )
                ) : confirmAction.kind === "reset" ? (
                  <>
                    STUDYMW will email a fresh 6-digit password reset code to{" "}
                    <strong className="text-neutral-900">
                      {confirmAction.user.email}
                    </strong>
                    .
                  </>
                ) : (
                  "This permanently removes the account and its download history. This action cannot be undone."
                )}
              </p>
              <div className="mt-5 flex gap-2.5">
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={() => setConfirmAction(null)}
                  className="flex-1 rounded-full border border-line bg-field py-2.5 text-xs font-semibold text-neutral-800 transition hover:bg-neutral-200/70 disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={() => void executeConfirmedAction()}
                  className={cn(
                    "flex-1 rounded-full py-2.5 text-xs font-semibold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-60",
                    confirmAction.kind === "delete" ||
                      (confirmAction.kind === "suspend" &&
                        confirmAction.nextSuspended)
                      ? "bg-red-600 hover:bg-red-700"
                      : "bg-linear-to-r from-brand-900 to-brand-500 hover:brightness-105",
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
