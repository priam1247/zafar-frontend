import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createStaticServer } = require("../server.js");

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "web");
const SRC = path.join(ROOT, "src");
const AUTH_REF = path.join(ROOT, "studymw-auth-next");

const EXPECTED_KOYEB_API = "https://bloody-brigitta-ahzafar-de9b1709.koyeb.app";
const EXPECTED_GOOGLE_CLIENT_ID =
  "511934392016-ehg3o0pfejjr9qhavvhj1uoo3aoq7knm.apps.googleusercontent.com";

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

let server = null;
let baseUrl = "";

before(async () => {
  const port = await getFreePort();
  server = createStaticServer();
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("reference folder studymw-auth-next remains intact and untouched", () => {
  assert.ok(fs.existsSync(AUTH_REF), "studymw-auth-next directory must exist");
  for (const rel of [
    "package.json",
    "src/app/layout.tsx",
    "src/components/AuthScreen.tsx",
    "src/components/VerifyScreen.tsx",
    "src/components/HeroHeader.tsx",
    "src/components/PhoneShell.tsx",
    "public/hero.webp",
  ]) {
    assert.ok(
      fs.existsSync(path.join(AUTH_REF, rel)),
      `studymw-auth-next/${rel} must remain intact`,
    );
  }
});

test("Next.js static export generates all routes and Cloudflare files in out/", () => {
  assert.ok(
    fs.existsSync(OUT),
    "out/ directory must exist (run `npm run build` first)",
  );

  const requiredRoutes = [
    "index.html",
    "404.html",
    "login.html",
    "signup.html",
    "verify.html",
    "forgot-password.html",
    "books.html",
    "dashboard.html",
    "notes.html",
    "marking-keys.html",
    "settings.html",
    "help.html",
    "admin.html",
  ];

  for (const routeFile of requiredRoutes) {
    const full = path.join(OUT, routeFile);
    assert.ok(fs.existsSync(full), `Missing static route file out/${routeFile}`);
    const html = fs.readFileSync(full, "utf8");
    assert.ok(html.includes("STUDYMW"), `${routeFile} should include STUDYMW`);
  }

  for (const cfAsset of [
    "_headers",
    "_redirects",
    "manifest.webmanifest",
    "robots.txt",
    "favicon.ico",
    "hero.webp",
  ]) {
    assert.ok(
      fs.existsSync(path.join(OUT, cfAsset)),
      `Missing Cloudflare static asset out/${cfAsset}`,
    );
  }
});

test("Auth pages (Login, Sign Up, Verify Email) match studymw-auth-next structure & copy", () => {
  const loginHtml = fs.readFileSync(path.join(OUT, "login.html"), "utf8");
  assert.ok(loginHtml.includes("Login"), "login.html renders Login header");
  assert.ok(
    loginHtml.includes("Continue with Google"),
    "login.html renders Continue with Google button",
  );
  assert.ok(
    loginHtml.includes("Forgot password?"),
    "login.html renders Forgot password? link",
  );
  assert.ok(
    loginHtml.includes("Free, every day."),
    "login.html renders STUDYMW footer promise",
  );
  // Must NOT contain the preview-only screen switcher from studymw-auth-next
  assert.ok(
    !loginHtml.includes("Preview screen"),
    "production login.html must not render the preview-only screen switcher",
  );

  const signupHtml = fs.readFileSync(path.join(OUT, "signup.html"), "utf8");
  assert.ok(signupHtml.includes("Sign Up"), "signup.html renders Sign Up header");
  assert.ok(
    signupHtml.includes("Username"),
    "signup.html renders floating Username field",
  );
  assert.ok(
    signupHtml.includes("Terms of Service") &&
      signupHtml.includes("Privacy Policy"),
    "signup.html renders Terms & Privacy triggers",
  );

  const verifyHtml = fs.readFileSync(path.join(OUT, "verify.html"), "utf8");
  assert.ok(
    verifyHtml.includes("Verify Email"),
    "verify.html renders Verify Email header",
  );
  assert.ok(
    verifyHtml.includes("Check your email inbox"),
    "verify.html renders inbox instruction card",
  );
  assert.ok(
    verifyHtml.includes("Enter 6-digit code"),
    "verify.html renders 6-digit OTP prompt",
  );
});

test("Security: zero Google client secrets (GOCSPX-) or private keys in src/ or out/", () => {
  const filesToScan = [...walkFiles(SRC), ...walkFiles(OUT)].filter((f) =>
    /\.(ts|tsx|js|mjs|html|css|json|txt)$/i.test(f),
  );
  assert.ok(filesToScan.length > 10, "Should scan source and output files");

  let foundKoyebUrl = false;
  let foundGoogleClientId = false;

  for (const file of filesToScan) {
    const content = fs.readFileSync(file, "utf8");
    assert.ok(
      !content.includes("GOCSPX-"),
      `Google OAuth client secret leaked in ${path.relative(ROOT, file)}`,
    );
    assert.ok(
      !content.includes("PRIVATE KEY-----"),
      `Private key leaked in ${path.relative(ROOT, file)}`,
    );
    if (content.includes(EXPECTED_KOYEB_API)) foundKoyebUrl = true;
    if (content.includes(EXPECTED_GOOGLE_CLIENT_ID)) foundGoogleClientId = true;
  }

  assert.ok(
    foundKoyebUrl,
    "Exported bundle must target the Koyeb FastAPI backend URL",
  );
  assert.ok(
    foundGoogleClientId,
    "Exported bundle must include the public Google Web Client ID",
  );
});

test("Cloudflare _headers and _redirects are valid and safe for Rocket Loader / caching", () => {
  const headersText = fs.readFileSync(path.join(OUT, "_headers"), "utf8");
  assert.ok(
    headersText.includes("/_next/static/*") &&
      headersText.includes("immutable"),
    "_headers caches hashed _next/static chunks immutably",
  );
  assert.ok(
    headersText.includes("X-Robots-Tag: noindex, nofollow"),
    "_headers blocks indexing on /admin",
  );

  const redirectsText = fs.readFileSync(path.join(OUT, "_redirects"), "utf8");
  for (const rule of [
    "/login.html",
    "/register.html",
    "/books.html",
    "/dashboard.html",
    "/notes.html",
    "/marking-keys.html",
    "/settings.html",
    "/help.html",
    "/admin.html",
  ]) {
    assert.ok(
      redirectsText.includes(rule),
      `_redirects preserves backward-compatible redirect for ${rule}`,
    );
  }
});

test("Static preview server serves clean paths and 301-redirects legacy .html URLs", async () => {
  const cleanRes = await fetch(`${baseUrl}/login`, { redirect: "manual" });
  assert.equal(cleanRes.status, 200);
  const cleanHtml = await cleanRes.text();
  assert.ok(cleanHtml.includes("Continue with Google"));

  const legacyRes = await fetch(`${baseUrl}/register.html?email=test%40gmail.com`, {
    redirect: "manual",
  });
  assert.equal(legacyRes.status, 301);
  assert.equal(
    legacyRes.headers.get("location"),
    "/signup?email=test%40gmail.com",
  );

  const papersRes = await fetch(`${baseUrl}/dashboard`, { redirect: "manual" });
  assert.equal(papersRes.status, 200);

  const missingRes = await fetch(`${baseUrl}/non-existent-route-xyz`, {
    redirect: "manual",
  });
  assert.equal(missingRes.status, 404);
});

test("Koyeb contract safeguards exist in client API layer", () => {
  const apiSource = fs.readFileSync(path.join(SRC, "lib/api.ts"), "utf8");

  // ?api= override restricted strictly to localhost / 127.0.0.1 / ::1
  assert.ok(
    apiSource.includes('host === "localhost"') &&
      apiSource.includes('host === "127.0.0.1"'),
    "?api= override must only be honoured on local hosts",
  );

  // Per-account storage scoping for recent downloads and pending confirms
  assert.ok(
    apiSource.includes("zafar_recent_downloads") &&
      apiSource.includes("zafar_pending_confirms"),
    "Uses per-user localStorage keys for downloads and confirm queue",
  );

  // Legacy /sw.js service worker retirement
  assert.ok(
    apiSource.includes('/sw.js') && apiSource.includes("unregister"),
    "Retires any legacy /sw.js service worker cleanly",
  );

  // ShelfScreen passes ?section= on /drive/download/{id} and calls confirmDownload
  const shelfSource = fs.readFileSync(
    path.join(SRC, "components/ShelfScreen.tsx"),
    "utf8",
  );
  assert.ok(
    shelfSource.includes("/drive/download/") &&
      shelfSource.includes("?section="),
    "ShelfScreen sends mandatory ?section= query param on POST /drive/download/{id}",
  );
  assert.ok(
    shelfSource.includes("queueConfirm") &&
      shelfSource.includes("confirmDownload"),
    "ShelfScreen queues and confirms completed downloads via /drive/confirm/{id}",
  );
});
