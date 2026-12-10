# Stitch Connect: Technical Architecture

| | |
|---|---|
| **Status** | **v1.0: APPROVED by the owner on 2026-12-02** (open queries answered; "let us move on"). Proposed items AD-06/07/08/12/14/15/20/24/25 approved with it. |
| **Date** | 2026-12-02 |
| **Phase** | Three (architecture) |
| **Governs** | How the approved `docs/specs/PRODUCT_SPEC.md` v1.0 will be built |
| **Decision IDs** | `AD-xx` entries are recorded in `docs/PROJECT_DECISIONS.md`. When something goes wrong later, start there. |

Free-tier limits quoted here are **as last known and must be re-checked when each account is set up**. Any figure marked ⚠ is unverified.

---

## 1. Constraints that shape everything

| Constraint | Source | Effect |
|---|---|---|
| Running cost **$0 target, $10/month worst case** | Owner (AD-01) | Free tiers only; no paid database plan; WhatsApp verification must be free |
| **Solo owner + Claude Code** maintains it | Owner (AD-02) | One language (TypeScript), few services, managed platforms, strong tests |
| Owner tests on an **iPhone**; Android is the main market | Owner (AD-03) | Must run well on both from one codebase; Android tested with the emulator and testers |
| **Cameroon first**, UI in **English or French** | Spec §17 | i18n from day one; FCFA prices; data-protection law of Cameroon |
| **Phone + PIN** login, no email | Spec §5 | Hidden login id; WhatsApp ownership checks |
| **Body M on the phone**, photos never leave it | Spec §9, model plan S9 | On-device ML runtime; ~30–35 MB first-use download |
| Same way of working as **anthro-collect** | Owner (AD-04) | Reuse its proven stack, security patterns, CI and spec-driven process |

---

## 2. Architecture at a glance

```
            ┌──────────────────────── Phone (Android / iPhone) ────────────────────────┐
            │  Stitch Connect PWA  (Vite + React + TS + Tailwind, installable)          │
            │   • screens (EN/FR)      • service worker: offline shell + model cache     │
            │   • Measurement engine slot: v0 estimate │ v1 Body M (ONNX Runtime Web)    │
            │   • camera photos processed here and discarded                            │
            └───────────────┬───────────────────────────────┬──────────────────────────┘
                            │ HTTPS (same origin)           │ HTTPS + websocket
                            ▼                               ▼
     ┌──────────── Cloudflare (free) ────────────┐   ┌────────── Supabase (free, EU) ──────────┐
     │ One Worker:                                │   │ Auth (hidden phone login id + password)  │
     │  • serves the app (static assets)          │   │ Postgres + Row-Level Security (all data) │
     │  • /api/* privileged operations:           │──►│ Realtime (chat, order status)            │
     │    login+lockout, sign-up, WhatsApp hook,  │   │ RPC functions (guarded operations)       │
     │    uploads/downloads, AI summary,          │   └──────────────────────────────────────────┘
     │    translation, push, account deletion     │
     │  • Workers AI (summary, translation)       │   ┌──────── Meta WhatsApp Cloud API ────────┐
     │  • R2: public-media, private-media buckets │◄──│ user → business number messages (free)  │
     │  • Turnstile (bot check), Cron (cleanup)   │   │ webhook → /api/whatsapp                  │
     └────────────────────────────────────────────┘   └──────────────────────────────────────────┘
```

**Why this shape:**

- The **database enforces who can see what** (Row-Level Security). A mistake in app code cannot leak another user's data. This replaces today's hand-written checks with all access rules bypassed (audit S-8).
- **One Worker** keeps everything on one origin and one deploy: no CORS, and secrets live only there.
- **No servers to run.** Every piece is managed and has a free tier.

---

## 3. Frontend

| Topic | Decision | Notes |
|---|---|---|
| Framework | **Vite + React 19 + TypeScript + Tailwind v4** (AD-05) | Same as anthro-collect. Replaces Next.js + Payload |
| Reuse of current UI | **Port the existing screens and visual design** from `StitchFlow.tsx` into modules (`src/features/<area>/…`). The brand tokens (colours, fonts, radii) move into Tailwind theme variables | The design is kept; the 6,471-line file is split. The orphaned prototype is not ported |
| Navigation | **Real URLs** with a small router (e.g. `/tailors`, `/w/:tailorId`, `/chat/:id`, `/measure`) (AD-06) | Fixes the missing back button (FB-T1); shared links work; the browser back button works |
| Install / offline | `vite-plugin-pwa`: installable, offline app shell, caches Body M assets | iPhone: "Add to Home Screen" |
| Languages | **English and French UI** via typed message dictionaries (`src/i18n/en.ts`, `fr.ts`); a language picker at first launch and in Profile (AD-07) | No third-party i18n library needed at this size |
| Units | cm / inches preference per user; stored in cm, converted for display | Spec P7/P19 |
| Fonts | **Self-hosted** DM Serif Display + Manrope (no Google Fonts call) | Privacy; works offline |
| State / data | `@supabase/supabase-js` for reads and writes the database allows; `fetch('/api/…')` for privileged actions; Realtime subscriptions replace polling | |
| Local storage | Session handled by supabase-js; drafts and caches in IndexedDB | No tokens in readable app code paths beyond what supabase-js manages |
| Image handling | Photos are resized and re-encoded on the phone (canvas) before upload, which also strips location (EXIF) | |
| File viewing | **In-app viewer** for images and PDFs with a Close button | FB-T1 |

**APK later (AD-08):** wrap the same PWA as an Android app with a Trusted Web Activity (PWABuilder or Bubblewrap; free). This needs our **own domain** (for Android's Digital Asset Links), so it comes after the domain purchase. Play Store publishing costs a one-time $25 ⚠. An APK can also be shared directly.

---

## 4. Backend

### 4.1 Supabase (AD-09)

- **New free project under a separate Supabase account or organisation** (AD-10). Region: **Europe, West EU (Ireland, `eu-west-1`)** (AD-11). Pending a check of Cameroon's rules on storing personal data abroad (OPEN-03).
- **Used for:** Auth, Postgres with RLS on every table, Realtime, and SQL functions for guarded operations.
- **Not used for:** Storage (R2 is used instead: 10 GB free vs 1 GB ⚠), phone/SMS auth (paid), or Edge Functions (the Worker covers this).
- **Free-tier realities:**
  - The project **pauses after ~7 days with no activity** ⚠. Real use prevents this, and a weekly GitHub Action does a harmless read as a safety net.
  - **No automatic backups** on free. A weekly GitHub Action takes an encrypted database dump into a private R2 bucket (AD-12), as anthro-collect does.
  - Limits ⚠: 500 MB database, 50,000 monthly active users, 200 concurrent Realtime connections, 2 million Realtime messages per month. Ample for launch.

### 4.1a Why the database is Supabase, and where data lives

**Cloudflare does have database products:**

- **D1:** a SQLite-based database with a free tier.
- **KV:** a key-value store.
- **Durable Objects.**

They are not used as the main database because they offer **no built-in login, no row-level access rules and no live updates for chat**. We would have to hand-write all of that. That is exactly what made the Figma version's backend fragile (audit S-8). Supabase provides login, Postgres with row-level security and realtime chat in one free project. **Division of work:** Supabase holds the database and accounts; Cloudflare runs the app, server code, file storage (R2) and AI.

**Location:**

| Part | Where it runs | Can it change later? |
|---|---|---|
| Supabase database + accounts | **One region, chosen at project creation** (Europe: Ireland, `eu-west-1`) | Yes, by **migration**: create a new project in the new region, copy the database (dump + restore) and switch the app's settings. With a small database this takes hours, not weeks. Users must sign in again |
| Cloudflare Worker (app + server code) | Cloudflare's global network, close to each user automatically | Nothing to choose |
| R2 files | A location chosen when the bucket is created (can be pinned to the EU) | Yes, by copying files to a new bucket |

The owner chose to defer the legal check (OPEN-03). The design keeps a move cheap: all access goes through Supabase's standard tools and the Worker's settings, and nothing is tied to one region.

### 4.2 Cloudflare Worker (AD-13)

One Worker serves the static app and `/api/*`. Free plan: 100,000 requests/day ⚠. Every `/api` route:

- validates the input and checks the content type;
- caps the request size;
- verifies the caller's Supabase session (JWT) where needed;
- **never logs phone numbers, PINs, codes or tokens.**

| Route | Purpose |
|---|---|
| `POST /api/verify/start` | Create a WhatsApp ownership challenge (§5.2). Rate-limited per IP and per phone; Turnstile required |
| `POST /api/whatsapp` (+ `GET` for Meta's check) | Meta webhook. Verifies the signature; confirms the challenge when the sender's number matches; sends a free reply |
| `GET /api/verify/status` | Poll or subscribe to whether the challenge is confirmed |
| `POST /api/signup` | Create the account after a confirmed challenge |
| `POST /api/login` | Phone + PIN sign-in with lockout and Turnstile (anthro-collect pattern) |
| `POST /api/pin/reset`, `POST /api/phone/change` | Forgot PIN (confirmed challenge); change number (current PIN + confirmed challenge on the new number) |
| `POST /api/upload`, `GET /api/file/:id` | Upload to R2 after type/size checks; private downloads only after a database permission check |
| `POST /api/orders/:id/summarise` | Order summary via Workers AI, falling back to keyword rules |
| `POST /api/translate` | Message translation via Workers AI, with results cached in the database |
| `POST /api/push/subscribe` + internal sender | Web Push registration and delivery |
| `POST /api/account/delete` | Delete account (PIN required; §6.4) |
| Cron (daily) | Expire challenges, enforce the 90-day inactivity sign-out, clean up orphaned files, and run the backup trigger |

**Secrets** live only in Worker secrets:

- the Supabase secret key (used by a few server routes only);
- the Meta token and app secret;
- the PIN pepper;
- VAPID keys;
- Turnstile secret.

None of them are in the app, the repo or the database (fixes audit S-12).

### 4.3 Files: Cloudflare R2 (AD-14)

| Bucket | Contents | Access |
|---|---|---|
| `sc-public` | Workshop piece photos (front/back), materials, avatars, covers | Readable by anyone via the Worker with long cache lifetimes. Content is public by nature |
| `sc-private` | Chat photos, PDFs, voice notes, measurement PDFs | **Only through the Worker**, after a database check that the caller is a participant or owner. Never listable (fixes audit S-1) |
| `sc-backup` | Weekly encrypted database dumps | No public access |
| `sc-research` | Face-hidden measurement photos from users who agreed (AD-36) | No public or app-user read access. The Worker writes only. The owner/model team reads with a separate read-only key. Deleted within 30 days of account deletion |

Upload checks:

- an allow-list of types confirmed by the file's **magic bytes**, so **SVG is refused** (fixes audit S-6);
- size caps: images ≤ 8 MB, audio ≤ 10 MB, PDFs ≤ 10 MB;
- random object names;
- one database row per file with its owner, so files are deleted with their record.

R2 free ⚠: 10 GB storage and no download (egress) fees.

---

## 5. Identity and access

### 5.1 Phone + PIN on Supabase Auth (AD-15)

- **Hidden login id.** The phone number (E.164) becomes `<digits>@phone.stitchconnect.invalid`. The `.invalid` domain can never receive mail.
- **The PIN never becomes the Supabase password directly.** The Worker computes `password = HMAC-SHA256(PIN_PEPPER, phone + ":" + pin)`, so:
  - 4–6 digit PINs work even though Supabase requires longer passwords;
  - a stolen database can't be brute-forced for PINs without the pepper, which lives only in the Worker. This closes audit S-18 in practice.
  - **Consequence:** all sign-ins go through `/api/login`. The app never calls Supabase's password login directly.
- **Lockout.** Failed attempts are counted per account and per IP. After 5 failures the account is locked, with a growing delay. This uses the anthro-collect `login_guard` pattern and closes audit S-2.
- **Turnstile** bot check on sign-up, sign-in and verification start. It's free.
- **One generic error** for any failed sign-in: "Check your phone number and PIN and try again" (FB-T9).
- **Sessions.** Supabase access tokens last 1 hour and refresh automatically. A daily cron revokes the sessions of accounts **inactive for 90 days** (P3). Changing the PIN or phone number signs out all other sessions.
- **Roles (P2):** one account can hold both the `client` and `tailor` capabilities (flags on `profiles`). `admin` is a separate table, granted manually.

### 5.2 WhatsApp ownership check: user sends us a code (AD-16)

```
App ──/api/verify/start──► Worker creates challenge {phone, purpose, code hash, expires 10 min}
App shows: "Tap to verify" → opens wa.me/<business number>?text=STITCH%20482913
User taps Send in WhatsApp ──► Meta ──► /api/whatsapp (signature checked)
Worker: sender number == challenge phone, code matches, not expired → mark confirmed;
        reply "Confirmed ✔ Go back to Stitch Connect" (free, within 24-hour window)
App (polling every 2 s or Realtime) sees "confirmed" → continues sign-up / reset / change
```

- **Cost:** $0. Messages users send to a business, and the business's replies within 24 hours, are free on Meta's current pricing ⚠ (re-check at setup).
- **Number matching:** exact E.164 match after normalisation. The old fuzzy "last 9 digits" matching is dropped.
- **Development:** reuse the **existing Meta developer app and test number** from the Figma version, with up to 5 allow-listed tester numbers ⚠ (OPEN-04: confirm the test number receives inbound messages from allow-listed numbers).
- **Launch:** register a **dedicated business number** (§12.1).

### 5.3 Authorisation model (RLS)

Every table has RLS enabled and default-deny, with policies written per operation. Examples:

| Data | Read | Write |
|---|---|---|
| Public tailor profile, pieces, sizes, materials | Anyone (P1 browsing), **without phone number** | Owner tailor |
| Phone numbers | Self; the counterpart in an existing conversation | Server only (sign-up, change number) |
| Conversations / messages | The two participants | Participants insert as themselves; no updates to others' messages |
| Orders | That tailor and that client | Tailor edits status and details; the client can add a reference image |
| Measurements | Owner; tailors they are shared with; the tailor who took them | Owner; the tailor for ones they take |
| Walk-in client records | The creating tailor (and the client after claiming) | The creating tailor, with consent recorded |
| Consents, audit log, lockout counters | Self (own consents) / admin | Server functions only |

RLS is **tested in CI**: each policy gets tests for "this user may" and "this user may not", using PGlite or local Supabase. This follows anthro-collect's PGlite approach.

Walk-in linking (fixes audit S-4): entering a phone number that already has an account **does not link it**. It creates a pending **invite**. The client sees it in the app and accepts before the tailor gains access.

---

## 6. Data model (outline)

Detailed SQL comes with each feature spec. All ids are UUIDs and all timestamps are UTC.

| Table | Key fields | Spec link |
|---|---|---|
| `profiles` | id (= auth user), phone, name, is_client, is_tailor, ui_language (en/fr), chat_language, unit (cm/in), country, region, city, area, gender_set, avatar_file, last_seen_at, deleted_at | §5, P2, P3 |
| `tailor_profiles` | profile_id, workshop_name, bio, specialties[], cover_file | |
| `countries` (static data in code) | iso, name_en, name_fr, dial, currency, **continent**, regions[] | FB-C1 |
| `pieces` | tailor_id, **shelf (make / ready / material)**, **garment_type** (enum, clothing only), name, description, price_xaf, photo_front, photo_back, status, flagged | FB-T2/T6, P20 |
| `piece_sizes` | piece_id, size (XS–XL), sold. **No measurements typed by the tailor:** each size refers to the built-in standard US size chart (AD-33) | P19, P6 |
| `size_chart` (static data in code) | sex/category, size XS–XL, reference body measurements (cm, catalogue codes), source | AD-33 |
| `conversations` | client_id, tailor_id, archived_for_client, archived_for_tailor, counterpart_deleted | P24 |
| `messages` | conversation_id, sender_id, kind (text/file/voice/measurement/piece/system), body, lang, file_id, measurement_id, piece_id, is_order_reference | |
| `orders` | conversation_id, status, deadline, price_agreed, deposit_paid, reference_file / reference_piece, extracted (json), edits (json), engine (ai/rules), notes_private | P5, FB-C6, FB-C7 |
| `measurements` | owner_id or walk_in_id, taken_by, source, **engine_id, engine_version**, height_cm, weight_kg, values (json, cm), notes, file_id | §9, P17 |
| `measurement_shares` | measurement_id, tailor_id, shared_at, revoked_at | P8 |
| `walk_in_clients` | tailor_id, name, phone (optional), gender_set, consent_at, consent_version, improve_consent, claimed_profile_id | |
| `link_invites` | tailor_id, profile_id, status | S-4 fix |
| `consents` | profile_id or walk_in_id, kind (`terms_privacy` accepted via the "I have read" checkbox, `keep_photos`), version, granted_at | AD-34/35/36 |
| `research_photos` | measurement_id, view (front/side/back), file key in `sc-research`, face_hidden_method + version, created_at | AD-36 |
| `verification_challenges` | phone, purpose, code_hash, expires_at, confirmed_at, attempts | AD-16 |
| `files` | bucket, key, owner_id, mime, size, created_at | AD-14 |
| `translations` | hash(text, from, to), result | AD-19 |
| `push_subscriptions` | profile_id, endpoint, keys | AD-20 |
| `reports` | reporter_id, piece_id / profile_id, reason, status | P15, P20 |
| `admins`, `audit_log`, `login_guard` | | P15, security |

### 6.4 Account deletion (P24)

1. The account is soft-deleted, then hard-deleted within 30 days.
2. Removed: phone, name, photos, measurements they own, shares, push subscriptions, consents (kept as a minimal legal record if required) and auth user.
3. Conversations are marked `counterpart_deleted`. The other side keeps the archived, searchable thread, with the sender shown as **"Deleted user"**. Sending a message or calling is disabled with the notice **"This person is no longer on Stitch Connect."**
4. Private files owned only by the deleted user are removed from R2 by the daily cron.

---

## 7. Messaging, realtime and notifications

- **Realtime:** Supabase Realtime on `messages` and `orders`, filtered by RLS. This replaces 5–20 s polling and cuts requests by roughly 100×.
- **Push (AD-20):** standard **Web Push** with VAPID keys, sent by the Worker. It's free.
  - Android Chrome: works in the browser and when installed.
  - **iPhone: only when installed to the Home Screen (iOS 16.4+).** The app prompts iPhone users to install.
- **Read state:** stored in the database per conversation, so it works across devices.

---

## 8. AI and translation (Cloudflare Workers AI)

### 8.1 Order summary (AD-18)

- **When it runs:** after a client message, the Worker queues a summary for that conversation's open order, at most once per minute per conversation.
- **Engine:** a **multilingual instruction model on Workers AI** (model chosen at implementation and recorded). It reads French and English and returns JSON in a fixed schema: garments, fabric, colours, style, size, budget, occasion, deadline, requests.
- **Fallback:** keyword rules, extended with **French vocabulary**, when the daily free allowance (10,000 "neurons"/day ⚠) is used up or the model fails. The `engine` field records which one ran. The card says "Filled in automatically from messages. Check before sewing."
- **Reference images** (FB-C6) are independent of the engine.
- **Privacy:** chat text is processed by Cloudflare, which already hosts the app. The privacy notice says so.

### 8.2 Translation (AD-19)

- Uses a Workers AI translation model for EN↔FR, from the same free allowance.
- Results are cached in `translations`, so the same text is never translated twice.
- Upgrade path if quality is poor: DeepL API Free or Azure Translator free tier. Only the provider call inside the Worker changes.

---

## 9. Body M on the phone

### 9.1 The measurement-engine slot (AD-21)

All camera measurement goes through one interface in the app:

```ts
interface MeasurementEngine {
  id: 'estimate-v0' | 'bodym-r4' | string
  version: string
  needs: { views: ('front' | 'side' | 'back')[]; height: true; weight: 'optional' | 'required'; sex: true }
  assets: { url: string; sha256: string; bytes: number }[]   // downloaded on first use
  load(onProgress): Promise<void>                             // fetch + verify + cache
  run(input: CaptureInput): Promise<AnthroOutput>             // anthro-output/1 format
}
```

| Engine | Status | Contents |
|---|---|---|
| `estimate-v0` | **At launch.** Labelled "estimate, confirm at fitting" | Current MediaPipe pose + geometry, **self-hosted** (no CDN, fixes audit S-13), output converted to `anthro-output/1` |
| `bodym-r4` | When the model is delivered | The S9 pipeline: DeepLabV3-MobileNetV3 cut-out → `to_bodym` → 25 outline measurements → r4 → ANSUR formulas + routing → checks. All in ONNX Runtime Web + JavaScript |

### 9.2 Capture flow changes now (AD-22)

- Poses follow the **BodyM pose** (front: arms a little away from the body, feet apart; side: arms hanging by the sides, feet together), with the same drawings as anthro-collect.
- **Three photos: front, side and back** (owner, AD-31). `bodym-r4` uses front and side. The back photo is used by `estimate-v0` (back length, shoulder width) and kept in the capture flow for future engines (e.g. a 3D body fit). **Unblurred photos never leave the phone.** If the user agrees to keep photos (AD-36), the three photos are **face-hidden on the phone** (anthro-collect's face detector + head-zone cover; re-encoded to strip location data) and uploaded to the private `sc-research` bucket. Otherwise they are discarded after the measurement.
- New inputs:
  - **height kind** (tape-measured or stated);
  - **weight (optional, kg)** with its kind (scale or stated);
  - **age range** (adults only);
  - **sex**, taken from the measurement set in the profile.
- The tilt, whole-body and one-person checks match S9 step 2.
- Saved results record `engine_id` and `engine_version`. The measurement editor keeps "estimated" flags.
- **Photos never leave the phone.** Only numbers (and the generated PDF) are saved.

### 9.3 Model delivery (AD-23)

- Assets are served from our own origin (R2 `sc-public/models/<engine>/<version>/…`), **never from third-party CDNs**.
- They are **downloaded on first camera use**:
  - about 30–35 MB for `bodym-r4`;
  - the user sees the size and a "use Wi-Fi if you can" note;
  - progress is shown;
  - the download can be resumed;
  - **SHA-256 is checked** before use.
- They are cached by the service worker, so the camera works offline afterwards.
- **Updates:** a small manifest (`models/manifest.json`) lists the current engine version and hashes. A new version downloads only after the user agrees, and the old one is removed.
- **Model weights are not secret.** The protection is integrity (hashes) and licence compliance. Checkpoint files (`best.pt`) never enter this repo.

### 9.4a The model contract: `anthro-output/1`

Source: the model project's document *"Body measurement model: what goes in and what comes out"* (25 Nov 2026). The machine-readable schema is `anthro-output-1.schema.json` in the model repository (`src/anthro/data/`). A copy is to be vendored into this repo as a test fixture.

**Inputs the app must collect** (this changes the capture flow, AD-28):

| Input | Required | App source |
|---|---|---|
| Front photo, side photo | yes | Camera (on device only). The app also takes a **back photo** (AD-31), which r4 ignores and is not sent to the engine |
| Height (cm, 100–230) + kind (`measured` tape / `stated`) | yes | Asked at capture |
| Sex (`female` / `male`) | yes | Measurement set in the profile |
| Age range (`18-24` … `65+`) | expected | Asked once and stored on the profile. **Under 18 is refused**: those people use typed or tape measurements only |
| Weight (kg) + kind (`scale` / `stated`) | optional | Asked at capture. If missing, values are flagged `weight_assumed` |
| Phone tilt | optional | From the phone's motion sensor. Above 5° the photo is refused |

**Output the app must handle:**

- one JSON object per person, with `schema`, `catalogue`, `model_version`, `person`, `retake{flag,reasons}`, `warnings[]` and `measurements{code → value_cm, quality, source, definition_match, expected_error_cm, error_basis, flags}`;
- 24 codes for women and 18 for men (for example `waist_girth`, `inseam`).

**Screen rules taken from the contract:**

1. **Four states:**
   - success;
   - success with retake recommended (offer the retake first);
   - partial (show `not_available` rows as "not available, measure by hand"; never hide them);
   - refused (return to the failing photo step with every message at once).
2. Show the **quality level** on every value. **Never show `rough` as if it were measured.** Show a small marker for `definition_match` = `differs` / `presumed`. Show `expected_error_cm` when present (e.g. "± 2.4 cm").
3. Show `warnings` as written, to both client and tailor.
4. **Check `schema === "anthro-output/1"`**; anything else is shown as a clear error. Do not hard-code qualities or error figures, because they arrive with each result.
5. Show a loading state of several seconds.

**Consequences for the rest of the app (AD-28):**

- The **measurement codes from this contract become the app's single measurement catalogue**. The current camelCase field names (e.g. `shoulderWidth`, `bust`) map onto them. This catalogue is used for typed and uploaded measurements, the tailor's tape entries and the ready-to-buy size tags (P19).
- Measurements are stored as the full `anthro-output/1` result (for the camera) plus any edits. Each edited value keeps its original and is marked "edited".
- `estimate-v0` must also return `anthro-output/1`, marking all its values `quality: rough`, `source: geometry`, so the screens are built once.
- **The app adds no warnings of its own about population validation** (owner, AD-32). It shows the model's `warnings` as returned. The model's current standing sentence about validation on a particular population comes from the model project. If that sentence should not appear in Stitch Connect, it is changed in the model project, not filtered by the app: warnings are free text, so filtering them would be fragile.

### 9.4 Before `bodym-r4` can be built

These items are carried over from the model plan:

- ~~OPEN-01~~ **ONNX Runtime Web approved** by the owner (AD-27).
- ~~OPEN-02~~ **`anthro-output/1` document received** (§9.4a).
- Exact-match fixtures: JavaScript `to_bodym` and the 25 outline measurements against Python.
- Phone-outline validation results.
- Resolution of the **BodyM licence** question before any commercial use (audit §14.3).

---

## 10. Security architecture (summary)

The full threat mapping goes in `docs/security/SECURITY_SPEC.md`. Each audit finding below is closed by the design.

| Audit finding | Closed by |
|---|---|
| S-1 public media | Private R2 bucket + Worker permission check (§4.3) |
| S-2 PIN brute force | Lockout + Turnstile + generic errors (§5.1) |
| S-3 seeded `1234` accounts | No auto-seeding. Demo data exists only in local development seeds, except the tagged sample accounts of AD-49 (own random PINs, made only while a temporary secret is set) |
| S-4 walk-in linking | Invite + accept (§5.3) |
| S-5 sessions forever | 1 h tokens, 90-day inactivity revoke, revoke on PIN/phone change |
| S-6 SVG/MIME trust | Magic-byte allow-list, re-encode on phone |
| S-7 open AI proxy | All AI calls are authenticated and rate-limited, inside the Worker |
| S-8 hand-written authorisation | RLS on every table + tests |
| S-9/S-10 IDOR, enumeration | RLS + UUIDs + generic messages + phone hidden except to counterparts |
| S-11 OTP cost pumping | Inbound verification costs nothing; rate limits + Turnstile |
| S-12 secrets in CMS | Worker secrets only |
| S-13 CDN code | Self-hosted, hash-checked assets; strict CSP |
| S-14/S-15 privacy | Privacy notice, consents table, deletion and export (§6.4) |
| S-16 headers | Worker adds CSP, HSTS, `frame-ancestors 'none'`, Referrer-Policy, Permissions-Policy (camera/mic self only) |
| S-17 beta dependencies | Stable releases, lockfile enforced, `npm audit` gate in CI, Dependabot |
| S-19 logging | Worker logs (no personal data) + `audit_log` for sign-in, PIN/phone changes, deletions and admin actions |

---

## 11. Environments, delivery and operations

| Topic | Decision |
|---|---|
| Source control | GitHub `Anthropometry/stitch_connect`. Branch per feature, pull request, owner approves merge (AD-24) |
| CI (GitHub Actions) | Typecheck, ESLint, unit tests (Vitest), RLS tests (PGlite), Worker tests, `npm audit`, secret scan, build |
| Deploy | Merge to `main` → `wrangler deploy` after CI passes. Cloudflare preview URL per pull request for UI checks |
| Environments | **Local** development (Supabase CLI or PGlite + `wrangler dev`) and **production** (cloud). Only one free cloud project, so there is **no cloud staging**. Database migrations are proven locally and in CI first, then applied to production only on the owner's "approve db push" (anthro-collect rule) (AD-25) |
| Web address | Free `*.workers.dev` address now; **own domain before public launch** (needed for the APK too) (AD-26) |
| Monitoring | Cloudflare Workers logs and analytics (free). Sentry free tier can be added later if needed |
| Backups | Weekly encrypted database dump to `sc-backup` (GitHub Action). Restore tested once before launch |
| Old Figma deployment | Unpublish or restrict once the new app is live. **Recommend restricting it now**, because audit S-1 (public files) is live there |

---

## 12. Third-party setup and running costs

### 12.1 WhatsApp business number (AD-17)

**Development:** keep using the Figma version's Meta app and its **free test number** (up to 5 tester numbers).

**Before launch:** register a dedicated number. A cheap prepaid SIM is fine, but treat it as **permanent**:

- It must be able to receive **one** SMS or voice call when it is registered with WhatsApp's business platform, and must not be active on the regular WhatsApp app at that time.
- After registration the SIM does not need to stay in a phone.
- **Keep it topped up and active.** If the network recycles the number, someone else could take over the business identity. A truly "temporary" SIM is therefore a risk.
- Meta business verification raises messaging limits. It is easier with our own domain.

### 12.2 Expected monthly cost

| Item | Launch | Notes |
|---|---|---|
| Cloudflare (Worker, R2, Workers AI, Turnstile) | $0 | Within free allowances ⚠ |
| Supabase | $0 | Free project kept active; own backups |
| WhatsApp verification | $0 | Inbound messages ⚠ |
| Business SIM | ~$1–2/month top-up ⚠ | Keeps the number alive |
| Domain | ~$10–15/year (~$1/month) | Before public launch |
| Play Store (optional) | $25 once ⚠ | APK sideloading is free |
| **Total** | **≈ $0–3/month** | Within the $10 ceiling |

**When you'd outgrow free:**

- Supabase database over 500 MB or a need for daily backups → Pro at $25/month.
- More than about 10,000 AI "neurons" per day.
- More than 100,000 Worker requests per day.

Each of these is a good problem and is visible in the dashboards.

---

## 13. Migration from the Figma build

- **No data migration:** only testers exist (owner, audit §14). Testers re-register in the new app.
- **What carries over:**
  - **visual design and screen flows** (ported);
  - **country/phone data** (`stitchData.ts`, plus continents);
  - **measurement field definitions**;
  - **keyword extraction rules** (plus French);
  - the **estimate engine** (becomes `estimate-v0`);
  - **PDF generator**.
- **Replaced:** Next.js/Payload/Figma Cloud, the `/api/stitch` monolith, polling, the CDN-loaded MediaPipe.
- **Dropped:** `StitchConnect.tsx` prototype, `/api/tailor-reply`, legacy Twilio/Arkesel settings, the 72 KB legacy CSS and unused images.
- **Repository layout:** the new app is built in this same repository, in place of the Figma code. The Figma version remains in git history (baseline `1198c37`). The exact sequencing is in `IMPLEMENTATION_ROADMAP.md`.

---

## 14. Open items

| ID | Item | Owner | Blocks |
|---|---|---|---|
| ~~OPEN-01~~ | ONNX Runtime Web: **approved** (AD-27) | n/a | n/a |
| ~~OPEN-02~~ | `anthro-output/1`: **received** (§9.4a) | n/a | n/a |
| OPEN-03 | Cameroon's rules on storing personal data in the EU. **Deferred by the owner.** The region can be changed later by migration (§4.1a) | Owner / Ashesi legal | Public launch only |
| OPEN-04 | Confirm Meta's test number receives inbound messages from allow-listed testers | Implementation spike | Verification in development |
| OPEN-05 | Verify current free-tier limits (⚠ items) and Meta pricing at account setup | Implementation | None (record actual figures) |
| OPEN-06 | BodyM dataset licence is **non-commercial** (acknowledged by the owner). Stitch Connect may use `bodym-r4` only for non-commercial/research operation until resolved (AD-29) | Owner / Ashesi | Any commercial use (fees, ads, paid tiers) |
| OPEN-07 | Choose the Workers AI models (summary, translation) after a quick EN/FR quality test | Implementation | AI features |

---

## Change history

| Version | Date | Change |
|---|---|---|
| 1.2 | 2026-12-02 | AD-34/35/36: "I have read" checkbox with Exit option; improvement use covered by the accepted policy (no toggle); face-hidden photos stored with agreement (`sc-research`, `research_photos`) |
| 1.1 | 2026-12-02 | Three photos kept (AD-31); no app-added population warning (AD-32); ready-to-buy sizes use a built-in standard US size chart and the tailor only picks sizes (AD-33) |
| 1.0 | 2026-12-02 | Approved. Added §4.1a (Cloudflare databases, region changes), §9.4a (`anthro-output/1` contract); front + side photos only; ORT Web approved; licence acknowledged |
| 0.1 | 2026-12-02 | First draft from Phase 3 owner answers (budget, team, platforms, stack, WhatsApp, AI, translation, Body M, Supabase, region, domain) |
