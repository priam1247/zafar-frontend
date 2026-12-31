# Deploying: Cloudflare for the Site, Koyeb for the API

Two hosts, two halves, one contract. This runbook covers how the Next.js 16 static export on Cloudflare Workers (`zafar-frontend`) connects to the FastAPI backend on Koyeb (`zafar-backend`) and the signed Drime download proxy (`download-proxy`). The library is Drime-only since backend PR #99 (the Google Drive path was deleted); the API's `/drive/*` URL prefix is kept.

| Component | Host | Serves |
| :--- | :--- | :--- |
| **Frontend** | Cloudflare Worker `zafar-frontend` (`https://studymw.netlibrary.dpdns.org`) | Pre-rendered static bundle in `./web` (`wrangler.jsonc`) |
| **Backend API** | Koyeb (`https://bloody-brigitta-ahzafar-de9b1709.koyeb.app`) | `/auth/*`, `/drive/*`, `/requests`, `/site-config`, `/admin/*`, `/health` (the client makes no `/reports` or `/admin/reports` request — the report feature was removed in PR #94) |
| **Download Proxy** | Cloudflare Worker `download-proxy` (`worker.js`) | Proxies short-lived HMAC-signed `/dl/drime/…` links to the Drime panel, which serves the bytes and claims the allowance |

---

## 1. Build & Cloudflare Configuration

- **Static export directory:** `./web` (`next.config.ts` sets `output: "export"` and `distDir: "web"`, and `wrangler.jsonc` points `assets.directory` to `"./web"`).
- **Rebuilding after editing `src/` or `public/`:**
  ```bash
  npm run typecheck
  npm run lint
  npm run build        # Cleans ./web, runs `next build`, verifies the export and the generated edge files
  npm test
  ```
  `npm run build` **builds** — it always regenerates `./web` from source, so a deploy can never upload a stale bundle. Commit the regenerated `./web` folder along with your source changes. GitHub Actions CI (`tests.yml`) snapshots the committed tree, rebuilds from source and compares **every file** (HTML, JS chunks, CSS, RSC payloads, edge assets), failing any PR where `./web` differs. `scripts/edge-config.mjs` is the single source for `public/_headers`, `public/_redirects` and `public/robots.txt`; `server.js` reads those files too.
- **Node.js version:** `22` (`.nvmrc` and `package.json` `engines.node >= 22.0.0`).
- **Build-time environment variables** (documented in `.env.example`, defaulted in `src/lib/api.ts`):
  - `NEXT_PUBLIC_API_BASE_URL=https://bloody-brigitta-ahzafar-de9b1709.koyeb.app`
  - `NEXT_PUBLIC_GOOGLE_CLIENT_ID=511934392016-ehg3o0pfejjr9qhavvhj1uoo3aoq7knm.apps.googleusercontent.com`
  - `NEXT_PUBLIC_SUPPORT_WHATSAPP=`

The browser talks directly to `DEFAULT_API_BASE_URL` over HTTPS CORS. Koyeb must therefore set:

```text
ALLOWED_ORIGINS=https://studymw.netlibrary.dpdns.org
```

(Exact origin, including `https://`, with no trailing slash.)

Koyeb must also set `DRIME_PROXY_BASE_URL` — required at startup since backend PR #99 deleted the Google Drive path. The old backend variables (`GOOGLE_SERVICE_ACCOUNT_JSON`, `DOWNLOAD_PROXY_BASE_URL`, and the `DRIVE_*` set) are gone and can be deleted from Koyeb.

Redeploy the download Worker from `zafar-backend`'s `cloudflare-worker/download-proxy/worker.js` whenever the backend changes the signed-URL scheme: it now needs only `PANEL_BASE_URL` + `ALLOWED_ORIGINS` (`GOOGLE_SERVICE_ACCOUNT_JSON` / `DL_SECRET` / `CLAIM_URL` are no longer used by it).

---

## 2. Google Sign-In Across Both Hosts

Study Malawi uses Google Identity Services' ID-token popup flow (**no client secret is ever used or stored**):

1. **Google Cloud Console** — Under *APIs & Services -> Credentials -> Web application*, list `https://studymw.netlibrary.dpdns.org` (and `http://localhost:3000` / `http://localhost:4173` for local testing) under **Authorised JavaScript origins**.
2. **Frontend (`src/lib/api.ts`)** — `GOOGLE_CLIENT_ID` holds the public `.apps.googleusercontent.com` client ID.
3. **Koyeb (`zafar-backend`)** — Set the exact same `GOOGLE_CLIENT_ID` in the Koyeb service environment and redeploy:
   ```text
   GOOGLE_CLIENT_ID=511934392016-ehg3o0pfejjr9qhavvhj1uoo3aoq7knm.apps.googleusercontent.com
   ```
   Until set, `POST /auth/google` returns `503` (`X-Error-Code: google_not_configured`) and `AuthScreen.tsx` displays a clear message instructing students to use email & password.

---

## 3. Verifying a Live Deployment

Run these read-only checks from any terminal after merging to `main`:

```bash
# 1. Confirm Koyeb API is awake
curl -s https://bloody-brigitta-ahzafar-de9b1709.koyeb.app/health
# -> {"status":"ok"}

# 2. Confirm domain root (/) and /login both serve real 200 Login HTML (never __next_error__)
curl -s https://studymw.netlibrary.dpdns.org/ | grep -o "Continue with Google"
curl -s https://studymw.netlibrary.dpdns.org/login | grep -o "Continue with Google"

# 3. Confirm legacy .html paths 301-redirect cleanly
curl -sI https://studymw.netlibrary.dpdns.org/register.html | head -n 5
```

---

## 4. Cloudflare & Koyeb Operational Notes

- **Keep Cloudflare Rocket Loader OFF:** Rocket Loader rewrites script execution order and can interfere with Google Identity Services and React hydration.
- **Edge Headers & Redirects:** `scripts/edge-config.mjs` generates `public/_headers`, `public/_redirects` and `public/robots.txt`; `npm run build` copies them into `web/` and checks the generated edge config (15 HTML routes + 6 edge assets; 115 committed files in total). Cloudflare Workers Static Assets enforces them (`no-cache` on HTML routes **and their trailing-slash variants**, `immutable` 1-year cache on `/_next/static/*`, `no-store` + `noindex` + `DENY` framing on `/admin`).
- **Koyeb Cold Starts & Timeouts:** Free/eco Koyeb instances sleep when idle. `ToastProvider.tsx` sends a non-blocking `/health` warm-up ping once per session, and `src/lib/api.ts` uses tiered timeouts (`15s` standard requests, `45s` + automatic retry for `/drive/papers` and `/drive/categories`, `60s` download ticket). Response bodies stay covered by the same timeout (see `settleFetchResponse`), so cold Drime library listings succeed without premature aborts or hung spinners.
