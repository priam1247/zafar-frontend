# STUDYMW Auth — Next.js + TypeScript + Tailwind CSS + Motion

A port of the STUDYMW authentication preview (**Login / Sign Up / Email
Verification / success states**) from a single-file HTML page to a production
Next.js app. Same visuals, same behavior, same accessibility guarantees —
now built on a real component architecture.

The original file is kept at `reference/STUDYMW_auth_preview.html` for
side-by-side comparison.

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
```

Production:

```bash
npm run build
npm start
```

Requires Node.js ≥ 20.9 (Next.js 16 requirement).

## Stack

| Layer    | Choice                                    |
| -------- | ----------------------------------------- |
| Framework| Next.js 16 (App Router, Turbopack)       |
| Language | TypeScript (strict)                       |
| Styling  | Tailwind CSS v4 (`@tailwindcss/postcss`)  |
| Motion   | Motion (`motion/react`, formerly Framer Motion) |

## Routes

| Route     | Original hash | Purpose                                          |
| --------- | ------------- | ------------------------------------------------ |
| `/`       | *(no hash)*   | Login screen directly — like opening the file     |
| `/login`  | `#/login`      | Login form (deep link)                           |
| `/signup` | `#/signup`     | Sign Up form (username + terms consent + hint)   |
| `/verify` | `#/verify`     | 6-digit OTP entry with 30 s resend countdown     |

The success state is a per-route client state (not deep-linkable, matching the
original). The email/username for the verification flow travel via
`sessionStorage` (`src/lib/pending-auth.ts`) — the same role the original's
`pendingEmail` variable played.

## Project structure

```
src/
├── app/
│   ├── layout.tsx        # Inter font, metadata, viewport/theme-color, ToastProvider
│   ├── template.tsx      # route enter animation (Motion) — the old fadeSlideUp
│   ├── globals.css       # Tailwind v4 @theme tokens, floating labels, focus rings
│   ├── page.tsx          # renders the Login screen (like the original file)
│   └── login|signup|verify/page.tsx
├── components/
│   ├── views/            # one client view per route (thin page.tsx wrappers)
│   ├── PreviewNav.tsx    # PREVIEW-ONLY screen switcher (remove in production)
│   ├── PhoneShell.tsx    # the phone-shaped container
│   ├── HeroHeader.tsx    # hero image header (next/image, priority)
│   ├── AuthScreen.tsx    # shared Login/Sign Up form + validation
│   ├── FloatingField.tsx # floating-label text field
│   ├── PasswordField.tsx # password field + visibility toggle + 8-char hint
│   ├── VerifyScreen.tsx  # OTP inputs, auto-advance/paste/auto-submit, shake
│   ├── SuccessScreen.tsx # authenticated state
│   └── ToastProvider.tsx # toast context + <MotionConfig reducedMotion="user">
└── lib/
    ├── pending-auth.ts   # sessionStorage bridge for the verify flow
    └── utils.ts          # cn() class joiner, wait() latency helper
```

## What changed vs. the single-file HTML (port notes)

- **Hero / sheet balance (feedback fix).** The original gave the hero only
  `30dvh` (mobile) / `280px` (desktop) — about a third of the screen — so the
  white form sheet dominated the page. Rebalanced per review: the hero now
  takes **`42dvh` on phones (~45%)** and **`min(350px, 45%)` of the frame on
  desktop**, and the form sheet was tightened slightly (button paddings,
  divider, footer rhythm).
- **Scroll containment.** The phone shell is now height-capped on phones
  (`min/max-h: calc(100dvh − 60px)`) and adapts to the window on desktop
  (`min(840px, 100dvh − 108px)`), so the page itself never scrolls: the hero
  stays pinned and only the form sheet scrolls internally — app-like. This
  required `min-h-0` on the screen wrappers so the sheet's `overflow-y-auto`
  can actually engage (the original never hit its own cap on mobile, so the
  page grew instead). On landscape phones (viewport height ≤ 500px) the hero
  caps at 200px to keep the form usable.
- **Hero asset.** Re-exported from the original embedded JPEG at full
  1280×853 resolution (was an 860×573 downscale) so it stays crisp behind
  `next/image` on high-DPI screens.
- **`devIndicators: false`** — the floating Next.js "N" dev badge overlapped
  the footer copy inside the mock-up; it is disabled.
- **CDN Tailwind → build-time Tailwind v4.** The palette is now real design
  tokens in `@theme` (`brand-900 #135166`, `brand-700 #16607A`,
  `brand-500 #1D7390`, `field #F7F7F5`, `line #E2E2DF`) instead of scattered
  arbitrary values. The 155° sky gradient stays in CSS for an exact angle
  match.
- **Hash "routing" → real routes.** `#/login | #/signup | #/verify` became
  `/login`, `/signup`, `/verify`, so browser back/forward, deep links and
  per-route code splitting work natively.
- **One mutable DOM → components.** Every screen is a component; show/hide via
  class toggles became conditional rendering.
- **CSS keyframes → Motion.** `fadeSlideUp` (route/template + success), the
  OTP error `shake` (via `useAnimationControls`, retriggers without
  remounting the inputs — no focus loss) and the toast opacity fade all run
  through Motion now.
- **`prefers-reduced-motion`** is respected twice: `MotionConfig
  reducedMotion="user"` for JS animations, a CSS media query for the label
  transitions — same as the original.
- **Embedded base64 image → `public/hero.webp`** (full 1280×853 export of the
  original embedded photo) served through `next/image`
  (lazy-optimized, priority on the LCP hero, deduplicated across routes).
- **Short-phone rule** `@media (max-height: 700px)` hides the Sign Up tagline
  via a Tailwind v4 custom variant: `short-screen:hidden`.
- **Kept 1:1 from the original:** all copy, validation rules and messages
  (username ≥ 3 chars `[a-zA-Z0-9_]`, email regex, password ≥ 8 chars, terms
  consent), simulated latencies (420 ms auth, 450 ms verify, 550 ms Google),
  toast texts, floating-label CSS, focus-visible outlines, safe-area
  insets, `enterkeyhint` labels and Enter-key field chaining, OTP
  auto-advance / backspace / paste / auto-submit, and the preview-only
  screen switcher. (Layout proportions changed only as documented above.)

## Previews of behavior (all simulated)

- Any valid email + password (≥ 8 chars) logs in; Sign Up sends you to
  `/verify`, where **any 6 digits** verify.
- "Continue with Google" simulates an OAuth PKCE round trip.
- Resend button counts down 30 s and re-enables.

## Production TODO

1. Remove `PreviewNav` (and its render in the three pages) — it is marked
   PREVIEW-ONLY, exactly like the original nav.
2. Replace the simulated handlers (`wait()` calls in `AuthScreen` /
   `VerifyScreen`) with real API routes or server actions.
3. Swap the `sessionStorage` hand-off for your auth provider's session once
   real endpoints exist.
