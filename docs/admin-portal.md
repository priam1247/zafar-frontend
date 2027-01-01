# Admin portal — the contract the frontend already speaks

`web/admin.html` exists and is wired to the deployed admin API. Every number on
the page comes from the routes below: there is no invented production data, and
if `/admin/whoami` answers 404 the portal still shows *"The admin API isn't
deployed yet"* instead of guessing. Sample data exists only in the
`?demo=1` preview sandbox (`src/lib/demo.ts`, dynamically loaded on local and
`.e2b.app` preview hosts).

This is the contract the current frontend speaks; the maintenance half is
reconciled in [`backend-maintenance-handover.md`](backend-maintenance-handover.md).
Backend owners should also read [`audit-fix-phases.md`](audit-fix-phases.md) for
the findings that remain on the backend side.

## The shape of it

* One new router, `routers/admin.py`, mounted with `prefix="/admin"`.
* The **same JWT** students already get. The role lives on the user row, not in
  a second token system: `users.role` = `owner` | `editor` | `viewer` | `NULL`
  (a student).
* Every route re-checks the role. A role in a token is a claim; the row is the
  fact — and a suspended admin loses access on the next request, not on the next
  login.
* Errors use the existing `APIError` (`{"detail": …}` + `X-Error-Code`), and
  lists send `X-Total-Count` so the client can page without counting.
* Mutations are audited: `audit_log(id, at, actor_user_id, actor_email, action,
  target, detail)`.

## Routes

| Method | Path | Who | Body / query | Answer |
| --- | --- | --- | --- | --- |
| GET | `/admin/whoami` | any role | — | `{email, name, role}` |
| GET | `/admin/overview` | any role | `?days=14` | see below |
| GET | `/admin/users` | owner | `?q=&limit=25&offset=0` | `[{id,email,name,role,suspended,is_verified,signup_method,created_at,last_active_at,downloads}]` + `X-Total-Count` |
| POST | `/admin/users/{id}/suspend` | owner | `{suspended: bool, reason?}` | the user |
| POST | `/admin/users/{id}/reset-password` | owner | `{}` | `{sent: boolean}` — `false` on SMTP failure; the portal does not toast "Reset code sent" then |
| PATCH | `/admin/users/{id}` | owner | `{role}` | the user |
| DELETE | `/admin/users/{id}` | owner | — | `204` |
| GET | `/admin/requests` | owner, editor | `?status=open&limit=50` | `[{id,email,section,title,note,status,created_at}]` |
| PATCH | `/admin/requests/{id}` | owner, editor | `{status}` (`open`/`done`) | the row |
| GET | `/admin/settings` | owner | — | `{announcement, maintenance, featured: [ids], limits: {papers,books,notes,marking_keys}}` |
| PATCH | `/admin/settings` | owner | any subset of the above | the settings |
| GET | `/admin/audit` | owner | `?limit=50&offset=0` | `[{id,at,actor_email,action,target,detail}]` |
| GET | `/admin/ops` | owner | — | `{db:{kind,size_bytes?}, errors:[{at,route,status,count}], errors_today}` — **no storage, no backups** (see *Reconciled with the deployed API*) |
| POST | `/admin/export/{users\|files}` | owner | `{}` | `{url, expires_at}` — a **signed, short-lived** link |

### `/admin/overview`

```json
{
  "users": {"total": 0, "verified": 0, "new_today": 0},
  "downloads": {"today": 0, "total": 0, "failed_today": 0},
  "daily": [{"date": "2026-11-08", "signups": 3, "downloads": 12, "failed": 1}],
  "top_files": [{"id": "…", "name": "MSCE Maths 2023.pdf", "section": "papers", "downloads": 41}],
  "zero_result_searches": [{"q": "physics paper 2 2026", "count": 7}]
}
```

There is deliberately **no** `top_subjects`: the service has no trustworthy
subject field and will not derive one from file names.

`daily` is the whole window, oldest first, with zero-filled days — a chart that
silently skips quiet days lies about the shape of the week. Fields the API
cannot answer should be **omitted**, not zeroed: the page prints "—" for a
missing number and would print a false 0.

## What each number means

Nothing here should be guessed at request time; the cheap fix is to record it as
it happens.

| Number | Where it comes from |
| --- | --- |
| Signups per day | `users.created_at` |
| Sign-in method | a `signup_method` column written at register (`email`) and at `/auth/google` (`google`) |
| Last active | `users.last_active_at`, touched by `get_current_user` (one small UPDATE, not on every request — once a minute per user is enough) |
| Downloads / failures / quota refusals | the existing download rows and `/drive/claim/{token}` — a ticket never claimed (no bytes requested) charged nothing and is not a download. Backend PR #124 marks refused claims with `download_logs.quota_refused` and excludes them from `failed`, `failed_today` and `unclaimed`. `/admin/overview` now also returns `downloads.quota_refused_today` and `daily[].quota_refused`; existing keys keep their shape. The admin Overview tab shows all three numbers (downloads, genuine failures, refusals) and says refusals are not failures. |
| Top files | count by file id |
| Top subjects | the subject parsed from the file name/folder, or a `subject` column |
| Search terms / zero-result ranking | `search_log(q, results, at)` written by `/drive/papers` for **every non-blank `q`** (successful queries and later pages included), up to 300 characters and with no user ID attached. `overview.zero_result_searches` groups the rows where `results = 0` — that is the signal for what to upload next. The Privacy Policy now discloses the broader collection. A lifetime `count` plus `at`-on-repeat means the 14-day ranking can include older activity; bucketing by UTC day is backend work (LB01/LB02) |
| Storage | Drime quota from the API, or the sum of file sizes |
| Errors | grouped by route + status from the API's own error handler |

## Security

* **Roles**: owner (everything), editor (library + moderation, no users, no
  settings, no audit), viewer (read-only statistics). The frontend hides tabs it
  cannot use, but that is cosmetic: every route checks the role itself.
* **2FA for the owner**: TOTP (`pyotp`), enrolled once, required at login for
  `role = owner`. A password alone should not be able to delete every account.
* **Rate limits**: `limit_request(request, "admin", user.email, limit=60,
  window=60)` — per admin, not per IP, for the same reason the Google route is.
* **Audit**: every POST/PATCH/DELETE above writes one row inside the same
  transaction as the change, so a failed mutation leaves no log and a successful
  one cannot be forgotten.
* **No admin token in a URL**: exports return a signed link with a short expiry,
  the same pattern as `/drive/download/{id}`.
* **Bootstrap**: the first owner is set by a migration or a CLI
  (`python -m scripts.make_owner someone@gmail.com`), never by an HTTP route —
  a "first user becomes admin" rule is one race away from being a backdoor.

## Deploying it

1. `GOOGLE_CLIENT_ID` is unrelated to this, but `ADMIN_2FA_ISSUER` (e.g. `Study Malawi`)
   belongs in the environment if you add TOTP.
2. Mount the router in `main.py` next to the others.
3. If the routes are not ready, `GET /admin/whoami` answering **404** is already
   handled: the portal says the API isn't deployed. A partial deploy is worse
   than none — the page is written to survive it, but each tab will show its own
   error.

## Testing it against the real thing

```bash
# Not an admin: 403. Not signed in: 401. No router yet: 404.
curl -s -o /dev/null -w '%{http_code}\n' \
  -H "Authorization: Bearer $TOKEN" \
  https://bloody-brigitta-ahzafar-de9b1709.koyeb.app/admin/whoami
```

Then open `https://studymw.netlibrary.dpdns.org/admin` signed in as the owner.
The page is `noindex`, in `robots.txt` as `Disallow: /admin`, and `_headers`
sends `X-Robots-Tag: noindex` — it is a tool, not a page.

## Reconciled with the deployed API

The first draft of this contract was richer than the service that now exists.
Where they differ, the code follows the service, and the portal says what it
does not know instead of drawing a zero:

| Draft asked for | Deployed API | What the portal does |
| --- | --- | --- |
| `overview.top_subjects` | omitted on purpose — no reliable subject field | no card at all; an empty table would read as "nobody downloaded anything" |
| `ops.storage` (`driver`, `used_bytes`, `quota_bytes`) | not reported | KPI and note only when present, otherwise one sentence saying so |
| `ops.backups` | not reported | same |
| ops `db.size_bytes` | present only when the SQLite file is directly measurable | shows "size not reported" when it is not |
| role changes | `PATCH /admin/users/{id}` `{role}`; **409** with `owner_mfa_not_enrolled`, `owner_account_suspended`, `last_owner`, `self_role_change` | a `<select>` per row, each conflict translated into a sentence a person can act on |
| sign-in | optional `totp_code` on `POST /auth/login` (form field) and on the Google JSON body; **401 `admin_totp_required`**, **403 `admin_mfa_unavailable`** | the code field is hidden until the API asks, then revealed and focused; the Google token is resent with the code rather than showing a second popup |
| `GET /site-config` | `{announcement, maintenance, featured}` | announcement strip in the owner's maintenance heads-up, full-page maintenance screen for everyone except the owner (PR #89 — see [`backend-maintenance-handover.md`](backend-maintenance-handover.md)), `Featured` badge on the matching card |
| `PATCH /admin/settings` | also carries `limits`, and validates every featured id against the library (**422 `admin_featured_file_missing`**) | the panel redraws from the API's answer, and a save that fails says why |

Two knobs the portal reads and never writes: `/admin/audit` has no delete and
shows only the most recent 50 entries, and `POST /admin/export/{kind}` returns a
five-minute signed URL (`{url, expires_at}`) for **users** or **files** CSV.
Older audit entries are not loaded anywhere; the export is not an audit-log
archive.

## Where the requests come from

The moderation tab reads one queue, and students fill it from the app. The post
is authenticated with the ordinary student bearer token and attributed to that
account server-side — the client sends no email.

| Student action | Where | Request |
| --- | --- | --- |
| "I need a paper that isn't here" | Help & FAQ → *Request a paper, book or notes* (`/help#request`) | `POST /requests` `{section, title, note?}` |

The route is mounted at the **root of the API** (`routers/intake.py`), not under
`/admin`, and requires the ordinary student bearer token.

- `section` is a `Literal` of the library's folder keys — `papers`, `primary`,
  `books`, `notes`, `marking-keys` — so a request lands where the file will live.
  Anything else is a `422`.
- `title` is capped at **160** characters and `note` at **2000**; the form's
  `maxlength` is the API's own number, so the typing stops rather than the send
  failing. The model is `extra="forbid"`: an unexpected key is a `422`.
- `note` is optional and trimmed; a blank note is stored as none, and the client
  leaves the field out of the JSON rather than sending an empty string.
- **Rate limits, per account, not per IP:** 3 requests per 10 minutes. A `429`
  carries `Retry-After` and `X-Error-Code: rate_limited`; the app says "Try
  again in 2 minutes" rather than repeating the server's sentence.
- It answers `201` with `Cache-Control: no-store` (set in the router and in the
  `security_headers` middleware).
- Error codes the app maps: `rate_limited` (429), plus `email_not_verified` /
  `user_suspended` (403).
- A `401` never shows an error: it sends the student to sign in, because a
  submission has to belong to an account.
- Every submission is attributed to the account that sent it —
  `_actor_email()` writes the account's email (or `user:<id>` for a legacy row
  with none), never anything from the request body.
- Known gap on the server, not the client: the `api_error_events` recorder in
  `main.py` still watches only `/auth/`, `/drive/` and `/admin/`, so a 5xx on
  the intake is invisible in the portal's Operations panel.

**Deliberate product decision (merged in PR #94):** there is no
"report a broken file" feature. The student dialog, the admin report queue, its
demo mock and every related error code were removed from the client; the
frontend makes no `/reports` or `/admin/reports` requests. The backend may keep
its intake endpoint, but this client does not depend on it.

## Account deletion (backend work still required)

The Privacy Policy used to promise deletion "through the Help page" when no such
route existed. That claim was removed from the frontend. Help & FAQ has a
**Request account deletion** section that, when `NEXT_PUBLIC_SUPPORT_WHATSAPP`
is configured, opens a WhatsApp support chat with a ready-written request; when
the contact is unset (the current default in `.env.example`), the page says so
plainly instead of promising a channel. The owner action is recorded in the
audit log by the backend conventions above. There is deliberately no frontend
button that pretends to delete an account.

To make deletion self-service, the backend must add (and the frontend will then
call) a contract like:

| Step | Contract |
| :--- | :--- |
| Request | `DELETE /auth/me` with the ordinary student bearer token; owner/editor accounts require the existing TOTP challenge |
| Response | `202` with `{status: "scheduled", completes_at}`, or `409` with `X-Error-Code: deletion_pending` |
| Data | delete the user row, verification/reset codes, quota buckets, download events, intake submissions and the account-scoped admin audit references in one transaction |
| Audit | write an `account.deletion_requested` entry in the same transaction, with the actor's email and the request time |
| Safety | `/auth/logout`-style token revocation immediately; no `demo.*` token may reach the endpoint; rate-limit repeats |

Until that exists, the frontend must not claim an in-app deletion feature.
