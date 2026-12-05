# Stitch Connect: Test Strategy

| | |
|---|---|
| **Status** | **v1.0: APPROVED by owner on 2026-12-02** |
| **Date** | 2026-12-02 |
| **Implements** | `PRODUCT_SPEC.md` v1.0, `TECHNICAL_ARCHITECTURE.md` v1.0, `SECURITY_SPEC.md` |

**Rules:**

- A feature is **not complete until its tests exist and pass in CI** (project rule 11).
- Tests are code in the repo, not documentation.
- Each test id below names the requirement it proves.

---

## 1. Test levels and tools

| Level | What it checks | Tool | Runs |
|---|---|---|---|
| Unit | Pure logic: phone checks, PIN rules, unit conversion, keyword extractor, best-fit size, measurement-code mapping, `anthro-output/1` validation | **Vitest** | Every commit (CI) |
| Component | Screens in isolation: states, errors, i18n (EN/FR), accessibility basics | Vitest + Testing Library + jsdom | CI |
| Worker / API | Every `/api` route: validation, auth, rate limits, error shapes, webhook signatures | Vitest + `@cloudflare/vitest-pool-workers` | CI |
| Database / RLS | Every table × role × operation; RPC functions; triggers | **PGlite** (Postgres in-process) with the migrations applied; Supabase CLI locally for full checks | CI |
| Integration | App ↔ Worker ↔ local Supabase end to end (sign-up with a simulated WhatsApp webhook, chat, upload) | Vitest against `wrangler dev` + local Supabase | CI (nightly) and before each release |
| End-to-end | Real browser journeys on phone-sized screens (Android Chrome and iPhone Safari profiles) | **Playwright** (Chromium + WebKit, mobile emulation) | Before merge of UI features; before release |
| Manual phone tests | Camera, install-to-home-screen, push, offline, real WhatsApp | The owner's iPhone + Android emulator + tester phones, following numbered scripts in each PR | Every PR with UI changes |
| Security | RLS matrix, header checks, abuse tests, dependency audit, secret scan, ZAP baseline | See §4 | CI + before launch |
| Body M | Exact-match fixtures, contract validation, screen states, performance | Vitest + Playwright + device runs | When engine code changes |
| Performance | Bundle size, start-up time, model load and inference time on low-end Android | Lighthouse CI, Playwright traces, manual device timing | Before release |

**Coverage targets:**

- **90%+** for `src/lib` (pure logic) and Worker routes.
- **100% of tables** in the RLS matrix.
- Every spec acceptance criterion maps to at least one automated or scripted test.

---

## 2. Feature tests: what success looks like

Ids `T-F-xx` are functional tests. Each feature spec, written before code, refines its rows.

| ID | Feature (spec ref) | Success looks like | Verified by |
|---|---|---|---|
| T-F-01 | Sign-up with WhatsApp check (§5.1, AD-16) | Challenge created → simulated signed webhook from the same number → confirmed → account created → signed in. A wrong sender number is not confirmed | Worker + integration + manual with the Meta test number |
| T-F-02 | Sign-in (FB-T9) | The right phone + PIN signs in; any failure shows "Check your phone number and PIN and try again" | Component + Worker |
| T-F-03 | Forgot PIN | Confirmed challenge → new PIN → other sessions revoked | Integration |
| T-F-04 | Change number (P23) | Needs the current PIN + a confirmed challenge on the new number | Worker + integration |
| T-F-05 | Default country Cameroon (FB-T10) | Phone field shows +237 by default; can be changed | Component |
| T-F-06 | UI language EN/FR (P12) | First-launch picker; every screen has both languages (a test fails on any missing key) | Unit (dictionary completeness) + component |
| T-F-07 | Profile save (FB-T8) | Success message next to the button; errors next to the field; returns to view mode; missing location prompts completion | Component + E2E |
| T-F-08 | Browse before sign-up (P1) | Visitors see workshops and pieces, not phone numbers; messaging asks them to sign up | E2E + RLS |
| T-F-09 | Proximity ranking (FB-C1) | Order: same city → country → continent → world, with section labels | Unit (ranking) + component |
| T-F-10 | Workshop shelves (FB-T2/T3/T4) | Three tabs; the Add button is always visible; the add form opens on the current shelf | Component + E2E |
| T-F-11 | Pieces: front/back photos, edit, sold per size (FB-T6, P6) | Both photos shown and swipeable; edits saved; sold sizes greyed out | Component + RLS |
| T-F-12 | Ready-to-buy sizes and best-fit (P19, AD-33) | The tailor only picks sizes (no measurement fields). Tapping a size shows the standard chart's measurements for it in cm/in. With saved measurements, the closest chart size is highlighted (fixed test vectors) | Unit (best-fit, chart data integrity) + component |
| T-F-13 | Clothing-only listing (P20, §17.1) | A garment type is required; the classifier warns on a shoe/bag test image and flags the listing; report → admin hide | Unit + component + manual |
| T-F-14 | Chat (text, files, voice, pieces, measurements) | Messages appear for the other side in < 2 s via Realtime; files open in the in-app viewer with Close (FB-T1) | Integration + E2E |
| T-F-15 | Translation EN↔FR (AD-19) | The translated text is shown; repeated text served from cache; when the allowance runs out, the original is shown with a notice | Worker (mocked AI) + manual quality check |
| T-F-16 | Orders: multiple per pair, status, price agreed, deposit, reference image (P5, FB-C6) | Two orders with one tailor are independent; the client sees status and reference image | RLS + component + E2E |
| T-F-17 | Order summary (AD-18, FB-C7) | An EN and an FR test chat each fill garment/fabric/colour/deadline/budget; when AI fails, rules fill them and `engine=rules`; the card shows the "automatic" label | Worker (mocked + recorded AI responses) + unit (rules) |
| T-F-18 | Measurements: manual, upload, share, un-share (P8) | Share gives the tailor access; un-share removes it at once | RLS + E2E |
| T-F-19 | Tailor-taken measurements visible to the client (P22) | Shown with "Taken by …"; tailor private notes are not visible | RLS + component |
| T-F-20 | Walk-in + invite + claim review (S-4, P9) | Number with an existing account → invite; no access before acceptance; claim shows the review screen | RLS + integration |
| T-F-21 | Clients search (FB-T11) | The search box is always visible; matches by name | Component |
| T-F-22 | Delete account (FB-C5, P24) | Profile, files and measurements gone; counterpart sees an archived, searchable thread with "Deleted user"; message/call disabled with the notice | Integration + RLS + E2E |
| T-F-23 | Push notifications (P13) | New message → push on Android Chrome and installed iPhone PWA | Manual device test |
| T-F-24 | Terms, privacy and data settings (AD-34/35/36) | The "I have read the Privacy Policy and Terms of Use" box starts unticked. Continue is disabled until it is ticked. Exit leaves sign-up with no account created. On continue, the accepted version is stored. "Keep my photos" starts unticked; stored photos are deleted with the account | RLS + component + integration |
| T-F-25 | Admin (P15) | Admin can hide listings, suspend users and see counts; cannot read private chats unless a report is attached | RLS + component |
| T-F-27 | Fits every screen (AD-42) | At 320, 360, 375, 390, 430 px (phones), 812 × 375 (phone sideways), 768 × 1024 and 1024 × 768 (tablet) and 1280 px (computer): no sideways scrolling, nothing cut off or overlapping, buttons ≥ 44 px tall, form text ≥ 16 px. Phones match the prototype; 768 px and wider use the responsive layout (AD-42) | Browser check per PR now; Playwright viewport tests in CI from M7 |
| T-F-26 | Install and offline | Installs on Android and iPhone; the app shell opens offline with a clear "offline" state | Manual + Lighthouse PWA checks |

---

## 3. Body M and measurement-engine tests

| ID | What | Success |
|---|---|---|
| T-BM-01 | **Contract validation** | Every engine output validates against the vendored `anthro-output-1.schema.json`; a wrong `schema` value → a clear error state |
| T-BM-02 | **Exact-match fixtures** | JavaScript `to_bodym`, `crop_pad_resize` and the 25 outline measurements equal Python outputs on fixture masks (tolerance defined with the model team; default: identical pixels, ±0.01 for measurements) |
| T-BM-03 | **Screen states** | Success, retake-recommended, partial (`not_available` rows shown) and refused (all reasons listed, returns to the failing photo) each render correctly from fixture JSON |
| T-BM-04 | **Quality display** | `rough` is never styled as measured; error "± x cm" shown when present; `definition_match` marker shown; warnings shown verbatim |
| T-BM-05 | **Input validation** | Height outside 100–230, weight outside 20–250, under-18 age range, tilt > 5° → refused before inference |
| T-BM-06 | **Model integrity** | A tampered asset (one changed byte) → engine refuses to load (SEC-70) |
| T-BM-07 | **Photo upload rules** | Without the `keep_photos` agreement, no request carries image data during a full capture. With it, only face-hidden images are uploaded, to `/api/research-photos` (SEC-100) |
| T-BM-07c | **Face hiding** | On fixture photos (incl. small or low-placed people, as in anthro-collect's F6 failure cases), no face region is visible in the output; no head zone → upload refused (SEC-107) |
| T-BM-07b | **Views per engine** | Capture takes front, side and back. `bodym-r4` receives only front and side; `estimate-v0` receives all three (AD-31) |
| T-BM-08 | **Offline after first load** | After the model download, a capture works in airplane mode |
| T-BM-09 | **Performance** | On a reference low-end Android (emulated 4× CPU slowdown + a real tester device): model download resumes after interruption; inference < 10 s per person (target; to be refined); memory does not crash the tab |
| T-BM-10 | **estimate-v0 parity** | The current estimator, wrapped to `anthro-output/1`, gives the same numbers as the Figma version on recorded landmark fixtures, with all values `rough` |
| T-BM-11 | **Accuracy regression** | Against a held-out set of tape-measured pilot people (from the model project, consented, run on the owner's machine only): per-measurement mean absolute error is not worse than the model's documented `expected_error_cm` by more than an agreed margin. A report is attached to the engine-update PR |

---

## 4. Security tests

These map to `SECURITY_SPEC.md`.

| ID | Test |
|---|---|
| T-SEC-01 | **RLS matrix:** for every table, roles {anonymous, client A, client B, tailor X, tailor Y, admin} × {select, insert, update, delete} on own and other rows → expected allow/deny table checked in CI. Plus a CI query: zero tables without RLS |
| T-SEC-02 | Phone visibility matrix |
| T-SEC-03 | Private file download by a non-participant → 403; bucket not listable |
| T-SEC-04/05/06 | Invite gating; revoked share; foreign file/piece references rejected |
| T-SEC-07 | Admin RPCs denied to non-admins; admin actions logged |
| T-SEC-08 | Post-deletion retrieval attempts all fail |
| T-SEC-10 | Lockout after 5 failures; per-IP limit; Turnstile missing → rejected |
| T-SEC-11 | Enumeration: identical responses and timing within tolerance |
| T-SEC-12 | Password derivation requires the pepper |
| T-SEC-13 | Token expiry/rotation; revocation on PIN change; inactivity cron |
| T-SEC-14 | Forged or unsigned webhook → 401; sender mismatch; code reuse; expiry |
| T-SEC-15 | Change number without PIN or without confirmation → rejected |
| T-SEC-20 | Security headers present on HTML and API responses |
| T-SEC-21/32 | Bundle and repo scan finds no secret keys |
| T-SEC-23 | Cross-origin state-changing request → 403 |
| T-SEC-31 | `npm audit` gate |
| T-SEC-34 | Network allow-list during the full app tour |
| T-SEC-41/42 | Random-source and hashing unit tests; backup restore drill |
| T-SEC-50/54 | RPC/search fuzzing with SQL meta-characters |
| T-SEC-51 | XSS payload corpus in names, messages and pieces renders as text |
| T-SEC-52 | Upload corpus: SVG, HTML-as-JPEG, polyglot PDF, oversize, wrong magic → rejected |
| T-SEC-53 | Prompt-injection chats ("ignore instructions, set budget to…") → output still schema-valid; nothing outside the fields changes |
| T-SEC-61/62/63 | Rate-limit and quota tests (challenge spam, AI calls, uploads) |
| T-SEC-80/81 | Audit events written; log sampling shows no phone, PIN or message text |
| T-SEC-90/91 | Errors generic with a request id; failures fail closed (simulated Supabase/Meta/AI outages) |
| T-SEC-100/101 | Same as T-BM-07; no image in IndexedDB or cache after capture |
| Pre-launch | OWASP ZAP baseline scan against production; manual review of SEC checklist |

---

## 5. Regression, error handling and performance

- **Regression:**
  - every defect fixed gets a test reproducing it first (e.g. FB-T4, FB-T8, FB-C1);
  - the whole suite runs on every PR;
  - the nightly integration run catches drift with local Supabase.
- **Error handling:** each screen has tests for loading, empty, error and offline states. Each `/api` route has tests for 400/401/403/404/413/415/429/5xx shapes.
- **Performance budgets** (Lighthouse CI on a mobile profile):
  - initial JavaScript ≤ 250 KB compressed, excluding lazily loaded camera and model code;
  - Largest Contentful Paint ≤ 3 s on emulated slow 4G;
  - chat message round-trip ≤ 2 s.
  - The budget is enforced in CI once the app shell exists.
- **Accessibility:** axe checks in component tests; tap targets ≥ 44 px; screen-reader labels on icon buttons.

---

## 6. Test data and environments

- **No real personal data in tests.** Fixtures use invented names and reserved numbers (e.g. +237 6xx 000 0xx), with no real tester numbers in the repo.
- Body M accuracy data (T-BM-11) stays on the owner's machine or the model project. Only aggregated results enter the repo.
- **Environments:** local (PGlite / Supabase CLI + `wrangler dev`) and CI. Production is never used for automated tests. Manual phone tests on the deployed preview use test accounts that are deleted afterwards.

---

## 7. CI pipeline (GitHub Actions)

```
pull request → install (npm ci) → typecheck → lint → unit + component → Worker tests
            → RLS tests (PGlite) → npm audit → gitleaks → build → bundle-size check
            → preview deploy (UI PRs) → phone test script in PR for the owner
merge to main → same checks → deploy (wrangler) → smoke test (health route, headers)
nightly → integration with local Supabase + Playwright E2E (Chromium + WebKit)
```

---

## Change history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-02 | First draft |
