# Stitch Connect

**Clients and tailors, together.** Stitch Connect helps people find a tailor near them, share their body measurements (typed, uploaded, or estimated from phone photos), chat in English or French, and follow their order until it is ready. Tailors get a workshop page, a client list with order details, and tools to measure walk-in clients.

First market: **Cameroon**. Interface: **English or French**. Sign-in: **phone number + PIN** (no email needed).

> **Status:** rebuilding. The original prototype was generated with Figma Make. The new app is being built in [`app/`](app/), milestone by milestone, following the approved documents in [`docs/`](docs/). Current milestone: **M0, setup and CI**.

## Stack

| Layer | Technology |
|---|---|
| App (phone + web) | React 19, TypeScript, Vite, Tailwind CSS, installable PWA, `wouter` router |
| Server code + hosting | One Cloudflare Worker (serves the app and `/api/*`) |
| Database + sign-in | Supabase: Postgres with row-level security, Auth, Realtime |
| Files | Cloudflare R2 (from M2) |
| AI (order summaries, EN↔FR translation) | Cloudflare Workers AI (from M3/M4) |
| On-phone measurement | MediaPipe estimate now; Body M (ONNX Runtime Web) later |
| Tests | Vitest, Testing Library, PGlite (database rules) |

The reasons for each choice are in [`docs/PROJECT_DECISIONS.md`](docs/PROJECT_DECISIONS.md).

## Repository layout

```
app/        the new Stitch Connect (all new work happens here)
docs/       governing documents: audit, product spec, architecture, decisions, security, tests, roadmap, legal drafts
.github/    CI (every pull request) and deploy (on merge to main, after approval)
src/, public/, package.json, AGENTS.md …   legacy Figma Make prototype, kept running as a feedback channel until the new app replaces it (AD-37)
```

## Running the new app locally

Requirements: Node.js 24+.

```bash
cd app
npm ci
npm run dev          # app at http://localhost:5173
npm test             # unit, component and Worker tests
npm run test:db      # database-rule tests (in memory, no real data)
npm run build        # production build into app/dist
npm run preview:worker   # build + run the Worker locally with wrangler
```

Account setup (Supabase, Cloudflare, GitHub) is described step by step in [`docs/SETUP.md`](docs/SETUP.md).

## Key documents

| Document | What it is |
|---|---|
| [`docs/PROJECT_DECISIONS.md`](docs/PROJECT_DECISIONS.md) | Source of truth for every technical decision (AD-xx) |
| [`docs/specs/PRODUCT_SPEC.md`](docs/specs/PRODUCT_SPEC.md) | What the product does, screen by screen |
| [`docs/architecture/TECHNICAL_ARCHITECTURE.md`](docs/architecture/TECHNICAL_ARCHITECTURE.md) | How it is built |
| [`docs/security/SECURITY_SPEC.md`](docs/security/SECURITY_SPEC.md) | Security controls and their tests |
| [`docs/testing/TEST_STRATEGY.md`](docs/testing/TEST_STRATEGY.md) | What is tested and how |
| [`docs/IMPLEMENTATION_ROADMAP.md`](docs/IMPLEMENTATION_ROADMAP.md) | Milestones M0–M9 |
| [`docs/specs/features/`](docs/specs/features/) | One approved spec per milestone/feature, written before its code |

## How work is done

Each feature has a short spec that the owner approves before any code is written. Each change arrives as a pull request with tests and a phone test script. CI must pass, and the owner approves the merge. Database changes reach production only after the owner says "approve db push".
