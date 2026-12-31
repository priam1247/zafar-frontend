# Maintenance mode — frontend ↔ backend contract & reconciliation record

**Audience:** maintainers of `priam1247/zafar-frontend` (Cloudflare Workers) and
`priam1247/zafar-backend` (FastAPI on Koyeb).
**Written:** 2026-12-31 after frontend PR #89 (`016fb4e`) and PR #90
(`8eeebd5`).
**Reconciled:** 2026-12-31 against backend PR #115 (`e9406c9`) — see
[§8](#8-reconciliation-log). **Status: both halves shipped and aligned.**
**Updated:** 2026-12-31 after frontend PR #94; the maintenance contract is
unchanged, while client-side poll/owner-detection/test details below now
describe the current build. This is a contract/verification record, not a
to-do list.

> **The one-sentence version:** when `GET /site-config` reports
> `maintenance: true`, the frontend shows the full-page maintenance screen to
> everyone except `role = owner`, and the backend independently returns `503`
> with `X-Error-Code: maintenance` for library/admin/data routes — while all
> `/auth/*` routes stay live so a student can sign in and then see the
> maintenance screen instead of `/home`.

---

## 1. What shipped on each side

### Frontend (PR #89)

| Behaviour | Where |
| :--- | :--- |
| Root gate around **every** route | `src/app/layout.tsx` → `MaintenanceGate` |
| Forced `GET /site-config` every **60s** (`POLL_MS = 60_000`), on tab focus, on visibility change and on every client-side route change; in-flight checks coalesced, hidden tabs skipped | `src/components/MaintenanceGate.tsx` |
| Cached config (`sessionStorage`, 60s) seeds the first render and survives network errors | `peekSiteConfig()` / `fetchSiteConfig(force)` in `src/lib/api.ts` |
| Full-page screen: "Sorry, the website is under maintenance" / "We'll be back soon", hope list, optional team note, **Check again**, **Sign in** | `src/components/MaintenanceScreen.tsx` + `.maint-*` in `src/app/globals.css` |
| Owner detection: `/admin/whoami` authoritative, `who?.role === "owner"`; **no unverified JWT `role` fallback** | `MaintenanceGate.check()` |
| Exempt auth routes: `/login`, `/signup`, `/verify`, `/forgot-password` | `AUTH_ROUTES` in `MaintenanceGate.tsx` |
| After successful sign-in the app goes to `/home`; the gate swaps that page for the maintenance screen | `AuthScreen.tsx` → `router.replace(HOME_ROUTE)` |
| Owner keeps full access, with a quiet heads-up banner inside the app shell | `AppShell.tsx` |
| Demo sandbox persists Site settings so the toggle can be previewed locally | `src/lib/demo.ts` |
| Design + decision-flow diagrams | `docs/maintenance-design-diagram.svg`, `docs/maintenance-page-design.md` |

### Backend (shipped before and in PR #115)

| Behaviour | Where |
| :--- | :--- |
| Server-side `maintenance_mode` middleware returning `503` + `X-Error-Code: maintenance` for blocked routes | `main.py:529`, from the 2026-12-30 incident work |
| Owner bypass (only `role = owner`, from the DB row) incl. owner lockout protection | backend middleware + tests; a fresh owner login with TOTP while closed still works and can reopen the site |
| **All `/auth/` exempt** (login, Google, register, verify, refresh, password reset); `/docs` + OpenAPI schema page also exempt, alongside `/health` and `/site-config` | PR #115 |
| Maintenance flag cache lives in `site_settings.py`; `PATCH /admin/settings` busts it in the same request (both D1 and ORM paths), so a flip takes effect immediately instead of up to 5s later | PR #115 |
| Audit trail records `settings.update` with the changed field names, `maintenance` included | existing behaviour, no change needed |
| 17 rewritten maintenance tests; full suite **392 passed + 2 skipped**, CI green on both Python versions | PR #115 |

Backend-only change: Koyeb picks it up from the push to `main`; **no panel
deploy** was needed.

---

## 2. The contract the frontend speaks (do not break it)

### 2.1 `GET /site-config` — public, unauthenticated

```json
{ "announcement": "", "maintenance": false, "featured": ["b1", "p1", "n1", "k1"] }
```

- **No `Authorization` header is sent.** Anything that requires a token here
  breaks the gate for signed-out users.
- Shape is `SiteConfig = { announcement?: string, maintenance?: boolean,
  featured?: string[] }`. Extra keys are tolerated; `maintenance` must be a real
  JSON boolean, not `"true"`, `1`, or a missing key just after a flip.
- The client uses an **8000 ms** timeout and only accepts a 2xx with parseable
  JSON. A `503`, a slow cold start, an HTML error page or a schema error returns
  `null` to the gate, which keeps its last known config. **This endpoint must be
  the most reliable route you have.**
- It is polled once per minute per visible tab (plus focus/visibility/
  route-change bursts). Serve it from the single cached settings row, not from Drime, not
  from a joined user query. Keep `Cache-Control: no-store` and no proxy caching:
  a cached `maintenance: true` after you switch it off leaves students on the
  maintenance page.
- CORS must allow an unauthenticated cross-origin `GET` from
  `https://studymw.netlibrary.dpdns.org` (`ALLOWED_ORIGINS` on Koyeb), and
  `expose_headers` must keep `X-Error-Code` and `Retry-After` readable.

### 2.2 `GET /admin/settings` and `PATCH /admin/settings` — owner only

- `GET` answers
  `{announcement, maintenance, featured: [ids], limits: {papers, books, notes,
  marking_keys}}`.
- `PATCH` body from the Site settings form is **always**
  `{announcement, maintenance, featured}`, plus `limits` only when the owner
  edited a limit. Support any subset as documented in `docs/admin-portal.md`.
- The response is the settings object; the admin panel redraws from the API's
  answer. Keep the existing **422 `admin_featured_file_missing`** validation.
- Treat `maintenance` as a boolean explicitly — an explicit `false` must turn
  it off.
- `/site-config`, `GET /admin/settings` and `PATCH /admin/settings` are the same
  source of truth. The cache bust added in PR #115 is what makes a flip visible
  to the next poll.

### 2.3 `GET /admin/whoami` — the owner signal

- 200 with `{email, name, role}`; `role` is exactly `owner` | `editor` |
  `viewer`. **Any other status (403 for students, 503, network error) is treated
  as `null`** by `fetchAdminWhoami`, and the gate then treats the caller as a
  non-owner. The JWT `role` claim is still decoded by `AppShell` for first
  paint only; the gate never uses it.
- Role must come from the **user row**, not the token claim — the frontend
  decodes the JWT client-side and cannot verify it. A suspended admin or a
  demoted owner must lose access on the next request.
- The frontend caches this answer in `sessionStorage` for **5 minutes**, keyed by
  `sub` + query string. A role change can therefore take up to 5 minutes to
  reach the UI — **server-side enforcement is not optional**.
- Keep this route reachable for the owner during maintenance; a 503 here would
  leave the owner on the maintenance page with no way to reach the off switch.

### 2.4 Error codes: the frontend is deliberately code-agnostic

`src/lib/api.ts` reads `X-Error-Code` generically in `apiErrorFromResponse`
(line ~628) and uses `Retry-After` in its copy. There is **no
`maintenance_mode` string anywhere in `src/`**, and no branch on a maintenance
error code. The backend's actual code is **`maintenance`** (kept deliberately in
PR #115). Don't rename it for the frontend's sake; if the UI ever needs to
branch on it, that's a small, explicit change on either side.

Other error handling worth remembering: `apiErrorFromResponse` also reads a
`code` in JSON bodies; `isDailyLimitError` matches `429` + `limit_reached`;
`isRetryable` retries `502/503/504` once for library reads; `401` triggers
`handleUnauthorized()` (clears the token, redirects to `/login`).

---

## 3. Server-side enforcement (shipped, verified)

### 3.1 The aligned behaviour

- Middleware runs before the auth dependency, so an unauthenticated blocked
  request gets the maintenance answer instead of a `401`.
- Allowlist: all of `/auth/`, `/health` (+ `/health/db`), `/site-config`,
  `/docs` and the OpenAPI schema page, plus `OPTIONS` preflight.
- When `maintenance` is true, every other route returns **`503` with
  `X-Error-Code: maintenance`** (and `Retry-After` / `Cache-Control: no-store`)
  unless the caller's DB role is exactly `owner`. Library, downloads, intake
  and admin data routes are blocked **server-side no matter what token the
  caller holds**.
- `role = owner` keeps full access, including `PATCH /admin/settings` — the off
  switch. Owner lockout protection stays: a fresh owner login with TOTP while
  the site is closed works and can reopen it.

### 3.2 Why `503` and not something else

| Do not use | Because |
| :--- | :--- |
| `401` | `handleUnauthorized()` clears the token and redirects to `/login` — you would sign the entire student body out. |
| `403` | Reads as "this session/account is not allowed" (suspended, unverified); `isRetryable` stops retrying. |
| `429` | The frontend has quota-specific copy (`limit_reached`) and a countdown. |
| `404` / empty `200` | The UI would print "No matches"/blank shelves, which is a lie about an outage. |
| `503` without a code | Indistinguishable from a Koyeb cold start in the Operations panel. |

The frontend gate normally hides the UI before any blocked request happens, so
the `503` is a backstop for direct clients and stale tabs, not the primary user
experience. A wave of these in `api_error_events` is expected during a closure
and should be labelled, not paged as an outage.

### 3.3 Enforcement matrix while `maintenance = true`

Frontend expectations, now pinned by the backend's maintenance tests:

| Route group | Anonymous | Student | Editor | Viewer | **Owner** |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET /site-config` | 200 | 200 | 200 | 200 | 200 |
| `GET /admin/whoami` | 401 | 403 | 200 `{role:"editor"}` | 200 `{role:"viewer"}` | 200 `{role:"owner"}` |
| `/auth/*` (all) | per normal rules | ✅ | ✅ | ✅ | ✅ |
| `/health`, `/health/db`, `/docs`, `/openapi.json` | 200 | 200 | 200 | 200 | 200 |
| `GET/PATCH /admin/settings` | 401 | 403 | 503 | 503 | ✅ |
| Other `/admin/*` | 401 | 503 | 503 | 503 | ✅ |
| `/drive/*` (catalogue, download, confirm…) | 503 | 503 | 503 | 503 | ✅ |
| `/requests`, `/reports` | 503 | 503 | 503 | 503 | ✅ |

The `/reports` entry above describes a **backend** intake route. The current
frontend (PR #94) has no report dialog, makes no `/reports` call and has no
admin report queue; its only student intake is `POST /requests`, so a change to
that backend route cannot break this client.

Two rules to keep pinned in tests:
- **Only `owner` bypasses.** `editor` and `viewer` are admins in the portal, but
  during maintenance they are blocked exactly like students. Never use
  `is_admin()` / `role in ("owner","editor","viewer")` for this check.
- **Owner gets full access**, including the off switch. If the owner is ever
  locked out, recovery is a DB/CLI edit.

### 3.4 Sign-in stays live (the interop bug fixed in PR #115)

The user-facing requirement is that people can still log in, then see the
maintenance page instead of `/home`. Before PR #115 the backend refused student
password/Google login *after* the credential checks, so during a closure a
student with the **correct** password saw a credential-style error on the login
page and never reached the maintenance screen. Now all of `/auth/` is exempt:
`/auth/login`, `/auth/register`, `/auth/google`, OTP verification/resend,
`/auth/forgot-password`, `/auth/reset-password`, `/auth/refresh`, `/auth/me`,
`/auth/name`, `/auth/quota`, `/auth/logout`. A valid session still opens
nothing — the library and data routes remain blocked server-side.

Google sign-in needs `GOOGLE_CLIENT_ID` on Koyeb unchanged, and the owner TOTP
step-up (`admin_totp_required`) must stay: a password alone should not be able
to flip maintenance.

### 3.5 Downloads: one honest limitation

`/drive/download/…` returns a short-lived signed URL on the separate
`download-proxy` Cloudflare Worker, which serves bytes from Drime. Once a ticket
exists, its link stays valid until its TTL — the maintenance middleware cannot
revoke an already-issued link. That is acceptable: the TTL is short and the
frontend gate hides the UI. If a hard stop is ever needed, add a check in the
proxy worker (a separate deploy) or shorten the TTL during maintenance; do
**not** extend ticket lifetime, and do not leave a permanent unsigned link
fallback (see `docs/archive/backend-changes.md` §1).

---

## 4. Operational notes for the toggle

1. **Single settings store.** `/site-config`, `GET /admin/settings` and
   `PATCH /admin/settings` all read/write the same persisted row. No duplicate
   flag in env vars, no config file edited by hand on Koyeb; a restart must not
   silently reset or stick the flag.
2. **Immediate propagation** (PR #115). The flag cache lives in
   `site_settings.py` and is busted in the same request that commits the flip,
   on both the D1 and ORM paths. The old ≤5s window is gone; the frontend's
   next 60s poll (or **Check again**) is now the only latency left.
3. **Audit** already records `settings.update` with the changed field names,
   `maintenance` included. "Who turned it on and when" is answerable from the
   audit log; no separate `maintenance_on`/`maintenance_off` action is needed.
4. **Announcement text**: during maintenance the frontend renders it as
   *"A note from the team"*, and the owner sees it as an in-app banner. Write
   it for students ("We're adding MSCE 2025 papers; back by 18:00 CAT"), keep
   it short (≤240 chars is plenty), and set it in the same PATCH as the toggle
   so students never see an empty note. Plain text only — the UI escapes it.
5. **Owner-only PATCH enforcement** must check the DB role itself, including
   when called during maintenance. Keep the existing
   `limit_request(request, "admin", user.email, limit=60, window=60)` pattern.
6. **Role changes**: `PATCH /admin/users/{id}` `{role}` should invalidate any
   server-side whoami cache and keep the existing `409` guards (`last_owner`,
   `self_role_change`, `owner_mfa_not_enrolled`, `owner_account_suspended`).
   Never allow a token claim to grant `owner`.
7. **Do not rate-limit `/site-config` tightly.** If per-IP limits are added, keep
   them generous (≥120/min); every visible phone tab polls it once a minute.
8. **Cold starts**: Koyeb eco instances sleep. `/site-config` must answer within
   8s even on a cold start; `ToastProvider` already sends a `/health` warm-up
   ping. Keep `/health` exempt.

---

## 5. Tests & verification

### 5.1 Backend suite (status after PR #115)

- 17 maintenance tests rewritten for the aligned contract: auth live, library
  blocked, cache bust on flip, owner lockout protection (fresh owner TOTP login
  while closed), and only `owner` bypassing.
- Full suite **392 passed + 2 skipped**; CI green on both Python versions.
- CI selects ruff `F,E9`; a bare-defaults `E741` hit in an untouched file is
  pre-existing and out of scope.
- Known flake: one panel test failed once locally, passed alone and passed on
  retry (same non-reproducing flake as backend PR #114). CI passed it on both
  Python versions — worth watching, nothing to act on now.

Frontend tests: `npm test` → **31/31** (13 behaviour + 18 static-export/HTTP
checks), including the maintenance gate regression (full-page screen,
owner-only bypass with no JWT fallback, open auth routes, demo preview flag).
`npm run build` also compares all 115 committed `web/` files against a clean
rebuild.

### 5.2 Live verification after a Koyeb deploy

Replace `$STUDENT`, `$EDITOR`, `$VIEWER`, `$OWNER` with real bearer tokens.

```bash
API=https://bloody-brigitta-ahzafar-de9b1709.koyeb.app

# 1. Toggle on as owner (include a student-facing announcement)
curl -s -X PATCH "$API/admin/settings" -H "Authorization: Bearer $OWNER" \
  -H "Content-Type: application/json" \
  -d '{"announcement":"Adding MSCE 2025 papers — back by 18:00 CAT.","maintenance":true,"featured":[]}'

# 2. Public config must flip immediately and carry no-store
curl -si "$API/site-config" | sed -n '1,12p'     # 200, "maintenance":true

# 3. Blocked vs allowed
for T in "$STUDENT" "$EDITOR" "$VIEWER" "$OWNER"; do
  curl -s -o /dev/null -D - -w 'status=%{http_code}\n' -H "Authorization: Bearer $T" \
    "$API/drive/papers" | grep -iE 'HTTP/|x-error-code|retry-after|cache-control|status='; echo
done      # 503 503 503 200 (owner); the three 503s carry X-Error-Code: maintenance

# 4. Sign-in still works (correct password → token, then the maintenance screen)
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$API/auth/login" \
  -d 'username=student@gmail.com&password=…'

# 5. Toggle off as owner; student tab recovers on its next 60s poll / Check again
curl -s -X PATCH "$API/admin/settings" -H "Authorization: Bearer $OWNER" \
  -H "Content-Type: application/json" -d '{"maintenance":false}'
```

Browser check on `https://studymw.netlibrary.dpdns.org`:
- Signed-out `/` and signed-in `/home` → the same full-page maintenance screen;
  `/login` still shows the sign-in form; signing in lands on the maintenance
  page, not the home dashboard.
- `/admin` as owner → full console + "Maintenance mode is active" heads-up.
- `/admin` as editor/viewer → maintenance screen (frontend gate), never the
  console.

### 5.3 Deploy / verification order

1. Backend merged to `main` → Koyeb picks it up; verify `/health` and
   `/site-config` first.
2. Run the curl matrix with maintenance **off**, then on.
3. Do a 60-second real toggle with the owner account and watch a student tab
   recover; check one `settings.update` audit row per flip.
4. Watch `api_error_events`: expected `503`/`maintenance` wave, labelled as
   planned closure.
5. No frontend rebuild or Cloudflare redeploy is needed for backend-only
   changes; only `src/`/`public/` changes require `npm run build` (raw export +
   export verifier + generated-edge check) and a committed `web/`.

---

## 6. Contract freeze — what neither side should change casually

- `GET /site-config` stays public, unauthenticated, fast, boolean `maintenance`,
  and may gain keys but must not lose `announcement` / `featured`.
- `/admin/whoami` keeps `{email, name, role}` with role strings `owner` |
  `editor` | `viewer`; 403 (not 503-with-role) for students.
- `PATCH /admin/settings` keeps accepting the current body and returning the
  settings object; cache bust and audit stay in the same request as the flip.
- `401` still means "token invalid/expired" only — never reuse it for
  maintenance. `503` + `X-Error-Code: maintenance` stays; the frontend does
  not branch on the string, but other clients and logs might.
- All `/auth/` routes remain exempt while maintenance is on; only `owner`
  bypasses the gate; editor/viewer are blocked like students.
- `ALLOWED_ORIGINS=https://studymw.netlibrary.dpdns.org` and the matching
  `GOOGLE_CLIENT_ID` on Koyeb stay as configured; `expose_headers` keeps
  `X-Error-Code` and `Retry-After` readable from the browser.
- Deploy target is **Cloudflare Workers Builds** for the site and **Koyeb** for
  the API. There is no Vercel deployment in this project.

If these hold, neither half needs a code change to keep maintenance mode
working.

---

## 7. Edge cases worth knowing

| Situation | What happens |
| :--- | :--- |
| `/site-config` times out or 503s | Frontend keeps its last known config (≤60s session cache). Tabs already on the maintenance page stay there; new tabs may not enter. High availability of this one route matters. |
| Owner PATCHes off, student tab still open | Backend flips immediately (cache bust). The tab returns to normal on the next 60s poll, on focus/visibility, on route change, or immediately via **Check again**. |
| Owner's role is demoted while maintenance is on | Backend must block the next request from the DB row; the frontend may still think it is owner for up to 5 minutes (whoami cache). |
| Editor with a forged `role: owner` JWT claim | Signature check rejects the token; if the backend ever trusts the claim, this is the bypass. Always read the row. |
| Someone disables JS / calls the API directly | The backend's `503` backstop is the real boundary; the frontend gate is presentation only. |
| Owner's 2FA | TOTP step-up at login stays, and a fresh owner login while closed is pinned by a test so the site can always be reopened. |
| Sign-out during maintenance | `/auth/logout` stays allowed; after sign-out the visitor still sees the maintenance page and can sign in again. |
| Signed download links issued just before toggle | Remain valid until their short TTL. See §3.5. |
| Demo mode (`?demo=1`) | Frontend-only sandbox on localhost/`.e2b.app` preview hosts; never calls Koyeb. Ignore it in backend work. |

---

## 8. Reconciliation log

Earlier revisions of this document were written as a backend to-do list before
the backend implementation was checked. Backend PR #115 closed the real gaps;
this table records what changed in the document so the two repos do not drift
again.

| Earlier claim in this doc | Verified reality | Outcome |
| :--- | :--- | :--- |
| "No server-side block has shipped" | `maintenance_mode` middleware in `main.py:529`, shipped in the 2026-12-30 incident work | Premise corrected; §3 is now a shipped-behaviour record |
| "Implement the middleware" (with a Python sketch) | Already implemented and tested | Sketch removed; replaced with the aligned allowlist, owner bypass and `503` rules |
| Proposed `X-Error-Code: maintenance_mode` | Backend uses **`maintenance`**; no `maintenance_mode` string exists in `src/`, and the frontend reads `X-Error-Code` generically | Doc corrected everywhere; code deliberately unchanged on both sides |
| "Sign-in must keep working" (a request) | Backend was refusing student password/Google login after credential checks — the one genuine interop bug | **Fixed in backend PR #115**: all `/auth/` exempt, library still blocked |
| "Instant propagation" (a request, ≤5s cache staleness allowed) | Flag cache moved to `site_settings.py`; PATCH busts it in the same request (D1 + ORM paths) | **Fixed in backend PR #115**; §4 records it as done |
| "Audit both transitions with `maintenance_on`/`maintenance_off` actions" | Audit already writes `settings.update` with changed field names, maintenance included | Invented action names removed; existing audit confirmed sufficient |
| "Add 8 backend tests; last recorded 54 passed" | 17 maintenance tests rewritten; full suite 392 passed + 2 skipped | §5 updated to the verified suite status |
| "Rollout: migration → cache invalidation → middleware → tests → deploy" | Backend-only change; Koyeb picks it up from `main`, no panel deploy | §5.3 now a verification order, not an implementation plan |
| Earlier frontend details in §1/§2/§5 (30s poll, JWT `role` fallback, 18/18 tests) | The current build (PR #94, `859449e`) has a 60s poll with coalesced checks, `/admin/whoami`-only owner detection, 31/31 tests and no `/reports` client | Client-side rows corrected in this revision; the backend contract above is unchanged |

---

## Related internal docs

- [`backend-must-do-maintenance.md`](backend-must-do-maintenance.md) — the frozen, non-negotiable 50-item backend checklist with failure modes and an acceptance run.
- [`maintenance-page-design.md`](maintenance-page-design.md) — frontend page layout, decision flow, file map.
- [`maintenance-design-diagram.svg`](maintenance-design-diagram.svg) — drawn wireframe + flow.
- [`admin-portal.md`](admin-portal.md) — full `/admin/*` contract, roles, audit, TOTP.
- [`deploy-cloudflare-koyeb.md`](deploy-cloudflare-koyeb.md) — origins, env vars, hosts.
- [`audit-fix-phases.md`](audit-fix-phases.md) — audit-findings map and the frontend/backend split after PR #94.
- [`archive/backend-changes.md`](archive/backend-changes.md), [`archive/backend-alignment.md`](archive/backend-alignment.md) — historical backend to-do records (superseded sections marked).
