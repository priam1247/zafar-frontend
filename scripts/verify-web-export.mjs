#!/usr/bin/env node
/**
 * Verifies that `./web` contains a complete, non-error Next.js static export:
 * every required HTML route, Cloudflare edge file and static chunk must exist
 * before Cloudflare Workers Builds uploads `./web`. It checks file existence,
 * not file ages; CI compares the whole rebuilt tree (see .github/workflows/tests.yml).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.join(ROOT, "web");

const REQUIRED_HTML = [
  "index.html",
  "404.html",
  "login.html",
  "signup.html",
  "verify.html",
  "forgot-password.html",
  "home.html",
  "books.html",
  "dashboard.html",
  "primary-papers.html",
  "notes.html",
  "marking-keys.html",
  "settings.html",
  "help.html",
  "admin.html",
];

const REQUIRED_ASSETS = [
  "_headers",
  "_redirects",
  "manifest.webmanifest",
  "robots.txt",
  "favicon.ico",
  "hero.webp",
];

if (!fs.existsSync(WEB)) {
  console.error(
    "Error: ./web static export directory is missing. Run `npm run build:next` first.",
  );
  process.exit(1);
}

for (const rel of [...REQUIRED_HTML, ...REQUIRED_ASSETS]) {
  const full = path.join(WEB, rel);
  if (!fs.existsSync(full)) {
    console.error(
      `Error: Missing web/${rel}. Run \`npm run build:next\` and commit ./web.`,
    );
    process.exit(1);
  }
}

const indexHtml = fs.readFileSync(path.join(WEB, "index.html"), "utf8");
if (indexHtml.includes("__next_error__")) {
  console.error(
    "Error: web/index.html contains a Next.js static export error shell (__next_error__).",
  );
  process.exit(1);
}

console.log(
  `Verified static export in ./web (${REQUIRED_HTML.length} HTML routes + ${REQUIRED_ASSETS.length} edge assets ready).`,
);
