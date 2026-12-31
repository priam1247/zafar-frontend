/**
 * Study Malawi API & Session Client
 * Speaks the exact production FastAPI contract on Koyeb (`zafar-backend`) and
 * the signed Drime download proxy (`/dl/drime/…`, Cloudflare Worker to the
 * panel). The library is Drime-only; the `/drive/*` URL prefix is kept.
 *
 * Compatible with Cloudflare Workers static assets (`output: "export"`):
 *  - Direct CORS calls to `API_BASE_URL` (only `?api=` on localhost overrides it)
 *  - JWT storage in `localStorage` / `sessionStorage` (`zafar_token`, `zafar_me`)
 *  - Per-account recent download tracking
 *  - Cold-start `/health` warm-up, 45s catalogue timeout + retry, 60s ticket timeout
 */

import { clearDemoSession, isDemoToken } from "./demo-host";
import { clearPendingAuth } from "./pending-auth";
import { waitPhrase } from "./utils";

export const DEFAULT_API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "https://bloody-brigitta-ahzafar-de9b1709.koyeb.app";

export const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ??
  "511934392016-ehg3o0pfejjr9qhavvhj1uoo3aoq7knm.apps.googleusercontent.com";

export const SUPPORT_WHATSAPP =
  process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? "";

export const HOME_ROUTE = "/home";

export type QuotaSection = "papers" | "books" | "notes" | "marking-keys";
export type ShelfSection = QuotaSection | "primary";

export const QUOTA_FIELD: Record<QuotaSection, string> = {
  papers: "papers",
  books: "books",
  notes: "notes",
  "marking-keys": "marking_keys",
};

export const QUOTA_SECTIONS: QuotaSection[] = [
  "papers",
  "books",
  "notes",
  "marking-keys",
];

export type QuotaResponse = {
  papers_left?: number;
  papers_limit?: number;
  papers_downloaded_today?: number;
  books_left?: number;
  books_limit?: number;
  books_downloaded_today?: number;
  notes_left?: number;
  notes_limit?: number;
  notes_downloaded_today?: number;
  marking_keys_left?: number;
  marking_keys_limit?: number;
  marking_keys_downloaded_today?: number;
  [key: string]: unknown;
};

export type SiteConfig = {
  announcement?: string;
  maintenance?: boolean;
  featured?: string[];
};

export type HomeSummarySection =
  | "papers"
  | "primary"
  | "books"
  | "notes"
  | "marking-keys";

export type HomeFeatured = {
  id: string;
  name: string;
  section: HomeSummarySection;
  category?: string | null;
  size_bytes?: number | null;
};

export type HomeSummary = {
  /** Unavailable sections are omitted by the API; do not interpret them as zero. */
  sections: Partial<Record<HomeSummarySection, number>>;
  featured: HomeFeatured[];
};

export type AdminRole = "owner" | "editor" | "viewer";

export type AdminWhoami = {
  email?: string;
  name?: string;
  role?: AdminRole | null;
};

/**
 * `GET /drive/health` (Drime-only since backend PR #99). `missing_sections`
 * holds section keys (`papers`, `primary`, `books`, `notes`,
 * `marking-keys`), not folder names. `sources.drime` carries the fuller
 * per-section counts for diagnosability.
 */
export type DriveHealth = {
  connected: boolean;
  top_level_items_count?: number;
  folders_count?: number;
  sections_found?: number;
  sections_expected?: number;
  /** Section keys, e.g. `["primary", "notes"]`. */
  missing_sections?: string[];
  sources?: {
    drime?: {
      configured?: boolean;
      connected?: boolean | null;
      counts_by_section?: Record<string, number | null>;
      root_folders?: string[];
    };
  };
};

export type UserProfileOut = {
  id: number;
  name?: string | null;
  email?: string | null;
  is_verified: boolean;
  created_at: string;
};

/** bcrypt only reads the first 72 UTF-8 bytes of a password (`schemas.py`). */
export { BCRYPT_MAX_PASSWORD_BYTES, utf8ByteLength } from "./validation";

export type RecentDownload = {
  id: string;
  name: string;
  category: string;
  section: string;
  at: string;
  /** Short-lived signed link so an interrupted transfer can be resumed. */
  resumeUrl?: string;
};

export class ApiError extends Error {
  status: number;
  code?: string;
  retryAfter?: number;
  timeout?: boolean;
  /** True when the server sent a student-safe `detail` string we may show. */
  hasDetail?: boolean;

  constructor(
    message: string,
    opts: {
      status?: number;
      code?: string | null;
      retryAfter?: number;
      timeout?: boolean;
      hasDetail?: boolean;
    } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = opts.status ?? 0;
    if (opts.code) this.code = opts.code;
    if (opts.retryAfter && Number.isFinite(opts.retryAfter)) {
      this.retryAfter = opts.retryAfter;
    }
    if (opts.timeout) this.timeout = true;
    if (opts.hasDetail) this.hasDetail = true;
  }
}

const TOKEN_KEY = "zafar_token";
const ME_KEY = "zafar_me";
const RECENT_DOWNLOADS_KEY = "zafar_recent_downloads";
// Signed links are only useful for a short window; never keep one indefinitely.
export const RESUME_LINK_TTL_MS = 15 * 60 * 1000;
const RECENT_DOWNLOADS_MAX = 40;
const SITE_CONFIG_KEY = "zafar_site_config";
const SITE_CONFIG_TTL_MS = 60000;
const ADMIN_WHOAMI_KEY = "zafar_admin_whoami_v1";
const ADMIN_WHOAMI_TTL_MS = 300000;

export const REQUEST_TIMEOUT_MS = 15000;
export const LIST_TIMEOUT_MS = 45000;
export const TICKET_TIMEOUT_MS = 60000;
const LIST_RETRY_DELAY_MS = 1200;

let resolvedApiBase: string | null = null;

/** Resolve API base URL; honours `?api=` ONLY on localhost/127.0.0.1 for safety. */
export function getApiBaseUrl(): string {
  if (typeof window === "undefined") return DEFAULT_API_BASE_URL;
  if (resolvedApiBase) return resolvedApiBase;

  resolvedApiBase = DEFAULT_API_BASE_URL;
  try {
    const override = new URLSearchParams(window.location.search).get("api");
    if (override) {
      const host = window.location.hostname;
      const isLocal =
        host === "localhost" ||
        host === "127.0.0.1" ||
        host === "[::1]" ||
        host === "::1";
      const target = new URL(override);
      if (
        isLocal &&
        (target.protocol === "http:" || target.protocol === "https:")
      ) {
        resolvedApiBase =
          target.origin + target.pathname.replace(/\/+$/, "");
      } else {
        console.warn(
          "Study Malawi: ?api= is only honoured on a local page — ignoring it.",
        );
      }
    }
  } catch {
    // ignore invalid URL
  }
  return resolvedApiBase;
}

/* ---------- Token & User Identity ---------- */

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  // Pure read: demo activation happens once at module load (./demo-host.ts).
  try {
    return (
      window.localStorage.getItem(TOKEN_KEY) ||
      window.sessionStorage.getItem(TOKEN_KEY)
    );
  } catch {
    return null;
  }
}

export function setToken(token: string, remember = true) {
  if (typeof window === "undefined") return;
  try {
    if (remember) {
      window.sessionStorage.removeItem(TOKEN_KEY);
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
      window.sessionStorage.setItem(TOKEN_KEY, token);
    }
  } catch {
    // ignore
  }
}

export function clearToken() {
  if (typeof window === "undefined") return;
  clearDemoSession();
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.sessionStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(ME_KEY);
    window.sessionStorage.removeItem(ME_KEY);
  } catch {
    // ignore
  }
}

export async function signOut(): Promise<"confirmed" | "local-only"> {
  // Invalidate any in-flight token refresh so it cannot restore a session.
  sessionGeneration += 1;
  const tok = getToken();
  // Local state is cleared immediately (works offline). A successful
  // `POST /auth/logout` also bumps `tokens_valid_from`, revoking older sessions
  // on other devices; until it resolves only this device is signed out (AU08).
  const revocation = tok && !isDemoToken(tok)
    ? fetchWithTimeout(
        `${getApiBaseUrl()}/auth/logout`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${tok}` },
        },
        5000,
      ).then((res) => res.ok)
      .catch(() => false)
    : Promise.resolve(false);
  clearToken();
  clearPendingAuth();
  profileCache = null;
  adminWhoamiInflight = null;
  if (typeof window === "undefined") return "local-only";
  try {
    window.sessionStorage.removeItem("zafar_admin_role");
    window.sessionStorage.removeItem(ADMIN_WHOAMI_KEY);
    window.sessionStorage.removeItem(SITE_CONFIG_KEY);
  } catch {
    // ignore
  }
  return (await revocation) ? "confirmed" : "local-only";
}

export function forgetAdminHint() {
  adminWhoamiInflight = null;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem("zafar_admin_role");
    window.sessionStorage.removeItem(ADMIN_WHOAMI_KEY);
  } catch {
    // ignore
  }
}

export type MeInfo = {
  email?: string;
  name?: string;
};

/** Where the profile lives mirrors where the token lives (AU07). */
function meStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(TOKEN_KEY)
      ? window.sessionStorage
      : window.localStorage;
  } catch {
    return null;
  }
}

export function getMe(): MeInfo {
  const storage = meStorage();
  if (!storage) return {};
  try {
    return JSON.parse(storage.getItem(ME_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

export function setMe(info: MeInfo) {
  if (typeof window === "undefined" || !info) return;
  const current = getMe();
  const next: MeInfo = {
    email: info.email || current.email || "",
    name: info.name || current.name || "",
  };
  const storage = meStorage();
  if (!storage) return;
  try {
    // Remove any profile left in the other storage by a previous session type.
    const other = storage === window.localStorage
      ? window.sessionStorage
      : window.localStorage;
    other.removeItem(ME_KEY);
    storage.setItem(ME_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function jwtPayload(token?: string | null): Record<string, unknown> | null {
  if (!token) return null;
  try {
    let payload = String(token)
      .split(".")[1]
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    while (payload.length % 4) payload += "=";
    const binary = atob(payload);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** Client-side expiry check so an expired token never gates the app (M11). */
export function tokenIsExpired(token?: string | null): boolean {
  const exp = jwtPayload(token)?.exp;
  return typeof exp === "number" && exp * 1000 <= Date.now();
}

export function firstName(): string {
  const me = getMe();
  if (me.name && me.name.trim()) {
    return me.name.trim().split(/\s+/)[0];
  }
  const local = String(me.email || "").split("@")[0];
  const cleaned = local
    .replace(/[._-]+/g, " ")
    .replace(/[0-9]+$/, "")
    .trim();
  if (!cleaned) return "";
  const word = cleaned.split(" ")[0];
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

export function fullName(): string {
  const me = getMe();
  if (me.name && me.name.trim()) return me.name.trim();
  return firstName() || "Student";
}

export function initials(): string {
  const me = getMe();
  const source = (me.name || "").trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    const first = parts[0]?.[0] ?? "";
    const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
    return (first + last).toUpperCase() || "S";
  }
  const word = firstName();
  return word ? word.slice(0, 1).toUpperCase() : "S";
}

export function currentUserSuffix(): string {
  const claims = jwtPayload(getToken());
  return (typeof claims?.sub === "string" && claims.sub) || "anon";
}

/* ---------- Per-account Local Download History ---------- */

const migratedKeys = new Set<string>();

function migrateLegacyKey(legacyKey: string, scopedKey: string) {
  if (typeof window === "undefined" || migratedKeys.has(legacyKey)) return;
  migratedKeys.add(legacyKey);
  try {
    const legacy = window.localStorage.getItem(legacyKey);
    if (legacy !== null && window.localStorage.getItem(scopedKey) === null) {
      window.localStorage.setItem(scopedKey, legacy);
    }
    window.localStorage.removeItem(legacyKey);
  } catch {
    // ignore
  }
}

export function getRecentDownloads(limit?: number): RecentDownload[] {
  if (typeof window === "undefined") return [];
  const scopedKey = `${RECENT_DOWNLOADS_KEY}_${currentUserSuffix()}`;
  migrateLegacyKey(RECENT_DOWNLOADS_KEY, scopedKey);
  let list: RecentDownload[] = [];
  let dirty = false;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(scopedKey) || "[]");
    if (Array.isArray(parsed)) {
      list = parsed.map((item: RecentDownload) => {
        if (!item?.resumeUrl) return item;
        const age = Date.now() - Date.parse(item.at);
        if (!Number.isFinite(age) || age < 0 || age > RESUME_LINK_TTL_MS) {
          dirty = true;
          const cleaned: RecentDownload = { ...item };
          delete cleaned.resumeUrl;
          return cleaned;
        }
        return item;
      });
      if (dirty) window.localStorage.setItem(scopedKey, JSON.stringify(list));
    }
  } catch {
    list = [];
  }
  return limit ? list.slice(0, limit) : list;
}

export function recordDownload(item: {
  id: string;
  name: string;
  category?: string;
  section?: string;
  url?: string;
}) {
  if (typeof window === "undefined") return;
  try {
    const list = getRecentDownloads();
    const filtered = list.filter((x) => x.id !== item.id);
    filtered.unshift({
      id: item.id || "",
      name: item.name || "Document",
      category: item.category || "",
      section: item.section || "",
      at: new Date().toISOString(),
      ...(item.url ? { resumeUrl: item.url } : {}),
    });
    const trimmed = filtered.slice(0, RECENT_DOWNLOADS_MAX);
    window.localStorage.setItem(
      `${RECENT_DOWNLOADS_KEY}_${currentUserSuffix()}`,
      JSON.stringify(trimmed),
    );
  } catch {
    // Never fail a completed download because storage is full
  }
}

export function clearRecentDownloads() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(
      `${RECENT_DOWNLOADS_KEY}_${currentUserSuffix()}`,
    );
  } catch {
    // ignore
  }
}

/* ---------- Error & HTTP Transport ---------- */

function extractDetailString(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const detail = (data as { detail?: unknown }).detail;
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  return null;
}

export function extractErrorMessage(data: unknown): string {
  if (!data || typeof data !== "object") return "Request failed";
  const detail = (data as { detail?: unknown }).detail;
  if (!detail) return "Request failed";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((entry) => {
        if (entry && typeof entry === "object") {
          const loc = (entry as { loc?: unknown[] }).loc;
          const msg = (entry as { msg?: string }).msg || "Invalid value";
          const field = Array.isArray(loc) ? String(loc[loc.length - 1]) : "field";
          return `${field}: ${msg}`;
        }
        return String(entry);
      })
      .join("; ");
  }
  return "Request failed";
}

export function safeMessage(err: unknown, fallback: string): string {
  if (!err) return fallback;
  if (err instanceof ApiError) {
    if (err.timeout) return err.message;
    if (!err.status) {
      return err.hasDetail && err.message ? err.message : fallback;
    }
    if (err.status >= 500) {
      // The download Worker and API now send structured `{detail, code}` errors
      // whose `detail` is written for students ("Link expired — request a fresh
      // one", "This file is too large…"). Surface those; keep the generic copy
      // for bare gateway/HTML 5xx pages that carry no detail.
      return err.hasDetail && err.message ? err.message : fallback;
    }
    return err.message || fallback;
  }
  return fallback;
}

/** True when a 429 means today's download allowance is spent. */
export function isDailyLimitError(err: unknown): boolean {
  if (!(err instanceof ApiError) || err.status !== 429) return false;
  if (err.code === "limit_reached") return true;
  // The Drime download proxy/panel forwards the backend's X-Error-Code
  // header, but its CORS policy does not expose it to browser JS. Its JSON
  // body still says "Daily download limit reached", so recognise that text too.
  return /daily (?:download )?limit reached/i.test(err.message || "");
}

export function friendlyAuthError(err: unknown): string {
  if (!err) return "Could not reach the server. Check your connection.";
  if (err instanceof ApiError) {
    if (err.timeout) return err.message;
    if (err.status >= 500) {
      return "The server did not answer. Try again in a minute.";
    }
    if (!err.status) {
      return "Could not reach the server. Check your connection.";
    }
    if (err.code === "too_many_attempts") {
      const wait = waitPhrase(err.retryAfter);
      return wait
        ? `Too many incorrect attempts. Try again in ${wait}.`
        : "Too many incorrect attempts. Please try again later.";
    }
    if (/only gmail addresses/i.test(err.message)) {
      return "Use a Gmail address (@gmail.com) — that is where we send your verification code.";
    }
    return err.message;
  }
  return "Could not reach the server. Check your connection.";
}

export function submitRequestErrorMessage(err: unknown): string {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "You are offline. Connect to the internet and try again.";
  }
  if (!(err instanceof ApiError) || !err.status) {
    return "That did not reach the library. Try again in a moment.";
  }
  if (err.status === 429) {
    const wait = waitPhrase(err.retryAfter);
    return wait
      ? `That is a lot of requests just now. Try again in ${wait}.`
      : "That is a lot of requests just now. Try again in a minute.";
  }
  const code = err.code || "";
  if (code === "email_not_verified") {
    return "Verify your email address first — the code was sent when you registered.";
  }
  if (code === "user_suspended") {
    return "This account is suspended, so it cannot send anything.";
  }
  if (err.status === 401 || err.status === 403) {
    return "This account cannot send that at the moment.";
  }
  if (err.status === 400 || err.status === 422) {
    return "The library would not accept that. Check what you wrote and try again.";
  }
  return "That did not reach the library. Try again in a moment.";
}

const RESPONSE_SETTLE = Symbol.for("zafar.fetch.settle");
type TimedResponse = Response & { [RESPONSE_SETTLE]?: () => void };

/** Release a fetch timeout once its response body has been consumed (V16). */
export function settleFetchResponse(res: Response) {
  (res as TimedResponse)[RESPONSE_SETTLE]?.();
}

export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const callerSignal = options.signal;
  const abortFromCaller = () => controller.abort(callerSignal?.reason);
  if (callerSignal?.aborted) abortFromCaller();
  else callerSignal?.addEventListener("abort", abortFromCaller, { once: true });
  const settle = () => {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", abortFromCaller);
  };
  // The timer must stay armed while the body is being read: a connection that
  // stalls after headers used to leave a spinner with no timeout at all.
  const timer = setTimeout(() => {
    settle();
    controller.abort();
  }, timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    Object.defineProperty(res, RESPONSE_SETTLE, { value: settle, configurable: true });
    return res;
  } catch (err) {
    settle();
    if (callerSignal?.aborted) throw err;
    if (err && typeof err === "object" && (err as { name?: string }).name === "AbortError") {
      throw new ApiError(
        "This is taking too long. Check your connection and try again.",
        { status: 0, timeout: true },
      );
    }
    throw err;
  }
}

async function apiFetchRaw(
  path: string,
  options: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  if (isDemoToken(getToken())) {
    // The 700-line fake-data sandbox is only fetched in demo mode.
    const { handleDemoRequest } = await import("./demo");
    return handleDemoRequest(path, options);
  }
  return fetchWithTimeout(`${getApiBaseUrl()}${path}`, options, timeoutMs);
}

function apiErrorFromResponse(res: Response, data: unknown): ApiError {
  const retryRaw = res.headers?.get?.("Retry-After");
  const retry = retryRaw ? Number(retryRaw) : undefined;
  const bodyCode =
    data && typeof data === "object"
      ? (data as { code?: unknown }).code
      : undefined;
  const code =
    res.headers?.get?.("X-Error-Code") ||
    (typeof bodyCode === "string" && bodyCode ? bodyCode : null);
  const detail = extractDetailString(data);
  return new ApiError(detail ?? extractErrorMessage(data), {
    status: res.status,
    code,
    retryAfter: retry,
    hasDetail: detail !== null,
  });
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    settleFetchResponse(res);
    // A 200 carrying HTML was previously read as {} and crashed consumers.
    throw new ApiError("The server sent an unreadable response.", {
      status: res.ok ? 502 : res.status,
      code: "invalid_response",
    });
  }
  settleFetchResponse(res);
  if (!res.ok) throw apiErrorFromResponse(res, data);
  return data as T;
}

function isRetryable(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof ApiError) {
    if (err.status === 401 || err.status === 403 || err.status === 404) {
      return false;
    }
    if (err.timeout || err.status === 0) return true;
    return err.status === 502 || err.status === 503 || err.status === 504;
  }
  return true;
}

async function withRetry<T>(
  fn: () => Promise<T>,
  opts?: {
    attempts?: number;
    delay?: number;
    onRetry?: (attempt: number) => void;
  },
): Promise<T> {
  const attempts = Math.max(1, opts?.attempts ?? 2);
  const gap = opts?.delay ?? LIST_RETRY_DELAY_MS;
  let lastErr: unknown;
  for (let n = 1; n <= attempts; n++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (n >= attempts || !isRetryable(err)) {
        throw err;
      }
      opts?.onRetry?.(n + 1);
      await new Promise((r) => setTimeout(r, gap * n));
    }
  }
  throw lastErr;
}

function handleUnauthorized(): never {
  clearToken();
  if (typeof window !== "undefined") {
    window.location.replace("/login");
  }
  throw new ApiError("Session expired", { status: 401 });
}

/* ---------- Public & Auth Endpoints ---------- */

let warmed = false;
export function warmUpBackend() {
  if (warmed || typeof window === "undefined" || isDemoToken(getToken())) return;
  warmed = true;
  fetchWithTimeout(`${getApiBaseUrl()}/health`, { mode: "cors" }, 10000).catch(
    () => {},
  );
}

export function retireLegacyServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((reg) => {
        const workers = [reg.installing, reg.waiting, reg.active];
        const ours = workers.some(
          (w) => w && w.scriptURL && w.scriptURL.endsWith("/sw.js"),
        );
        if (ours) reg.unregister();
      });
    });
    if ("caches" in window) {
      caches.keys().then((names) => {
        names.forEach((n) => {
          if (n.startsWith("zafar-")) caches.delete(n);
        });
      });
    }
  } catch {
    // ignore
  }
}

export async function postJSON<T = Record<string, unknown>>(
  path: string,
  body: Record<string, unknown>,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<T> {
  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}${path}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    timeoutMs,
  );
  return parseJsonResponse<T>(res);
}

/**
 * `/auth/login` uses FastAPI's form body (`email` and/or `username` + `password` + optional `totp_code`).
 * `POST /auth/login` accepts both `email` and `username` set to the identifier,
 * `password`, and an optional `totp_code` (verified backend contract, see
 * docs/backend-must-do-maintenance.md MUST 27).
 */
export async function postForm<T = Record<string, unknown>>(
  path: string,
  fields: Record<string, string>,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<T> {
  const params = new URLSearchParams();
  Object.entries(fields).forEach(([k, v]) => {
    params.append(k, v);
  });
  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}${path}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    },
    timeoutMs,
  );
  return parseJsonResponse<T>(res);
}

/** Synchronous cache peek that seeds the maintenance gate right after mount. */
export function peekSiteConfig(): SiteConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SITE_CONFIG_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw) as { at?: number; data?: SiteConfig };
    if (
      cached &&
      typeof cached.at === "number" &&
      Date.now() - cached.at < SITE_CONFIG_TTL_MS &&
      cached.data
    ) {
      return cached.data;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function fetchSiteConfig(force = false): Promise<SiteConfig | null> {
  if (typeof window === "undefined") return null;
  if (!force) {
    const cached = peekSiteConfig();
    if (cached) return cached;
  }
  try {
    const res = await apiFetchRaw("/site-config", {}, 8000);
    const data = await parseJsonResponse<SiteConfig>(res);
    try {
      window.sessionStorage.setItem(
        SITE_CONFIG_KEY,
        JSON.stringify({ at: Date.now(), data }),
      );
    } catch {
      // ignore
    }
    return data;
  } catch {
    return null;
  }
}

/**
 * Sync local `zafar_me` display profile from `GET /auth/me` (tokens no longer
 * carry `name` or `email` claims in `zafar-backend`). Also silently renews the
 * 12-hour JWT via `POST /auth/refresh` once it enters the last third of its life.
 */
let refreshInflight: Promise<void> | null = null;
let sessionGeneration = 0;

export async function maybeRefreshSession(): Promise<void> {
  const tok = getToken();
  if (!tok || isDemoToken(tok)) return;
  const claims = jwtPayload(tok);
  const iat = typeof claims?.iat === "number" ? claims.iat : null;
  const exp = typeof claims?.exp === "number" ? claims.exp : null;
  if (!iat || !exp || exp <= iat) return;

  const nowSec = Date.now() / 1000;
  const lifetime = exp - iat;
  const age = nowSec - iat;
  // Backend allows refresh in the last third of life (e.g. >= 480 min of 720 min)
  if (age < (lifetime * 2) / 3 || nowSec >= exp) return;
  if (refreshInflight) return refreshInflight;
  const generation = sessionGeneration;

  refreshInflight = (async () => {
    try {
      const res = await apiFetchRaw(
        "/auth/refresh",
        {
          method: "POST",
          headers: { Authorization: `Bearer ${tok}` },
        },
        8000,
      );
      if (res.status === 200) {
        const body = await parseJsonResponse<{ access_token?: string }>(res);
        // Only save if this exact token is still active and no sign-out
        // happened while the refresh was in flight.
        if (body?.access_token && generation === sessionGeneration && getToken() === tok) {
          const inLocal =
            typeof window !== "undefined" &&
            Boolean(window.localStorage.getItem(TOKEN_KEY));
          setToken(body.access_token, inLocal);
        }
      }
    } catch {
      // ignore transient network/refresh_not_due responses
    } finally {
      refreshInflight = null;
    }
  })();
  return refreshInflight;
}

let profileCache: { token: string; promise: Promise<UserProfileOut | null> } | null = null;

/** One `/auth/me` request per token, shared by AppShell and HomeScreen (M11). */
export function fetchCurrentUserProfile(): Promise<UserProfileOut | null> {
  const tok = getToken();
  if (!tok) return Promise.resolve(null);
  if (profileCache?.token === tok) return profileCache.promise;
  const promise = fetchProfile(tok);
  profileCache = { token: tok, promise };
  return promise;
}

async function fetchProfile(tok: string): Promise<UserProfileOut | null> {
  try {
    const res = await apiFetchRaw(
      "/auth/me",
      { headers: { Authorization: `Bearer ${tok}` } },
      8000,
    );
    if (res.status === 401) {
      handleUnauthorized();
    }
    if (res.status !== 200) {
      if (getToken() === tok) profileCache = null;
      return null;
    }
    const profile = await parseJsonResponse<UserProfileOut>(res);
    if (profile) {
      // Ignore a late response from a session that has since changed.
      if (getToken() === tok) {
        setMe({
          email: profile.email || "",
          name: profile.name || "",
        });
      }
    } else if (getToken() === tok) {
      profileCache = null;
    }
    return profile;
  } catch {
    if (getToken() === tok) profileCache = null;
    return null;
  }
}

export async function updateDisplayName(name: string): Promise<UserProfileOut> {
  const token = getToken();
  if (!token) handleUnauthorized();
  const res = await apiFetchRaw(
    "/auth/name",
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name: name.trim() }),
    },
    REQUEST_TIMEOUT_MS,
  );
  if (res.status === 401) handleUnauthorized();
  const updated = await parseJsonResponse<UserProfileOut>(res);
  setMe({
    name: updated.name || name.trim(),
    email: updated.email || "",
  });
  // A rename must not leave Home reading the old cached greeting (AU06).
  profileCache = token
    ? { token, promise: Promise.resolve(updated) }
    : null;
  return updated;
}

export async function fetchDriveHealth(): Promise<DriveHealth | null> {
  const token = getToken();
  if (!token) return null;
  try {
    const res = await apiFetchRaw(
      "/drive/health",
      { headers: { Authorization: `Bearer ${token}` } },
      12000,
    );
    if (res.status !== 200) return null;
    return await parseJsonResponse<DriveHealth>(res);
  } catch {
    return null;
  }
}

let adminWhoamiInflight: Promise<AdminWhoami | null> | null = null;

export async function fetchAdminWhoami(
  force = false,
): Promise<AdminWhoami | null> {
  const token = getToken();
  if (!token) return null;

  const cacheIdentity = `${currentUserSuffix()}:${typeof window !== "undefined" ? window.location.search : ""}`;
  if (!force && typeof window !== "undefined") {
    try {
      const raw = window.sessionStorage.getItem(ADMIN_WHOAMI_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as {
          at?: number;
          id?: string;
          data?: AdminWhoami | null;
        };
        if (
          cached &&
          cached.id === cacheIdentity &&
          typeof cached.at === "number" &&
          Date.now() - cached.at < ADMIN_WHOAMI_TTL_MS &&
          "data" in cached
        ) {
          return cached.data ?? null;
        }
      }
    } catch {
      // ignore
    }
    if (adminWhoamiInflight) return adminWhoamiInflight;
  }

  const req = (async () => {
    try {
      const res = await apiFetchRaw(
        "/admin/whoami",
        {
          headers: { Authorization: `Bearer ${token}` },
        },
        8000,
      );
      const definitive = res.status === 200 || res.status === 401 || res.status === 403;
      const data =
        res.status === 200 ? await parseJsonResponse<AdminWhoami>(res) : null;
      if (!definitive) settleFetchResponse(res);
      // A 503 / network blip must not be cached as "no role" for five minutes.
      if (definitive && typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem(
            ADMIN_WHOAMI_KEY,
            JSON.stringify({ at: Date.now(), id: cacheIdentity, data }),
          );
        } catch {
          // ignore
        }
      }
      return data;
    } catch {
      return null;
    } finally {
      adminWhoamiInflight = null;
    }
  })();

  adminWhoamiInflight = req;
  return req;
}

export async function authGet<T = unknown>(
  path: string,
  opts?: {
    timeout?: number;
    attempts?: number;
    onRetry?: (attempt: number) => void;
  },
): Promise<T> {
  return withRetry(async () => {
    const token = getToken();
    if (!token) handleUnauthorized();
    const res = await apiFetchRaw(
      path,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
      opts?.timeout ?? REQUEST_TIMEOUT_MS,
    );
    if (res.status === 401) handleUnauthorized();
    return parseJsonResponse<T>(res);
  }, opts);
}

/** Fetch an authenticated, cached JPEG page preview for one library PDF. */
export async function fetchDriveThumbnailBlob(
  fileId: string,
  section: HomeSummarySection,
  signal?: AbortSignal,
): Promise<Blob> {
  const token = getToken();
  if (!token) handleUnauthorized();

  const params = new URLSearchParams({ section });
  const path = `/drive/thumbnail/${encodeURIComponent(fileId)}?${params.toString()}`;
  const res = await apiFetchRaw(
    path,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "image/jpeg",
      },
      signal,
    },
    LIST_TIMEOUT_MS,
  );
  if (res.status === 401) handleUnauthorized();
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    settleFetchResponse(res);
    throw apiErrorFromResponse(res, data);
  }

  const contentType = (res.headers.get("Content-Type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (contentType !== "image/jpeg") {
    throw new ApiError("The preview response was not a JPEG image.", {
      status: 502,
      code: "thumbnail_invalid_response",
      hasDetail: true,
    });
  }
  const contentLength = Number(res.headers.get("Content-Length"));
  if (Number.isFinite(contentLength) && contentLength > 1_000_000) {
    throw new ApiError("The preview was larger than expected.", {
      status: 502,
      code: "thumbnail_too_large",
      hasDetail: true,
    });
  }
  const blob = await res.blob();
  settleFetchResponse(res);
  if (!blob.size || blob.size > 1_000_000) {
    throw new ApiError("The preview was empty or larger than expected.", {
      status: 502,
      code: "thumbnail_invalid_size",
      hasDetail: true,
    });
  }
  return blob;
}

export async function authGetMeta<T = unknown>(
  path: string,
  opts?: {
    timeout?: number;
    attempts?: number;
    onRetry?: (attempt: number) => void;
  },
): Promise<{ data: T; total: number | null }> {
  return withRetry(async () => {
    const token = getToken();
    if (!token) handleUnauthorized();
    const res = await apiFetchRaw(
      path,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
      opts?.timeout ?? REQUEST_TIMEOUT_MS,
    );
    if (res.status === 401) handleUnauthorized();
    const data = await parseJsonResponse<T>(res);
    const rawTotal = res.headers?.get?.("X-Total-Count");
    const parsedTotal =
      rawTotal === null || rawTotal === undefined || rawTotal === ""
        ? null
        : Number(rawTotal);
    return {
      data,
      total:
        parsedTotal !== null && Number.isFinite(parsedTotal) && parsedTotal >= 0
          ? parsedTotal
          : null,
    };
  }, opts);
}

export async function authPostJSON<T = unknown>(
  path: string,
  body?: Record<string, unknown> | null,
  opts?: { timeout?: number; signal?: AbortSignal },
): Promise<T> {
  const token = getToken();
  if (!token) handleUnauthorized();
  const res = await apiFetchRaw(
    path,
    {
      method: "POST",
      signal: opts?.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body ?? {}),
    },
    opts?.timeout ?? REQUEST_TIMEOUT_MS,
  );
  if (res.status === 401) handleUnauthorized();
  return parseJsonResponse<T>(res);
}

/** Authenticated admin request that returns the raw response (multipart/binary use).
 * This helper deliberately does not retry: callers may use it for non-idempotent
 * operations where a timeout can happen after the server has already acted.
 */
export async function adminFetch(
  path: string,
  opts?: {
    method?: string;
    body?: BodyInit | null;
    headers?: HeadersInit;
    timeout?: number;
    signal?: AbortSignal;
  },
): Promise<Response> {
  const token = getToken();
  if (!token) throw new ApiError("Authentication required", { status: 401 });
  const headers = new Headers(opts?.headers);
  headers.set("Authorization", `Bearer ${token}`);
  const res = await apiFetchRaw(
    path,
    {
      method: opts?.method ?? "GET",
      headers,
      body: opts?.body,
      signal: opts?.signal,
    },
    opts?.timeout ?? REQUEST_TIMEOUT_MS,
  );
  if (res.status === 401) handleUnauthorized();
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    settleFetchResponse(res);
    throw apiErrorFromResponse(res, data);
  }
  return res;
}

export async function adminRequest<T = unknown>(
  path: string,
  opts?: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    timeout?: number;
  },
): Promise<{ data: T; total: number | null }> {
  const token = getToken();
  if (!token) {
    throw new ApiError("Authentication required", { status: 401 });
  }
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (opts?.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const res = await apiFetchRaw(
    path,
    {
      method: opts?.method ?? "GET",
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    },
    opts?.timeout ?? REQUEST_TIMEOUT_MS,
  );
  // Same 401 handling as authGet/authPostJSON/adminFetch (L2).
  if (res.status === 401) handleUnauthorized();
  if (res.status === 204) {
    settleFetchResponse(res);
    return { data: {} as T, total: null };
  }
  const rawTotal = res.headers?.get?.("X-Total-Count");
  const parsedTotal =
    rawTotal === null || rawTotal === undefined || rawTotal === ""
      ? null
      : Number(rawTotal);
  const data = await parseJsonResponse<T>(res);
  return {
    data,
    total:
      parsedTotal !== null && Number.isFinite(parsedTotal) && parsedTotal >= 0
        ? parsedTotal
        : null,
  };
}

export type DriveDoc = {
  id: string;
  name: string;
  category?: string;
  size_bytes?: number;
  size?: number;
};

export function readQuotaBucket(
  q: QuotaResponse | null | undefined,
  section: ShelfSection,
): { left: number | null; limit: number | null; used: number | null } {
  if (!q) return { left: null, limit: null, used: null };
  const quotaSection: QuotaSection = section === "primary" ? "papers" : section;
  const prefix = QUOTA_FIELD[quotaSection] || quotaSection;
  const leftVal = q[`${prefix}_left`];
  const limitVal = q[`${prefix}_limit`];
  const usedVal = q[`${prefix}_downloaded_today`];
  return {
    left: typeof leftVal === "number" ? leftVal : null,
    limit: typeof limitVal === "number" ? limitVal : null,
    used: typeof usedVal === "number" ? usedVal : null,
  };
}

export function isAdminRole(role?: AdminRole | string | null): boolean {
  return role === "owner" || role === "editor" || role === "viewer";
}

export function googleClientEnabled(clientId = GOOGLE_CLIENT_ID): boolean {
  return (
    typeof clientId === "string" &&
    /\.apps\.googleusercontent\.com$/.test(clientId.trim())
  );
}
