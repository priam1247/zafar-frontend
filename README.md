<div align="center">

<img src="public/assets/img/icon.svg" alt="Study Malawi mark" width="76" height="76" />

# Study Malawi

**Free MSCE, JCE & PSLCE Past Papers, Marking Keys, Textbooks & Notes for Malawian Learners**

[![Live Site](https://img.shields.io/badge/Live-studymw.netlibrary.dpdns.org-013330?style=for-the-badge)](https://studymw.netlibrary.dpdns.org)
[![Next.js 16](https://img.shields.io/badge/Next.js-16_Static_Export-000000?style=for-the-badge&logo=nextdotjs)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-0C7570?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-1CB5B0?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers_Static_Assets-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/static-assets/)

</div>

---

## Overview

**Study Malawi** is an online study library built for Malawian secondary and primary learners. Every verified student account gets a free, fair daily download allowance across four dedicated shelves—**Books**, **Past Papers** (Secondary MSCE/JCE + Primary PSLCE), **Notes**, and **Marking Keys**—powered by a Next.js 16 static frontend on Cloudflare Workers and a FastAPI backend on Koyeb.

---

## Key Features

- **Modern Auth Flow** — Email & password sign-in, Google Identity Services (`Continue with Google` ID-token exchange), 6-digit OTP email verification with paste & auto-submit, password recovery, automatic TOTP 2FA challenge for owner accounts, silent 12h session renewal (`POST /auth/refresh`), and server-side token revocation on sign-out (`POST /auth/logout`).
- **Sorted Five-Section Library Catalogue** — Connected to the sorted Drime library hierarchy across **Past Papers** (`MSCE Maneb`, `MSCE Mock`, `JCE Maneb`, `JCE Mock`), **Primary** (`PSLC Maneb`), **Books** (`Form 1`–`Form 4`), **Notes** (15 subject folders), and **Marking Keys** (`MSCE Maneb`, `MK MSCE Mock`, `MK JCE`, `JCE Mock Exams`), with instant search, subfolder filter pills, and `X-Total-Count` totals.
- **Honest Daily Allowances** — Server-backed per-section limits (`GET /auth/quota`) that reset nightly at **02:00 Malawi time (`00:00 UTC`)**. Files are fetched through signed Drime download links and saved only after the response is validated, so a `429`/`403`/`502` shows the server's real message instead of saving an error page; the allowance is claimed when a transfer starts and retries on the same ticket are idempotent.
- **Account & Support** — Editable display name (`PATCH /auth/name`), local device download history scoped per account (`Settings`), live daily-limit table (`Help & FAQ`), and a missing-paper request form (`POST /requests`).
- **Role-Gated Admin Portal (`/admin`)** — Phone-first operational console for `owner`, `editor`, and `viewer` roles covering Overview KPIs, User & Role Management, Moderation Queues, Site Announcements/Maintenance, Security Audit Logs, Drime library health (`GET /drive/health`), and Signed CSV Exports.
- **Zero-Backend Preview Mode (`?demo=1`)** — Walk every auth screen, library shelf, quota state, and admin tab locally without credentials or network access. Preview mode is gated to `localhost`/`127.0.0.1` and `.e2b.app` preview hosts; on any other domain `?demo=1` is ignored and leftover demo tokens are purged, so real students never see fake data.

---

## Architecture & Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | Next.js 16 (App Router, `output: "export"`), React 19, TypeScript 5.9 | Pre-rendered static HTML/CSS/JS exported into `web/` |
| **Styling & Motion** | Tailwind CSS v4, Motion (`motion/react`), self-hosted Bricolage Grotesque + Public Sans | Flat Study Malawi system: froth canvas (`#f8fcff`), blaqua ink (`#013330`), aquatic accent (`#1cb5b0`), no gradients or shadows, label-over-input fields |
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
│   │   ├── dashboard/        # Past Papers shelf (/dashboard — Secondary & Primary)
│   │   ├── notes/            # Summary notes shelf (/notes)
│   │   ├── marking-keys/     # Marking keys shelf (/marking-keys)
│   │   ├── settings/         # Account & device history (/settings)
│   │   ├── help/             # Live quota FAQ & paper request form (/help)
│   │   └── admin/            # Role-gated Admin Portal (/admin)
│   ├── components/           # Shared UI shells, shelves, auth cards & modals
│   └── lib/                  # Koyeb API client, auth storage, demo mode & utilities
├── public/                   # Static icons, hero artwork, manifest, _headers, _redirects
├── web/                      # Compiled Next.js static export deployed by Cloudflare
├── study-malawi/             # Study Malawi design blueprint (read-only reference)
├── studymw-auth-next/        # Reference auth design & interaction prototype (frozen)
├── docs/                     # Cloudflare + Koyeb deployment & API contract runbooks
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
# Typecheck, export static bundle into ./web, and run verification tests
npm run typecheck
npm run build:next
npm test

# Serve ./web locally with clean URLs & legacy .html redirects (http://localhost:4173)
npm start
```

> **Tip:** On `localhost` / preview hosts, append `?demo=1` (e.g. `http://localhost:4173/login?demo=1` or `http://localhost:4173/admin?demo=1`) to preview every screen with realistic sample data, or `?api=http://localhost:8000` on `localhost` to test against a local FastAPI instance. Both overrides are ignored on production domains.

---

## Deployment

1. **Frontend (`Cloudflare Workers Builds`)** — Merging to `main` deploys the static bundle in `web/` to **`https://studymw.netlibrary.dpdns.org`** via `wrangler.jsonc`. Whenever you change files in `src/` or `public/`, run `npm run build:next` and commit the updated `web/` output.
2. **Backend (`Koyeb`)** — Ensure `ALLOWED_ORIGINS=https://studymw.netlibrary.dpdns.org` and matching `GOOGLE_CLIENT_ID` are configured on the FastAPI service. Full operational details live in [`docs/deploy-cloudflare-koyeb.md`](docs/deploy-cloudflare-koyeb.md) and [`docs/admin-portal.md`](docs/admin-portal.md).

---

## Security & Privacy Highlights

- **No Client Secrets in Repo** — Google Sign-In uses public ID-token verification (`POST /auth/google`); automated tests scan `src/` and `web/` to block any `GOCSPX-` secret or private key.
- **Locked Production API Origin** — The `?api=` override is strictly restricted to `localhost` / `127.0.0.1` so tokens can never be exfiltrated on production links.
- **Hardened Edge Headers** — `public/_headers` enforces `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Robots-Tag: noindex, nofollow` on `/admin`, and immutable caching on `/_next/static/*`.
