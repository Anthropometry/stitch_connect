# M0: Setup and CI

**Status:** approved by the owner, 2026-12-02 (Q1: `app/` folder · Q2: wouter · Q3: `stitch-connect`). Added on the owner's request: Stack section, root `README.md` <!-- draft | approved | built | verified — only the owner sets "approved" -->
**Milestone:** M0 (`docs/IMPLEMENTATION_ROADMAP.md`)
**Branch:** `m0-setup`
**Decisions it implements:** AD-04, AD-05, AD-06, AD-07, AD-09, AD-13, AD-24, AD-25, AD-37, AD-38

## Goal (one sentence)

Create the new Stitch Connect app skeleton (Vite + React PWA served by one Cloudflare Worker, connected to the new Supabase project) with the first secured database table, CI checks on every pull request, and a live `workers.dev` address that answers a health check. No user-facing features yet.

## Stack (from `TECHNICAL_ARCHITECTURE.md`)

| Layer | Technology |
|---|---|
| App (phone + web) | React 19, TypeScript 6, Vite 8, Tailwind CSS 4, installable PWA (`vite-plugin-pwa`), router `wouter`, English/French dictionaries |
| Server code + hosting | One Cloudflare Worker (`stitch-connect`) serving the app and `/api/*` |
| Database + sign-in | Supabase (Postgres with row-level security, Auth, Realtime), project `ntrcppaqtisomiwteycd` |
| Files (from M2) | Cloudflare R2 |
| AI (from M3/M4) | Cloudflare Workers AI |
| On-phone ML (M5/M8) | MediaPipe (estimate-v0), ONNX Runtime Web (Body M) |
| Tests | Vitest, Testing Library, PGlite (database rules) |
| Quality gates | ESLint, TypeScript, `npm audit`, gitleaks, GitHub Actions |

## What the owner sees at the end

- A pull request on GitHub where all checks run (typecheck, lint, tests, database rule tests, audit, secret scan, build).
- A live address `https://stitch-connect.<your-subdomain>.workers.dev` showing a placeholder home screen in the Stitch Connect design (logo, colours, fonts), in English or French, and `/api/health` returning `{"ok":true}`.
- `docs/SETUP.md`: step-by-step account setup, written so it can be repeated.

## Repository layout (open question Q1)

The new app is built **in an `app/` folder** of this repository. The Figma code at the root stays untouched until the new app replaces it (AD-37):

```
stitch_connect/
├── app/                     ← new Stitch Connect (everything in M0 goes here)
│   ├── src/                 React app: features/, i18n/ (en.ts, fr.ts), lib/, styles/
│   ├── worker/              Cloudflare Worker: index.ts, routes/, lib/
│   ├── supabase/            migrations/, tests/ (RLS), config.toml
│   ├── public/              icons, self-hosted fonts, brand images (copied from the Figma version)
│   ├── package.json, package-lock.json, vite.config.ts, wrangler.jsonc, tsconfig*.json, eslint.config.js
│   └── CLAUDE.md            short pointer: read docs/ first, then the feature spec
├── docs/                    (unchanged location)
├── .github/workflows/       ci.yml, deploy.yml (run inside app/)
├── CLAUDE.md                updated: points to docs/ and app/; says AGENTS.md applies only to the legacy Figma code
└── (Figma code: src/, public/, package.json, AGENTS.md … unchanged)
```

## Deliverables

| # | Item | Detail |
|---|---|---|
| 1 | App skeleton | Vite 8 + React 19 + TypeScript 6 + Tailwind 4 + `vite-plugin-pwa`. Brand tokens from the Figma version (colours `#39251f`, `#5a3e33`, `#f6f1ea`, `#af9678`…; DM Serif Display + Manrope, **self-hosted**). A placeholder home screen with the logo |
| 2 | Router | One small router dependency (choice in the dependency table), with routes `/` and `/*` → not-found |
| 3 | Languages | `src/i18n/en.ts` and `fr.ts` with typed keys; a test fails if a key is missing in either language; a language switcher on the placeholder screen |
| 4 | Worker | `worker/index.ts`: serves the built app; `/api/health`; **security headers on every response** (SEC-20); request-size cap and JSON helpers for later routes |
| 5 | Supabase | `supabase/` linked to project `ntrcppaqtisomiwteycd`. **First migration:** `profiles` (id, phone, name, is_client, is_tailor, ui_language, unit, timestamps), `consents` (kind, version, granted_at) and `audit_log`, all with **RLS enabled, default deny**, and policies "own row only" for profiles and consents. Applied to production **only after you say "approve db push"** |
| 6 | Database tests | PGlite runs the migrations in CI; tests prove: anonymous cannot read profiles; user A cannot read or change user B; no table exists without RLS (T-SEC-01 starter) |
| 7 | Tests and lint | Vitest (unit + component), Worker tests, ESLint with a rule forbidding `dangerouslySetInnerHTML` |
| 8 | CI | `.github/workflows/ci.yml` on every PR: `npm ci`, typecheck, lint, tests, database tests, `npm audit --audit-level=high`, gitleaks secret scan, build |
| 9 | Deploy | `.github/workflows/deploy.yml`: on merge to `main`, after CI passes → `wrangler deploy`. Uses a Cloudflare API token stored as a **GitHub secret** (you create it; step in SETUP.md) |
| 10 | Docs | **Root `README.md`** (what the project is, stack, folder layout, how to run, where the documents are); `docs/SETUP.md`; `app/CLAUDE.md`; root `CLAUDE.md` updated; `docs/DISCUSSION.md` started (dated log for day-to-day questions, as in anthro-collect) |

## Dependencies to approve

Versions follow anthro-collect where it uses the same package.

| Package | Why |
|---|---|
| `react`, `react-dom` | UI |
| `@supabase/supabase-js` | Database, sign-in, realtime |
| `wouter` | Router: about 2 KB with no dependencies. Alternative: `react-router` (larger, more features). **Recommended: wouter** |
| Dev: `vite`, `@vitejs/plugin-react`, `typescript`, `tailwindcss`, `@tailwindcss/vite`, `vite-plugin-pwa` | Build |
| Dev: `vitest`, `@vitest/coverage-v8`, `@testing-library/react`, `@testing-library/dom`, `jsdom` | Tests |
| Dev: `@electric-sql/pglite` | Database rule tests without a real database |
| Dev: `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `globals` | Lint |
| Dev: `wrangler`, `@cloudflare/workers-types` | Worker build and dev. Worker tests run in Vitest's Node environment, as in anthro-collect, so `@cloudflare/vitest-pool-workers` is not needed |
| Dev: `supabase` (CLI) | Migrations |
| Fonts: `@fontsource/dm-serif-display`, `@fontsource/manrope` | Self-hosted fonts (no Google request) |

Package manager: **npm** (as anthro-collect; `npm ci` in CI).

## What the owner does (written out step by step in SETUP.md)

1. **Supabase:** confirm the project's region is in Europe (Frankfurt or London). Dashboard → Settings → API: copy the **Project URL** and the **publishable key** into chat or straight into `app/wrangler.jsonc`. Both are public by design. **Never share the secret (service-role) key or the database password in chat.** For migrations, run `npx supabase login` and `npx supabase link --project-ref ntrcppaqtisomiwteycd` yourself (it asks for the database password locally).
2. **Cloudflare:** run `npx wrangler login` once on your PC. Create an API token (template "Edit Cloudflare Workers") and add it to GitHub → repo → Settings → Secrets → Actions as `CLOUDFLARE_API_TOKEN`, with `CLOUDFLARE_ACCOUNT_ID` next to it.
3. **GitHub:** turn on branch protection for `main` (require pull request and passing checks).
4. Say **"approve db push"** when the first migration is ready.

## Acceptance criteria (testable)

- [ ] `npm ci && npm run typecheck && npm run lint && npm test && npm run test:db && npm run build` pass locally and in CI on the M0 pull request.
- [ ] The CI run shows the audit and secret-scan steps passing.
- [ ] A query in the database tests lists **zero tables without RLS**. The deny tests pass (anonymous cannot read; user A cannot read or change user B).
- [ ] After merge and deploy: `GET /api/health` returns 200 `{"ok":true}`. Response headers include CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` and `frame-ancestors 'none'` (automated test + one manual check).
- [ ] The home placeholder renders in English and French. A missing translation key fails a test.
- [ ] The production bundle and repo contain no secret keys (gitleaks + a bundle grep for `service_role`/`sb_secret`).
- [ ] The Figma code at the repository root is byte-for-byte unchanged (`git diff` shows changes only under `app/`, `.github/`, `docs/`, `CLAUDE.md`).
- [ ] The production database has the migration applied only after "approve db push".

## Security requirements

SEC-01 (RLS on every table), SEC-20 (headers), SEC-21 (no secret key in the bundle), SEC-30/31/32 (lockfile, audit, secret scan), SEC-33 (actions pinned), SEC-73 (deploy only from CI on `main`).

## Tests to write

- `src/i18n/i18n.test.ts`: key parity between `en` and `fr`.
- `src/App.test.tsx`: renders, switches language.
- `worker/index.test.ts`: health route; headers on HTML and API responses; oversized body → 413; unknown `/api` route → 404 JSON.
- `supabase/tests/rls.test.ts`: RLS present on all tables; deny matrix for `profiles`, `consents`, `audit_log`.

## Open questions for the owner

- **Q1 (layout):** Is your live Figma Make file **connected to this GitHub repository** (Figma's "Use Git with Figma Make")? If yes, building in `app/` keeps the Figma version working; replacing the root would break it. If no, either layout works. **Recommendation: `app/` folder either way**, so the feedback channel is never at risk. The root Figma code is removed at M7.
- **Q2:** Router: wouter (recommended) or react-router?
- **Q3:** Worker name and address: `stitch-connect` → `stitch-connect.<your-subdomain>.workers.dev`. OK?

## Addendum (owner request, 2026-12-02): design fidelity, AD-39

The invented placeholder home screen is replaced by the prototype's **splash** and **welcome screen with the photo carousel**, ported exactly:

- The prototype's stylesheet is copied verbatim to `app/src/styles/stitchflow.css`.
- Same markup and class names; the five carousel photos and both logos copied byte for byte (the light logo was extracted from the prototype's embedded image).
- Splash 1.7 s; 4.5 s per photo; pauses when hidden; dots jump to a photo; captions and alt text word for word.
- **One deliberate addition:** the EN/FR choice as a small pill on the photo's top-right corner (AD-07). The body below the photo is unchanged.
- "Create an account" and "Sign in" lead to a short "coming in the next update" screen until M1.
- **Verification:**
  - A dev-only `/reference/` page renders the original prototype component for comparison.
  - At 375 × 812, the positions of the photo, logo, caption, dots, title and both buttons, the page height (819 px) and the splash logo all match the prototype exactly, measured in the browser.
  - Tests cover the carousel's order, timing, wrap-around, dots, pausing and French.
- The carousel photos are cached for offline use (first install about 1.1 MB).

## Out of scope for M0

Sign-in, WhatsApp, any user data screens, R2 buckets (created in M2/M3), Turnstile (M1).
