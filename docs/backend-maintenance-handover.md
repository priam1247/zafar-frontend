# Backend handover — maintenance mode

**Audience:** whoever works in `priam1247/zafar-backend` (FastAPI on Koyeb).
**Written:** 2026-12-31, after frontend PR #89 merged (`016fb4e`).
**Frontend side:** shipped and live on Cloudflare Workers (`zafar-frontend`),
serving `https://studymw.netlibrary.dpdns.org` from the static export in `web/`.
**Backend side:** this document is the to-do list. Nothing here requires a
frontend change if the contract below is honoured.

> **The one-sentence version:** the frontend now shows a beautiful full-page
> maintenance screen to everyone except the owner when `GET /site-config`
> returns `maintenance: true`, but that is a **UX gate, not a security
> boundary** — the API must enforce the same rule server-side, keep sign-in
> working, and let only `role = owner` through.

---

## 1. What already shipped (so you know what you are completing)

| Behaviour | Where in the frontend |
| :--- | :--- |
| Root gate around **every** route | `src/app/layout.tsx` → `MaintenanceGate` |
| Forced `GET /site-config` every 30s, on tab focus, on visibility change and on every client-side route change | `src/components/MaintenanceGate.tsx` |
| Cached config (`sessionStorage`, 60s) seeds the first render and survives network errors | `peekSiteConfig()` / `fetchSiteConfig(force)` in `src/lib/api.ts` |
| Full-page screen: "Sorry, the website is under maintenance" / "We'll be back soon", hope list, optional team note, **Check again**, **Sign in** | `src/components/MaintenanceScreen.tsx` + `.maint-*` in `src/app/globals.css` |
| Owner detection: `/admin/whoami` authoritative, JWT `role` claim only as fallback | `MaintenanceGate.check()` |
| Exempt auth routes (login stays open): `/login`, `/signup`, `/verify`, `/forgot-password` | `AUTH_ROUTES` in `MaintenanceGate.tsx` |
| After successful sign-in the app goes to `/home`; the gate swaps that page for the maintenance screen | `AuthScreen.tsx` → `router.replace(HOME_ROUTE)` |
| Owner keeps full access, with a quiet heads-up banner inside the app shell | `AppShell.tsx` |
| Demo sandbox persists Site settings so the toggle can be previewed locally | `src/lib/demo.ts` |
| Design + decision-flow diagrams | `docs/maintenance-design-diagram.svg`, `docs/maintenance-page-design.md` |

**What has NOT shipped: any server-side block.** Today anyone who calls the API
directly — curl, a script, an old tab that has not polled yet, or a client with
JavaScript disabled — can still list the library and download files during
maintenance. The frontend hides the buttons; your middleware must stop the
requests.

---

## 2. The contract the frontend already speaks (do not break it)

### 2.1 `GET /site-config` — public, unauthenticated

```json
{ "announcement": "", "maintenance": false, "featured": ["b1", "p1", "n1", "k1"] }
```

- **No `Authorization` header is sent.** Anything that requires a token here
  breaks the gate for signed-out users.
- Shape is `SiteConfig = { announcement?: string, maintenance?: boolean,
  featured?: string[] }`. Extra keys are tolerated; `maintenance` must be a real
  JSON boolean (`true`/`false`), not `"true"`, `1`, or a missing key when the
  owner just toggled it.
- The client uses an **8000 ms** timeout, and `fetchSiteConfig` only accepts a
  2xx response with parseable JSON. A `503`, a slow cold start, an HTML error
  page or a schema error returns `null` to the gate — which then keeps its last
  known config. In practice: tabs already on the maintenance page stay there,
  but tabs that never got a config do not enter maintenance. **This endpoint
  must be the most reliable route you have.**
- It is polled ~2×/minute per open tab (plus focus/visibility/route-change
  bursts). Serve it from one cached settings row, not from Drime, not from a
  joined user query. Do not put a tight per-IP rate limit on it; do not count it
  as a download or an auth event.
- Send `Cache-Control: no-store` (and no long `max-age`), and make sure no proxy
  caches it. A cached `maintenance: true` after you switch it off would leave
  students staring at the maintenance page.
- CORS must allow an unauthenticated cross-origin `GET` from
  `https://studymw.netlibrary.dpdns.org` (`ALLOWED_ORIGINS` on Koyeb). Expose
  `X-Error-Code` and `Retry-After` in `expose_headers` for the new errors below.

### 2.2 `GET /admin/settings` and `PATCH /admin/settings` — owner only

- `GET` answers
  `{announcement, maintenance, featured: [ids], limits: {papers, books, notes,
  marking_keys}}`.
- `PATCH` body from the Site settings form is **always**
  `{announcement, maintenance, featured}`, plus `limits` only when the owner
  edited a limit. Support any subset as documented in `docs/admin-portal.md`.
- The response is the settings object; the admin panel redraws from the API's
  answer. Keep the existing **422 `admin_featured_file_missing`** validation.
- Treat `maintenance` as a boolean explicitly (`bool(body.maintenance)` is fine
  for JSON booleans; do not use `if body.get("maintenance"):` in a way that
  ignores an explicit `false`).
- **`/site-config` and `/admin/settings` must be the same source of truth.**
  On PATCH, commit and invalidate the in-memory settings cache in the same
  request; the frontend's next 30s poll (or **Check again**) is the only way a
  student's open tab learns maintenance ended. A 5-minute settings cache means
  a 5-minute invisible delay.

### 2.3 `GET /admin/whoami` — the owner signal

- 200 with `{email, name, role}`; `role` is exactly `owner` | `editor` |
  `viewer`. **Any other status (403 for students, 503, network error) is treated
  as `null`** by `fetchAdminWhoami`, and the gate then falls back to the
  *unverified* JWT `role` claim.
- Role must come from the **user row**, not the token claim — the frontend
  decodes the JWT client-side and cannot verify it. A suspended admin or a
  demoted owner must lose access on the next request.
- The frontend caches this answer in `sessionStorage` for **5 minutes**, keyed by
  `sub` + query string. So a role change can take up to 5 minutes to reach the
  UI. **Server-side enforcement is therefore not optional.**
- Keep this route reachable during maintenance. If it answers 503 for an owner,
  the owner's UI may fall back to the JWT claim (usually fine) but a token
  without `role` would lock the owner out of turning maintenance off.

### 2.4 Everything else the frontend calls

`/health` · `/auth/login`, `/auth/register`, `/auth/google`, `/auth/verify`,
`/auth/resend`, `/auth/forgot-password`, `/auth/reset-password`,
`/auth/refresh`, `/auth/me`, `/auth/name`, `/auth/quota`, `/auth/logout` ·
`/drive/papers`, `/drive/categories`, `/drive/summary`, `/drive/thumbnail/…`,
`/drive/download/…`, `/drive/confirm/…`, `/drive/claim/…`, `/drive/refresh`,
`/drive/health` · `/requests`, `/reports` · `/admin/overview`, `/admin/users`,
`/admin/requests`, `/admin/reports`, `/admin/audit`, `/admin/ops`,
`/admin/export/…`, `/admin/broadcast-image`, `/admin/email-broadcast`.

Errors use the existing `APIError` shape (`{"detail": …}`) plus
`X-Error-Code`; `429` carries `Retry-After`. The frontend reads `X-Error-Code`
through `apiErrorFromResponse` and uses `Retry-After` in its copy.

---

## 3. P0 — implement the server-side maintenance gate

### 3.1 One middleware/dependency, one decision

Add a single ASGI/HTTP middleware (or a router-level dependency applied to every
router) in `main.py` that runs **before** the auth dependency, so an
unauthenticated blocked request gets the maintenance answer rather than a 401.
Sketch (adapt names to the backend's actual helpers):

```python
MAINTENANCE_ALWAYS_ALLOWED = (
    "/health", "/health/db", "/openapi.json", "/docs", "/site-config",
    "/admin/whoami",
)

def is_maintenance_exempt(path: str, method: str) -> bool:
    if method == "OPTIONS":                       # CORS preflight
        return True
    if path.startswith("/auth/"):                 # sign-in MUST keep working
        return True
    return any(path == p or path.startswith(p + "/") for p in MAINTENANCE_ALWAYS_ALLOWED)

async def maintenance_guard(request, call_next):
    if not is_maintenance_exempt(request.url.path, request.method):
        settings = await get_site_settings()      # cached single row, invalidated on PATCH
        if settings.maintenance:
            user = get_optional_user(request)     # verifies JWT, reads users.role from DB
            if not user or user.role != "owner":
                return JSONResponse(
                    status_code=503,
                    content={"detail": "Study Malawi is briefly in maintenance. We'll be back soon."},
                    headers={
                        "X-Error-Code": "maintenance_mode",
                        "Retry-After": "30",
                        "Cache-Control": "no-store",
                    },
                )
    return await call_next(request)
```

Make sure the `security_headers` middleware preserves these headers on the
early return. The `api_error_events` recorder should see these 503s like any
other error, but **do not** treat them as a service incident in the Operations
panel.

### 3.2 Why `503` + `X-Error-Code: maintenance_mode`

| Do not use | Because |
| :--- | :--- |
| `401` | `handleUnauthorized()` in the frontend clears the token and redirects to `/login` — you would sign the entire student body out. |
| `403` | Reads as "this session/account is not allowed" (suspended, unverified); the UI has copy for that, and `isRetryable` stops retrying. |
| `429` | The frontend has quota-specific copy (`limit_reached`) and a countdown. |
| `404` / empty `200` | The UI would print "No matches"/blank shelves, which is a lie about an outage. |
| `503` without a code | Indistinguishable from a Koyeb cold start in the Operations panel. |

`503` is already the status the frontend uses for "library is having a moment";
it is retryable in `withRetry` (one retry on library reads), and with
`X-Error-Code: maintenance_mode` it is greppable in logs. Add
`maintenance_mode` to the list of codes in your error-code documentation. The
frontend gate normally hides the UI before any of these requests happen, so
this response is a backstop for direct clients and stale tabs, not the primary
user experience.

### 3.3 Enforcement matrix while `maintenance = true`

| Route group | Anonymous | Student | Editor | Viewer | **Owner** |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET /site-config` | 200 | 200 | 200 | 200 | 200 |
| `GET /admin/whoami` | 401 | 403 | 200 `{role:"editor"}` | 200 `{role:"viewer"}` | 200 `{role:"owner"}` |
| `/auth/*` (all) | per normal rules | ✅ | ✅ | ✅ | ✅ |
| `/health`, `/health/db` | 200 | 200 | 200 | 200 | 200 |
| `GET/PATCH /admin/settings` | 401 | 403 | 503 | 503 | ✅ |
| Other `/admin/*` | 401 | 503 | 503 | 503 | ✅ |
| `/drive/*` (catalogue, download, confirm…) | 503 | 503 | 503 | 503 | ✅ |
| `/requests`, `/reports` | 503 | 503 | 503 | 503 | ✅ |

Two rules to pin down in tests:
- **Only `owner` bypasses.** `editor` and `viewer` are admins in the portal, but
  during maintenance they are blocked exactly like students. Do not use
  `is_admin()`/`role in ("owner","editor","viewer")` for this check.
- **Owner gets full access**, including `/admin/settings` — that is the off
  switch. If the owner is ever locked out, the only recovery is a DB/CLI edit.

### 3.4 Sign-in must keep working

The user-facing requirement is that people can still log in, then see the
maintenance page instead of `/home`. That means `/auth/login`, `/auth/register`,
`/auth/google`, OTP verification/resend, password reset, `/auth/refresh`,
`/auth/me`, `/auth/name`, `/auth/quota` and `/auth/logout` stay live. Do not
"helpfully" add maintenance enforcement inside the auth router. Google sign-in
needs `GOOGLE_CLIENT_ID` on Koyeb unchanged, and the owner TOTP step-up
(`admin_totp_required`) must stay — the owner's password alone should not be
able to flip maintenance.

### 3.5 Downloads: one honest limitation

`/drive/download/…` returns a short-lived signed URL on the separate
`download-proxy` Cloudflare Worker, which serves bytes from Drime. Once a ticket
exists, its link stays valid until its TTL — the maintenance middleware cannot
revoke an already-issued link. That is acceptable: the TTL is short and the
frontend gate hides the UI. If you need a hard stop, add a check in the proxy
worker (it is a separate deploy) or shorten the TTL during maintenance; do
**not** extend ticket lifetime, and do not leave a permanent unsigned link
fallback (see `docs/backend-changes.md` §1).

---

## 4. P1 — make the toggle trustworthy

1. **Single settings row / table** (e.g. `site_settings(id=1, announcement,
   maintenance, featured, limits, updated_at, updated_by)`), seeded by
   migration with `maintenance = 0`. `/site-config`, `GET /admin/settings` and
   `PATCH /admin/settings` all read/write it. No duplicate flag in env vars, no
   config file edited by hand on Koyeb.
2. **Instant propagation**: PATCH commits and invalidates the settings cache in
   the same request/transaction. A restart of Koyeb must not silently reset
   `maintenance` to false or leave it stuck on — persist it.
3. **Audit both transitions**: one `audit_log` row per maintenance change with
   `actor_user_id`, `actor_email`, `action` (`maintenance_on` /
   `maintenance_off`), `target` (`site_settings`), `detail` (previous → new,
   and the announcement text), inside the same transaction as the change.
   "Who turned it on and when" is the first question you will be asked.
4. **Announcement text**: during maintenance the frontend renders it as
   *"A note from the team"*, and the owner sees it as an in-app banner. Write
   it for students ("We're adding MSCE 2025 papers; back by 18:00 CAT"), keep
   it short (≤240 chars is plenty), and set it in the same PATCH as the toggle
   so students never see an empty note. Plain text only — the UI escapes it.
5. **Owner-only PATCH enforcement**: `PATCH /admin/settings` must check the DB
   role itself, including when called during maintenance. Keep the existing
   `limit_request(request, "admin", user.email, limit=60, window=60)` pattern.
6. **Role changes**: `PATCH /admin/users/{id}` `{role}` should invalidate the
   affected `/admin/whoami` server-side cache (if any) and keep the existing
   `409` guards (`last_owner`, `self_role_change`, `owner_mfa_not_enrolled`,
   `owner_account_suspended`). Never allow a token claim to grant `owner`.
7. **Do not rate-limit `/site-config` tightly.** If you add per-IP limits, keep
   them generous (≥120/min); every phone polls it every 30s.
8. **Cold starts**: Koyeb eco instances sleep. `/site-config` must answer
   within 8s even on a cold start; `ToastProvider` already sends a `/health`
   warm-up ping. Keep `/health` exempt.

---

## 5. P2 — tests, observability, rollout

### 5.1 Add to the backend test suite

- `test_maintenance_blocks_library_for_student`: enable maintenance, GET
  `/drive/papers` with a student token → 503 with
  `X-Error-Code: maintenance_mode`, `Retry-After`, `Cache-Control: no-store`.
- `test_maintenance_blocks_editor_and_viewer`: same call with editor and viewer
  tokens → 503 (this is the acceptance criterion most likely to be missed).
- `test_owner_keeps_full_access`: owner token → 200 on `/drive/papers`,
  `/admin/overview`, `GET /admin/settings`, `PATCH /admin/settings`.
- `test_auth_still_works`: `/auth/login`, `/auth/verify`, `/auth/refresh`,
  `/auth/me`, `/auth/logout` → unchanged statuses while maintenance is on.
- `test_public_routes_stay_public`: unauthenticated `/site-config`, `/health`,
  `OPTIONS` preflight → 200/204, no `Authorization` required.
- `test_patch_propagates_immediately`: PATCH `maintenance: true` → immediate
  `GET /site-config` returns `true`; PATCH `false` → `false`; audit row written
  for each transition.
- `test_role_from_row_not_claim`: forge/replay a token with a stale `owner`
  claim for a demoted user → 503.
- Run the whole existing suite (last recorded: 54 passed) plus these.

### 5.2 Live verification (after deploy)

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
done      # 503 503 503 200 (owner); the three 503s carry maintenance_mode

# 4. Sign-in still works
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$API/auth/login" \
  -d 'username=student@gmail.com&password=…'

# 5. Toggle off as owner; student tab recovers on its next 30s poll / Check again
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

### 5.3 Rollout order

1. Migration: settings row, `maintenance` default false; confirm
   `GET /site-config` still answers `{announcement, maintenance, featured}`.
2. Settings cache invalidation + owner-only PATCH + audit rows.
3. Maintenance middleware with the allowlist and `503`/`maintenance_mode`.
4. Tests (unit + live curl matrix) with maintenance **off** first, then on.
5. Deploy to Koyeb, verify `/health` and `/site-config`, then do a 60-second
   real toggle with the owner account and watch the student tab recover.
6. Monitor `api_error_events`: a wave of `503 maintenance_mode` is expected and
   should be labelled, not paged as an outage.

---

## 6. Contract freeze — what the frontend expects you NOT to change

- `GET /site-config` stays public, unauthenticated, fast, boolean `maintenance`,
  and may gain keys but must not lose `announcement` / `featured`.
- `/admin/whoami` keeps `{email, name, role}` with role strings `owner` |
  `editor` | `viewer`; 403 (not 503-with-role) for students.
- `PATCH /admin/settings` keeps accepting the current body and returning the
  settings object; the owner keeps the ability to turn maintenance off.
- `401` still means "token invalid/expired" only — never reuse it for
  maintenance.
- `ALLOWED_ORIGINS=https://studymw.netlibrary.dpdns.org` and the matching
  `GOOGLE_CLIENT_ID` on Koyeb stay as configured; `expose_headers` keeps
  `X-Error-Code` and `Retry-After` readable from the browser.
- Deploy target is **Cloudflare Workers Builds** for the site and **Koyeb** for
  the API. There is no Vercel deployment in this project.

If you keep those, **no frontend code, build or redeploy is needed** for the
backend half of maintenance mode.

---

## 7. Edge cases worth knowing

| Situation | What happens |
| :--- | :--- |
| `/site-config` times out or 503s | Frontend keeps its last known config (≤60s session cache). Tabs already on the maintenance page stay there; new tabs may not enter. High availability of this one route matters. |
| Owner PATCHes off, student tab still open | Returns to normal on the next 30s poll, on focus/visibility, on route change, or immediately via **Check again**. |
| Owner's role is demoted while maintenance is on | Backend must block the next request from the DB row; the frontend may still think it is owner for up to 5 minutes (whoami cache). |
| Editor with a forged `role: owner` JWT claim | Signature check rejects the token; if the backend ever trusts the claim, this is the bypass. Always read the row. |
| Someone disables JS / calls the API directly | This is exactly why §3 exists. The frontend gate is presentation only. |
| Owner's 2FA | TOTP step-up at login stays; do not add a "maintenance bypass" for passwords. |
| Sign-out during maintenance | `/auth/logout` stays allowed; after sign-out the visitor still sees the maintenance page and can sign in again. |
| Signed download links issued just before toggle | Remain valid until their short TTL. See §3.5. |
| Demo mode (`?demo=1`) | Frontend-only sandbox on localhost/`.e2b.app` preview hosts; never calls Koyeb. Ignore it in backend work. |

---

## Related internal docs

- [`maintenance-page-design.md`](maintenance-page-design.md) — frontend page layout, decision flow, file map.
- [`maintenance-design-diagram.svg`](maintenance-design-diagram.svg) — drawn wireframe + flow.
- [`admin-portal.md`](admin-portal.md) — full `/admin/*` contract, roles, audit, TOTP.
- [`deploy-cloudflare-koyeb.md`](deploy-cloudflare-koyeb.md) — origins, env vars, hosts.
- [`backend-changes.md`](backend-changes.md), [`backend-alignment.md`](backend-alignment.md) — historical backend to-do records (superseded sections marked).
