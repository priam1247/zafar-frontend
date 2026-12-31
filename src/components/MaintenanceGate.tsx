"use client";

/**
 * Site-wide maintenance gate (frontend-only, driven by `GET /site-config`).
 *
 * - Polls the config every 60s, on focus/visibility and on every route change,
 *   so an already-open tab gets the maintenance screen without a reload.
 * - `/login`, `/signup`, `/verify` and `/forgot-password` stay reachable so
 *   people can still sign in; the maintenance screen itself links to `/login`.
 *   `/` is deliberately NOT exempt: during maintenance both signed-in and
 *   signed-out visitors get the same full-page experience.
 * - Only a role of `owner` confirmed by `/admin/whoami` bypasses the gate.
 *   Editors, viewers, signed-out visitors and unverified JWT claims are blocked.
 * - Protected pages never paint their content before the site config is known;
 *   cached config resolves immediately on repeat visits, otherwise a neutral
 *   "checking the library" screen avoids flashing content that may be closed.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  fetchAdminWhoami,
  fetchSiteConfig,
  getToken,
  maybeRefreshSession,
  peekSiteConfig,
  type SiteConfig,
} from "@/lib/api";
import { initDemoFromLocation, isDemoMode } from "@/lib/demo-host";
import { MaintenanceScreen } from "./MaintenanceScreen";

/** Sign-in and account-recovery routes must never be blocked (not `/`). */
const AUTH_ROUTES = new Set([
  "/login",
  "/signup",
  "/verify",
  "/forgot-password",
]);

const POLL_MS = 60_000;

/** Skip polls from hidden tabs and collapse duplicate simultaneous checks. */
function tabIsVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState === "visible";
}

export function MaintenanceGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Hydration-safe: server and first client render agree. A cached config is
  // applied in the mount effect before the forced fetch resolves.
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [resolved, setResolved] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [checking, setChecking] = useState(false);
  // Local/demo-only visual preview: ?demo=1&maintenance=1 (never on production).
  const [preview, setPreview] = useState(false);
  const checkInflight = useRef<Promise<SiteConfig | null> | null>(null);

  const runCheck = useCallback(async (force: boolean) => {
    const token = getToken();
    const [cfg, who] = await Promise.all([
      fetchSiteConfig(force),
      token ? fetchAdminWhoami() : Promise.resolve(null),
    ]);
    // Keep the last known config on a network error so maintenance cannot
    // flicker open just because /site-config timed out.
    if (cfg) setConfig(cfg);
    // /admin/whoami is the server's word on the role. An unverified JWT claim
    // (forgeable by anyone with access to localStorage) must never open the gate.
    setIsOwner(who?.role === "owner");
    return cfg ?? peekSiteConfig();
  }, []);

  const check = useCallback(
    (force = true) => {
      if (checkInflight.current) return checkInflight.current;
      const task = runCheck(force).finally(() => {
        checkInflight.current = null;
      });
      checkInflight.current = task;
      return task;
    },
    [runCheck],
  );

  useEffect(() => {
    // Re-evaluate demo URL flags after client-side navigation.
    initDemoFromLocation();
    const params = new URLSearchParams(window.location.search);
    setPreview(isDemoMode() && params.get("maintenance") === "1");
  }, [pathname]);

  useEffect(() => {
    // Resolve immediately from the cached config where possible, so a repeat
    // visit cannot flash library content before the network answers.
    const cached = peekSiteConfig();
    if (cached) {
      setConfig(cached);
      setResolved(true);
    }
    void check().finally(() => setResolved(true));
    // Hidden tabs do not poll; on the interval the 60s cache is enough so the
    // endpoint is not hammered by every open phone tab.
    const poll = setInterval(() => {
      if (tabIsVisible()) void check(false);
    }, POLL_MS);
    const onFocus = () => {
      if (!tabIsVisible()) return;
      void check();
      // Renew an aging token on return to a long-lived tab, not only at mount.
      void maybeRefreshSession();
    };
    const onVisible = () => {
      if (tabIsVisible()) void check();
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
  // The root is a public static Login landing page; it must keep working for
  // crawlers, link previews and no-JS visitors.
  const publicFirstPaint = pathname === "/" || authRoute;
  const blocked =
    (Boolean(config?.maintenance) || preview) && !isOwner && !authRoute;

  async function retry() {
    setChecking(true);
    const cfg = await check(true);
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

  if (!resolved && !publicFirstPaint) {
    return (
      <main className="gate-checking" role="status" aria-live="polite">
        <div className="gate-checking-card">
          <p className="gate-checking-kicker">Study Malawi</p>
          <span className="gate-checking-spinner" aria-hidden="true" />
          <h1>Checking the library…</h1>
          <p>Making sure everything is ready before opening your page.</p>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
