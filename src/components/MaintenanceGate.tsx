"use client";

/**
 * Site-wide maintenance gate (frontend-only, driven by `GET /site-config`).
 *
 * - Polls the config every 30s, on focus/visibility and on every route change,
 *   so an already-open tab gets the maintenance screen without a reload.
 * - Auth routes stay reachable so people can still sign in; the maintenance
 *   screen itself links to `/login`. After sign-in, non-owners land on `/home`
 *   and get the maintenance screen instead of the home page.
 * - Only `role === "owner"` bypasses the gate. Editors and viewers are blocked
 *   like students, and so is everyone who is signed out.
 */

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  fetchAdminWhoami,
  fetchSiteConfig,
  getToken,
  jwtPayload,
  peekSiteConfig,
  type SiteConfig,
} from "@/lib/api";
import { isDemoMode } from "@/lib/demo";
import { MaintenanceScreen } from "./MaintenanceScreen";

/** Sign-in and account-recovery routes must never be blocked. */
const AUTH_ROUTES = new Set([
  "/login",
  "/signup",
  "/verify",
  "/forgot-password",
]);

const POLL_MS = 30_000;

export function MaintenanceGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Hydration-safe: server and first client render agree; cached config is
  // applied in the mount effect below, before the forced fetch resolves.
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [checking, setChecking] = useState(false);
  // Local/demo-only visual preview: ?demo=1&maintenance=1 (never on production).
  const [preview, setPreview] = useState(false);

  const check = useCallback(async () => {
    const cached = peekSiteConfig();
    if (cached) setConfig(cached);
    const token = getToken();
    const [cfg, who] = await Promise.all([
      fetchSiteConfig(true),
      token ? fetchAdminWhoami() : Promise.resolve(null),
    ]);
    // Keep the last known config on a network error so maintenance cannot
    // flicker open just because /site-config timed out.
    if (cfg) setConfig(cfg);
    // /admin/whoami is the server's word on the role; only fall back to the
    // unverified JWT claim while that probe is unavailable. Editors/viewers
    // explicitly resolve to non-owner here.
    const serverRole = who?.role;
    setIsOwner(
      serverRole
        ? serverRole === "owner"
        : jwtPayload(token)?.role === "owner",
    );
    return cfg ?? peekSiteConfig();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setPreview(isDemoMode() && params.get("maintenance") === "1");
  }, [pathname]);

  useEffect(() => {
    void check();
    const poll = setInterval(() => void check(), POLL_MS);
    const onFocus = () => void check();
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [check, pathname]);

  const authRoute = AUTH_ROUTES.has(pathname || "/");
  const blocked =
    (Boolean(config?.maintenance) || preview) && !isOwner && !authRoute;

  async function retry() {
    setChecking(true);
    const cfg = await check();
    if (cfg && !cfg.maintenance) setPreview(false);
    setChecking(false);
  }

  if (blocked) {
    return (
      <MaintenanceScreen
        announcement={config?.announcement}
        checking={checking}
        onRetry={retry}
      />
    );
  }

  return <>{children}</>;
}
