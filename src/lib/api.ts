/**
 * Study Malawi API & Session Client
 * Speaks the exact production FastAPI contract on Koyeb (`zafar-backend`) and
 * signed Cloudflare Worker download proxy (`download-proxy`).
 *
 * Compatible with Cloudflare Pages static export (`output: "export"`):
 *  - Direct CORS calls to `API_BASE_URL` (only `?api=` on localhost overrides it)
 *  - JWT storage in `localStorage` / `sessionStorage` (`zafar_token`, `zafar_me`)
 *  - Per-account recent download tracking
 *  - Cold-start `/health` warm-up, 45s catalogue timeout + retry, 60s ticket timeout
 */

import {
  clearDemoSession,
  handleDemoRequest,
  initDemoFromLocation,
  isDemoToken,
} from "./demo";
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

export type DriveHealth = {
  connected: boolean;
  top_level_items_count?: number;
  folders_count?: number;
  sections_found?: number;
  sections_expected?: number;
  missing_sections?: string[];
};

export type UserProfileOut = {
  id: number;
  name?: string | null;
  email?: string | null;
  is_verified: boolean;
  created_at: string;
};

/** bcrypt only reads the first 72 UTF-8 bytes of a password (`schemas.py`). */
export const BCRYPT_MAX_PASSWORD_BYTES = 72;

export function utf8ByteLength(value: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).length;
  }
  return encodeURIComponent(value).replace(/%[A-F\d]{2}/g, "U").length;
}

export type RecentDownload = {
  id: string;
  name: string;
  category: string;
  section: string;
  at: string;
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
  initDemoFromLocation();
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
  } catch {
    // ignore
  }
}

export function signOut() {
  const tok = getToken();
  // Fire-and-forget server-side revocation (`POST /auth/logout` bumps
  // `tokens_valid_from` so every pre-existing token on shared devices dies).
  if (tok && !isDemoToken(tok)) {
    fetchWithTimeout(
      `${getApiBaseUrl()}/auth/logout`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${tok}` },
      },
      5000,
    ).catch(() => {});
  }
  clearToken();
  adminWhoamiInflight = null;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem("zafar_admin_role");
    window.sessionStorage.removeItem(ADMIN_WHOAMI_KEY);
    window.sessionStorage.removeItem(SITE_CONFIG_KEY);
  } catch {
    // ignore
  }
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

export function getMe(): MeInfo {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(window.localStorage.getItem(ME_KEY) || "{}") || {};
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
  try {
    window.localStorage.setItem(ME_KEY, JSON.stringify(next));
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
  try {
    const parsed = JSON.parse(window.localStorage.getItem(scopedKey) || "[]");
    if (Array.isArray(parsed)) list = parsed;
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
  // The Cloudflare download proxy forwards the backend's X-Error-Code header,
  // but its CORS policy does not expose it to browser JS. Its JSON body still
  // says "Daily download limit reached", so recognise that text too.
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
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err) {
    if (callerSignal?.aborted) throw err;
    if (err && typeof err === "object" && (err as { name?: string }).name === "AbortError") {
      throw new ApiError(
        "This is taking too long. Check your connection and try again.",
        { status: 0, timeout: true },
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", abortFromCaller);
  }
}

async function apiFetchRaw(
  path: string,
  options: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  if (isDemoToken(getToken())) {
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
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw apiErrorFromResponse(res, data);
  return data as T;
}

/** Decode a `data:` URI (demo mode's generated sample PDF) into a Blob. */
function dataUriToBlob(url: string): Blob {
  const comma = url.indexOf(",");
  if (comma === -1) {
    throw new ApiError("The file came back empty. Please try again.", {
      status: 502,
      hasDetail: true,
    });
  }
  const meta = url.slice(5, comma);
  const payload = url.slice(comma + 1);
  const type = meta.split(";")[0] || "application/pdf";
  try {
    if (/;base64/i.test(meta)) {
      const binary = atob(payload);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type });
    }
    return new Blob([decodeURIComponent(payload)], { type });
  } catch {
    throw new ApiError("The file came back unreadable. Please try again.", {
      status: 502,
      hasDetail: true,
    });
  }
}

/**
 * Download a signed proxy URL with `fetch` instead of handing it to an
 * `<a>` click. The browser only receives bytes after the response is checked:
 * a 429/403/502 from the Worker becomes an ApiError (with the real `detail`
 * and `code`) so the screen can toast it, instead of saving an error page or
 * JSON body as a PDF file.
 */
export const DOWNLOAD_TIMEOUT_MS = 120_000;

export async function fetchDownloadBlob(
  url: string,
  opts?: {
    onProgress?: (loaded: number, total: number | null) => void;
    signal?: AbortSignal;
    timeout?: number;
  },
): Promise<Blob> {
  // Demo mode returns a generated sample as a data: URI — decode it directly
  // instead of round-tripping through fetch().
  if (url.startsWith("data:")) {
    const blob = dataUriToBlob(url);
    opts?.onProgress?.(blob.size, blob.size);
    return blob;
  }

  const controller = new AbortController();
  const callerSignal = opts?.signal;
  const abortFromCaller = () => controller.abort(callerSignal?.reason);
  if (callerSignal?.aborted) abortFromCaller();
  else callerSignal?.addEventListener("abort", abortFromCaller, { once: true });

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts?.timeout ?? DOWNLOAD_TIMEOUT_MS);

  try {
    const res = await fetch(url, { method: "GET", signal: controller.signal });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw apiErrorFromResponse(res, data);
    }

    const rawType = (res.headers?.get?.("Content-Type") || "").split(";")[0].trim();
    const contentType = rawType.toLowerCase();
    // Defense in depth: the Worker follows Drive's virus-scan interstitial, but
    // if an HTML page still arrives it must never be saved as a .pdf.
    if (contentType === "text/html") {
      throw new ApiError(
        "This file is too large for the public download path. Please report it so it can be served directly.",
        { status: 502, code: "file_too_large", hasDetail: true },
      );
    }

    const totalRaw = res.headers?.get?.("Content-Length");
    const totalNum = totalRaw ? Number(totalRaw) : NaN;
    const total = Number.isFinite(totalNum) && totalNum > 0 ? totalNum : null;
    const onProgress = opts?.onProgress;
    const blobType =
      rawType && contentType !== "application/octet-stream" ? rawType : "application/pdf";

    if (!onProgress || !res.body || typeof res.body.getReader !== "function") {
      const responseBlob = await res.blob();
      if (responseBlob.size === 0) {
        throw new ApiError("The file came back empty. Please try again.", {
          status: 502,
          hasDetail: true,
        });
      }
      onProgress?.(responseBlob.size, total ?? responseBlob.size);
      return new Blob([responseBlob], { type: blobType });
    }

    const reader = res.body.getReader();
    const chunks: BlobPart[] = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength) {
        chunks.push(value);
        loaded += value.byteLength;
        onProgress(loaded, total);
      }
    }
    if (loaded === 0) {
      throw new ApiError("The file came back empty. Please try again.", {
        status: 502,
        hasDetail: true,
      });
    }
    return new Blob(chunks, { type: blobType });
  } catch (err) {
    const isAbort =
      err && typeof err === "object" && (err as { name?: string }).name === "AbortError";
    if (timedOut || (isAbort && !callerSignal?.aborted)) {
      throw new ApiError(
        "This download took too long. Check your connection and try again.",
        { status: 0, timeout: true },
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", abortFromCaller);
  }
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
 * Sending both `email` and `username` set to the identifier guarantees compatibility whether
 * the deployed FastAPI route uses custom `Form(email)` or standard `OAuth2PasswordRequestForm(username)`.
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

export async function fetchSiteConfig(force = false): Promise<SiteConfig | null> {
  if (typeof window === "undefined") return null;
  if (!force) {
    try {
      const raw = window.sessionStorage.getItem(SITE_CONFIG_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as { at?: number; data?: SiteConfig };
        if (
          cached &&
          typeof cached.at === "number" &&
          Date.now() - cached.at < SITE_CONFIG_TTL_MS &&
          cached.data
        ) {
          return cached.data;
        }
      }
    } catch {
      // ignore
    }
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
        if (body?.access_token) {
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

export async function fetchCurrentUserProfile(): Promise<UserProfileOut | null> {
  const tok = getToken();
  if (!tok) return null;
  try {
    const res = await apiFetchRaw(
      "/auth/me",
      { headers: { Authorization: `Bearer ${tok}` } },
      8000,
    );
    if (res.status === 401) {
      handleUnauthorized();
    }
    if (res.status !== 200) return null;
    const profile = await parseJsonResponse<UserProfileOut>(res);
    if (profile) {
      setMe({
        email: profile.email || "",
        name: profile.name || "",
      });
    }
    return profile;
  } catch {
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
      const data =
        res.status === 200 ? await parseJsonResponse<AdminWhoami>(res) : null;
      if (typeof window !== "undefined") {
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
  if (res.status === 204) {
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
