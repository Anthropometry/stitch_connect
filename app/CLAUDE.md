# Stitch Connect app: working rules

This folder is the new Stitch Connect app. Before any task:

1. Read `../docs/PROJECT_DECISIONS.md`, the source of truth, and the feature spec for the task in `../docs/specs/features/`. No code without an approved spec.
2. Follow `../docs/security/SECURITY_SPEC.md` (release checklist §7) and `../docs/testing/TEST_STRATEGY.md`. A feature is done only when its tests pass.
3. Stack: Vite + React + TS + Tailwind PWA, `wouter`, one Cloudflare Worker (`worker/`), Supabase with RLS on every table (`supabase/`). Do not add dependencies or services without a decision entry.
4. Never put secrets in code, config, docs or chat. Never log phone numbers, PINs, codes, tokens or message text.
5. Database migrations reach production only after the owner says "approve db push". Never push to GitHub without the owner's explicit approval.
6. Every interface text goes in `src/i18n/en.ts` and `fr.ts`.
7. Do not write your own opinions into product or legal documents. Record the owner's decisions as stated. Raise concerns in chat.

The legacy Figma Make code at the repository root (`../src`, `../AGENTS.md`) is not part of this app. Its rules do not apply here.

Checks: `npm run typecheck && npm run lint && npm test && npm run test:db && npm run build`.
