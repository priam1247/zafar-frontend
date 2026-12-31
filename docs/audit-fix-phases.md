# Audit-fix phases (both verdicts)

Working record for "Everything which is true in all two verdict mds must be fixed,
divide the work into phases". Audits: `Verdict.md` (V1–V26) and `1-Verdict.md`
(H1–H3, M1–M12, L1–L6), both at `6d83616`.

## Decisions on conflicts with standing decisions

| Case | Decision taken |
| :--- | :--- |
| H1/V8/V21/L6 want `web/` untracked; committed `web/` is a standing decision | Keep the committed snapshot **and** make `npm run build` regenerate it from source on every deploy; CI snapshots the tree, rebuilds and compares **all 114 files**. Penetration-tested: a changed UI string with stale chunks fails CI. |
| V21/L6 want a full README + LICENSE; README is minimal, "not open source project for anyone" | Keep the 15-line README, no LICENSE, implementation docs in `docs/*.md`. |
| M1 wants `/` unblocked; `/` blocked during maintenance is a standing decision | Keep `/` blocked (signed-in/out see the same page); `/login` stays open. Remove the unverified JWT-role fallback, and show a neutral "Checking the library…" state on protected routes so content cannot flash. |
| M1 wants first-paint blocking; static export cannot know server config | Static HTML for `/` keeps its public Login landing page; protected routes resolve immediately from cached config, otherwise render the neutral checking state. Documented in `project-guide.md`. |
| V23 wants Vercel removed/repaired; "the app is on cloudflare do not mind vercel" | No action, no gating on Vercel. Gates: GitHub Actions `app` + Cloudflare Workers Builds. |
| V7/H2 want real account deletion; no backend endpoint and frontend-only scope | Rewrite the policy honestly, add a working deletion-request channel from `NEXT_PUBLIC_SUPPORT_WHATSAPP`, and freeze the exact backend contract in `admin-portal.md`. No fake delete button. |
| V21/M8 prototypes; one test pinned a dead folder | Removed both prototype apps (~7.5 MB, including the plaintext-password mock) and replaced the pinning test with a "no prototypes" check. |
| V19/M4 orphaned reports queue; product decision | Restored the student "Report a broken file" dialog (`POST /reports`), so the admin queue is fed again. |
| V5/L1 vs the auth spec's `inputmode="email"` | Kept `inputmode="email"` as specified; renamed the sign-up field to "Display name" (`autocomplete="nickname"`), keeping legacy username login as a quiet fallback. |

## Phase 1 — Stop the bleeding (done)

V1/M2 downloads (zero-allowance disable, "Requested"/"Download requested" wording, quota refresh), V2/M5 settings (no save before load, changed-fields-only PATCH, visible limit validation), V3/M12 broadcast "status unknown" + explicit acknowledgement, V4 featured underscores, V5 label/autocomplete, V8/H1 full-tree freshness guard + fixed build ID + `primary-papers.html` covered, V10/V11 load-more/quota, V13 error boundaries + response-shape validation, V14–V16 API cache/session/body timeouts, V17 poll load, V18 unknown email, V12/M3 false copy, L1 copy, V26 PSLCE/duplicate `<h1>`.

## Phase 2 — Trust, headers, identity (done)

V7/H2 policy rewrite and deletion-request channel; V20/M10/H3 single-source edge config (`scripts/edge-config.mjs` → `_headers`, `_redirects`, `robots.txt`, read by `server.js`), global CSP with `script-src`/`frame-ancestors 'none'`, HSTS, `no-cache` for `/home`, honest robots rules, 404 on malformed URLs; "Keep me signed in" (session storage by default) and Google consent text; V6 first-password notice + reset link; V19/M4 report dialog and admin tab completion (14-day series now shown, cap notices, maintenance help copy); V26 contrast (`--ink-3` darkened to 5.29:1 on canvas) and WAI-ARIA tabs; L1 remaining items; M1 gate hardening.

## Phase 3 — Guard the fixes (done)

V9/M6 13 behaviour tests importing real modules (`validation.ts`, `settings-diff.ts`, `utils.ts`, `demo-host.ts`, edge config) plus real HTTP responses from `server.js`; the copy-cat sorting test and prototype-pinning test were deleted. M7/V24 ESLint (`eslint-config-next` + jsx-a11y) in CI, `npm audit` 0 vulnerabilities after removing unused jsdom, patch-level dependency updates. M9 demo sandbox split into `demo-host.ts` (tiny) + dynamically imported `demo.ts` (13 KB chunk, never in a page's first load); `getToken()` is now pure. M11 profile dedupe, expiry check, refresh on focus; L2 shared validation module + `adminRequest` 401 parity; L3 stale comments/legacy key.

## Phase 4 — Repository hygiene (done)

V21/M8 prototypes removed; V22 docs corrected and historical prompts/records moved to `docs/archive/`; L6 doc hygiene; V23 release gates documented.

## Current verification

`npm run typecheck` clean · `npm run lint` 0 errors (19 documented static-export effect warnings) · `npm run build` regenerates 15 HTML routes + 6 edge assets · full-tree freshness guard passes on 114 files · `npm test` 30/30 · `node scripts/edge-config.mjs --check` · `git diff --check` · docs links/fences · `npm audit` 0 vulnerabilities · live preview server serves the real CSP, HSTS, no-cache HTML, no-store admin, 404 on malformed URLs and 301 redirects with query strings.

## Remaining work that is not frontend-fixable here

- **Backend contracts**: `DELETE /auth/me` self-service deletion (contract written), broadcast `Idempotency-Key` + `202` job polling, admin paging beyond 50, featured links by file ID, second-signup password behaviour, and normalising search on underscores/spaces server-side.
- **GitHub-side**: requiring the `app` check on `main` (branch-protection API returns 403 for this integration token).
- **Structural P3**: splitting `AdminScreen.tsx` / `globals.css` by feature and consolidating the three styling systems — no behavioural defect, high regression risk; the first steps (validation, settings-diff, demo-host, report dialog) are extracted already.
- **Browser-level E2E**: no Chromium/Playwright in this sandbox; component/browser smoke tests with real Google GIS and physical-device OTP autofill remain unverified. The static-export HTTP behaviour and pure logic are covered by real tests instead.
