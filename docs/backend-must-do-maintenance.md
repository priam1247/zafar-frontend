# NON-NEGOTIABLE backend contract for the frontend maintenance update

**Date:** 2026-12-31. **Frontend:** PRs #89 / #90 / #91 shipped the maintenance
work; the current build is PR #94 (`859449e`, merged, live on Cloudflare
Workers), whose client-side details are reflected below. **Backend:** enforcement shipped earlier; PR #115
(`e9406c9`) aligned it. **This is the frozen list.** No nice-to-haves, no
"consider", no "preferably". If an item below is missing, the feature is broken
and **the frontend cannot fix it for you** — a static Cloudflare export has no
server to fall back on.

Status column: **SHIPPED** = verified in backend PR #115, keep it; **KEEP** =
existing behaviour the frontend depends on; **VERIFY** = confirm on every deploy.

---

## 0. The five ways to break everything instantly

1. **Return `401` for maintenance.** `handleUnauthorized()` clears the token and
   redirects to `/login`. You will sign out every student at the exact moment
   you close the site. Maintenance is `503`, full stop.
2. **Block any `/auth/` route while closed.** A student with the *correct*
   password gets a credential-style error on the login page instead of the
   maintenance screen. This was the real interop bug; PR #115 fixed it. Do not
   reintroduce it "for safety".
3. **Let the flag cache live 5 more seconds.** The frontend polls every 60s and
   **Check again** forces a fetch; a stale backend cache makes the UI lie in
   both directions ("we're back" while still closed, "still closed" while back).
4. **Trust the JWT `role` claim.** The frontend decodes tokens client-side and
   *cannot verify them* (`AppShell` uses the claim for first paint only; the
   maintenance gate no longer falls back to it). Any server-side use of `role`
   must come from the user row. An editor with a forged claim gets owner access
   if you skip this.
5. **Cache `/site-config` at the edge or in a browser.** A cached
   `maintenance: true` after the owner switches off leaves students on the
   maintenance page with no explanation and no way back except a hard reload
   after the cache dies.

---

## 1. Config & propagation

| # | MUST | Exact value / reason | Status | If violated |
| :-- | :--- | :--- | :--- | :--- |
| 1 | `GET /site-config` stays **public** with no `Authorization` header required | Frontend `fetchSiteConfig` sends no auth; `/site-config` is called on every route, signed out included | KEEP | Gate never knows maintenance is on for signed-out visitors |
| 2 | Response shape `{announcement, maintenance, featured}`; `maintenance` a real JSON boolean | `SiteConfig` in `src/lib/api.ts`; extra keys tolerated, these three not optional after a flip | KEEP | `Boolean("false")` is `true` — the site closes itself |
| 3 | Answer within **8000 ms**, 2xx, parseable JSON | `fetchSiteConfig(force)` 8s timeout; anything else → `null` → gate keeps last known config | VERIFY | Koyeb cold start silently disables the gate for new tabs |
| 4 | `Cache-Control: no-store`; no proxy/CDN caching | Frontend forces the fetch but a browser/proxy cache can still defeat it | KEEP | Flag stuck on or off for the cache lifetime |
| 5 | Cheap cached single-row read — no Drime calls, no user joins, no tight rate limit | ~2 requests/min **per open tab** + focus/visibility/route-change bursts; keep per-IP limits ≥120/min | VERIFY | You DDoS yourself with the health check of your own outage |
| 6 | Flag persisted; restart must not reset or stick it | One settings store shared by `/site-config`, `GET /admin/settings`, `PATCH /admin/settings` | KEEP | Koyeb restart silently reopens (or permanently closes) the site |
| 7 | PATCH busts the flag cache **in the same request that commits the flip**, both D1 and ORM paths | Cache lives in `site_settings.py` since PR #115 | SHIPPED | Up to 5s of drift; "Check again" lies |
| 8 | `/site-config` must never be blocked by the maintenance middleware itself | It is the control plane | SHIPPED | Nobody can ever learn the site reopened |

---

## 2. Enforcement & status codes

| # | MUST | Exact value / reason | Status | If violated |
| :-- | :--- | :--- | :--- | :--- |
| 9 | Server-side middleware runs **before** the auth dependency | Unauthenticated blocked request → maintenance answer, not `401` | SHIPPED | §0.1 |
| 10 | Blocked route answer: **`503`** + **`X-Error-Code: maintenance`** | Not `maintenance_mode`. That string exists nowhere in `src/`; `api.ts` reads `X-Error-Code` generically | SHIPPED | Logs/other clients keyed to `maintenance` break for zero benefit |
| 11 | Include `Retry-After` and `Cache-Control: no-store` on that 503 | Frontend uses `Retry-After` in copy; value is yours | KEEP | UI invents its own countdown; error can be cached |
| 12 | `security_headers` middleware must preserve those headers on the early return | `expose_headers` must include `X-Error-Code` and `Retry-After` | VERIFY | Browser JS cannot read the code; CORS failure looks like "offline" |
| 13 | Never `401`, `403`, `429`, `404`, or empty `200` for maintenance | 401 signs everyone out; 403 reads as suspended/unverified and stops retries; 429 hits quota copy (`limit_reached`); 404/empty 200 prints "No matches"/blank shelves | SHIPPED | A lie about an outage, and unrecoverable UI state |
| 14 | `503` is fine with the frontend: `isRetryable` retries `502/503/504` once on library reads | Gate normally hides the UI before these requests; 503 is a backstop for curl, scripts, stale tabs | KEEP | — |
| 15 | Block `/drive/*`, `/requests`, `/reports`, all `/admin/*` data routes **no matter what token the caller holds** | A valid session must open nothing while closed. `/reports` is a backend-only intake route here: the PR #94 client has no report feature and only calls `POST /requests` | SHIPPED | "Sign in then see maintenance" becomes "sign in then browse" |
| 16 | Allowlist: all `/auth/`, `/health`, `/health/db`, `/site-config`, `/docs`, OpenAPI schema page, `OPTIONS` preflight | `/health` is the `ToastProvider` warm-up ping; docs exempted in PR #115 | SHIPPED | Warm-up fails; preflight fails; CORS errors look like offline |
| 17 | Label the expected `503`/`maintenance` wave in `api_error_events` as a planned closure | Operations panel should not page on it | KEEP | False incident, and real errors get lost in the noise |

---

## 3. Owner-only bypass — the one exception

| # | MUST | Exact value / reason | Status | If violated |
| :-- | :--- | :--- | :--- | :--- |
| 18 | Bypass **only** when the **DB row** says `role = "owner"` | `editor` and `viewer` are admins in the portal but **blocked like students** during maintenance. Never use `is_admin()` or `role in (owner, editor, viewer)` | SHIPPED | Editors/viewers keep full access — direct violation of the requirement |
| 19 | Owner keeps **full** access: `/admin/*`, `/drive/*`, `/requests`, `/reports` | Including `GET` and `PATCH /admin/settings` — that is the off switch | SHIPPED | Only recovery is a DB/CLI edit |
| 20 | Owner lockout protection: a fresh owner login with TOTP while closed still works and can reopen | Pinned by a backend test in PR #115 | SHIPPED | Site can be closed with no way to open it |
| 21 | `GET /admin/whoami` → 200 `{email, name, role}` with role exactly `owner`/`editor`/`viewer`; 403 for students | `fetchAdminWhoami` parses **only 200**; anything else → `null` → the gate treats the caller as a non-owner (no JWT fallback) | KEEP | Owner cannot reach the off switch |
| 22 | Keep whoami reachable for the owner while closed | A 503 leaves the owner on the maintenance page; there is no JWT claim fallback | VERIFY | Owner may not reach the off switch |
| 23 | Role changes hit the DB row immediately and invalidate any server-side whoami cache | Frontend caches whoami for **5 minutes** (`zafar_admin_whoami_v1`, keyed by `sub` + search) | KEEP | Demoted owner keeps access in the UI for 5 minutes — server is the only real gate |
| 24 | Keep the `role` claim in JWTs (login **and** `/auth/refresh`), consistent with the row | `MaintenanceGate` uses `/admin/whoami` only; `AppShell` uses `isAdminRole(claims?.role)` for first paint | VERIFY | Owner sees student chrome until whoami resolves |
| 25 | Verify JWT signature, `tokens_valid_from` revocation on `/auth/logout`, 12h expiry with `/auth/refresh` | `signOut()` clears local state immediately, then resolves `confirmed` / `local-only` after the logout request; `maybeRefreshSession()` renews in the last third | KEEP | Signed-out tokens keep working; owner session dies mid-closure |

---

## 4. Auth stays live (no exceptions)

| # | MUST | Exact value / reason | Status | If violated |
| :-- | :--- | :--- | :--- | :--- |
| 26 | **Every** `/auth/*` route exempt while `maintenance = true` | login, register, google, verify, resend, forgot-password, reset-password, refresh, me, name, quota, logout | SHIPPED | §0.2 — the one real interop bug |
| 27 | `/auth/login` accepts the form body the frontend sends | `username` **and** `email` both set to the identifier, `password`, optional `totp_code`; `application/x-www-form-urlencoded` | KEEP | Login fails for correct credentials |
| 28 | Preserve owner TOTP step-up codes | `401 admin_totp_required` reveals the code field; `403 admin_mfa_unavailable` shows the re-enrol message; Google flow resends the token with the code | KEEP | Owner cannot log in to reopen the site |
| 29 | Google: `GOOGLE_CLIENT_ID` on Koyeb exactly matches `511934392016-ehg3o0pfejjr9qhavvhj1uoo3aoq7knm.apps.googleusercontent.com` | Frontend uses that client ID; else `503 google_not_configured` and the UI tells students to use email | KEEP | "Continue with Google" dies during a closure |
| 30 | After login the frontend goes to `/home`; do not redirect, gate or rewrite that | `AuthScreen` → `router.replace(HOME_ROUTE)`; `MaintenanceGate` swaps `/home` for the maintenance screen | KEEP | User lands on the dashboard instead of the maintenance page |
| 31 | Keep `email_not_verified` / `user_suspended` / `admin_featured_file_missing` / `limit_reached` / `rate_limited` codes and `Retry-After` on 429 | Frontend branches on these codes | KEEP | Copy regresses to raw server strings |

---

## 5. Settings, audit & admin console

| # | MUST | Exact value / reason | Status | If violated |
| :-- | :--- | :--- | :--- | :--- |
| 32 | `GET/PATCH /admin/settings` owner-only, checked from the DB row even while closed | `AdminScreen` shows the Site settings tab only to `owner` | KEEP | Editor flips the flag |
| 33 | PATCH accepts `{announcement, maintenance, featured}` + optional `limits`, any subset | Exact body from `handleSaveSettings` | KEEP | Save fails with 422 |
| 34 | PATCH returns the settings object | Admin panel redraws from the API's answer | KEEP | Toggle appears not to save |
| 35 | Explicit `false` turns maintenance off | Boolean, not truthiness | KEEP | Site can never be reopened from the console |
| 36 | Keep `422 admin_featured_file_missing` validation | Existing contract | KEEP | Broken featured ids poison the home page |
| 37 | Audit `settings.update` with changed field names, `maintenance` included, in the same transaction | Already shipped; no `maintenance_on`/`maintenance_off` actions needed | SHIPPED | "Who closed the site?" unanswerable |
| 38 | Keep `limit_request(request, "admin", user.email, limit=60, window=60)` and the 409 role-change guards | `last_owner`, `self_role_change`, `owner_mfa_not_enrolled`, `owner_account_suspended` | KEEP | Owner can be removed or self-demoted mid-closure |
| 39 | Announcement plain text, student-facing, ≤240 chars, set in the same PATCH as the toggle | Frontend renders it as "A note from the team"; owner sees it as an in-app banner | KEEP | Students see an empty note during the closure |

---

## 6. CORS, downloads, quotas, deploy

| # | MUST | Exact value / reason | Status | If violated |
| :-- | :--- | :--- | :--- | :--- |
| 40 | `ALLOWED_ORIGINS=https://studymw.netlibrary.dpdns.org` (exact, no trailing slash) | Browser talks straight to Koyeb over CORS | KEEP | CORS refusal is indistinguishable from being offline in the UI |
| 41 | `expose_headers` includes `X-Error-Code`, `Retry-After`, `X-Total-Count`; `forwarded_allow_ips` set | `authGetMeta` / `adminRequest` read `X-Total-Count`; rate limiter must see each student, not one proxy IP | KEEP | Paging breaks; one phone rate-limits everyone |
| 42 | `OPTIONS` preflight allowed for every route including during maintenance | §16 | SHIPPED | Every fetch fails as a network error |
| 43 | Signed, short-lived download links; **no unsigned permanent fallback**; `DRIME_PROXY_BASE_URL` required | `POST /drive/download/{id}?section=` (section required), `POST /drive/confirm/{id}` idempotent | KEEP | Quota bypass; allowance charged for failed transfers |
| 44 | Accept that already-issued signed links live until their TTL | Separate `download-proxy` Worker; middleware cannot revoke them | KEEP | — |
| 45 | Download proxy Worker keeps `PANEL_BASE_URL` + `ALLOWED_ORIGINS`, forwards `X-Error-Code` | Redeploy it only if the signed-URL scheme changes | KEEP | Downloads fail with opaque errors |
| 46 | Four quota buckets, UTC day reset, `GET /auth/quota`, `429 limit_reached` + `Retry-After` | Frontend chips + Help table read the server's numbers; never invent defaults | KEEP | False allowance numbers on phones |
| 47 | `X-Total-Count` on paged lists | `authGetMeta`, `adminRequest` | KEEP | Pagination silently shows one page |
| 48 | `/health` answers fast even on a cold start; `/site-config` within 8s | `ToastProvider` warm-up ping, 8s config timeout | VERIFY | Gate disabled for new tabs |
| 49 | `?api=` override stays localhost-only; never allow a production URL override | `getApiBaseUrl()` | KEEP | Token exfiltration surface |
| 50 | Deploy: push to backend `main` → Koyeb. **No panel deploy. No Vercel.** Site deploys only from `web/` via Cloudflare Workers Builds | Backend-only changes need no frontend rebuild | SHIPPED | Wasted deploys; wrong environment checked |

---

## 7. DO NOT (anti-patterns, explicitly banned)

- Do NOT return `401` for maintenance. Ever.
- Do NOT add maintenance checks inside the auth router "for safety".
- Do NOT rename `X-Error-Code: maintenance` to `maintenance_mode` — the
  frontend does not branch on it; renaming buys nothing and risks log/clients.
- Do NOT use `is_admin()` for the bypass. Only `owner`.
- Do NOT read `role` from an unverified token on the server.
- Do NOT rate-limit or cache `/site-config`, and do not require a token for it.
- Do NOT let an in-memory settings cache outlive the PATCH that changes it.
- Do NOT extend signed-link TTLs during maintenance, or reinstate the unsigned
  Drive link fallback.
- Do NOT change `/auth/login`'s form contract, the owner TOTP codes, or the
  post-login `/home` destination.
- Do NOT touch `ALLOWED_ORIGINS`, `GOOGLE_CLIENT_ID`, `DRIME_PROXY_BASE_URL` or
  `expose_headers` while "fixing" maintenance.
- Do NOT treat the expected 503 wave as an incident in the Operations panel.
- Do NOT edit the root README with any of this. It stays minimal; internal docs
  live in `docs/`.

---

## 8. Acceptance run — run this after every backend deploy

```bash
API=https://bloody-brigitta-ahzafar-de9b1709.koyeb.app
# $OWNER / $EDITOR / $VIEWER / $STUDENT are real bearer tokens

curl -s -X PATCH "$API/admin/settings" -H "Authorization: Bearer $OWNER" \
  -H "Content-Type: application/json" \
  -d '{"announcement":"Back by 18:00 CAT.","maintenance":true,"featured":[]}'

curl -si "$API/site-config" | sed -n '1,12p'          # 200, "maintenance":true, no-store

for T in "$STUDENT" "$EDITOR" "$VIEWER" "$OWNER"; do
  curl -s -o /dev/null -D - -w 'status=%{http_code}\n' -H "Authorization: Bearer $T" \
    "$API/drive/papers" | grep -iE 'HTTP/|x-error-code|retry-after|cache-control|status='; echo
done                                                  # 503 503 503 200, code=maintenance

curl -s -o /dev/null -w '%{http_code}\n' -X POST "$API/auth/login" \
  -d 'username=student@gmail.com&password=…'          # 200/401-with-code, NEVER 503

curl -s -X PATCH "$API/admin/settings" -H "Authorization: Bearer $OWNER" \
  -H "Content-Type: application/json" -d '{"maintenance":false}'
```

**Pass criteria:**
- `/site-config` flips immediately on both PATCHes; one `settings.update` audit
  row per flip.
- Student/editor/viewer get `503` + `X-Error-Code: maintenance` on library and
  admin data routes; owner gets 200 everywhere including the off switch.
- Owner can log in with TOTP while closed; student with correct password gets a
  token; then browser shows the maintenance page on `/` and `/home`, `/login`
  still renders, `/admin` as owner shows the console, `/admin` as editor/viewer
  shows the maintenance screen.
- 17 maintenance tests + full suite (392 passed, 2 skipped) green on both Python
  versions; frontend `npm test` 31/31 (13 behaviour + 18 static-export), the
  full-tree freshness guard (115 `web/` files) and the export verifier pass.

**Known non-issue:** one panel test flaked once locally, passed alone and on
retry, passed in CI on both Python versions (same flake as backend PR #114).
Watch it; do not "fix" it by weakening maintenance assertions.

---

## 9. Symptom → cause (when it goes wrong)

| What you see on the phone | Backend cause (all in this list) |
| :--- | :--- |
| Every student suddenly signed out at closure | `401` for maintenance (#13) |
| "Incorrect password" with the right password | `/auth/` blocked; PR #115 regression (#26) |
| Student signs in and lands on the home dashboard | `/site-config` stale/cached/not public (#1–8) |
| Maintenance page stays after owner turns it off | Flag cache not busted, or `/site-config` cached (#4, #7) |
| Owner sees student chrome, then admin appears | whoami blocked or `role` claim missing (#21–24) |
| Editor can still browse `/admin` while closed | `is_admin()` used for bypass (#18) |
| "Could not reach the server" everywhere | CORS/expose_headers/preflight/cold start (#12, #40–42, #48) |
| Blank shelves / "No matches" during closure | Empty 200 or 404 instead of 503 (#13) |
| Allowance numbers wrong, "Try again in 2 minutes" | 429 misuse or quota contract broken (#13, #46) |

---

## Related internal docs

- [`backend-maintenance-handover.md`](backend-maintenance-handover.md) — reconciled two-sided contract, enforcement matrix, reconciliation log.
- [`maintenance-page-design.md`](maintenance-page-design.md), [`maintenance-design-diagram.svg`](maintenance-design-diagram.svg) — frontend page and flow.
- [`admin-portal.md`](admin-portal.md) — full `/admin/*` contract, roles, audit, TOTP.
- [`deploy-cloudflare-koyeb.md`](deploy-cloudflare-koyeb.md) — origins, env vars, hosts.
- [`audit-fix-phases.md`](audit-fix-phases.md) — audit-findings map and the frontend/backend split after PR #94.
