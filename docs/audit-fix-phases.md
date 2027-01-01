# Audit-fix phases (both verdicts)

Working record for "Everything which is true in all two verdict mds must be fixed,
divide the work into phases". Audits: `Verdict.md` (V1–V26) and `1-Verdict.md`
(H1–H3, M1–M12, L1–L6), both at `6d83616`.

## Decisions on conflicts with standing decisions

| Case | Decision taken |
| :--- | :--- |
| H1/V8/V21/L6 want `web/` untracked; committed `web/` is a standing decision | Keep the committed snapshot **and** make `npm run build` regenerate it from source on every deploy; CI snapshots the tree, rebuilds and compares **all 115 files**. Penetration-tested: a changed UI string with stale chunks fails CI. |
| V21/L6 want a full README + LICENSE; README is minimal, "not open source project for anyone" | Keep the 15-line README, no LICENSE, implementation docs in `docs/*.md`. |
| M1 wants `/` unblocked; `/` blocked during maintenance is a standing decision | Keep `/` blocked (signed-in/out see the same page); `/login` stays open. Remove the unverified JWT-role fallback, and show a neutral "Checking the library…" state on protected routes so content cannot flash. |
| M1 wants first-paint blocking; static export cannot know server config | Static HTML for `/` keeps its public Login landing page; protected routes resolve immediately from cached config, otherwise render the neutral checking state. Documented in `project-guide.md`. |
| V23 wants Vercel removed/repaired; "the app is on cloudflare do not mind vercel" | No action, no gating on Vercel. Gates: GitHub Actions `app` + Cloudflare Workers Builds. |
| V7/H2 want real account deletion; no backend endpoint and frontend-only scope | Rewrite the policy honestly, add a working deletion-request channel from `NEXT_PUBLIC_SUPPORT_WHATSAPP`, and freeze the exact backend contract in `admin-portal.md`. No fake delete button. |
| V21/M8 prototypes; one test pinned a dead folder | Removed both prototype apps (~7.5 MB, including the plaintext-password mock) and replaced the pinning test with a "no prototypes" check. |
| V19/M4 orphaned reports queue; product decision | **Superseded after merge:** the user reversed the restore. The student dialog, admin report queue, demo mock and all report error codes are deleted from the client — not commented out. This is a free project; no issue-reporting surface on download files. Only the missing-paper `/requests` queue remains. |
| V5/L1 vs the auth spec's `inputmode="email"` | Kept `inputmode="email"` as specified; renamed the sign-up field to "Display name" (`autocomplete="nickname"`), keeping legacy username login as a quiet fallback. |

## Phase 1 — Stop the bleeding (done)

V1/M2 downloads (zero-allowance disable, "Requested"/"Download requested" wording, quota refresh), V2/M5 settings (no save before load, changed-fields-only PATCH, visible limit validation), V3/M12 broadcast "status unknown" + explicit acknowledgement, V4 featured underscores, V5 label/autocomplete, V8/H1 full-tree freshness guard + fixed build ID + `primary-papers.html` covered, V10/V11 load-more/quota, V13 error boundaries + response-shape validation, V14–V16 API cache/session/body timeouts, V17 poll load, V18 unknown email, V12/M3 false copy, L1 copy, V26 PSLCE/duplicate `<h1>`.

## Phase 2 — Trust, headers, identity (done)

V7/H2 policy rewrite and deletion-request channel; V20/M10/H3 single-source edge config (`scripts/edge-config.mjs` → `_headers`, `_redirects`, `robots.txt`, read by `server.js`), global CSP with `script-src`/`frame-ancestors 'none'`, HSTS, `no-cache` for `/home`, honest robots rules, 404 on malformed URLs; "Keep me signed in" (session storage by default) and Google consent text; V6 first-password notice + reset link; V19/M4 admin tab completion (14-day series now shown, cap notices, maintenance help copy); V26 contrast (`--ink-3` darkened to 5.29:1 on canvas) and WAI-ARIA tabs; L1 remaining items; M1 gate hardening.

## Phase 3 — Guard the fixes (done)

V9/M6 13 behaviour tests (18 static-export/HTTP checks today, 31 total) importing real modules (`validation.ts`, `settings-diff.ts`, `utils.ts`, `demo-host.ts`, edge config) plus real HTTP responses from `server.js`; the copy-cat sorting test and prototype-pinning test were deleted. M7/V24 ESLint (`eslint-config-next` + jsx-a11y) in CI, `npm audit` 0 vulnerabilities after removing unused jsdom, patch-level dependency updates. M9 demo sandbox split into `demo-host.ts` (tiny) + dynamically imported `demo.ts` (13 KB chunk, never in a page's first load); `getToken()` is now pure. M11 profile dedupe, expiry check, refresh on focus; L2 shared validation module + `adminRequest` 401 parity; L3 stale comments/legacy key.

## Phase 4 — Repository hygiene (done)

V21/M8 prototypes removed; V22 docs corrected and historical prompts/records moved to `docs/archive/`; L6 doc hygiene; V23 release gates documented.

## Report removal (PR #94, merged)

Removed every trace of file reporting from the shipped app: `ReportFileDialog.tsx`
deleted, the Report button and `reportDoc` state removed from `ShelfScreen.tsx`,
`AdminReportRow` / `openReports` / `/admin/reports` fetch / resolve handler /
report card deleted from `AdminScreen.tsx`, the `/reports` and `/admin/reports`
mocks deleted from `demo.ts`, privacy copy corrected, tests pinning the feature
replaced with a check that no reporting code (including commented-out remnants)
exists anywhere in `src/`, and admin-portal docs rewritten for the single
`/requests` queue. A backend `/reports` endpoint is neither called nor required.

## Second pass — pinned-revision audits (frontend side)

The two later audits (`1-Verdict-no-sugar-coating.md`,
`Zafar-frontend-and-backend-audit.md`) are pinned to frontend `a6ce7e6` and
backend `084bc731c`; they exclude `origin/arena/*` branches and later commits.
Their `ReportFileDialog` / `/reports` traces are obsolete on the current build
(`main` at `859449e`). The frontend half of their findings was fixed in PR #94;
backend findings are left to the backend owner.

| Area | Frontend change |
| :--- | :--- |
| False claims (F-006/AU02/AU11/LB01 and others) | Removed the claim that older audit entries were available through the signed admin export (`POST /admin/export/{users\|files}` does exist, but exports users/files CSV only), "All 5 shelves verified", "check the broadcast status", accurate GIS script timing, accurate search-term collection, accurate storage and deletion copy, `sent === false` admin reset toast, conditional public reset wording, no dispatch claim on signup/resend. |
| AU03/AU04/AU05 | No unconfirmed draft name echoed; success flags and prefill addresses are consumed once and stripped from the URL; pending auth cleared on reset completion, restart and sign-out; draft name does not follow a different address. |
| AU06/AU07 | Profile cache evicts failures, ignores late responses and is refreshed after a rename; profile storage mirrors token persistence (session-only login stays session-only). |
| AU08 | `signOut()` resolves `"confirmed"` or `"local-only"`; both sign-out entry points surface that distinction. Local clearing remains immediate and offline-safe. |
| AU10 | One normalized display-name rule (`normalizeDisplayName` / `displayNameError`, 1–100, spaces and Unicode allowed) used by sign-up and Settings, with a real-module test. |
| LB04 | Shelf responses must be arrays of items with an id and name; wrong shapes are a retryable error, never an empty library, and malformed appends keep the visible page. Quota refresh failures now show a stale-data notice. |
| F-007/LB08 | Short top-anchored, brand-aqua "Downloading…" popup with a busy indicator — no success claim, no filename, no confidence-undermining wording (resume guidance kept in Help & FAQ / Settings so a long message never covers the shelf); quota re-read at 0/2.5/8 s so the panel claim can land; short-lived signed URL kept for a Resume link in Settings (15-minute TTL, stripped on read); Help distinguishes browser Resume from a fresh ticket. |
| Test/CI hygiene | Removed the grep assertions that forbade a future blob-based download fix; no skipped tests; trailing-slash HTML routes revalidate; new shipped-bundle copy test. |

## UX refinement after PR #96 (current branch)

The green "Requested" badge on shelf cards was removed: it contradicted what a
student sees once the browser's download manager has finished the file. Only the
"Download again" button now indicates a past request, so the UI makes no claim
about a transfer the static client cannot observe. The announcement banner and
the maintenance "A note from the team" box were moved from the low-contrast aqua
palette to a warm orange/terracotta surface with a bold label and dark ink text
(6.94:1 contrast), so the owner's message is readable.

## New Year 2027 home animation (current branch)

`/home` shows the second attached New Year animation on top of the **live** home
page. `NewYearCelebration.tsx` draws a compact teal "Happy New Year" / orange
"2027" badge that pops into the free space of the real sticky header on a
5-second cycle (measured from `.dash-top`, not from the screenshot), with a
small burst at the badge once per cycle. Automatic rockets launch every
350–1050 ms and rotate through five burst shapes — peony, ring, double ring,
willow and star — plus the five brand colours; calm mode uses 35 sparks and
2.5 s launches. **Tap-to-launch was removed**: there is no pointer listener at
all, and the transparent canvas is `pointer-events: none` above the header but
below sheets and toasts, so no tap, scroll or button is affected. No screenshot
of the home page is embedded. The site's self-hosted Bricolage font is used
(Fraunces would be blocked by the CSP), and the overlay is shown during the 2027
New Year holiday in Africa/Blantyre (or with `?newyear=1` for previews).

## Over-limit downloads: no new tab, no false failure (current branch)

When the daily allowance was already spent, a still-enabled Download button
could create a free ticket and hand the signed URL to Chrome. The download
proxy answers an over-limit byte request with a JSON/document error, so Chrome
opened it in another tab and the backend's analytics counted a failed download.
`ShelfScreen.handleDownload` now re-reads `GET /auth/quota` before creating a
ticket (falling back to the last known counter if that read fails), keeps the
quota returned by the ticket and the demo claim, and checks the counter again
immediately before `a.click()`. At zero remaining it shows the same
"Daily allowance reached. Try again in …" popup, refreshes the counter and
returns — no ticket-to-browser navigation, no `window.open`, no new tab. The
429 path keeps the same copy and never clicks a link. The Settings **Resume**
link is hidden when that shelf's allowance is zero, so it cannot navigate to
the same error document either.

**Backend shipped the rest** in [PR #124](https://github.com/priam1247/zafar-backend/pull/124)
(panel v8, 419 tests green), on top of mint-time `429 limit_reached` already in
PR #119: every panel error body carries `Content-Disposition: attachment`, so a
stale cached frontend or old Resume link saves a small error file instead of
rendering JSON in a tab; fetch clients ignore the disposition. Refused claims
are marked `download_logs.quota_refused` (with migration) and excluded from
`failed` / `failed_today` / `unclaimed`. `/admin/overview` adds
`downloads.quota_refused_today` and `daily[].quota_refused` with no shape break
to existing keys. The Overview tab now prints those separately from genuine
failures, and the demo overview mirrors the new shape. The remaining race
(check → `a.click()` → simultaneous spend) lands as an attachment-disposition
error file classified `quota_refused`: not a tab, not a failed download.

## Remove the one-download-at-a-time lock (current branch)

The old vanilla-JS frontend had a `downloadBusy` concurrency lock ("One file at
a time. The first one is still coming."), ported into `ShelfScreen.tsx` by the
2026-12-05 Next.js rewrite. It refused a second tap while a ticket was being
prepared, which was never requested and is redundant now that the backend's
daily allowance is authoritative and mint-time `429 limit_reached` (#119) plus
the frontend's live quota pre-check (#100) protect the counter. The lock, its
toast, its per-card spinner/stage state and the button disabling were removed;
`downloadControllersRef` now tracks every in-flight ticket so unmount still
aborts them all. Downloads can be started together; the daily allowance is the
only gate.

## Current verification

PR #94 (`901b6e6` → merge `859449e`) passed GitHub Actions `app` and Cloudflare
Workers Builds before merge; the Vercel status is ignored.

`npm run typecheck` clean · `npm run lint` 0 errors (19 documented static-export effect warnings) · `npm run build` regenerates 15 HTML routes + 6 edge assets · full-tree freshness guard passes on 115 files · `npm test` 33/33 · `node scripts/edge-config.mjs --check` · `git diff --check` · docs links/fences · `npm audit` 0 vulnerabilities · live preview server serves the real CSP, HSTS, no-cache HTML, no-store admin, 404 on malformed URLs and 301 redirects with query strings.

## Remaining work that is not frontend-fixable here

- **Backend contracts** (backend owner's part): `DELETE /auth/me` self-service deletion (contract written), broadcast `Idempotency-Key` + `202` job polling, admin paging beyond 50, featured links by file ID, second-signup password behaviour, and normalising search on underscores/spaces server-side. Also F-001–F-007, DB01–DB14, AU01/AU09/AU12, LB02/LB05–LB07/LB09: delivery-state truth, rate limits, attempt budgets, migration safety, quota claim timing, panel error bodies, 14-day ranking and shared refresh timing.
- **GitHub-side**: requiring the `app` check on `main` (branch-protection API returns 403 for this integration token).
- **Structural P3**: splitting `AdminScreen.tsx` / `globals.css` by feature and consolidating the three styling systems — no behavioural defect, high regression risk; the first steps (validation, settings-diff, demo-host) are extracted already.
- **Browser-level E2E**: no Chromium/Playwright in this sandbox; component/browser smoke tests with real Google GIS and physical-device OTP autofill remain unverified. The static-export HTTP behaviour and pure logic are covered by real tests instead.
