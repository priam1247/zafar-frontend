/**
 * Built-in `?demo=1` sandbox for local previewing without an account or network.
 * Mirrors `server.js` from the original repo:
 *  - Activated ONLY when `?demo=1` is passed on localhost / `.e2b.app` preview
 *    hosts, or when a `demo.*` token is currently active.
 *  - Never overrides a real JWT token, and stands down immediately on Sign Out
 *    or `?switch=1`.
 *  - Enforces the exact 4 daily quota buckets (papers: 10, books: 3, notes: 3,
 *    marking_keys: 10) on a UTC calendar day.
 */

const TOKEN_KEY = "zafar_token";
const ME_KEY = "zafar_me";
const DEMO_QUOTA_KEY = "zafar_demo_quota_v4";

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

function isPreviewOrLocalHost(): boolean {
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

export function initDemoFromLocation(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get("switch") === "1") {
    clearDemoSession();
    return false;
  }
  if (params.get("demo") === "1" && isPreviewOrLocalHost()) {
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

type DocRow = {
  id: string;
  name: string;
  category: string;
  size_bytes: number;
};

const LIMITS: Record<string, number> = {
  papers: 10,
  books: 3,
  notes: 3,
  "marking-keys": 10,
};

const BUCKET: Record<string, string> = {
  papers: "papers",
  primary: "papers",
  books: "books",
  notes: "notes",
  "marking-keys": "marking_keys",
};

const DOCS: Record<string, DocRow[]> = {
  papers: [
    { id: "p1", name: "MSCE Mathematics 2024 Paper 1.pdf", category: "MSCE Maneb", size_bytes: 1184000 },
    { id: "p2", name: "MSCE Biology 2024 Paper 2.pdf", category: "MSCE Maneb", size_bytes: 942000 },
    { id: "p3", name: "MSCE English 2023 Paper 1.pdf", category: "MSCE Maneb", size_bytes: 731000 },
    { id: "p4", name: "JCE Chichewa 2023 Paper 1.pdf", category: "JCE Maneb", size_bytes: 512000 },
    { id: "p5", name: "JCE Physical Science 2023 Paper 2.pdf", category: "JCE Maneb", size_bytes: 688000 },
    { id: "p6", name: "MSCE Physics Mock 2025 Paper 1.pdf", category: "Mock", size_bytes: 803000 },
    { id: "p7", name: "MSCE Geography 2022 Paper 2.pdf", category: "Other Past Papers", size_bytes: 654000 },
  ],
  primary: [
    { id: "e1", name: "PSLC Mathematics 2024.pdf", category: "PSLC Maneb", size_bytes: 690000 },
    { id: "e2", name: "PSLC English 2023.pdf", category: "PSLC Maneb", size_bytes: 574000 },
    { id: "e3", name: "Standard 8 Science Mock 2025.pdf", category: "Primary Mock", size_bytes: 402000 },
    { id: "e4", name: "PSLC Chichewa 2023.pdf", category: "PSLC Maneb", size_bytes: 495000 },
  ],
  books: [
    { id: "b1", name: "Senior Secondary Mathematics Form 3 Learner's Book.pdf", category: "Senior", size_bytes: 8420000 },
    { id: "b2", name: "Senior Secondary Biology Form 4 Complete Guide.pdf", category: "Senior", size_bytes: 9150000 },
    { id: "b3", name: "Junior Secondary Physical Science Form 2 Book.pdf", category: "Junior", size_bytes: 6110000 },
    { id: "b4", name: "Junior Secondary Geography Form 1 Textbook.pdf", category: "Junior", size_bytes: 5340000 },
    { id: "b5", name: "Senior Secondary Chemistry Form 3 & 4 Textbook.pdf", category: "Senior", size_bytes: 7820000 },
    { id: "b6", name: "MSCE English Literature Anthology & Guide.pdf", category: "Senior", size_bytes: 4290000 },
  ],
  notes: [
    { id: "n1", name: "Form 4 Algebra & Trigonometry Summary Notes.pdf", category: "Senior", size_bytes: 384000 },
    { id: "n2", name: "Form 3 Human Biology Revision Notes.pdf", category: "Senior", size_bytes: 421000 },
    { id: "n3", name: "Form 1 Cell Structure & Osmosis Notes.pdf", category: "Junior", size_bytes: 297000 },
    { id: "n4", name: "Form 2 Electricity & Magnetism Notes.pdf", category: "Junior", size_bytes: 345000 },
    { id: "n5", name: "MSCE History of Central Africa Key Dates.pdf", category: "Senior", size_bytes: 512000 },
  ],
  "marking-keys": [
    { id: "k1", name: "MSCE Mathematics 2024 Paper 1 Marking Key.pdf", category: "MSCE Maneb", size_bytes: 421000 },
    { id: "k2", name: "MSCE Biology 2024 Paper 2 Marking Key.pdf", category: "MSCE Maneb", size_bytes: 398000 },
    { id: "k3", name: "JCE Physical Science 2023 Marking Key.pdf", category: "JCE Maneb", size_bytes: 388000 },
    { id: "k4", name: "MSCE Physics Mock 2025 Marking Scheme.pdf", category: "Mock", size_bytes: 312000 },
  ],
};

let filled = false;
function ensureDocs() {
  if (filled) return;
  filled = true;
  const subjects = [
    "Mathematics",
    "Biology",
    "English",
    "Chichewa",
    "Physics",
    "Chemistry",
    "Geography",
    "History",
    "Agriculture",
    "Social Studies",
  ];
  const categories = ["MSCE Maneb", "JCE Maneb", "Mock", "Other Past Papers"];
  const years = [2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018];
  let i = 0;
  while (DOCS.papers.length < 145) {
    const category = categories[i % categories.length];
    DOCS.papers.push({
      id: `pp${i}`,
      name: `${category.split(" ")[0]} ${subjects[i % subjects.length]} ${
        years[(i * 3) % years.length]
      } Paper ${1 + (i % 2)}.pdf`,
      category,
      size_bytes: 400000 + ((i * 7919) % 900000),
    });
    i += 1;
  }
}

function utcDay(): string {
  return new Date().toISOString().slice(0, 10);
}

function readDemoQuota(): Record<string, number | string> {
  const fresh: Record<string, number | string> = { day: utcDay() };
  Object.keys(LIMITS).forEach((sec) => {
    const f = BUCKET[sec];
    fresh[`${f}_left`] = LIMITS[sec];
    fresh[`${f}_limit`] = LIMITS[sec];
    fresh[`${f}_downloaded_today`] = 0;
  });
  if (typeof window === "undefined") return fresh;
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(DEMO_QUOTA_KEY) || "null",
    );
    if (
      parsed &&
      parsed.day === utcDay() &&
      typeof parsed.papers_left === "number"
    ) {
      return parsed;
    }
  } catch {
    // ignore
  }
  try {
    window.localStorage.setItem(DEMO_QUOTA_KEY, JSON.stringify(fresh));
  } catch {
    // ignore
  }
  return fresh;
}

function writeDemoQuota(q: Record<string, number | string>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEMO_QUOTA_KEY, JSON.stringify(q));
  } catch {
    // ignore
  }
}

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
  });
}

export async function handleDemoRequest(
  pathWithQuery: string,
  options?: RequestInit,
): Promise<Response> {
  ensureDocs();
  const url = new URL(pathWithQuery, "https://demo.studymw.local");
  const pathname = url.pathname;
  const method = (options?.method || "GET").toUpperCase();

  if (pathname === "/health") {
    return jsonResponse(200, { status: "ok" });
  }
  if (pathname === "/site-config") {
    return jsonResponse(200, {
      announcement: "",
      maintenance: false,
      featured: ["b1", "p1", "n1", "k1"],
    });
  }
  if (pathname === "/auth/quota") {
    return jsonResponse(200, readDemoQuota());
  }
  if (pathname === "/admin/whoami") {
    const params =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search)
        : new URLSearchParams();
    if (params.get("admin") === "1") {
      return jsonResponse(200, {
        email: "chisomo.banda@gmail.com",
        name: "Chisomo Banda",
        role: "owner",
      });
    }
    return jsonResponse(403, { detail: "Admin access required" });
  }
  if (pathname === "/drive/categories") {
    const sec = url.searchParams.get("section") || "papers";
    const rows = DOCS[sec] || [];
    const seen = new Set<string>();
    rows.forEach((r) => {
      if (r.category) seen.add(r.category);
    });
    return jsonResponse(200, Array.from(seen));
  }
  if (pathname === "/drive/papers") {
    const sec = url.searchParams.get("section") || "papers";
    const cat = (url.searchParams.get("category") || "").trim().toLowerCase();
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const limit = Math.max(1, Number(url.searchParams.get("limit")) || 50);
    const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);

    let rows = (DOCS[sec] || []).slice();
    if (cat) {
      rows = rows.filter((r) => r.category.toLowerCase() === cat);
    }
    if (q) {
      rows = rows.filter((r) => r.name.toLowerCase().includes(q));
    }
    const total = rows.length;
    const page = rows.slice(offset, offset + limit);
    return jsonResponse(200, page, { "X-Total-Count": String(total) });
  }
  if (pathname.startsWith("/drive/download/") && method === "POST") {
    const sec = url.searchParams.get("section");
    if (!sec) {
      return jsonResponse(422, { detail: "Section is required" });
    }
    const bucket = BUCKET[sec];
    if (!bucket) {
      return jsonResponse(400, { detail: `Unknown section '${sec}'` });
    }
    const quota = readDemoQuota();
    const leftKey = `${bucket}_left`;
    const usedKey = `${bucket}_downloaded_today`;
    const currentLeft = Number(quota[leftKey] ?? 0);
    if (currentLeft <= 0) {
      return jsonResponse(
        429,
        { detail: "Daily download limit reached" },
        { "X-Error-Code": "limit_reached", "Retry-After": "3600" },
      );
    }
    quota[leftKey] = currentLeft - 1;
    quota[usedKey] = Number(quota[usedKey] ?? 0) + 1;
    writeDemoQuota(quota);
    const pdfBytes =
      "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 595 842]/Parent 2 0 R>>endobj\nxref\n0 4\n0000000000 65535 f \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n149\n%%EOF";
    const dataUri =
      "data:application/pdf;base64," +
      (typeof btoa === "function" ? btoa(pdfBytes) : "");
    return jsonResponse(200, {
      download_id: `demo-${Date.now()}`,
      url: dataUri,
      expires_in: 300,
      quota,
    });
  }
  if (pathname.startsWith("/drive/confirm/") && method === "POST") {
    return jsonResponse(200, { confirmed: true });
  }
  if (pathname === "/requests" && method === "POST") {
    return jsonResponse(201, { ok: true });
  }
  if (pathname.startsWith("/admin/overview")) {
    return jsonResponse(200, {
      users: { total: 1420, verified: 1318, new_today: 19 },
      downloads: { today: 312, total: 28450, failed_today: 4 },
      daily: Array.from({ length: 14 }, (_, idx) => ({
        date: `2026-11-${String(22 + idx).padStart(2, "0")}`,
        signups: 10 + (idx % 9),
        downloads: 180 + ((idx * 29) % 160),
        failed: idx % 4,
      })),
      top_files: [
        { id: "p1", name: "MSCE Mathematics 2024 Paper 1.pdf", section: "papers", downloads: 412 },
        { id: "b1", name: "Senior Secondary Mathematics Form 3 Learner's Book.pdf", section: "books", downloads: 289 },
        { id: "k1", name: "MSCE Mathematics 2024 Paper 1 Marking Key.pdf", section: "marking-keys", downloads: 241 },
      ],
      zero_result_searches: [
        { q: "agriculture mock 2025", count: 14 },
        { q: "computer studies paper 2", count: 9 },
      ],
    });
  }
  if (pathname.startsWith("/admin/users")) {
    return jsonResponse(
      200,
      [
        {
          id: "u1",
          email: "chisomo.banda@gmail.com",
          name: "Chisomo Banda",
          role: "owner",
          suspended: false,
          is_verified: true,
          signup_method: "google",
          created_at: "2026-09-01T08:00:00Z",
          last_active_at: "2026-12-05T11:30:00Z",
          downloads: 48,
        },
        {
          id: "u2",
          email: "mphatso.phiri@gmail.com",
          name: "Mphatso Phiri",
          role: null,
          suspended: false,
          is_verified: true,
          signup_method: "email",
          created_at: "2026-10-14T14:22:00Z",
          last_active_at: "2026-12-05T09:12:00Z",
          downloads: 19,
        },
      ],
      { "X-Total-Count": "2" },
    );
  }
  if (pathname.startsWith("/admin/requests")) {
    return jsonResponse(200, [
      {
        id: "r1",
        email: "mphatso.phiri@gmail.com",
        section: "papers",
        title: "MSCE Agriculture 2024 Paper 2",
        note: "National exam paper",
        status: "open",
        created_at: "2026-12-04T16:10:00Z",
      },
    ]);
  }
  if (pathname.startsWith("/admin/reports")) {
    return jsonResponse(200, []);
  }
  if (pathname === "/admin/settings" && method === "GET") {
    return jsonResponse(200, {
      announcement: "",
      maintenance: false,
      featured: ["b1", "p1", "n1", "k1"],
      limits: { papers: 10, books: 3, notes: 3, marking_keys: 10 },
    });
  }
  if (pathname === "/admin/settings" && method === "PATCH") {
    const parsed = options?.body ? JSON.parse(String(options.body)) : {};
    return jsonResponse(200, {
      announcement: parsed.announcement ?? "",
      maintenance: Boolean(parsed.maintenance),
      featured: parsed.featured ?? [],
      limits: parsed.limits ?? { papers: 10, books: 3, notes: 3, marking_keys: 10 },
    });
  }
  if (pathname.startsWith("/admin/audit")) {
    return jsonResponse(200, [
      {
        id: "a1",
        at: "2026-12-05T08:00:00Z",
        actor_email: "chisomo.banda@gmail.com",
        action: "settings.update",
        target: "featured",
      },
    ]);
  }
  if (pathname.startsWith("/admin/ops")) {
    return jsonResponse(200, {
      db: { kind: "D1 / SQLite" },
      errors_today: 0,
      errors: [],
    });
  }
  return jsonResponse(404, { detail: "Not found" });
}
