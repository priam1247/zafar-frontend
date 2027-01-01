import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createStaticServer } = require("../server.js");

const ROOT = path.resolve(import.meta.dirname, "..");
const WEB = path.join(ROOT, "web");
const SRC = path.join(ROOT, "src");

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

test("No dead prototype apps remain in the repository", () => {
  for (const folder of ["studymw-auth-next", "study-malawi"]) {
    assert.ok(
      !fs.existsSync(path.join(ROOT, folder)),
      `${folder} prototype must not be committed (V21/M8)`,
    );
  }
});

test("Next.js static export generates all routes and Cloudflare files in web/", () => {
  assert.ok(
    fs.existsSync(WEB),
    "web/ directory must exist (run `npm run build:next` first)",
  );

  const requiredRoutes = [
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

  for (const routeFile of requiredRoutes) {
    const full = path.join(WEB, routeFile);
    assert.ok(fs.existsSync(full), `Missing static route file web/${routeFile}`);
    const html = fs.readFileSync(full, "utf8");
    assert.ok(
      html.includes("Study Malawi"),
      `${routeFile} should include Study Malawi`,
    );
    assert.ok(
      !html.includes("__next_error__"),
      `web/${routeFile} must render real HTML, never a __next_error__ shell`,
    );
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
      fs.existsSync(path.join(WEB, cfAsset)),
      `Missing Cloudflare static asset web/${cfAsset}`,
    );
  }
});

test("Development output stays separate from the static export and accepts preview origins", () => {
  const nextConfig = fs.readFileSync(path.join(ROOT, "next.config.ts"), "utf8");
  assert.ok(nextConfig.includes('process.env.NODE_ENV === "development" ? ".next" : "web"'));
  assert.ok(nextConfig.includes('"localhost"') && nextConfig.includes('"127.0.0.1"'));
  assert.ok(nextConfig.includes('"*.e2b.app"'));
});

test("Domain root (/) and Auth pages (Login, Sign Up, Verify Email) render real HTML", () => {
  const rootHtml = fs.readFileSync(path.join(WEB, "index.html"), "utf8");
  assert.ok(
    !rootHtml.includes("__next_error__"),
    "web/index.html must not be a Next.js redirect error shell",
  );
  assert.doesNotMatch(rootHtml, /class="toast"/, "the static shell must not paint an empty toast pill");
  assert.doesNotMatch(rootHtml, /PHUNZIRA|ghost-word/, "the auth shell must not include the legacy decorative watermark");
  assert.ok(
    rootHtml.includes("Login") && rootHtml.includes("Continue with Google"),
    "web/index.html renders the Login landing screen directly",
  );

  const loginHtml = fs.readFileSync(path.join(WEB, "login.html"), "utf8");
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
    "login.html renders Study Malawi footer promise",
  );
  assert.ok(
    !loginHtml.includes("Preview screen"),
    "production login.html must not render the preview-only screen switcher",
  );
  assert.ok(
    loginHtml.includes("New to Study Malawi?") &&
      loginHtml.indexOf('class="auth-prompt"') < loginHtml.indexOf("<form"),
    "login.html renders the account-switch prompt above the form (visible on short phones)",
  );

  const signupHtml = fs.readFileSync(path.join(WEB, "signup.html"), "utf8");
  assert.ok(signupHtml.includes("Sign Up"), "signup.html renders Sign Up header");
  assert.ok(
    signupHtml.includes("Display name"),
    "signup.html renders the Display name field (not a login credential)",
  );
  assert.ok(
    signupHtml.includes("Terms of Service") &&
      signupHtml.includes("Privacy Policy"),
    "signup.html renders Terms & Privacy triggers",
  );
  assert.ok(
    signupHtml.includes("Already have an account?") &&
      signupHtml.indexOf('class="auth-prompt"') < signupHtml.indexOf("<form"),
    "signup.html renders its account-switch prompt above the form",
  );

  const verifyHtml = fs.readFileSync(path.join(WEB, "verify.html"), "utf8");
  assert.ok(
    verifyHtml.includes("Checking your verification link"),
    "verify.html waits to render until its email/link state is resolved",
  );
  const verifySource = fs.readFileSync(path.join(SRC, "components/VerifyScreen.tsx"), "utf8");
  assert.ok(verifySource.includes("Check your email inbox"));
  assert.ok(verifySource.includes("Enter 6-digit code"));
});

test("Security: zero Google client secrets (GOCSPX-) or private keys in src/ or web/", () => {
  const filesToScan = [...walkFiles(SRC), ...walkFiles(WEB)].filter((f) =>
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

test("Cloudflare _headers, _redirects, and theme colors are valid and unified", () => {
  const headersText = fs.readFileSync(path.join(WEB, "_headers"), "utf8");
  assert.ok(
    headersText.includes("/_next/static/*") &&
      headersText.includes("immutable"),
    "_headers caches hashed _next/static chunks immutably",
  );
  assert.ok(
    headersText.includes("X-Robots-Tag: noindex, nofollow"),
    "_headers blocks indexing on /admin",
  );

  const redirectsText = fs.readFileSync(path.join(WEB, "_redirects"), "utf8");
  for (const rule of [
    "/login.html",
    "/register.html",
    "/home.html",
    "/books.html",
    "/dashboard.html",
    "/primary-papers.html",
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

  const manifest = JSON.parse(
    fs.readFileSync(path.join(WEB, "manifest.webmanifest"), "utf8"),
  );
  const loginHtml = fs.readFileSync(path.join(WEB, "login.html"), "utf8");
  assert.equal(manifest.theme_color, "#135166");
  assert.equal(manifest.start_url, "/home");
  assert.ok(
    loginHtml.includes('name="theme-color" content="#135166"'),
    "HTML meta theme-color matches manifest theme_color (#135166)",
  );
});

test("Static preview server serves /, clean paths, and 301-redirects legacy .html URLs", async () => {
  const rootRes = await fetch(`${baseUrl}/`, { redirect: "manual" });
  assert.equal(rootRes.status, 200);
  const rootHtml = await rootRes.text();
  assert.ok(!rootHtml.includes("__next_error__"));
  assert.ok(rootHtml.includes("Continue with Google"));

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

  const homeRes = await fetch(`${baseUrl}/home`, { redirect: "manual" });
  assert.equal(homeRes.status, 200);

  const legacyHomeRes = await fetch(`${baseUrl}/home.html`, { redirect: "manual" });
  assert.equal(legacyHomeRes.status, 301);
  assert.equal(legacyHomeRes.headers.get("location"), "/home");

  const papersRes = await fetch(`${baseUrl}/dashboard`, { redirect: "manual" });
  assert.equal(papersRes.status, 200);

  const primaryPapersRes = await fetch(`${baseUrl}/primary-papers`, { redirect: "manual" });
  assert.equal(primaryPapersRes.status, 200);

  const legacyPrimaryPapersRes = await fetch(`${baseUrl}/primary-papers.html`, { redirect: "manual" });
  assert.equal(legacyPrimaryPapersRes.status, 301);
  assert.equal(legacyPrimaryPapersRes.headers.get("location"), "/primary-papers");

  const missingRes = await fetch(`${baseUrl}/non-existent-route-xyz`, {
    redirect: "manual",
  });
  assert.equal(missingRes.status, 404);
});

test("Owner email announcements use authenticated upload, preview, file lookup, and non-retrying send flows", () => {
  const admin = fs.readFileSync(path.join(SRC, "components/AdminScreen.tsx"), "utf8");
  const panel = fs.readFileSync(path.join(SRC, "components/OwnerBroadcastPanel.tsx"), "utf8");
  const api = fs.readFileSync(path.join(SRC, "lib/api.ts"), "utf8");

  assert.ok(admin.includes('adminMe?.role === "owner" && <OwnerBroadcastPanel />'));
  assert.ok(panel.includes('"/admin/broadcast-image"') && panel.includes('"file"'));
  assert.ok(panel.includes("URL.createObjectURL") && panel.includes("URL.revokeObjectURL"));
  assert.ok(panel.includes("/admin/broadcast-image/${encodeURIComponent(String(uploaded.id))}"));
  assert.ok(panel.includes('"/admin/email-broadcast"') && panel.includes("deferred"));
  assert.ok(panel.includes("This cannot be undone") && panel.includes("Sending…"));
  assert.ok(panel.includes("all active users") && /sending again later/i.test(panel));
  assert.ok(panel.includes("attempts: 1") && panel.includes("timeout: 180_000"));
  assert.ok(panel.includes("image/png") && panel.includes("MAX_IMAGE_BYTES = 1_000_000"));
  assert.ok(api.includes("export async function adminFetch") && api.includes("apiErrorFromResponse(res, data)"));
  assert.ok(!panel.includes("withRetry") && !panel.includes("adminRequest("));
});

test("PR #64 palette, standalone Primary Papers route, and explicit quota resource labels stay consistent", () => {
  const css = fs.readFileSync(path.join(SRC, "app/globals.css"), "utf8");
  const layout = fs.readFileSync(path.join(SRC, "app/layout.tsx"), "utf8");
  const shelf = fs.readFileSync(path.join(SRC, "components/ShelfScreen.tsx"), "utf8");
  const shell = fs.readFileSync(path.join(SRC, "components/AppShell.tsx"), "utf8");
  const home = fs.readFileSync(path.join(SRC, "components/HomeScreen.tsx"), "utf8");
  const settings = fs.readFileSync(path.join(SRC, "components/SettingsScreen.tsx"), "utf8");
  const primaryPage = fs.readFileSync(path.join(SRC, "app/primary-papers/page.tsx"), "utf8");
  const redirects = fs.readFileSync(path.join(ROOT, "public/_redirects"), "utf8");

  assert.ok(css.includes("--color-brand-900: #135166") && css.includes("--color-brand-700: #16607a"));
  assert.ok(css.includes("--color-brand-500: #1d7390") && css.includes("--color-canvas: #f4f5f3"));
  assert.ok(css.includes("--color-field: #f7f7f5") && css.includes("--color-line: #e2e2df"));
  assert.ok(layout.includes('themeColor: "#135166"'));
  assert.doesNotMatch(css, /#013330|#0c7570|#1cb5b0|#f8fcff|#eef5f6/);

  assert.ok(primaryPage.includes('title: "Primary Papers"') && primaryPage.includes('variant="primary"'));
  assert.ok(home.includes('href: "/primary-papers"') && home.includes('withPreview("/primary-papers")'));
  assert.ok(shell.includes('href: "/primary-papers"') && shell.includes('label: "Primary Papers"'));
  assert.ok(shelf.includes('title: "Primary Papers"') && shelf.includes('activeSection === "primary"'));
  assert.ok(shelf.includes('destination.pathname = "/primary-papers"'));
  assert.ok(
    /\/primary-papers\.html\s+\/primary-papers\s+301/.test(redirects),
    "legacy .html primary-papers bookmark redirects to the clean route",
  );

  assert.ok(shell.includes("remaining today") && shell.includes("quotaNoun(quotaBadge.section"));
  assert.ok(settings.includes("remaining`"));
  assert.ok(css.includes(".quota-pill .quota-text") && css.includes("white-space: normal"));
  assert.ok(css.includes(".quota-pill .quota-count") && css.includes("display: none"));
});

test("Mobile navigation, drawer, settings return, home icons, and owner maintenance controls are usable", () => {
  const shell = fs.readFileSync(path.join(SRC, "components/AppShell.tsx"), "utf8");
  const settings = fs.readFileSync(path.join(SRC, "components/SettingsScreen.tsx"), "utf8");
  const admin = fs.readFileSync(path.join(SRC, "components/AdminScreen.tsx"), "utf8");
  const css = fs.readFileSync(path.join(SRC, "app/globals.css"), "utf8");
  assert.ok(shell.includes('className="tabbar"') && shell.includes("<span>{shortLabel}</span>"));
  assert.ok(shell.includes('shortLabel: "Keys"') && shell.includes('shortLabel: "Primary"'));
  assert.ok(shell.includes('body.style.position = "fixed"') && shell.includes("window.scrollTo(0, scrollY)"));
  assert.ok(css.includes("overscroll-behavior: contain"));
  assert.ok(settings.includes('href={withPreview("/home")}') && settings.includes("Back to Home"));
  assert.ok(admin.includes('role="switch"') && admin.includes("aria-checked={maintenance}"));
  assert.ok(admin.includes("setMaintenance((enabled) => !enabled)"));
  assert.ok(admin.includes("admin-tabs-wrap") && admin.includes("tabs.scrollWidth > tabs.clientWidth + 1"));
  assert.ok(css.includes(".admin-tabs-wrap.has-more-tabs::after"));
  assert.ok(css.includes("grid-template-columns: repeat(6, minmax(0, 1fr))"));
  assert.ok(css.includes("--danger: var(--red)") && css.includes("--danger-soft: var(--red-soft)"));
  assert.ok(css.includes("white-space: nowrap") && css.includes("min-height: 44px"));
  assert.ok(css.includes(".home-quick-icon { width: 38px; height: 38px; border-radius: 0; color: #000; background: transparent; }"));
});

test("Signed-in static routes do not preload the auth-only hero image", () => {
  for (const route of ["home", "admin", "books", "dashboard", "settings"]) {
    const html = fs.readFileSync(path.join(WEB, `${route}.html`), "utf8");
    assert.doesNotMatch(html, /<link[^>]+rel="preload"[^>]+href="\/hero\.webp"/);
  }
});

test("Mobile file shelves use the PR #64 single-column card layout", () => {
  const shelf = fs.readFileSync(path.join(SRC, "components/ShelfScreen.tsx"), "utf8");
  assert.ok(shelf.includes('className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2"'));
  assert.ok(shelf.includes('"flex flex-col justify-between gap-3 rounded-2xl border p-4 transition"'));
  assert.ok(shelf.includes("bg-brand-700/10 text-brand-700"));
});

test("Mobile viewport and functional audit regressions are guarded", () => {
  const css = fs.readFileSync(path.join(SRC, "app/globals.css"), "utf8");
  const shell = fs.readFileSync(path.join(SRC, "components/AppShell.tsx"), "utf8");
  const shelf = fs.readFileSync(path.join(SRC, "components/ShelfScreen.tsx"), "utf8");
  const home = fs.readFileSync(path.join(SRC, "components/HomeScreen.tsx"), "utf8");
  const settings = fs.readFileSync(path.join(SRC, "components/SettingsScreen.tsx"), "utf8");
  const auth = fs.readFileSync(path.join(SRC, "components/AuthScreen.tsx"), "utf8");
  const verify = fs.readFileSync(path.join(SRC, "components/VerifyScreen.tsx"), "utf8");
  const admin = fs.readFileSync(path.join(SRC, "components/AdminScreen.tsx"), "utf8");
  const toast = fs.readFileSync(path.join(SRC, "components/ToastProvider.tsx"), "utf8");
  assert.ok(css.includes(".topbar-actions") && css.includes("flex-wrap: nowrap"));
  assert.ok(css.includes("grid-template-columns: minmax(0, 1fr)"));
  assert.ok(css.includes(".home-category-copy small") && css.includes("overflow-wrap: anywhere"));
  assert.ok(css.includes(".settings-name-actions") && css.includes("min-height: 44px"));
  assert.ok(css.includes("font-size: 16px") && css.includes(".dash-tabs.scroll button"));
  assert.ok(shelf.includes("urlInitialized") && shelf.includes("window.history.replaceState"));
  assert.ok(shelf.includes("signal: controller.signal"));
  assert.ok(home.includes('replace(/\\.pdf$/i, "")') && home.includes("withPreview(featuredHref(doc))"));
  assert.ok(settings.includes("resetAppShellSessionCache()"));
  assert.ok(shell.includes("resetAppShellSessionCache") && !shell.includes("cachedIsAdminMem"));
  assert.ok(shelf.includes("a.href = resolvedUrl") && shelf.includes("a.download = filename"));
  assert.ok(auth.includes('host === "localhost"') && auth.includes('enterKeyHint={isLogin ? "done" : "next"}'));
  assert.ok(auth.includes('import("./LegalModal")') && !auth.includes('import { LegalModal'));
  assert.ok(auth.includes("await resendThenOpenVerification") && auth.includes("inert={googlePending}"));
  assert.ok(verify.includes("if (!ready)"));
  assert.ok(admin.includes("panelLoadSeqRef") && !admin.includes('a.target = "_blank"'));
  assert.ok(admin.includes("ref={active ? activeAdminTabRef : null}"));
  assert.ok(toast.includes("visible && message.trim()") && !toast.includes("motion/react"));
  assert.ok(toast.includes("if (!msg.trim()) return;"));
});

test("Auth pages scroll as one document and match the mobile mock-up", () => {
  const authSource = fs.readFileSync(path.join(SRC, "components/AuthScreen.tsx"), "utf8");
  const heroSource = fs.readFileSync(path.join(SRC, "components/HeroHeader.tsx"), "utf8");
  const phoneShell = fs.readFileSync(path.join(SRC, "components/PhoneShell.tsx"), "utf8");
  const css = fs.readFileSync(path.join(SRC, "app/globals.css"), "utf8");
  assert.ok(authSource.includes('className="auth-viewport"') && authSource.includes("auth-signup-panel"));
  assert.ok(authSource.includes('title={isLogin ? "Login" : "Sign Up"}'));
  assert.ok(authSource.includes("priority") && heroSource.includes('priority ? "eager"') && heroSource.includes('priority ? "high"'));
  assert.ok(!heroSource.includes("hero-kicker") && !css.includes(".hero-kicker"), "no duplicate STUDYMW branding above the hero title");
  assert.ok(!phoneShell.includes("ghost-word") && !css.includes(".ghost-word"));
  assert.ok(!css.includes("feTurbulence") && css.includes("@keyframes toast-enter"));

  // Natural page scroll: no fixed-height split pane, no inner form scroller.
  const viewportCss = css.match(/\.auth-viewport\s*\{([^}]*)\}/)?.[1] || "";
  assert.match(viewportCss, /min-height:\s*100dvh/);
  assert.doesNotMatch(viewportCss, /overflow:\s*hidden|(?:^|\s)height:\s*100dvh/m);
  assert.ok(css.includes("min-height: 100dvh"));

  // White card overlaps the shortened hero by 24px with safe bottom padding.
  const cardCss = css.match(/\.auth-viewport > \.panel\s*\{([^}]*)\}/)?.[1] || "";
  assert.match(cardCss, /margin-top:\s*-24px/);
  assert.match(cardCss, /border-radius:\s*24px 24px 0 0/);
  assert.match(cardCss, /calc\(28px \+ env\(safe-area-inset-bottom\)\)/);
  assert.doesNotMatch(cardCss, /overflow-y:\s*auto/);
  assert.ok(css.includes("height: clamp(200px, 28dvh, 260px)"));
  assert.ok(css.includes("linear-gradient(") && css.includes("rgba(0, 0, 0, 0.72)"));

  // Inputs, buttons and links follow the measured mock-up values.
  assert.ok(css.includes("#d1d5db") && css.includes("border-radius: 12px"));
  assert.ok(css.includes("font-size: 16px") && css.includes("#6b7280"));
  assert.ok(css.includes("background: #1f6f8b") && css.includes("color: #ffffff"));
  assert.ok(css.includes("calc(28px + env(safe-area-inset-bottom))"));

  // Account switch stays at the top of the card; GIS never paints a
  // personalized "Continue as <name>" chip on the production button.
  assert.ok(css.includes(".auth-prompt") && css.includes("margin: 0 0 18px"));
  assert.ok(authSource.includes('className="auth-prompt"'));
  assert.doesNotMatch(authSource, /className="panel-foot"/);
  assert.ok(authSource.indexOf('className="auth-prompt"') < authSource.indexOf("<form"));
  assert.ok(authSource.includes('size: "medium"') && !authSource.includes('size: "large"'));
  assert.ok(css.includes("@media (max-height: 700px)") && css.includes(".auth-signup-panel .small-note"));
});

test("Home landing uses live catalogue/config data and only links to real shelves", () => {
  const homeSource = fs.readFileSync(
    path.join(SRC, "components/HomeScreen.tsx"),
    "utf8",
  );
  const apiSource = fs.readFileSync(path.join(SRC, "lib/api.ts"), "utf8");
  assert.ok(homeSource.includes('activeTab="home"') && homeSource.includes("Moni,"));
  assert.ok(homeSource.includes('"/drive/summary"') && homeSource.includes("summary.featured"));
  assert.ok(homeSource.includes("summary?.sections?.papers") && homeSource.includes("summary?.sections?.primary"));
  assert.ok(homeSource.includes('typeof data.sections === "object"'), "home validates the summary shape before rendering");
  assert.ok(homeSource.includes("/primary-papers") && homeSource.includes("/marking-keys"));
  assert.ok(apiSource.includes('export const HOME_ROUTE = "/home"') && apiSource.includes("HomeSummary"));
  assert.ok(!homeSource.includes("home-search") && !homeSource.includes("SEARCH_SECTIONS"));
  assert.ok(!homeSource.includes("/drive/papers?"));
  assert.ok(
    homeSource.includes("fetchDriveThumbnailBlob") &&
      homeSource.includes("IntersectionObserver") &&
      homeSource.includes("URL.createObjectURL") &&
      homeSource.includes("URL.revokeObjectURL"),
  );
  assert.ok(apiSource.includes("/drive/thumbnail/") && apiSource.includes('Accept: "image/jpeg"'));

  const demoSource = fs.readFileSync(path.join(SRC, "lib/demo.ts"), "utf8");
  assert.ok(demoSource.includes('pathname === "/drive/summary"'));
  assert.ok(demoSource.includes("featuredIds.flatMap"));
});

test("Koyeb contract & audit quality safeguards hold in source", () => {
  const apiSource = fs.readFileSync(path.join(SRC, "lib/api.ts"), "utf8");

  assert.ok(
    apiSource.includes('host === "localhost"') &&
      apiSource.includes('host === "127.0.0.1"'),
    "?api= override must only be honoured on local hosts",
  );

  assert.ok(
    apiSource.includes("zafar_recent_downloads") &&
      !apiSource.includes("zafar_pending_confirms") &&
      !apiSource.includes("/drive/confirm/"),
    "Keeps per-user download history without the deprecated confirmation queue",
  );

  assert.ok(
    apiSource.includes("/sw.js") && apiSource.includes("unregister"),
    "Retires any legacy /sw.js service worker cleanly",
  );

  // adminRequest rejects missing token instead of sending empty Bearer header
  assert.ok(
    apiSource.includes('throw new ApiError("Authentication required", { status: 401 })'),
    "adminRequest guards against empty bearer token",
  );

  // formatSize returns "" on 0/unknown bytes so cards never print "PDF · PDF"
  const utilsSource = fs.readFileSync(path.join(SRC, "lib/utils.ts"), "utf8");
  assert.ok(
    utilsSource.includes('if (!bytes || bytes <= 0) return "";'),
    "formatSize returns empty string on missing/zero bytes",
  );

  // ShelfScreen asks for a free ticket, delegates the transfer to the browser,
  // and sends the selected sort to the server before pagination.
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
    shelfSource.includes("sort: sortBy") &&
      shelfSource.includes(
        "[activeSection, selectedCategory, debouncedQuery, sortBy]",
      ),
    "ShelfScreen sorts on the server so pagination follows the selected order",
  );
  assert.ok(
    shelfSource.includes("a.href = resolvedUrl") &&
      shelfSource.includes("a.download = filename"),
    "ShelfScreen hands signed URLs to the browser's native download manager today",
  );
  assert.ok(
    shelfSource.includes("isDailyLimitError") &&
      shelfSource.includes("Daily allowance reached"),
    "ShelfScreen surfaces the daily allowance message for 429 limit_reached responses",
  );
  assert.ok(
    shelfSource.includes("const freshQuota = await refreshQuota()") &&
      shelfSource.includes("if (!spendAllowed(latestQuota))") &&
      shelfSource.includes("showToast(dailyLimitMessage())") &&
      shelfSource.indexOf("if (!spendAllowed(latestQuota))") <
        shelfSource.indexOf("a.click()") &&
      !shelfSource.includes("window.open"),
    "an exhausted allowance never hands a signed URL to Chrome (no new tab, no failed download)",
  );
  assert.ok(
    !shelfSource.includes("downloadBusy") &&
      !shelfSource.includes("One download at a time") &&
      shelfSource.includes("downloadControllersRef"),
    "no one-download-at-a-time lock: the daily allowance is the only gate",
  );
  assert.ok(
    !shelfSource.includes("queueConfirm") &&
      !shelfSource.includes("confirmDownload") &&
      !shelfSource.includes("setQuotaBadge((prev)"),
    "ShelfScreen no longer confirms downloads or guesses quota state on 429",
  );
  assert.ok(
    apiSource.includes("export function safeMessage") &&
      apiSource.includes("hasDetail") &&
      apiSource.includes("export function isDailyLimitError") &&
      apiSource.includes("apiErrorFromResponse"),
    "api.ts surfaces structured API errors",
  );
  assert.ok(
    apiSource.includes("res.headers?.get?.(\"X-Error-Code\")") &&
      apiSource.includes("(data as { code?: unknown }).code") &&
      apiSource.includes("extractDetailString"),
    "api.ts reads X-Error-Code, body `code`, and structured detail strings",
  );
  const demoSource = fs.readFileSync(path.join(SRC, "lib/demo.ts"), "utf8");
  assert.ok(
    demoSource.includes("Ticket creation is free") &&
      demoSource.includes("/drive/claim/") &&
      !demoSource.includes("/drive/confirm/"),
    "Demo mode mirrors free tickets and proxy-side allowance claims",
  );
  const demoHost = fs.readFileSync(path.join(SRC, "lib/demo-host.ts"), "utf8");
  assert.ok(
    demoHost.includes("isDemoHostAllowed") &&
      demoHost.includes("purgeDemoToken") &&
      demoHost.includes('h.endsWith(".e2b.app")') &&
      demoSource.includes("Demo mode is not available on this site.") &&
      !demoSource.includes("library.zafarh.dpdns.org") &&
      !demoSource.includes("studymw.netlibrary.dpdns.org"),
    "Demo mode is gated to local/preview hosts and unreachable on production",
  );
  assert.ok(
    apiSource.includes('await import("./demo")') && !apiSource.includes('from "./demo";'),
    "fake demo sandbox is dynamically imported, not shipped in every page bundle",
  );
  assert.ok(
    utilsSource.includes("secondsUntilUtcMidnight"),
    "utils.ts centralises the UTC-midnight allowance reset",
  );

  // AdminScreen has debounced user search and custom confirmation dialog (no window.confirm)
  const adminSource = fs.readFileSync(
    path.join(SRC, "components/AdminScreen.tsx"),
    "utf8",
  );
  assert.ok(
    adminSource.includes("userSearchInput") && adminSource.includes("300"),
    "AdminScreen debounces user search input",
  );
  assert.ok(
    !adminSource.includes("window.confirm"),
    "AdminScreen uses custom confirmation sheet instead of window.confirm",
  );
  assert.ok(
    adminSource.includes("fetchDriveHealth") &&
      adminSource.includes("missing_sections"),
    "AdminScreen Operations surfaces GET /drive/health 5-section status",
  );

  // Sorted library structure (Drime) + new backend auth/session contract checks
  assert.ok(
    apiSource.includes("/auth/logout") &&
      apiSource.includes("/auth/refresh") &&
      apiSource.includes("/auth/me") &&
      apiSource.includes("/auth/name") &&
      apiSource.includes("/drive/health") &&
      apiSource.includes("BCRYPT_MAX_PASSWORD_BYTES"),
    "api.ts wires logout, refresh, profile sync, display-name update, library health, and 72-byte password guard",
  );
  // Product decision: no file-reporting feature anywhere in the shipped app,
  // including commented-out leftovers (this is a free project).
  const srcFiles = walkFiles(SRC).filter((f) => /\.(ts|tsx)$/.test(f));
  assert.ok(!fs.existsSync(path.join(SRC, "components/ReportFileDialog.tsx")));
  for (const file of srcFiles) {
    const text = fs.readFileSync(file, "utf8");
    for (const banned of [
      "/reports",
      "/admin/reports",
      "ReportFileDialog",
      "reportDoc",
      "report_file_missing",
      "report_validation_unavailable",
    ]) {
      assert.ok(
        !text.includes(banned),
        `${path.relative(ROOT, file)} must not contain reporting code (${banned})`,
      );
    }
  }

  const authSource = fs.readFileSync(
    path.join(SRC, "components/AuthScreen.tsx"),
    "utf8",
  );
  const validationSource = fs.readFileSync(path.join(SRC, "lib/validation.ts"), "utf8");
  assert.ok(
    authSource.includes('from "@/lib/validation"') &&
      validationSource.includes("googlemail") &&
      validationSource.includes("BCRYPT_MAX_PASSWORD_BYTES"),
    "AuthScreen uses the shared Gmail + 72-byte validation rules (behaviour tests cover them)",
  );

  for (const folder of [
    "MSCE Maneb",
    "MSCE Mock",
    "JCE Maneb",
    "JCE Mock",
    "PSLC Maneb",
    "Form 1",
    "Form 4",
    "Additional Mathematics",
    "Social & Life Skills",
    "MK MSCE Mock",
    "MK JCE",
    "JCE Mock Exams",
  ]) {
    assert.ok(
      demoSource.includes(folder),
      `demo.ts mirrors sorted library subfolder '${folder}'`,
    );
  }

  assert.ok(
    utilsSource.includes("compareShelfTitles") &&
      utilsSource.includes("LEADING_LETTER_RE") &&
      shelfSource.includes("sort: sortBy") &&
      !shelfSource.includes("sortedItems") &&
      !shelfSource.includes("isUsefulCategory"),
    "ShelfScreen delegates sorting and category data to the backend",
  );
});

test("Full-page maintenance screen blocks everyone except the owner, and login stays open", () => {
  const gate = fs.readFileSync(path.join(SRC, "components/MaintenanceGate.tsx"), "utf8");
  const screen = fs.readFileSync(path.join(SRC, "components/MaintenanceScreen.tsx"), "utf8");
  const layout = fs.readFileSync(path.join(SRC, "app/layout.tsx"), "utf8");
  const shell = fs.readFileSync(path.join(SRC, "components/AppShell.tsx"), "utf8");
  const api = fs.readFileSync(path.join(SRC, "lib/api.ts"), "utf8");
  const demo = fs.readFileSync(path.join(SRC, "lib/demo.ts"), "utf8");
  const css = fs.readFileSync(path.join(SRC, "app/globals.css"), "utf8");

  assert.ok(layout.includes("<MaintenanceGate>"), "gate wraps every route");
  assert.ok(gate.includes("fetchSiteConfig(force)") && gate.includes("POLL_MS"), "config is checked with a force flag and a poll interval");
  assert.ok(gate.includes("document.visibilityState") && gate.includes("pathname"), "rechecks on focus, visibility and route change");
  for (const route of ["/login", "/signup", "/verify", "/forgot-password"]) {
    assert.ok(gate.includes(`"${route}"`), `${route} must never be blocked`);
  }
  assert.ok(
    gate.includes('who?.role === "owner"') &&
      !gate.includes("jwtPayload(token)") &&
      !gate.includes("isAdminRole"),
    "only a server-confirmed owner bypasses the gate (no unverified JWT claim)",
  );
  assert.ok(api.includes("peekSiteConfig"), "cached config seeds the gate's first paint");
  assert.ok(gate.includes("isDemoMode()") && gate.includes('"maintenance"'), "demo-only visual preview is gated");

  assert.ok(screen.includes("Sorry, the website is under maintenance"));
  assert.ok(screen.includes("We'll be back soon"));
  assert.ok(screen.includes('href={withPreview("/login")}') && screen.includes("Free, every day."));
  assert.ok(screen.includes("maint-hope") && screen.includes("Check again"));
  assert.ok(css.includes(".maint-sheet") && css.includes("@keyframes maint-pulse"));
  assert.ok(css.includes("min-height: 100dvh") && css.includes("env(safe-area-inset-bottom)"));

  assert.ok(!shell.includes("Study Malawi is briefly in maintenance"), "old in-card notice is gone");
  assert.ok(shell.includes("Everyone except the"), "owner gets a heads-up instead");
  assert.ok(demo.includes("readDemoSiteConfig") && demo.includes("writeDemoSiteConfig"), "demo settings can preview the page");
  assert.ok(shell.includes('preserved.set("maintenance", "1")'), "shell links keep the demo maintenance flag");
  assert.ok(fs.existsSync(path.join(ROOT, "docs/maintenance-page-design.md")));
});

test("the shipped bundle keeps honest download, resume and sign-out copy", () => {
  const chunkDir = path.join(ROOT, "web", "_next", "static", "chunks");
  const chunks = fs.readdirSync(chunkDir).filter((f) => f.endsWith(".js"));
  const bundle = chunks
    .map((f) => fs.readFileSync(path.join(chunkDir, f), "utf8"))
    .join("\n");

  assert.ok(bundle.includes("Downloading…"), "the download popup is short, neutral and never claims success");
  assert.ok(!bundle.includes("One download at a time"), "no concurrency-limit toast ships");
  const cssSource = fs.readFileSync(path.join(SRC, "app/globals.css"), "utf8");
  const provider = fs.readFileSync(path.join(SRC, "components/ToastProvider.tsx"), "utf8");
  assert.ok(
    cssSource.includes(".toast-spinner") &&
      cssSource.includes("top: calc(64px + env(safe-area-inset-top))") &&
      cssSource.includes("background: var(--primary-soft)") &&
      cssSource.includes("color: var(--primary-deep)") &&
      provider.includes("busy"),
    "the popup sits at the top, uses the brand palette and shows a busy indicator",
  );
  assert.ok(bundle.includes("short-lived Resume link"), "interrupted transfers have a documented resume path");
  const settingsSource = fs.readFileSync(path.join(SRC, "components/SettingsScreen.tsx"), "utf8");
  assert.ok(
    settingsSource.includes("item.resumeUrl && canResume(item)") &&
      settingsSource.includes("readQuotaBucket(quota, item.section as ShelfSection)"),
    "Resume links are hidden when that shelf's allowance is spent, so no navigation occurs",
  );
  const css = fs.readFileSync(path.join(SRC, "app/globals.css"), "utf8");
  const shellSource = fs.readFileSync(path.join(SRC, "components/AppShell.tsx"), "utf8");
  assert.ok(
    css.includes("--announce-bg: #fff0e4") &&
      css.includes("--announce-ink: #8a3b12") &&
      css.includes(".banner-text") &&
      shellSource.includes("banner-label"),
    "announcements use a warm high-contrast surface with a visible label",
  );
  assert.ok(bundle.includes("Other devices may still be signed in"), "local-only sign-out is distinguished from confirmed revocation");
  assert.ok(bundle.includes("The library returned an unexpected response"), "wrong-shaped shelf data is a retryable error, not an empty library");
});

test("New Year fireworks draw over the live home page without replacing it", () => {
  const page = fs.readFileSync(path.join(SRC, "app/home/page.tsx"), "utf8");
  const celebration = fs.readFileSync(
    path.join(SRC, "components/NewYearCelebration.tsx"),
    "utf8",
  );
  const css = fs.readFileSync(path.join(SRC, "app/globals.css"), "utf8");
  const chunkDir = path.join(ROOT, "web", "_next", "static", "chunks");
  const bundle = fs
    .readdirSync(chunkDir)
    .filter((f) => f.endsWith(".js"))
    .map((f) => fs.readFileSync(path.join(chunkDir, f), "utf8"))
    .join("\n");

  assert.ok(page.includes("<HomeScreen />") && page.includes("<NewYearCelebration />"));
  assert.ok(
    celebration.includes('fillText("2027"') &&
      celebration.includes('fillText("Happy New Year"') &&
      celebration.includes("#b5501b") &&
      celebration.includes("#14506a") &&
      celebration.includes("requestAnimationFrame(frame)"),
    "the teal/orange 'Happy New Year / 2027' badge and fireworks loop are kept",
  );
  assert.ok(
    celebration.includes("const CYCLE_MS = 5000") &&
      celebration.includes('querySelector<HTMLElement>(".dash-top")'),
    "the badge uses a 4-5s cycle and is anchored to the real sticky header",
  );
  assert.ok(
    celebration.includes('"peony", "ring", "double", "willow", "star"') &&
      celebration.includes("i % STYLES.length"),
    "automatic fireworks rotate through five burst styles",
  );
  assert.ok(
    !celebration.includes("pointerdown") &&
      !celebration.includes("addEventListener(\"pointerdown\"") &&
      css.includes("pointer-events: none") &&
      css.includes("z-index: 35"),
    "only automatic fireworks run: no tap listener and no click interception",
  );
  assert.ok(
    celebration.includes("prefers-reduced-motion: reduce") &&
      celebration.includes("document.fonts.load"),
    "calm mode and the self-hosted font work under the site CSP",
  );
  assert.ok(
    !celebration.includes("fonts.googleapis.com") &&
      !celebration.includes("data:image/jpeg"),
    "no external font host and no screenshot of the home page is embedded",
  );
  assert.ok(bundle.includes("Happy New Year 2027 fireworks"), "the overlay ships in the built bundle");
});

test("admin overview reports downloads, genuine failures and quota refusals separately", () => {
  const admin = fs.readFileSync(path.join(SRC, "components/AdminScreen.tsx"), "utf8");
  const demo = fs.readFileSync(path.join(SRC, "lib/demo.ts"), "utf8");
  const chunkDir = path.join(ROOT, "web", "_next", "static", "chunks");
  const bundle = fs
    .readdirSync(chunkDir)
    .filter((f) => f.endsWith(".js"))
    .map((f) => fs.readFileSync(path.join(chunkDir, f), "utf8"))
    .join("\n");

  assert.ok(
    admin.includes("quota_refused_today") &&
      admin.includes("d.quota_refused") &&
      admin.includes("refused at limit"),
    "the new backend PR #124 keys are shown, not folded into failures",
  );
  assert.ok(
    admin.includes("failed_today") &&
      admin.includes("d.failed") &&
      admin.includes("Refusals are not counted as failures"),
    "existing failure keys keep their meaning and the panel explains the split",
  );
  assert.ok(
    demo.includes("quota_refused_today: 6") && demo.includes("quota_refused: idx % 3"),
    "the zero-backend demo mirrors the new overview shape",
  );
  assert.ok(bundle.includes("refused at limit"), "the shipped bundle shows quota refusals");
});
