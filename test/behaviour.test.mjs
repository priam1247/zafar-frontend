/**
 * Behaviour tests: import the REAL modules the app uses and exercise real HTTP
 * responses from the preview server (V9/M6, M10, V20). No source grepping.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { test, before, after } from "node:test";

import {
  displayNameError,
  normalizeDisplayName,
  loginIdentifierError,
  passwordError,
  signupEmailError,
  utf8ByteLength,
} from "../src/lib/validation.ts";
import {
  changedSettingsPatch,
  featuredList,
  parseLimit,
} from "../src/lib/settings-diff.ts";
import { CSP, ROUTES, generatedFiles } from "../scripts/edge-config.mjs";
import fs from "node:fs";
import { compareShelfTitles } from "../src/lib/utils.ts";

const require = createRequire(import.meta.url);
const { createStaticServer, headersFor, resolveStaticFile } = require("../server.js");

const baseline = {
  announcement: "Welcome back",
  maintenance: false,
  featured: ["a", "b"],
  limits: { papers: 10, books: 5 },
};
const emptyLimits = { papers: "", books: "", notes: "", marking_keys: "" };
const form = (over = {}) => ({
  announcement: "Welcome back",
  maintenance: false,
  featuredText: "a\nb",
  limits: { ...emptyLimits },
  ...over,
});

test("email validation matches the Gmail-only backend contract", () => {
  assert.equal(signupEmailError("student@gmail.com"), undefined);
  assert.equal(signupEmailError("student@googlemail.com"), undefined);
  assert.equal(signupEmailError("student@yahoo.com")?.includes("@gmail.com"), true);
  assert.equal(signupEmailError("not-an-email"), "Enter a valid email address");
  assert.equal(loginIdentifierError("legacy_name"), undefined, "legacy usernames still work");
  assert.equal(loginIdentifierError("a"), "Enter your email address");
  assert.equal(loginIdentifierError("bad@"), "Enter a valid email address");
});

test("password rules are byte-based and identical on sign-up and reset", () => {
  assert.equal(passwordError("short"), "Password must be at least 8 characters");
  assert.equal(passwordError("longenough"), undefined);
  assert.equal(passwordError("é".repeat(40)), "Password must be at most 72 bytes");
  assert.equal(utf8ByteLength("é".repeat(40)), 80);
});

test("one normalized display-name rule for sign-up and Settings (AU10)", () => {
  assert.equal(normalizeDisplayName("  Cool   Kid  "), "Cool Kid");
  assert.equal(displayNameError("   "), "Enter a display name");
  assert.equal(displayNameError("cool kid"), undefined, "spaces are a name, not a username");
  assert.equal(displayNameError("Chikondi Phiri"), undefined, "Unicode and spaces are fine");
  assert.equal(displayNameError("ab"), undefined, "backend allows 1-100 characters");
  assert.equal(displayNameError("x".repeat(101)), "Display name must be at most 100 characters");
  assert.equal(displayNameError("cool\u0000kid"), "Display name contains unsupported characters");
});

test("limit inputs reject fractions/negatives and never silently drop", () => {
  assert.deepEqual(parseLimit(""), {});
  assert.deepEqual(parseLimit(" 12 "), { value: 12 });
  assert.equal(parseLimit("2.5").error?.includes("whole number"), true);
  assert.equal(parseLimit("-1").error?.includes("whole number"), true);
  assert.equal(parseLimit("abc").error?.includes("whole number"), true);
});

test("settings PATCH contains only fields the owner actually changed", () => {
  assert.equal(changedSettingsPatch(baseline, form()).patch, null);
  const toggle = changedSettingsPatch(baseline, form({ maintenance: true })).patch;
  assert.deepEqual(toggle, { maintenance: true }, "announcement and featured are never resent stale");

  const limits = changedSettingsPatch(
    baseline,
    form({ limits: { ...emptyLimits, papers: "7", books: "5" } }),
  ).patch;
  assert.deepEqual(limits, { limits: { papers: 7 } }, "blank means unchanged; equal value not sent");

  const featured = changedSettingsPatch(baseline, form({ featuredText: "a\n\nb\nc\n" })).patch;
  assert.deepEqual(featured?.featured, ["a", "b", "c"]);
  assert.deepEqual(featuredList(" a \n\n b "), ["a", "b"]);
});

test("an invalid limit blocks the entire PATCH with a visible error", () => {
  const result = changedSettingsPatch(
    baseline,
    form({ maintenance: true, limits: { ...emptyLimits, notes: "2.5" } }),
  );
  assert.equal(result.patch, null);
  assert.equal(result.errors.notes?.includes("whole number"), true);
  assert.equal(result.errors.papers, undefined);
});

test("edge policy is generated for every route and blocks framing everywhere", () => {
  assert.ok(CSP.includes("frame-ancestors 'none'"));
  assert.ok(CSP.includes("script-src 'self' 'unsafe-inline' https://accounts.google.com"));
  assert.ok(CSP.includes("connect-src 'self' https://bloody-brigitta-ahzafar-de9b1709.koyeb.app"));
  const headers = generatedFiles()["public/_headers"];
  for (const route of ROUTES.filter((r) => r !== "/404")) {
    assert.ok(headers.includes(`\n${route}\n  Cache-Control: no-cache`), `${route} revalidates`);
  }
  assert.ok(generatedFiles()["public/robots.txt"].includes("Disallow: /primary-papers"));
  assert.ok(headersFor("/home")["Content-Security-Policy"] === CSP);
  assert.equal(headersFor("/admin")["Cache-Control"], "no-store");
  assert.equal(headersFor("/_next/static/chunks/a.js")["Cache-Control"], "public, max-age=31536000, immutable");
});

test("malformed percent-encoding is a 404, not a 500", () => {
  assert.equal(resolveStaticFile("/%E0%A4%A"), null);
  assert.equal(resolveStaticFile("/%ZZ"), null);
  assert.ok(resolveStaticFile("/login")?.endsWith(path.join("web", "login.html")));
});

let server = null;
let baseUrl = "";

before(async () => {
  const srv = net.createServer();
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const port = srv.address().port;
  await new Promise((resolve) => srv.close(resolve));
  server = createStaticServer();
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test("the preview server really serves the edge headers and redirects", async () => {
  const res = await fetch(`${baseUrl}/login`);
  assert.equal(res.status, 200);
  assert.ok(res.headers.get("content-security-policy")?.includes("frame-ancestors 'none'"));
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.ok(res.headers.get("strict-transport-security")?.includes("max-age"));
  assert.equal(res.headers.get("cache-control"), "no-cache");

  const bad = await fetch(`${baseUrl}/%E0%A4%A`);
  assert.equal(bad.status, 404);

  const redirect = await fetch(`${baseUrl}/register?ref=phone`, { redirect: "manual" });
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.get("location"), "/signup?ref=phone");
});

/** Minimal browser storage/window so real demo-host code can be imported. */
function fakeBrowser(hostname, search, token = null) {
  const store = new Map(token ? [["zafar_token", token]] : []);
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  globalThis.window = {
    location: { hostname, search },
    localStorage: storage,
    sessionStorage: storage,
  };
  return store;
}

test("demo mode is unreachable on production, even with ?demo=1", async () => {
  fakeBrowser("studymw.netlibrary.dpdns.org", "?demo=1", "demo.bad.token");
  const host = await import("../src/lib/demo-host.ts?probe=prod");
  assert.equal(host.isDemoHostAllowed(), false);
  assert.equal(host.isDemoMode(), false);
  assert.equal(globalThis.window.localStorage.getItem("zafar_token"), null, "demo token purged");
});

test("demo mode activates only on an allowed preview host with ?demo=1", async () => {
  const store = fakeBrowser("3000-abc.e2b.app", "?demo=1");
  const host = await import("../src/lib/demo-host.ts?probe=preview");
  assert.equal(host.isDemoHostAllowed(), true);
  assert.equal(host.isDemoMode(), true);
  assert.equal(host.isDemoToken(store.get("zafar_token")), true);
  host.clearDemoSession();
  assert.equal(store.get("zafar_token"), undefined);
});

test("the fake-data demo chunk is not part of any page's first load (M9)", () => {
  const htmlFiles = fs.readdirSync(path.join(import.meta.dirname, "..", "web"))
    .filter((f) => f.endsWith(".html"));
  const chunkDir = path.join(import.meta.dirname, "..", "web", "_next", "static", "chunks");
  const demoChunks = fs.readdirSync(chunkDir).filter((f) =>
    fs.readFileSync(path.join(chunkDir, f), "utf8").includes("zafar_demo_quota_v4"));
  assert.ok(demoChunks.length > 0, "demo chunk exists for on-demand loading");
  for (const page of htmlFiles) {
    const html = fs.readFileSync(path.join(import.meta.dirname, "..", "web", page), "utf8");
    for (const chunk of demoChunks) {
      assert.ok(!html.includes(chunk), `${page} must not preload demo chunk ${chunk}`);
    }
  }
});

test("the real compareShelfTitles puts A-Z titles first in both directions", () => {
  const sample = [
    "1Bp DN-1Bp DN.pdf", "15a9d4-15a9d4.pdf",
    "Senior_Secondary_Biology-Ussen_Fatch.pdf", "AGRIC_FORM_4.pdf",
    "1dBRC5-1dBRC5.pdf", "Mathematics Form 2.pdf", "2023 Physics Paper 1.pdf",
  ];
  const asc = sample.slice().sort((a, b) => compareShelfTitles(a, b, "asc"));
  assert.deepEqual(asc.slice(0, 3), [
    "AGRIC_FORM_4.pdf", "Mathematics Form 2.pdf",
    "Senior_Secondary_Biology-Ussen_Fatch.pdf",
  ]);
  assert.ok(asc.slice(3).every((n) => /^[0-9]/.test(n)));
  const desc = sample.slice().sort((a, b) => compareShelfTitles(a, b, "desc"));
  assert.deepEqual(desc.slice(0, 3), [
    "Senior_Secondary_Biology-Ussen_Fatch.pdf", "Mathematics Form 2.pdf",
    "AGRIC_FORM_4.pdf",
  ]);
  assert.ok(desc.slice(3).every((n) => /^[0-9]/.test(n)));
});
