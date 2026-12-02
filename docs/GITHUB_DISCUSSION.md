# Stitch Connect: Architecture Discussion

*A GitHub-ready summary for reviewers. It could be posted as a GitHub Discussion; nothing has been posted.*

**Date:** 2026-12-02 · **Status:** for review · **Source of truth:** `docs/PROJECT_DECISIONS.md`

## Context

Stitch Connect connects clients with tailors: discovery, chat, measurements and order tracking. Cameroon is the first market, and the UI is in English or French. It started as a Figma Make export: Next.js + Payload CMS on Figma Cloud, with a hand-written backend. The audit (`docs/audit/CODEBASE_AUDIT.md`) found critical security issues and a backend tied to the Figma platform. We are rebuilding on a free-tier stack and keeping the design.

## Decided direction (summary)

- **PWA first** (iPhone + Android from one link). An APK comes later via Trusted Web Activity.
- **Vite + React + TypeScript + Tailwind**, the same stack as the sibling `anthro-collect` project.
- **Cloudflare:** one Worker (app + `/api`), R2 files, Workers AI (order summary, EN↔FR translation), Turnstile.
- **Supabase (EU):** Auth with a hidden phone login id, Postgres with **row-level security on every table**, Realtime chat.
- **Phone + PIN.** The PIN is turned into a peppered password in the Worker; lockout and a generic error.
- **WhatsApp ownership check at $0:** the user sends a code to the business number.
- **Body M on the phone:** an engine slot. `estimate-v0` ships first; `bodym-r4` uses ONNX Runtime Web with the `anthro-output/1` contract. Photos never leave the phone.
- **Budget:** $0 target, $10/month ceiling.

## Questions for reviewers

1. **Auth design:** is a Worker-derived peppered password over Supabase password auth sound? Any pitfalls with refresh tokens and our 90-day inactivity revoke on the free tier?
2. **Inbound WhatsApp verification:** does Meta's test number accept inbound messages from allow-listed numbers (OPEN-04)? Any policy issue with "user sends code" flows?
3. **RLS testing:** is PGlite fidelity enough for Supabase-specific features (`auth.uid()`, Realtime authorisation)? Should we also run the Supabase CLI in CI?
4. **Workers AI:** which models give acceptable French extraction and EN↔FR translation within the free allowance? Fallback quality?
5. **On-device ML:** is ~30–35 MB first-use download and ONNX Runtime Web inference acceptable on low-end Android in Cameroon? WebGPU vs WASM?
6. **Data location:** is EU storage compatible with Cameroon's data-protection law (OPEN-03)?

## Trade-offs we accepted

| Choice | Benefit | Cost / risk |
|---|---|---|
| Free tiers only | $0 running cost | No SLA; no provider backups (own weekly backups); no cloud staging |
| PWA over native | One codebase, testable on iPhone | iPhone push only after Home Screen install; fewer native APIs |
| Short PINs | Usable without email | Mitigations required (lockout, Turnstile, pepper) |
| Workers AI | Same platform, free allowance | Quality below paid APIs; chat text processed by Cloudflare |
| Inbound WhatsApp check | Free | One extra tap; depends on Meta webhook uptime |

## Risks

- BodyM training data is **non-commercial**. `bodym-r4` is limited to non-commercial operation (AD-29).
- Model not yet validated on Cameroonian bodies. Values are labelled as estimates with error figures.
- Recycled phone numbers (residual risk, `SECURITY_SPEC.md` §6).
- Free-tier limits change. Figures marked ⚠ in the architecture are re-checked at setup.

---

## Proposed GitHub workflow

| GitHub feature | Used for | Conventions |
|---|---|---|
| **Issues** | One issue per feature (F#), defect (FB-xx, bug) or security finding | Labels: `feature`, `bug`, `security`, `body-m`, `decision-needed`, `M0`…`M9`. Security issues with exploit detail stay **private** (GitHub security advisories), not public issues |
| **Milestones** | M0…M9 from the roadmap | Each issue belongs to one milestone |
| **Pull requests** | One per feature/fix, from branch `f#-short-name` | Template sections: what changed · tests added and passing · security checklist (`SECURITY_SPEC.md` §7) · decisions needed · phone test script. Owner approval required; CI must pass; no direct pushes to `main` |
| **Discussions** | Architecture questions, and proposed decision changes before they become AD entries | Category "Decisions"; the outcome is copied into `PROJECT_DECISIONS.md` with a link |
| **Projects board** (optional) | Kanban per milestone | To do / Spec / In progress / Review / Done |
| **Security** | Dependabot alerts, secret scanning, private advisories | Enabled on the repo |

Nothing is published to GitHub (issues, discussions, settings) without the owner's explicit approval.
