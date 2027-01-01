# Study Malawi — internal project guide

> Maintainer reference, moved out of the root README. This is a private
> production project, not an open-source repo; keep the implementation details
> here rather than on the public-facing surface.

## Overview

**Study Malawi** is an online study library built for Malawian secondary and primary learners. Every verified student account gets a free, fair daily download allowance across four dedicated shelves—**Books**, **Past Papers** (Secondary MSCE/JCE + Primary PSLCE), **Notes**, and **Marking Keys**—powered by a Next.js 16 static frontend on Cloudflare Workers and a FastAPI backend on Koyeb.

---

## Key Features

- **Modern Auth Flow** — Email & password sign-in, Google Identity Services (`Continue with Google` ID-token exchange; the GIS script loads when the sign-in page opens), 6-digit OTP email verification with paste & auto-submit, password recovery, automatic TOTP 2FA challenge for owner accounts, silent 12h session renewal (`POST /auth/refresh` in the last third of the token's life), and `POST /auth/logout` revocation. Local state clears immediately on sign-out; the UI distinguishes a confirmed all-device revocation from a local-only one.
- **One identity rule** — Sign-up and Settings share `normalizeDisplayName` / `displayNameError` (1–100 characters, spaces and Unicode allowed); success banners and prefill addresses are one-shot URL flags that are consumed and stripped, and pending verification/reset state is cleared on sign-out and identity change.
- **Sorted Five-Section Library Catalogue** — Connected to the sorted Drime library hierarchy across **Past Papers** (`MSCE Maneb`, `MSCE Mock`, `JCE Maneb`, `JCE Mock`), **Primary** (`PSLC Maneb`), **Books** (`Form 1`–`Form 4`), **Notes** (15 subject folders), and **Marking Keys** (`MSCE Maneb`, `MK MSCE Mock`, `MK JCE`, `JCE Mock Exams`), with instant search, subfolder filter pills, and `X-Total-Count` totals.
- **Honest Daily Allowances** — Server-backed per-section limits (`GET /auth/quota`) that reset nightly at **02:00 Malawi time (`00:00 UTC`)**. At zero remaining, Download is disabled with the reset time; otherwise the app requests a short-lived ticket and hands the signed Drime link to the browser's native download manager (no client-side integrity check). The panel claims the allowance when the first bytes are requested, so the app shows a short top-anchored, brand-aqua **"Downloading…"** popup with a busy indicator (no success claim; resume details live in Help & FAQ and Settings), re-reads the counter immediately and again after 2.5s/8s, on focus and on visibility change, shows a stale-data notice when the refresh fails, and keeps a 15-minute signed **Resume** link in Settings so an interrupted transfer does not need a new ticket. A live quota check runs before a ticket is created and again before the signed URL reaches the browser: at zero remaining it stops with the "Daily allowance reached" popup instead of opening the proxy's error page in a new tab and generating a false failed-download event. The daily allowance is the only gate: there is no one-download-at-a-time lock, so several files can be started together. Local history never claims a completed download: a file already requested on this device is indicated only by the "Download again" button, with no "Requested"/"Downloaded" badge. Wrong-shaped catalogue responses are retryable errors rather than empty shelves, and a failed quota refresh shows a stale-data notice.
- **Account & Support** — Editable display name (`PATCH /auth/name`), local device download history scoped per account (`Settings`), live daily-limit table (`Help & FAQ`), and a missing-paper request form (`POST /requests`). There is deliberately **no file-reporting feature**: no student report dialog, no `/reports` call and no admin report queue; the Requests moderation tab handles missing papers only.
- **Full-Page Maintenance Mode** — When the owner enables maintenance, everyone except the owner sees the same calm, hopeful full-page screen; sign-in stays available and lands on that screen instead of `/home`. The backend independently returns a `503` backstop for library/admin routes while keeping `/auth/*` live; the reconciled two-sided contract is in [`backend-maintenance-handover.md`](backend-maintenance-handover.md).
- **Role-Gated Admin Portal (`/admin`)** — Phone-first operational console for `owner`, `editor`, and `viewer` roles covering Overview KPIs, User & Role Management, the **Requests** moderation queue, Site Announcements/Maintenance, Security Audit Logs (most recent 50), Drime library health (`GET /drive/health`), and Signed CSV Exports (`POST /admin/export/{users|files}`). Overview reports downloads, genuine failures and quota refusals separately: `downloads.quota_refused_today` / `daily[].quota_refused` are excluded from `failed_today` / `failed` (backend PR #124).
- **New Year 2027 Home Animation** — A transparent, non-interactive canvas over the live `/home` shows automatic teal/orange/gold fireworks rotating through five burst styles plus a compact "Happy New Year / 2027" badge that pops into the real header on a 5-second cycle. There is no tap-to-launch and no click interception, so shelf links, header and tab bar are unaffected. Uses the self-hosted font, respects reduced motion, and is date-gated to the holiday window in Africa/Blantyre (`?newyear=1` forces a preview).
- **Zero-Backend Preview Mode (`?demo=1`)** — Walk every auth screen, library shelf, quota state, and admin tab locally without credentials or network access. The demo sandbox is a dynamically imported chunk, never part of a page's first load. Preview mode is gated to `localhost`/`127.0.0.1` and `.e2b.app` preview hosts; on any other domain `?demo=1` is ignored and leftover demo tokens are purged, so real students never see fake data.

---

## Architecture & Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | Next.js 16 (App Router, `output: "export"`), React 19, TypeScript 5.9 | Pre-rendered static HTML/CSS/JS exported into `web/` |
| **Styling & Motion** | Tailwind CSS v4, Motion (`motion/react`), self-hosted Bricolage Grotesque + Public Sans | Flat Study Malawi system: canvas (`#f4f5f3`), ink (`#171717`), aquatic accents (`#1d7390` / `#16607a`), no gradients or shadows, label-over-input fields |
| **Edge Hosting** | Cloudflare Workers Static Assets (`wrangler.jsonc` → `./web`) | Serves `https://studymw.netlibrary.dpdns.org` with `_headers` & `_redirects` |
| **Download Streamer** | Separate `download-proxy` Cloudflare Worker (`worker.js`, its own repo) | Proxies short-lived HMAC-signed `/dl/drime/…` links to the Drime panel, which serves the bytes and claims the allowance |
| **Backend API** | FastAPI on Koyeb | Auth, OTP verification, Google token verification, quotas, catalogue & admin routes |

---

## Repository Structure

```text
.
├── src/
│   ├── app/                  # Next.js 16 App Router pages & layouts
│   │   ├── (auth)/           # /, /login, /signup, /verify, /forgot-password
│   │   ├── home/             # Signed-in landing dashboard (/home)
│   │   ├── books/            # Textbooks shelf (/books)
│   │   ├── dashboard/        # Past Papers shelf (/dashboard)
│   │   ├── primary-papers/   # Primary PSLCE shelf (/primary-papers)
│   │   ├── notes/            # Summary notes shelf (/notes)
│   │   ├── marking-keys/     # Marking keys shelf (/marking-keys)
│   │   ├── settings/         # Account & device history (/settings)
│   │   ├── help/             # Live quota FAQ & paper request form (/help)
│   │   └── admin/            # Role-gated Admin Portal (/admin)
│   ├── components/           # Shared UI shells, shelves, auth cards & modals
│   └── lib/                  # Koyeb API client, auth storage, validation, demo mode
├── public/                   # Static icons, hero artwork, manifest, generated edge files
├── scripts/                  # Edge-config generator, export & freshness verifiers
├── web/                      # Compiled Next.js static export deployed by Cloudflare (115 files)
├── docs/                     # Deployment, admin contract, maintenance & audit records
│   └── archive/              # Historical backend records (not current state)
├── test/                     # Node ESM verification suite (routes, security, contracts)
├── server.js                 # Zero-dependency local static preview server (port 4173)
├── tools/make-icons.py       # Pillow generator for the favicon/PWA/OG icon set
└── wrangler.jsonc            # Cloudflare Workers Static Assets configuration
```

---

## Quick Start

**Prerequisites:** Node.js `>= 22` (`nvm use` reads `.nvmrc`).

```bash
# 1. Install dependencies
npm ci

# 2. Start the Next.js development server (http://localhost:3000)
npm run dev
```

### Build & Preview Static Export

```bash
# Typecheck, regenerate ./web (raw export + export verifier + edge-config check), and test
npm run typecheck
npm run build
npm test

# Serve ./web locally with clean URLs & legacy .html redirects (http://localhost:4173)
npm start
```

> **Tip:** On `localhost` / preview hosts, append `?demo=1` (e.g. `http://localhost:4173/login?demo=1` or `http://localhost:4173/admin?demo=1`) to preview every screen with realistic sample data, or `?api=http://localhost:8000` on `localhost` to test against a local FastAPI instance. Both overrides are ignored on production domains.

---

## Deployment

1. **Frontend (`Cloudflare Workers Builds`)** — Merging to `main` deploys the static bundle in `web/` to **`https://studymw.netlibrary.dpdns.org`** via `wrangler.jsonc`. Whenever you change files in `src/` or `public/`, run `npm run build` (regenerates all 115 files and checks the generated edge config) and commit the updated `web/` output; CI snapshots the committed tree, rebuilds from source and compares every file.
2. **Backend (`Koyeb`)** — Ensure `ALLOWED_ORIGINS=https://studymw.netlibrary.dpdns.org` and matching `GOOGLE_CLIENT_ID` are configured on the FastAPI service. Full operational details live in [`deploy-cloudflare-koyeb.md`](deploy-cloudflare-koyeb.md) and [`admin-portal.md`](admin-portal.md).

---

## Security & Privacy Highlights

- **No Client Secrets in Repo** — Google Sign-In uses public ID-token verification (`POST /auth/google`); automated tests scan `src/` and `web/` to block any `GOCSPX-` secret or private key.
- **Locked Production API Origin** — The `?api=` override is strictly restricted to `localhost` / `127.0.0.1` so tokens can never be exfiltrated on production links.
- **Accurate privacy copy** — the notice states that search terms are logged (not linked to the account), that Google's script loads when sign-in opens, that the profile is cached on the device, and that deletion needs the published support contact. No claim of an in-app self-service delete button or a file-reporting feature.
- **Hardened Edge Headers** — generated from `scripts/edge-config.mjs`: `X-Frame-Options: DENY` and a `Content-Security-Policy` with `frame-ancestors 'none'` on **every** route, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, HSTS, `Permissions-Policy`, `X-Robots-Tag: noindex, nofollow` on `/admin`, `Cache-Control: no-store` for the portal, `no-cache` for every HTML route, and immutable caching for `/_next/static/*`.

---

## Release gates

| Gate | What it proves |
| :--- | :--- |
| GitHub Actions `app` | `npm run typecheck`, `npm run lint`, a full-tree `./web` rebuild comparison, then `npm test` |
| Cloudflare Workers Builds | uploads the freshly committed `./web` static export |
| `npm run build` | regenerates `./web` from source and verifies the export **and** the generated edge files (`scripts/edge-config.mjs`) |

The Vercel PR status is intentionally ignored: the app deploys on Cloudflare.
`main` has no branch protection yet — enabling "Require status checks to pass"
for `app` is a GitHub-side setting (the current integration token cannot change
branch-protection rules), and is recommended so CI cannot be bypassed.

## Known backend-dependent work (frontend deliberately does not fake it)

- **Self-service account deletion**: contract in [`admin-portal.md`](admin-portal.md); Help & FAQ currently opens the configured support channel.
- **Broadcast idempotency / job status**: the owner panel now treats every failed send as "status unknown" and requires an explicit acknowledgement before another send; an `Idempotency-Key` plus `202` job polling belongs to the backend.
- **Admin paging**: moderation and audit lists show the first 50 with an honest notice; paging needs backend `offset`/total support.
- **Featured links by file ID** and **second-signup password handling** are backend contract changes; the frontend keeps raw-name queries and states the first-password rule plainly.
- **Audit findings outside this repo** — F-001–F-007, DB01–DB14, AU01/AU09/AU12, LB02/LB05–LB07/LB09 (rate limits, attempt budgets, migration safety, delivery-state truth, quota claim timing, panel error bodies, 14-day ranking, shared refresh timing) are backend work. The full frontend/backend split is recorded in [`audit-fix-phases.md`](audit-fix-phases.md).

Because this is a static export, `/` renders the public Login landing page on
first paint for crawlers and no-JS visitors; protected pages show a neutral
"Checking the library…" state until the site config is known, so closed-site
content cannot flash. `/` is intentionally covered by the maintenance gate so
signed-in and signed-out visitors see the same maintenance experience.
