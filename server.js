/**
 * Zero-dependency static preview server for Study Malawi (`web/`).
 * Emulates Cloudflare Pages / Workers static routing + `_redirects`:
 *  - Clean URLs (`/login` -> `web/login.html`, `/` -> `web/index.html`)
 *  - Legacy `.html` and retired routes (`_redirects` 301s, preserving query strings)
 *  - Binds to `0.0.0.0` so Arena / E2B live previews work out of the box.
 */

const http = require("http");
const fs = require("fs");
const path = require("path");

const OUT_DIR = path.join(__dirname, "web");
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

const REDIRECTS = new Map([
  ["/index.html", "/"],
  ["/login.html", "/login"],
  ["/register", "/signup"],
  ["/register/", "/signup"],
  ["/register.html", "/signup"],
  ["/verify.html", "/verify"],
  ["/home.html", "/home"],
  ["/books.html", "/books"],
  ["/dashboard.html", "/dashboard"],
  ["/primary-papers.html", "/primary-papers"],
  ["/papers", "/dashboard"],
  ["/papers/", "/dashboard"],
  ["/notes.html", "/notes"],
  ["/marking-keys.html", "/marking-keys"],
  ["/settings.html", "/settings"],
  ["/help.html", "/help"],
  ["/admin.html", "/admin"],
  ["/favorites", "/books"],
  ["/favorites/", "/books"],
  ["/favorites.html", "/books"],
  ["/downloads", "/books"],
  ["/downloads/", "/books"],
  ["/downloads.html", "/books"],
]);

function resolveStaticFile(urlPathname) {
  const safeRel = path
    .normalize(decodeURIComponent(urlPathname))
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
    try {
      const parsed = new URL(req.url || "/", "http://localhost");
      const pathname = parsed.pathname;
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
        const isImmutable = pathname.startsWith("/_next/static/");
        res.writeHead(200, {
          "Content-Type": contentType,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": isImmutable
            ? "public, max-age=31536000, immutable"
            : "no-cache",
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

module.exports = { createStaticServer, REDIRECTS, resolveStaticFile };
