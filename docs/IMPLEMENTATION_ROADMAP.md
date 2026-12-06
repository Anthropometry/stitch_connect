# Stitch Connect: Implementation Roadmap

| | |
|---|---|
| **Status** | **v1.0: APPROVED by owner on 2026-12-02** |
| **Date** | 2026-12-02 |
| **Governed by** | `PROJECT_DECISIONS.md`, `PRODUCT_SPEC.md` v1.0, `TECHNICAL_ARCHITECTURE.md` v1.0, `SECURITY_SPEC.md`, `TEST_STRATEGY.md` |

## How work proceeds

These rules come from the owner's brief and the anthro-collect way of working.

1. **No milestone starts** until the governing documents are approved: audit ✅, product spec ✅, architecture ✅, decisions ✅ (living), security spec, test strategy and this roadmap.
2. **Each feature gets a short spec first** (`specs/F#-name.md`): goal, screens, data, acceptance criteria, security requirements, tests and open questions. The owner approves it, and only then is code written.
3. **One pull request per feature.** CI must be green. The PR includes a numbered phone test script, which the owner runs and then says "merge".
4. **Database changes** are applied to production only after the owner says **"approve db push"**.
5. After each feature, report:
   - what changed;
   - tests added and passing;
   - security checks done;
   - decisions needed;
   - what to test on the phone.
6. Any discovery that conflicts with an approved decision becomes a **proposed** entry in `PROJECT_DECISIONS.md` before work continues.
7. **No prototype detail is missed** (owner, 2026-12-05): each milestone spec lists its items from `specs/PROTOTYPE_INVENTORY.md`, and the milestone is finished only when they are ticked or changed by a recorded owner decision.

---

## Milestones

```
M0 Setup ─► M1 Identity ─► M2 Workshop & discovery ─► M3 Messaging ─► M4 Measurements & orders
                                                                          │
                                       M5 Camera (estimate-v0) ◄──────────┘
                                                │
                          M6 Admin, moderation & privacy ─► M7 Beta hardening & launch readiness ─► M9 APK
M8 Body M r4 engine: separate track, starts when the model is delivered and M5 is done
```

### Now, before M0 (owner actions, no code)

- [x] ~~Restrict the Figma-hosted version~~: the owner keeps it as a feedback channel, not shared publicly (AD-37).
- [x] Supabase project created (`ntrcppaqtisomiwteycd`); the owner's Cloudflare account will be used (AD-38).
- [ ] **Meta test number access** (needed in M1, not M0). Claude writes a step-by-step guide in M0. The owner enters every credential directly into the dashboards or the Worker secret store, never into chat.

### M0: Setup and CI ✅ (done 2026-12-05: PR #1 merged, deployed to stitch-connect.patience-sombang.workers.dev)

**Depends on:** approval of this roadmap.

**Deliverables:**

- New app skeleton in this repo: Vite + React + TS + Tailwind PWA, Worker, `wrangler.toml`. Figma/Next/Payload code is removed from the working tree (kept in git history at `1198c37`).
- Brand tokens and self-hosted fonts.
- Router and EN/FR dictionary scaffold.
- First migration: `profiles`, `consents`, `audit_log`, with **RLS and deny tests**.
- CI (typecheck, lint, Vitest, PGlite RLS tests, Worker tests, npm audit, gitleaks, build). Deploy workflow behind owner approval.
- `/api/health`; security headers.
- `CLAUDE.md`/`POLICY.md` rewritten for the new stack. `DISCUSSION.md` started.
- Setup guide: `docs/SETUP.md` (accounts, secrets, Meta webhook).

**Acceptance:**

- A pull request shows all checks running.
- The live `workers.dev` URL returns health OK with grade-A headers.
- The RLS deny tests pass.
- No secret appears in the repo or bundle.

### M1: Identity and account ✅ (done 2026-12-05: PRs #2–#4 merged and deployed; WhatsApp check on hold, AD-41)

> **WhatsApp check on hold (AD-41):** M1 runs with open sign-up ("not verified" numbers); forgot PIN and change number paused. **Switch the check back on (`PHONE_CHECK = "whatsapp"`) before the product goes to other testers**, at the latest before M7.

**Depends on:** M0.

**Features:**

| Feature | Covers |
|---|---|
| F1 | Sign-up with WhatsApp ownership check (inbound, AD-16) |
| F2 | Sign-in with lockout, Turnstile and the generic error |
| F3 | Forgot PIN; change number (PIN + code) |
| F4 | Language picker (EN/FR), Cameroon default, **"I have read the Privacy Policy and Terms of Use" checkbox (not pre-ticked); Continue only when ticked; Exit option** (AD-34) |
| F5 | Profile (save feedback, location completion, roles client/tailor, cm/in, age range) |
| F6 | Delete account (core) |

**Acceptance:**

- T-F-01…07 and T-F-22 (core) pass.
- T-SEC-10…16 pass.
- The owner signs up on their iPhone using the Meta test number.

### M2: Workshop and discovery ✅ (done 2026-12-06: PR #6 merged and deployed)

**Depends on:** M1.

**Features:**

- F7: tailor profile and cover.
- F8: pieces with **three shelves**, front/back photos, garment type, edit, sold-per-size, **XS–XL size tags** (the tailor picks sizes; the measurements come from the built-in standard US size chart, AD-33).
- F9: public R2 uploads with magic-byte checks.
- F10: browse before sign-up.
- F11: proximity ranking (city → country → continent → world) and search.

**Owner actions (step by step in `docs/SETUP.md` §5):**

- [ ] Create R2 bucket `sc-public` (Western Europe, public access off). Stop and tell Claude if Cloudflare asks for a payment method.
- [ ] "approve db push" for the grants fix and `m2_workshop` migrations.

**Acceptance:**

- T-F-08…13 pass (classifier warning comes in M6).
- T-SEC-52 and T-SEC-03 for public media pass.

### M3: Messaging

**Depends on:** M2.

**Features:**

- F12: conversations and Realtime chat.
- F13: private files, in-app viewer, voice notes.
- F14: piece references.
- F15: push notifications.
- F16: EN↔FR translation (Workers AI + cache).
- F17: archive/search; deleted-counterpart behaviour.

**Acceptance:**

- T-F-14, T-F-15, T-F-22 (chat side) and T-F-23 pass.
- T-SEC-03/06 pass for private files.

### M4: Measurements and orders

**Depends on:** M3.

**Features:**

- F18: **measurement catalogue = `anthro-output/1` codes**; manual entry, upload, share and un-share.
- F19: tailor-taken measurements (visible to the client), private notes.
- F20: walk-ins with consent, **invites**, claim review.
- F21: **multiple orders** per pair: status, deadline, price agreed, deposit, reference image.
- F22: order summary (Workers AI + French keyword rules, "automatic" label).
- F23: clients list with permanent search.
- F24: **best-fit size highlight** using saved measurements.

**Acceptance:**

- T-F-12 (best-fit), T-F-16…21 pass.
- T-SEC-04/05/53 pass.

### M5: Camera measurement (estimate-v0)

**Depends on:** M4.

**Features:**

- F25: `MeasurementEngine` slot.
- F26: capture flow in the **BodyM pose** with **front, side and back** photos (AD-31), plus height kind, optional weight, age range and tilt.
- F27: `estimate-v0` (self-hosted MediaPipe) returning `anthro-output/1`.
- F28: result screens for all four states; quality, errors and the model's warnings shown as returned (no app-added population warning, AD-32).
- F29: PDF export.
- F29b: "Keep my photos" agreement, on-phone face hiding (shared with anthro-collect), upload to `sc-research`, deletion with the account (AD-36).

**Acceptance:**

- T-BM-01, 03, 04, 05, 07, 08 and 10 pass.
- The owner measures on their iPhone; a tester measures on Android.

### M6: Admin, moderation and privacy completion

**Depends on:** M5 (can overlap).

**Features:**

- F30: reports, and block user.
- F31: admin screens (hide listing, suspend, counts, WhatsApp status).
- F32: on-phone clothing classifier warning plus a review queue.
- F33: data export.
- F34: deletion cron, file cleanup and inactivity sign-out.
- F35: weekly encrypted backups plus a restore drill.
- F36: alerts digest.

**Acceptance:**

- T-F-13, T-F-24 and T-F-25 pass.
- T-SEC-07/08/42/80/81 pass.
- The restore drill succeeds.

### M7: Beta hardening and launch readiness

**Depends on:** M6.

**Work:**

- Performance budgets.
- Accessibility pass.
- OWASP ZAP baseline scan.
- Full security checklist.
- Closed beta with Cameroon testers.
- Then the pre-launch steps:
  - **own domain**;
  - **dedicated WhatsApp business SIM**;
  - Meta business verification;
  - **legal check of the EU data location** (OPEN-03);
  - privacy notice reviewed;
  - Figma version retired.

**Acceptance:**

- Every release checklist item is ticked.
- No open high-severity findings.
- The owner signs off the launch.

### M8: Body M r4 engine (separate track)

**Depends on:** model delivery (ONNX exports + JSON files), M5.

**Features:**

- F37: ONNX Runtime Web + the asset manifest (hashes, download on first use, offline cache, updates).
- F38: cut-out model + `to_bodym` + 25 outline measurements, with exact-match fixtures.
- F39: r4 inference + ANSUR formulas + routing + checks.
- F40: validation on pilot people (accuracy report).
- F41: a configuration flag tying `bodym-r4` to non-commercial operation (AD-29).

**Acceptance:**

- T-BM-02, 06, 09 and 11 pass.
- The owner approves the accuracy report.
- `bodym-r4` becomes the default engine, with `estimate-v0` kept as a fallback.

### M9: Android APK

**Depends on:** M7 (own domain).

**Work:** Trusted Web Activity (PWABuilder/Bubblewrap), Digital Asset Links, a signed APK for sideloading, and an optional Play Store listing ($25 one-time).

**Acceptance:** the APK installs on an Android device, opens the app full-screen, and links open in the app.

---

## Not in scope (deferred by decision)

- In-app payments (P5).
- Ratings and reviews (P14).
- SMS codes (P4).
- iOS App Store app.
- Local-language translation (Fulfulde, Ewondo, Duala).
- Training Body M on Stitch Connect data (AD-29 / ethics).

## Change history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-02 | First draft |
