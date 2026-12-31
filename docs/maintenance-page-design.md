# Maintenance mode — frontend design & flow

> Internal design note. The owner toggles `maintenance` in Admin → Site
> settings (`PATCH /admin/settings`); the frontend reads it from
> `GET /site-config`. This repository owns **only the frontend behaviour** —
> there is no server-side block in this code (the backend enforces its own
> `503` backstop). The reconciled two-sided contract is in
> [`backend-maintenance-handover.md`](backend-maintenance-handover.md); a
> drawn version of the diagrams below is in
> [`maintenance-design-diagram.svg`](maintenance-design-diagram.svg).

## Layout diagram (mobile-first, 390 × 844 reference)

```text
┌──────────────────────────────────────────────┐  ← 100dvh, natural page scroll
│  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓  │
│  ▓  📖 Study Malawi                    ▓  │  hero: clamp(200px, 28dvh, 260px)
│  ▓  (library photo + dark scrim)       ▓  │  /hero.webp, object-fit: cover
│  ▓                                    ▓  │
│  ▓  We'll be back soon                 ▓  │  hero-title, 32–36px white bold
│  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓  │
│ ╭────────────────────────────────────────────╮ │  white sheet: -24px overlap,
│ │        ● MAINTENANCE IN PROGRESS           │ │  24px top radius,
│ │                                            │ │  24px 20px padding,
│ │            ╭──────────────╮                │ │  calc(28px + safe-area) bottom
│ │           ( ☀ over 📖 )   ✦               │ │  illustration 132px ring
│ │            ╰──────────────╯                │ │
│ │   Sorry, the website is under maintenance │ │  h2, display font
│ │   We're giving the library some care…      │ │  14px lead, 400px max
│ │   We will be back soon…                    │ │
│ │  ┌──────────────────────────────────────┐  │ │
│ │  │ A NOTE FROM THE TEAM  (optional)     │  │ │  owner announcement
│ │  └──────────────────────────────────────┘  │ │
│ │  ────────────────────────────────────────  │ │
│ │  ✓  Your daily download allowance is safe  │ │  hope list
│ │  ✓  Every book, paper and note stays…     │ │
│ │  ✓  Still free for every learner…         │ │
│ │  ────────────────────────────────────────  │ │
│ │      ⟳  Check again        (50px)          │ │  re-checks /site-config
│ │   Sign in is still available. Sign in →     │ │  /login stays reachable
│ │   Study Malawi · … Free, every day.        │ │  footer, margin-top: auto
│ ╰────────────────────────────────────────────╯ │
└──────────────────────────────────────────────┘
```

Design language: flat Study Malawi palette (blaqua ink `#135166`, aquatic
`#1d7390`, froth white sheet), self-hosted Bricolage Grotesque + Public Sans,
no shadows or decorative gradients on the card. The rising-sun-over-book mark
in the aqua ring is the "hope" motif; a single soft pulsing dot signals that
work is in progress. `@media (max-height: 700px)` compacts the hero and
illustration; `prefers-reduced-motion` disables the pulse.

## Decision flow

```text
                  GET /site-config (poll 60s, focus, visibility, route change)
                                 │
                    maintenance === false? ── yes ──▶ render normal route
                                 │ no
                    role === "owner"? ─────── yes ──▶ render normal route
                     (/admin/whoami only; no JWT fallback)  + quiet admin banner
                                 │ no
        path in { /login, /signup, /verify, /forgot-password }?
                    │ yes                         │ no
                    ▼                             ▼
        render auth route (sign-in works)   full-page MaintenanceScreen
                    │
        successful sign-in → /home → gate runs again → MaintenanceScreen
```

- **Everyone** except the owner sees the same full page: signed-in students,
  signed-out visitors, editors and viewers.
- **Login is never blocked.** Auth routes are exempt and the maintenance page
  links to `/login`; after signing in, a non-owner lands on `/home` and the gate
  swaps that page for the maintenance screen.
- **Owner keeps full access** to the library and the admin console, with an
  amber "Maintenance mode is active" heads-up inside `AppShell`.
- `AppShell` no longer renders its own student maintenance card; the root
  `MaintenanceGate` (in `app/layout.tsx`) owns the whole experience. Its check
  coalesces in-flight requests, skips hidden tabs, keeps the last known config
  on a network error, and treats any non-owner `/admin/whoami` result as a
  student — no unverified JWT `role` claim is used.

## Files

| File | Role |
| :--- | :--- |
| `src/components/MaintenanceGate.tsx` | Config polling, owner detection, route exemptions |
| `src/components/MaintenanceScreen.tsx` | Full-page UI, retry, sign-in link, optional team note |
| `src/app/layout.tsx` | Mounts the gate around every route |
| `src/lib/api.ts` | `peekSiteConfig()` / `fetchSiteConfig(force)`, `fetchAdminWhoami()` |
| `src/components/AppShell.tsx` | Heads-up banner (the owner is the only admin role that still reaches the shell) |
| `src/lib/navigation.ts` | Keeps demo preview params on internal links |
| `src/lib/demo.ts` | Persists the demo Site settings so `?demo=1` can preview it |
| `src/app/globals.css` | `.maint-*` design system |

## Previewing locally

The toggle lives in the admin console, and the demo `/admin/whoami` only
reports `owner` with `admin=1`, so previewing is a two-step flow:

1. `/admin?demo=1&admin=1` → **Site settings** → turn on **Maintenance mode**
   → **Save settings**. This owner view keeps full access. The saved value is
   kept in `localStorage` on the preview host.
2. Open `/?demo=1` (or `/home?demo=1`) in the same browser — no `admin=1`, so
   `/admin/whoami` returns 403 and the gate shows the student maintenance page.
   `/login?demo=1` always works; after a successful sign-in the user is sent
   to `/home` and sees the maintenance page instead of the home page.
3. Back in the owner tab, switch maintenance off and Save. The student tab
   returns to the site on its next 60s poll, on focus/visibility, or
   immediately on **Check again**.

For a direct look at the design on a local/preview host, open
`/?demo=1&maintenance=1` (or `/home?demo=1&maintenance=1`). It is a demo-only
visual override: `isDemoMode()` gates it to `localhost` / `.e2b.app` preview
hosts, the owner still bypasses it, and "Check again" clears it once the real
config reports maintenance is over. It has no effect on production.
