# Stitch Connect: Discussion Log

Dated record of the owner's answers to day-to-day questions during building. Newest first. Significant technical decisions also get an `AD-xx` entry in `PROJECT_DECISIONS.md`; this log keeps the smaller answers and the context.

| Date | Topic | Answer / outcome | Where applied |
|---|---|---|---|
| 2026-12-04 | Setup | The owner linked the Supabase CLI (after re-logging in with the Stitch Connect account) and ran `db push --remote`: migration `20261202000000_m0_core` is live. Verified from outside with the publishable key: `profiles`, `consents` and `audit_log` all answer "permission denied" to anonymous requests (an unknown table answers "not found"). Wrangler logged in to Cloudflare. The PC blocks PowerShell scripts, so commands use `npx.cmd`/`npm.cmd`. Region is West EU (Ireland) | `docs/SETUP.md`, AD-11 |
| 2026-12-02 | Design fidelity | Owner: keep the carousel images on first arrival; the app must capture exactly what the Figma Make design captured. Recorded as AD-39: verbatim prototype CSS, same markup and assets, dev-only `/reference/` harness, side-by-side measurement for every ported screen. Splash + welcome ported in M0; the EN/FR pill on the photo is the only addition | `app/src/styles/stitchflow.css`, `app/src/features/welcome/`, `app/reference/` |
| 2026-12-02 | M0 build notes | Dev-only tools (vite-plugin-pwa → workbox-build → glob; wrangler → miniflare → ws) had high/moderate advisories. Fixed with npm `overrides` (`ws ^8.23.1`, `glob ^15` for workbox-build). The build was verified to work; `npm audit` reports 0. Fonts limited to Latin subsets (English + French). Vite pinned to an inline PostCSS config so the legacy root `postcss.config.mjs` is never used | `app/package.json`, `app/vite.config.ts`, `app/src/main.tsx` |
| 2026-12-02 | M0 spec | Approved. Layout `app/`, router wouter, Worker name `stitch-connect`. Owner asked for a stack section and a README | `docs/specs/features/M0-setup.md`, `README.md` |
| 2026-12-02 | Figma link | Kept live as a feedback channel, not shared publicly (AD-37) | Roadmap |
