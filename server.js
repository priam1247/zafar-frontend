/**
 * Zero-dependency static preview server for Study Malawi (`web/`).
 * Mirrors Cloudflare Workers static routing by reading the SAME generated
 * `public/_redirects` and `public/_headers` the edge uses (M10):
 *  - Clean URLs (`/login` -> `web/login.html`, `/` -> `web/index.html`)
 *  - Legacy `.html` and retired routes (301s, preserving query strings)
 *  - Real edge headers: CSP, frame protection, HSTS, no-cache HTML, immutable chunks
 *  - Binds to `0.0.0.0` so Arena / E2B live previews work out of the box.
 */

const http = require("http");
const fs = require("fs");
const path = require("path");

const OUT_DIR = path.join(__dirname, "web");
const PUBLIC_DIR = path.join(__dirname, "public");
const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT) || 4173;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

/** Parse `_redirects`: `from  to  301`, ignoring comments/blank lines. */
function readRedirects() {
  const map = new Map();
  const text = fs.readFileSync(path.join(PUBLIC_DIR, "_redirects"), "utf8");
  for (const line of text.split(/\r?\n/)) {
    const clean = line.trim();
    if (!clean || clean.startsWith("#")) continue;
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) map.set(parts[0], parts[1]);
  }
  return map;
}

/** Parse `_headers`: a path/glob followed by indented `Name: value` lines. */
function readHeaders() {
  const rules = [];
  let current = null;
  const text = fs.readFileSync(path.join(PUBLIC_DIR, "_headers"), "utf8");
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      current = { pattern: line.trim(), headers: {} };
      rules.push(current);
      continue;
    }
    const idx = line.indexOf(":");
    if (current && idx > 0) {
      current.headers[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }
  return rules;
}

function globToRegex(pattern) {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`);
}

const REDIRECTS = readRedirects();
const HEADER_RULES = readHeaders()
  .map((r) => ({ ...r, regex: globToRegex(r.pattern), specificity: r.pattern.replace(/\*/g, "").length }))
  .sort((a, b) => a.specificity - b.specificity);

/** Cloudflare-like: apply rules from least to most specific, merging headers. */
function headersFor(pathname) {
  const out = {};
  for (const rule of HEADER_RULES) {
    if (rule.regex.test(pathname)) Object.assign(out, rule.headers);
  }
  return out;
}

function resolveStaticFile(urlPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPathname);
  } catch {
    // Malformed percent-encoding is a 404, not a 500 (M10).
    return null;
  }
  const safeRel = path
    .normalize(decoded)
    .replace(/^(\.\.(\/|\\|$))+/, "");
  const exact = path.join(OUT_DIR, safeRel);
  if (!exact.startsWith(OUT_DIR)) return null;

  if (fs.existsSync(exact) && fs.statSync(exact).isFile()) {
    return exact;
  }

  const trimmed = safeRel.replace(/\/+$/, "");
  if (!trimmed || trimmed === "/" || trimmed === "\\") {
    const idx = path.join(OUT_DIR, "index.html");
    if (fs.existsSync(idx)) return idx;
  } else {
    const htmlCandidate = path.join(OUT_DIR, `${trimmed}.html`);
    if (htmlCandidate.startsWith(OUT_DIR) && fs.existsSync(htmlCandidate)) {
      return htmlCandidate;
    }
    const nestedIdx = path.join(OUT_DIR, trimmed, "index.html");
    if (nestedIdx.startsWith(OUT_DIR) && fs.existsSync(nestedIdx)) {
      return nestedIdx;
    }
  }
  return null;
}

function createStaticServer() {
  return http.createServer((req, res) => {
    let pathname = "/";
    try {
      const parsed = new URL(req.url || "/", "http://localhost");
      pathname = parsed.pathname;
      const search = parsed.search || "";

      if (REDIRECTS.has(pathname)) {
        const dest = REDIRECTS.get(pathname) + search;
        res.writeHead(301, { Location: dest });
        res.end();
        return;
      }

      const filePath = resolveStaticFile(pathname);
      if (filePath) {
        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || "application/octet-stream";
        res.writeHead(200, {
          "Content-Type": contentType,
          ...headersFor(pathname),
        });
        if (req.method === "HEAD") {
          res.end();
          return;
        }
        fs.createReadStream(filePath).pipe(res);
        return;
      }

      const notFoundPath = path.join(OUT_DIR, "404.html");
      res.writeHead(404, {
        "Content-Type": "text/html; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      if (fs.existsSync(notFoundPath)) {
        fs.createReadStream(notFoundPath).pipe(res);
      } else {
        res.end("404 Not Found");
      }
    } catch {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Internal Server Error");
    }
  });
}

if (require.main === module) {
  const server = createStaticServer();
  server.listen(PORT, HOST, () => {
    console.log(`Study Malawi static preview listening on http://${HOST}:${PORT}`);
  });
}

module.exports = { createStaticServer, REDIRECTS, headersFor, resolveStaticFile };
