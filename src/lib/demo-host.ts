/**
 * Tiny, always-loaded demo gate (M9). The 700-line fake-data sandbox is loaded
 * only when a `demo.*` token is actually active on a local/preview host, so it
 * no longer ships in every production page's first-load bundle.
 *
 * `initDemoFromLocation` runs once when this module is evaluated in the browser,
 * before any component effect or `getToken()` call, which keeps `getToken()`
 * a pure storage read (M11).
 */

const TOKEN_KEY = "zafar_token";
const ME_KEY = "zafar_me";
let lastCheckedSearch: string | null = null;

export const DEMO_TOKEN =
  "demo." +
  (typeof btoa === "function"
    ? btoa(JSON.stringify({ sub: "chisomo_banda" })).replace(/=+$/, "")
    : "eyJzdWIiOiJjaGlzb21vX2JhbmRhIn0") +
  ".demo";

export function isDemoToken(token?: string | null): boolean {
  return Boolean(token && token.startsWith("demo."));
}

export function isDemoMode(): boolean {
  if (typeof window === "undefined") return false;
  if (!isDemoHostAllowed()) {
    purgeDemoToken();
    return false;
  }
  initDemoFromLocation();
  try {
    const existing =
      window.localStorage.getItem(TOKEN_KEY) ||
      window.sessionStorage.getItem(TOKEN_KEY);
    return isDemoToken(existing);
  } catch {
    return false;
  }
}

/**
 * Demo mode exists for local previews only. Production domains answer false,
 * which keeps every demo entry point (URL flag, stored token, direct request)
 * closed to real students.
 */
export function isDemoHostAllowed(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "::1" ||
    h === "[::1]" ||
    h.endsWith(".e2b.app")
  );
}

/** Remove any `demo.*` token from storage so a disallowed host falls back to logged-out. */
export function purgeDemoToken(): void {
  if (typeof window === "undefined") return;
  try {
    if (isDemoToken(window.localStorage.getItem(TOKEN_KEY))) {
      window.localStorage.removeItem(TOKEN_KEY);
    }
    if (isDemoToken(window.sessionStorage.getItem(TOKEN_KEY))) {
      window.sessionStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function initDemoFromLocation(): boolean {
  if (typeof window === "undefined") return false;
  if (!isDemoHostAllowed()) {
    // Never activate — and actively clear — demo mode outside local/preview hosts.
    purgeDemoToken();
    return false;
  }
  const search = window.location.search;
  if (lastCheckedSearch === search) {
    try {
      const existing =
        window.localStorage.getItem(TOKEN_KEY) ||
        window.sessionStorage.getItem(TOKEN_KEY);
      return isDemoToken(existing);
    } catch {
      return false;
    }
  }
  lastCheckedSearch = search;
  const params = new URLSearchParams(search);
  if (params.get("switch") === "1") {
    clearDemoSession();
    return false;
  }
  if (params.get("demo") === "1" && isDemoHostAllowed()) {
    try {
      const existing =
        window.localStorage.getItem(TOKEN_KEY) ||
        window.sessionStorage.getItem(TOKEN_KEY);
      if (!existing || isDemoToken(existing)) {
        window.localStorage.setItem(TOKEN_KEY, DEMO_TOKEN);
        window.localStorage.setItem(
          ME_KEY,
          JSON.stringify({
            name: "Chisomo Banda",
            email: "chisomo.banda@gmail.com",
          }),
        );
        return true;
      }
    } catch {
      // ignore storage errors
    }
  }
  return false;
}

export function clearDemoSession() {
  lastCheckedSearch = null;
  if (typeof window === "undefined") return;
  try {
    const existing =
      window.localStorage.getItem(TOKEN_KEY) ||
      window.sessionStorage.getItem(TOKEN_KEY);
    if (isDemoToken(existing)) {
      window.localStorage.removeItem(TOKEN_KEY);
      window.sessionStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore
  }
}

if (typeof window !== "undefined") initDemoFromLocation();
