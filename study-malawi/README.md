# Study Malawi

Free books, notes, marking keys and past papers for Primary and Secondary school
students in Malawi — all in one place.

This repository holds the authentication flow and the materials dashboard:

- Sign in (the site opens straight here — no splash screen)
- Create an account (email + password only, with a live password-strength meter)
- Forgot password (never reveals whether an account exists)
- Dashboard — after signing in, students land on the materials catalogue:
  - Secondary school (main category): MSCE / JCE levels, every subject with
    books, notes, papers and marking keys
  - Primary school: one flat category
  - Search across every material, filter by type (Books / Notes / Papers /
    Marking keys) and level (MSCE / JCE)
  - Thumbnail covers per material

## Stack

- Next.js 16 (App Router) — written in TypeScript (`.tsx`)
- React 19
- lucide-react for all UI icons
- Custom flat brand mark: rising sun over an open book
- Design: Amrata palette, hero colour aquatic `#1cb5b0` on froth `#f8fcff`
  paper with blaqua `#013330` ink. Flat design: no gradients, no shadows.
  Dashboard: single accent colour (aquatic), single font (Public Sans).
- Thumbnails in `public/thumbs/` — a starter set of real Malawi textbook
  covers and MANEB past papers; add more per material as the library grows.

## Run it

```bash
bun install        # or: npm install
bun run dev        # or: npm run dev
```

Open http://localhost:3000.

```bash
bun run build      # production build (also type-checks the project)
bun run start      # serve the production build
```

## Notes

- The user store lives in memory on the server (demo only). Restarting the
  server clears accounts; swap `app/_store.ts` for a real database later.
- Google sign-in returns an honest 501 "not wired yet" response instead of a
  fake button that leads nowhere.
- Auth API routes live under `app/api/auth/` (sign-up, sign-in, me, sign-out,
  forgot, social).
- Mobile-first: the layout targets phones (single 480px column, safe-area
  padding, 16px inputs so iOS does not zoom on focus).
