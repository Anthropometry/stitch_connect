# Stitch Connect: Project Decisions

**The source of truth for technical and architectural direction.** If something breaks or a choice is questioned later, look here first. Each entry says what was decided, why, and what it affects.

## Rules

- Every significant decision gets an ID (`AD-xx`). Product decisions live in `docs/specs/PRODUCT_SPEC.md` (§15, §17) and are referenced, not copied.
- Status is one of: **proposed** → **approved** / **rejected** → later **superseded by AD-yy**.
- Approved decisions are never edited silently. A change is a new entry that supersedes the old one, with the consequences stated.
- Cross-module impact is listed under *Affects*. The specs it touches must be updated in the same change.

**Approval states used below:**

- *Owner-approved*: the owner chose it in Phase 3 Q&A (2026-12-02).
- *Proposed*: a technical choice by Claude, pending the owner's approval of the architecture document.

---

## Index

| ID | Decision | Status |
|---|---|---|
| AD-01 | Running cost: $0 target, $10/month ceiling | Approved (owner) |
| AD-02 | Built and maintained by the owner with Claude Code | Approved (owner) |
| AD-03 | PWA first on iPhone + Android; APK later | Approved (owner) |
| AD-04 | Reuse the anthro-collect stack and way of working | Approved (owner) |
| AD-05 | Vite + React + TS + Tailwind; replace Next.js/Payload | Approved (owner, via AD-04) |
| AD-06 | Real URLs with a small client router | Proposed |
| AD-07 | English/French UI with in-house dictionaries | Proposed (language choice owner-approved) |
| AD-08 | APK via Trusted Web Activity after own domain | Proposed |
| AD-09 | Supabase for Auth, Postgres + RLS, Realtime | Approved (owner) |
| AD-10 | New free Supabase project in a separate account/org | Approved (owner) |
| AD-11 | Database region: Europe, West EU (Ireland, eu-west-1) | Approved (owner), pending OPEN-03 |
| AD-12 | Weekly encrypted backups to R2 via GitHub Action | Proposed |
| AD-13 | One Cloudflare Worker for app + `/api` | Approved (owner, via AD-04) |
| AD-14 | Files in Cloudflare R2: public / private / backup buckets | Proposed |
| AD-15 | Phone + PIN on Supabase Auth with hidden login id and peppered password | Proposed |
| AD-16 | WhatsApp ownership check: user sends a code to us ($0) | Approved (owner) |
| AD-17 | Meta test number for development; permanent business SIM before launch | Approved (owner) |
| AD-18 | Order summary: Workers AI, keyword rules as fallback | Approved (owner) |
| AD-19 | Translation: Workers AI, upgrade later if needed | Approved (owner) |
| AD-20 | Push: standard Web Push (VAPID) | Proposed |
| AD-21 | Measurement-engine slot; `estimate-v0` now, `bodym-r4` later | Approved (owner) |
| AD-22 | Camera flow moves to the BodyM pose now; adds weight + sex | Approved (owner) |
| AD-23 | Model assets self-hosted, downloaded on first camera use, hash-checked | Approved (owner) |
| AD-24 | GitHub flow: branch → PR → owner approves merge | Proposed |
| AD-25 | Local + production only; DB pushes need owner approval | Proposed |
| AD-26 | Free workers.dev address now; own domain before launch | Approved (owner) |
| AD-27 | ONNX Runtime Web is the on-phone ML runtime | Approved (owner) |
| AD-28 | `anthro-output/1` is the measurement contract and its codes are the app's measurement catalogue | Approved (owner, via architecture v1.0); photo count amended by AD-31 |
| AD-29 | `bodym-r4` used only in non-commercial operation until the BodyM licence is resolved | Approved (owner acknowledged) |
| AD-30 | Supabase is the database (not Cloudflare D1); region changeable later by migration | Approved (owner) |
| AD-31 | Camera takes three photos (front, side, back); engines use what they need | Approved (owner); supersedes the photo part of AD-28 |
| AD-32 | No app-added warnings about population validation | Approved (owner) |
| AD-33 | Ready-to-buy sizes use a built-in standard US size chart (XS–XL); the tailor only picks sizes | Approved (owner) |
| AD-34 | Sign-up checkbox "I have read and accept the Privacy Policy and Terms"; continuing means approval; an Exit option for those who don't accept | Approved (owner, revised 2026-12-02) |
| AD-35 | Data use to improve the app and Body M is part of the accepted Privacy Policy; no separate default setting or toggle | Approved (owner, revised 2026-12-02); supersedes P10 |
| AD-36 | Face-hidden camera photos stored only with the user's separate agreement | Approved (owner); supersedes assumption A6 and the "discarded" clause of AD-31 |
| AD-37 | The live Figma Make version stays up as a feedback channel (not shared publicly) until the new app replaces it | Approved (owner, 2026-12-02) |
| AD-38 | Accounts: Supabase project `ntrcppaqtisomiwteycd` (new account); the owner's existing Cloudflare account | Approved (owner, 2026-12-02) |
| AD-53 | **Sign in with Google or email** (proven identity at sign-up without a SIM); the phone number is still asked but stays unverified, not unique, and is never used for sign-in or automatic linking. Spec M9 | Approved (owner, 2026-12-10; built after the adversarial testing window) |
| AD-54 | **Live camera on hold, photos by upload:** the live camera is hidden, not deleted (one setting, `LIVE_CAMERA`, brings it back). Measuring from photos is by upload only, front, side and back, each step with a drawn example of the pose, and a progress bar while the measurements are worked out. The back photo is still asked for. The pose tool stays to check each photo and hide faces (M8 spec §11) | Approved (owner, 2026-12-11) |
| AD-55 | **Security hardening, phase B:** (1) a suspended account is refused on every Worker route, every table and every database call, including live updates; no data is deleted, and lifting the suspension restores access. (2) Uploaded pictures are stored without location, camera details or notes (metadata removed on the server, picture not re-encoded). Public images are cached for 1 hour, and unused or removed files are cleaned hourly. (3) `/api/health` answers 503 when the database is older than the Worker, so the deploy check fails. (4) A number-change check belongs to the account that started it. (5) Kept photos: when a tailor measures someone, the app shows the agreement for the tailor to read aloud and the box records the person's answer (owner: "what i meant by tailor cluicking it isyes they hold the phone but that is read out to clirent and theclient response is registered"). The statement has its own version (`photos-1`). A person can delete their kept photos in Profile, and a tailor can do it for a walk-in client who asks | Proposed (2026-12-12) |
| AD-59 | **Separate admin sign-in (M12):** `/admin` opens its own sign-in screen when signed out: Google only, no client or tailor choice, no sign-up, and it returns to `/admin`. An account that is not an admin is told "This account has no admin access." and signed out; it never reaches "Finish your account". Admin stays a permission checked on the server (`is_admin()`, M6). Owner, 2026-12-16: "if asked to login as admin and i choose client before goiung there. that seems unot well built". | Approved (owner, 2026-12-16) |
| AD-57 | **Measuring monitor (M10):** each measuring attempt sends one row (outcome, short reason code, model version; no photo or measurement) through the Worker; rows go after 90 days. A Measuring tab on the admin page shows the counts and hand corrections. When refusals and failures reach 30% of the last 20 attempts, admins get a push notification (at most every 6 hours) | Proposed (owner asked 2026-12-16) |
| AD-56 | **Faces and public images (owner, 2026-12-12):** photos shown on screen while measuring (the step previews and the results) have the head covered, like the kept photos. Public images are served only while in use: attached to a profile, cover or piece, not replaced or removed, owner not suspended; a removed piece's photo stops at once. Children stay measured by hand only and their photos are never kept (owner: "Keep it as now") | Approved (owner, 2026-12-12) |
| AD-52 | **Device layouts:** the app picks its layout from the screen width (phone under 768 px, tablet 768–1199 px, computer 1200 px and up), not from the device brand. Tablets get a side rail, computers a side menu, wide pages and Messages as list beside chat; mouse users get hover states. Extends AD-42 | Approved (owner, 2026-12-10) |
| AD-51 | **Camera photos from the gallery:** everyone may pick the camera photos from their gallery instead of taking them live; each photo gets the same checks and is refused with the reason if it fails. The person is asked for recent photos. Gallery photos are treated like camera photos, "Keep my photos" included | Approved (owner, 2026-12-10) |
| AD-50 | **Tailor privacy:** the public (visitors and other users) sees a tailor's workshop name and town, never their personal name or area; search does not match them | Approved (owner, 2026-12-10) |
| AD-49 | **Sample accounts on the live app**, tagged "Sample", in the number block +237 699 00 0xxx, made through a Worker route open only while a temporary secret is set. Amends architecture §S-3 ("No auto-seeding") for these accounts only | Approved (owner, 2026-12-10) |
| AD-48 | **Body M warnings in our own words:** the app writes its own English and French text for each known model warning, with the same meaning; an unknown warning is shown as the model returns it. Amends AD-32 for model warnings | Approved (owner, 2026-12-10) |
| AD-47 | **Body M files in R2 `sc-models`** (private), served by the Worker at `/models/anthro/<version>/`, with the SHA-256 of `MANIFEST.json` built into the app. Amends AD-46 for Body M only; MediaPipe stays as in AD-46 | Approved (owner, 2026-12-10) |
| AD-46 | **Camera files are the app's own static files** (`/models/<engine>/<version>/`), with their SHA-256 hashes built into the app, instead of R2 `sc-public`. Amends the location in AD-23 and architecture §9.3; everything else in AD-23 stays | Approved (M5, 2026-12-08) |
| AD-45 | **Push sending library:** `@block65/webcrypto-web-push` (MIT, one small dependency `uint8array-extras`, MIT) encrypts notifications in the Worker with the current standard (aes128gcm, VAPID). Owner first chose `@pushforge/builder`, then switched when it turned out to support only the older `aesgcm`, which Apple does not accept | Approved (owner, 2026-12-06) |
| AD-44 | **Phone numbers shared by choice:** hidden by default; "Share my number" inside a conversation; tailors may show theirs on their workshop (off by default); safety tip and a daily limit on new conversations. Replaces M2 Q2 | Approved (owner, 2026-12-06) |
| AD-43 | **Clear wording and design pass:** words say what they mean, in the user's language; screens may depart from the prototype where its design is weak (first: tailor card, shelf tabs, empty states; place and specialty names translated) | Approved (owner, 2026-12-06) |
| AD-42 | **Fits every screen:** the app adapts to the device viewing it (small and large phones, tablets, computers); tablets and computers get their own responsive layout, not a phone-sized column; it turns upright or sideways; checked at set sizes before every release | Approved (owner requirement, 2026-12-05; tablet layout and rotation 2026-12-05) |
| AD-41 | **WhatsApp check on hold:** open sign-up for testers, numbers marked "not verified", forgot PIN and change number paused; one switch (`PHONE_CHECK`) turns it back on | Approved (owner, 2026-12-05); **must be reversed before release to other testers** |
| AD-40 | Roles: one role at sign-up; the role step stays at sign-in; a second role only via Profile; tailor verification method open (OPEN-08) | Approved (owner, 2026-12-05) |
| AD-39 | **Design fidelity:** the new app reproduces the Figma Make design exactly: verbatim CSS, same markup and class names, same images and copy, verified side by side | Approved (owner, 2026-12-02) |

> **2026-12-02:** The owner approved the architecture ("let us move on"). All entries marked *Proposed* above are now **approved** (AD-06, 07, 08, 12, 14, 15, 20, 24, 25).

---

## Decisions

### AD-01: Running cost ceiling
- **Context:** Student-run project; anthro-collect runs at $0.
- **Options:** strictly $0 · ≤$30/month · ≤$100/month.
- **Decision:** **$0 target, $10/month worst case.** The Supabase project will be kept active.
- **Consequences:** Free tiers only. No Supabase Pro (no automatic backups, so AD-12). WhatsApp verification must be free (AD-16). Growth beyond free limits needs a new decision.
- **Affects:** every infrastructure choice. **Status:** approved (owner, 2026-12-02).

### AD-02: Team
- **Decision:** Owner (Patience) with Claude Code.
- **Consequences:** One language (TypeScript). Managed services only. Spec-driven with tests and CI as safety nets.
- **Status:** approved (owner).

### AD-03: App format
- **Context:** Native-app design intent. The owner has an iPhone and no Android device. Android dominates in Cameroon.
- **Options:** PWA first · Capacitor now · React Native.
- **Decision:** **PWA first** (installable from a link on iPhone and Android). **APK later** from the same app (AD-08).
- **Consequences:** Testable on the owner's iPhone. Android is tested with the emulator and testers. iPhone push requires Home Screen install (AD-20).
- **Status:** approved (owner).

### AD-04: Reuse the anthro-collect stack
- **Decision:** Vite + React PWA, one Cloudflare Worker, R2, Supabase Auth + Postgres RLS, Turnstile, Vitest/PGlite, GitHub Actions. Same spec-driven process.
- **Why:** proven by the owner, $0, shared patterns (login lockout, hidden login id), and the shared mask code S9/F9 requires.
- **Rejected:** keep Next.js + add Supabase. That needs a server host (Vercel's free plan forbids commercial use) and splits ways of working.
- **Status:** approved (owner).

### AD-05: Frontend framework
- **Decision:** Vite + React 19 + TypeScript + Tailwind v4. **Port** the screens and design from `StitchFlow.tsx`; do not port the orphaned prototype.
- **Consequences:** Next.js, Payload and `@payloadcms/figma` are removed. The Figma version stays in git history (baseline `1198c37`).
- **Status:** approved (via AD-04).

### AD-06: Routing
- **Decision:** Real URLs with a small router library (chosen at implementation; one dependency).
- **Why:** back button (FB-T1), shared links (P1), deep links.
- **Status:** proposed.

### AD-07: Interface languages
- **Decision:** EN/FR selectable by the user (owner). Implemented with typed dictionaries, no i18n library (proposed).
- **Status:** language choice approved; implementation proposed.

### AD-08: APK path
- **Decision:** Wrap the PWA as a Trusted Web Activity (PWABuilder or Bubblewrap) once the own domain exists.
- **Rejected for now:** Capacitor, React Native.
- **Status:** proposed.

### AD-09 / AD-10 / AD-11: Supabase project
- **Decision:** A **new free project** under a separate account/org (the free-project limit is used by anthro-collect and Set 2). Region **Europe: West EU (Ireland, `eu-west-1`)**, as created by the owner (2026-12-04). Frankfurt or London would have been equivalent; any nearby European region meets the aim of short network distance to Cameroon.
- **Consequences:** Research data and app data stay fully apart. Cross-border storage must be checked against Cameroon's law (OPEN-03) before production launch.
- **Status:** approved (owner).

### AD-12: Backups
- **Decision:** Weekly encrypted `pg_dump` to a private R2 bucket via GitHub Action. Restore tested before launch.
- **Status:** proposed.

### AD-13: Cloudflare Worker
- **Decision:** One Worker serves static assets and all `/api` routes. Secrets live only in Worker secrets.
- **Status:** approved (via AD-04).

### AD-14: File storage
- **Decision:** R2 buckets `sc-public` (catalogue, avatars), `sc-private` (chat, measurements; Worker-checked access) and `sc-backup`. Magic-byte type checks; SVG refused.
- **Why:** 10 GB free with no download fees, versus Supabase's 1 GB. Fixes audit S-1/S-6.
- **Status:** proposed.

### AD-15: Phone + PIN authentication
- **Decision:**
  - The hidden login id is `<digits>@phone.stitchconnect.invalid`.
  - The Supabase password is `HMAC(PIN_PEPPER, phone:pin)`, computed in the Worker.
  - Lockout per account and per IP; Turnstile; one generic sign-in error.
  - 90-day inactivity sign-out; sign-out of other sessions on PIN or phone change.
- **Why:** keeps 4–6 digit PINs (spec), makes stolen data useless for PIN guessing, closes audit S-2/S-5/S-18 and FB-T9.
- **Consequences:** Sign-in must go through the Worker. Losing `PIN_PEPPER` would lock everyone out: **back it up offline.**
- **Status:** proposed.

### AD-16: WhatsApp ownership check
- **Context:** Sending codes costs money per message. Messages users send to a business are free ⚠.
- **Options:** user sends the code to us · we send codes (paid) · both.
- **Decision:** **The user sends the code to the business number** via a prefilled WhatsApp link; the webhook confirms it.
- **Consequences:** One extra tap. Requires a Meta app, webhook and business number (AD-17). Used for sign-up, PIN reset and change number.
- **Status:** approved (owner).

### AD-17: WhatsApp number
- **Decision:** Development uses the existing Meta app and test number from the Figma version (≤5 testers). A dedicated prepaid business SIM, kept active permanently, is registered before launch.
- **Risk:** a recycled business number can be taken over. Keep the SIM topped up.
- **Status:** approved (owner). OPEN-04 to confirm test-number behaviour.

### AD-18: Order summary engine
- **Decision:** Cloudflare Workers AI multilingual model (reads French and English). Keyword rules (+French) as automatic fallback. Engine recorded per order. Reference images are separate (FB-C6).
- **Upgrade path:** paid API (e.g. Claude Haiku) inside the same Worker route.
- **Status:** approved (owner).

### AD-19: Translation
- **Decision:** Workers AI EN↔FR translation with a database cache.
- **Upgrade path:** DeepL Free or Azure Translator if quality is insufficient.
- **Status:** approved (owner).

### AD-20: Push notifications
- **Decision:** Web Push (VAPID) from the Worker.
- **Limitation:** iPhone needs the app installed to the Home Screen (iOS 16.4+).
- **Status:** proposed.

### AD-21 / AD-22 / AD-23: Body M
- **Decision:**
  - A `MeasurementEngine` interface. `estimate-v0` (current method, self-hosted, labelled as an estimate) ships first. `bodym-r4` follows the S9 pipeline when the model is delivered.
  - The capture flow adopts the BodyM pose now and adds optional weight and sex.
  - Model assets (about 30–35 MB) are self-hosted, downloaded on first camera use, SHA-256 checked, cached offline and updated by manifest.
- **Open:** OPEN-01 (ONNX Runtime Web approval), OPEN-02 (`anthro-output/1` document), OPEN-06 (licence).
- **Status:** approved (owner).

### AD-24 / AD-25: Delivery process and environments
- **Decision:**
  - Feature branches with pull requests that the owner approves. CI gates every change. Deploy on merge.
  - Local + production only, because there is just one free cloud project. Production database changes only on the owner's explicit "approve db push".
- **Status:** proposed.

### AD-26: Web address
- **Decision:** Free `workers.dev` address now; own domain before public launch (also required for AD-08).
- **Status:** approved (owner).

### AD-27: ONNX Runtime Web
- **Decision:** ONNX Runtime Web (JavaScript + WebAssembly) runs the cut-out model and BodyM r4 on the phone. It is self-hosted and hash-checked (AD-23).
- **Status:** approved (owner, 2026-12-02).

### AD-28: Measurement contract and catalogue
- **Context:** The model document (25 Nov 2026) defines `anthro-output/1`:
  - 24 measurements for women and 18 for men;
  - quality, source, definition match, error and flags per value;
  - retake, warnings and refusals;
  - inputs: front + side photos, height + kind, sex, age range (adults only), optional weight + kind, tilt.
- **Decision:**
  - These codes become the app's single measurement catalogue, mapped from the current camelCase names.
  - Every engine returns `anthro-output/1`, so `estimate-v0` reports `rough` / `geometry`.
  - ~~The camera takes front + side only~~ (superseded by AD-31: three photos). The camera asks height kind, weight + kind and age range.
  - Under-18s cannot use the camera.
  - The app checks the `schema` value and handles the four screen states.
- **Consequences:**
  - The size tags (P19) and tailor tape entries use the same codes.
  - The model's numbers will change, so nothing is hard-coded.
  - The waist definition may change and a "belly girth" code may be added, which would need a catalogue update.
- **Affects:** product spec §9 and P17 (now resolved: outputs known; weight optional), data model `measurements`, the camera flow.
- **Status:** approved.

### AD-29: BodyM licence
- **Context:** The BodyM training data is licensed **non-commercial** (owner, confirmed).
- **Decision:** `bodym-r4` may run in Stitch Connect only while the service is operated non-commercially (no fees, ads or paid tiers). Before any commercial step, the licence must be resolved: permission, retraining on owned data, or removing `bodym-r4`. `estimate-v0` is unaffected.
- **Status:** approved (owner acknowledged).

### AD-30: Database location and product
- **Decision:** Supabase Postgres is the database. Cloudflare D1/KV are not used for app data (no built-in auth, RLS or realtime). The region (Europe) can be changed later by migrating to a new project. The legal check (OPEN-03) is deferred until before public launch.
- **Status:** approved (owner).

### AD-31: Three photos
- **Context:** `bodym-r4` uses only front and side. The owner wants all three views captured.
- **Decision:** The capture flow takes **front, side and back**. Each engine receives the views it declares in `needs`:
  - `estimate-v0` uses all three;
  - `bodym-r4` uses front and side.
- ~~Photos never leave the phone and are discarded after measuring.~~ Superseded by AD-36: unblurred photos never leave the phone; face-hidden photos are kept only with the user's agreement.
- **Consequences:** about 20–30 s longer capture. The flow is ready for future engines (e.g. 3D fit) with no redesign.
- **Status:** approved (owner, 2026-12-02).

### AD-32: No app-added population warning
- **Decision:** Stitch Connect adds no text about validation on Ghanaian, Cameroonian or other populations. Model `warnings` are displayed as returned. Any change to the model's own sentences is made in the model project.
- **Status:** approved (owner).

### AD-33: Standard size chart for ready-to-buy items
- **Context:** The owner does not want tailors to type measurements for each size.
- **Decision:**
  - The app ships a **standard US size chart** (XS, S, M, L, XL; separate women's and men's tables) with reference body measurements in cm, using the catalogue codes (bust/chest, waist, hip at minimum).
  - The tailor **chooses the size(s) closest** to the garment they sewed.
  - Size tags show that size's chart measurements in the viewer's unit.
  - The best-fit highlight compares the client's saved measurements with the chart.
- **To settle in the M2 feature spec:** which published chart to base the numbers on (US brands vary by a few cm). The source is recorded in the data file. The owner approves the table.
- **Consequences:** "closest to your measurements" is an indication, not a guarantee, because garments differ from the chart.
- **Status:** approved (owner).

### AD-34: Terms of Use and Privacy Policy as the user contract (revised by owner, 2026-12-02)
- **Decision:**
  - The sign-up screen shows links to the Privacy Policy and Terms of Use and **one checkbox: "I have read the Privacy Policy and Terms of Use."** The box is not ticked in advance.
  - **Continue** is enabled only when the box is ticked. Continuing means the user approves both.
  - An **Exit** button is shown beside it. Choosing it leaves sign-up and creates no account.
  - Walk-in clients are shown the same text by the tailor, with the same tick-or-exit choice.
  - The accepted version and time are stored in `consents`. Material changes are shown again with the same tick-or-exit choice.
- **Drafts:** `docs/legal/TERMS_OF_USE.md`, `docs/legal/PRIVACY_POLICY.md` (EN; FR before launch). Both are to be reviewed by a qualified person before public launch.
- **Status:** approved (owner, 2026-12-02).

### AD-35: Improvement use of data (supersedes P10; revised by owner, 2026-12-02)
- **Context:** Owner: the service is free, and people who use it agree to their data being used to improve the product.
- **Decision:**
  - The Privacy Policy states that data is used to improve Stitch Connect and its measurement model (Body M). Accepting the policy at sign-up (AD-34) covers this use.
  - **There is no separate "help improve" setting and nothing is pre-selected.** Someone who does not accept exits (AD-34).
  - **Data covered:** measurements, measurement inputs (height, weight, age range, sex), anonymised order details, and face-hidden photos where AD-36 applies. Data is stripped of name and phone before entering any training set.
  - **Excluded:** message contents, phone numbers, names, unblurred photos, and data of people under 18.
- **Note:** Body M's non-commercial licence (AD-29) still applies.
- **Supersedes:** product spec P10 (optional opt-in) and `SECURITY_SPEC.md` PRV-02.
- **Status:** approved (owner).

### AD-36: Face-hidden photos kept with agreement (supersedes A6)
- **Decision:**
  - At the camera step the user (or the walk-in client, through the tailor) is asked separately: **"Keep my photos, with my face hidden, to improve measurements?"** It is off unless they agree.
  - If they agree, the three photos are **face-hidden on the phone** using the anthro-collect method (face detector + head-zone cover, location data removed by re-encoding). Only then are they uploaded to a private R2 bucket (`sc-research`), linked to the measurement.
  - Unblurred photos never leave the phone. If they decline, photos are discarded after measuring, as before.
  - Stored photos are deleted when the account is deleted.
- **Consequences:**
  - The walk-in consent text "photos … then deleted" must change.
  - New bucket and table (`research_photos`).
  - Security controls SEC-100/101 are updated.
  - The face-hiding code is shared with anthro-collect (the same F9 tool).
  - More sensitive data held, so access is limited to the owner/model team via a separate key.
- **Status:** approved (owner).

### AD-39: Design fidelity to the Figma Make prototype
- **Context:** Owner: the application must capture accurately what the Figma Make design captured, including the welcome carousel images on first arrival.
- **Decision:**
  1. **Verbatim styles.** The prototype's stylesheet (the `css` string in `StitchFlow.tsx`) is copied unchanged into `app/src/styles/stitchflow.css`, under the same `.sf` root container. Ported screens use the **same markup and class names**. They are not re-expressed in Tailwind. Tailwind is kept only for new elements that have no prototype equivalent.
  2. **Same assets and copy.** Images (carousel photos, logos) are copied byte for byte. The English text is kept word for word. French is a translation of it.
  3. **Same behaviour.** Timings and animations match: splash 1.7 s, carousel 4.5 s per photo, pausing when the app is hidden, the reduced-motion rule.
  4. **Reference harness.** In development only, `/reference/` renders the original prototype component next to the new app. **Every ported screen is compared side by side at 375 × 812** before its pull request, and any difference is listed in the PR.
  5. Where an **approved decision requires a change** (e.g. the language picker at first launch, AD-07; generic sign-in error, FB-T9; three-tab workshop, FB-T2), the change follows the prototype's existing visual vocabulary, and the PR names it as a deliberate difference.
- **Consequences:** Overrides the "use Tailwind utilities" preference for ported screens. M0's invented placeholder home screen is replaced by the prototype's splash and welcome screen.
- **Status:** approved (owner).

### AD-53: Sign in with Google or email
- **Context:** the WhatsApp check is off until a SIM is available, so sign-up proves nothing about the person.
- **Owner request (2026-12-10):** "not having a sim yet to verify by sim is no excuse to build an application without security or authentication … let us create a login wherein people can sign in by their gmail or by their email … then on the signup step, we should ask for the phone number."
- **Proposal:** Supabase Auth Google sign-in and email one-time codes, Turnstile before codes, unverified phone kept apart from the sign-in phone. Free services only. Details, open questions D1–D4 and steps: `specs/features/M9-email-google-signin.md`.
- **Decision (owner, 2026-12-10):** "I approve the recomended." D1 Gmail app password, D2 phone + PIN hidden for new sign-ups, D3 unverified tailors listed without the call button, D4 linking later. Built after the adversarial testing window, as the fix for the sign-up finding.
- **Status:** approved.

### AD-52: Device layouts (extends AD-42)
- **Context:** laptop feedback: the app "did not seem like an app but like clicking pages". AD-42 already asks for a layout per device.
- **Decision (owner, 2026-12-10):** "on the laptop layout, detect the decice and let the experience betailored to the devoce, from a phonce of differnt screen sizes to a tablet(ios or androisd) and a laptop or desktop display. put on you design and user expereience hat for this."
- **How:** the screen width decides (`src/lib/useScreen.ts`, same numbers in `index.css`), which is right for any brand, foldables and turned tablets. Brand detection (user agent) was not used: it is unreliable and cannot tell a small laptop window from a large one. Spec: `specs/features/M7-device-layouts.md`.
- **Status:** approved by the owner, 2026-12-10.

### AD-51: Camera photos from the gallery
- **Context:** while testing Body M the owner uploaded photos from the device; testers may not be at a place to take photos.
- **Decision (owner, 2026-12-10):** "Let us give the photo upload option to everyone. If soeone decideds to add the photos from galerey, then they should ne notified to upload a recent image. No do not keeep them out." (the last part answers whether gallery photos should be left out of "Keep my photos").
- **How:** on the camera intro, "Use photos from my gallery" beside "Start camera". Each view (front, back, side) is picked and checked like a live photo (one person, pose, arms, feet, light, outline). A refused photo shows why, and the person picks another. A note asks for recent photos; one older than 90 days by its file date gets an extra note (it does not block). Photos stay in memory as in SEC-101. Spec: M5 §1.9.
- **Status:** approved by the owner, 2026-12-10.

### AD-50: Tailor privacy on the public workshop
- **Context:** the public tailor list carried the tailor's personal name and area; cards and the workshop page showed them.
- **Decision (owner, 2026-12-10):** "yes enforce the tailor privacy" (answer to: show only the workshop name and location, hide the personal name and address?).
- **How:** `public_tailors.name` is the workshop name and `area` is empty (migration `20261214000000_m7_privacy_fixes.sql`); search matches neither. The personal name stays in the tailor's own profile and in their conversations. Matches PRIVACY_POLICY §2 (the public workshop page lists the workshop name, not the person's name).
- **Status:** approved by the owner, 2026-12-10. Reaches production after "approve db push".

### AD-49: Sample accounts on the live app (amends architecture S-3 for these accounts)
- **Context:** the owner wants testers to "appreciate the app in action with sample people on it": tailors in Cameroon and Ghana with pieces, and some clients. Architecture S-3 says "No auto-seeding. Demo data exists only in local development seeds." Accounts made locally cannot sign in on the live app (different PIN pepper).
- **Decision (owner, 2026-12-10):** "let us have tagged sample on the live app. Yes use that block of numbers. Put some ghana and Cameroon. You have my permission to download free-licence photos online. Alright do that for the pins and number file."
- **How:**
  - `profiles.is_sample`; the app shows a "Sample" tag on their workshops; admin numbers leave them out.
  - `POST /api/samples/account` and `/api/samples/remove` answer only while the `SAMPLE_TOKEN` secret (at least 32 characters) is set, and only for numbers starting +23769900. They never take over a real account. The secret is set for the run and deleted after.
  - `scripts/sample-accounts.mjs` makes the accounts, pieces (free-licence Wikimedia Commons photos, credited in each piece's description), chats and two orders. Numbers, PINs and details go to `app/samples.local/` (git-ignored), never to Git or chat.
  - Each account has its own random PIN (no shared or default PIN, unlike S-3's `1234`).

### AD-48: Body M warnings in our own English and French (amends AD-32)
- **Context:** Body M returns warnings (for example, weight missing or a photo problem) as short English codes and text. AD-32 says the app adds no population warnings of its own.
- **Decision (owner, 2026-12-10):** "Can we create the english warnings from this side?" then "Use our own english and french". The app keeps a table of known warning codes with its own EN and FR text in `en.ts` / `fr.ts`, same meaning as the model's; an unknown code is shown as the model returned it. AD-32 still holds: no new population warning is added.
- **Status:** approved by the owner, 2026-12-10.

### AD-47: Body M files kept in R2 `sc-models` (amends AD-46 for Body M)
- **Context:** Body M r4 needs two model files (22.4 MB and 22.1 MB) plus `model_config.json` and `MANIFEST.json`. The model project never commits model files (its D-014); Stitch Connect deploys from GitHub, so AD-46 (files in the repository) cannot hold them.
- **Options:** (a) commit them anyway (breaks D-014, and puts BodyM-derived weights in a public repository); (b) R2 bucket, served by the Worker from our own address; (c) a build step that downloads them from private storage (needs a storage key in CI).
- **Proposal:** (b). Owner created `sc-models` and approved the upload (2026-12-09). The Worker serves only allow-listed names, read-only, same origin. The SHA-256 of `MANIFEST.json` is built into the app; the app checks the manifest, then each file, before use (SEC-70).
- **Consequences:** a new model version is an upload plus an app release with the new manifest checksum. The service worker caches the files after the first download. Files stay reachable from the browser (non-commercial only, AD-29).
- **Status:** approved by the owner, 2026-12-10 ("Yes keep the files in SC-models").

### AD-46: Camera files served as the app's static files (amends the location in AD-23)
- **Context:** M5 needs the MediaPipe WebAssembly (about 15 MB, from the pinned npm package) and two model files (about 6 MB, Apache-2.0) on our own address, hash-checked (AD-23, SEC-70, audit S-13). Architecture §9.3 put them in R2 `sc-public` with a manifest there.
- **Options:** (a) R2 `sc-public`, uploaded by a script per version, manifest in R2; (b) the app's own static files, deployed with the app, hashes in the app's code.
- **Proposal:** (b). The files sit in `public/models/estimate-v0/<version>/`; the WebAssembly is copied from `node_modules` before each build; `src/features/camera/files.json` holds each file's SHA-256 and size and is built into the app. The app checks every file before use and hands the checked WebAssembly over from memory.
- **Why:** the app and its camera files always ship together (no upload step to forget, no app/model mismatch); the hashes come with the app's own code rather than from the same place as the files; no extra Worker or R2 traffic. Cloudflare's 25 MiB per-file limit holds (largest file about 15 MB).
- **Consequences:**
  - The two model files are kept in the repository (about 6 MB); the WebAssembly is not (copied at build).
  - The service worker does not precache them; they download on first camera use into their own cache (`camera-files`), then the camera works offline.
  - A new engine version is a new folder and a new app release. The "download only after the user agrees" update rule of §9.3 applies to `bodym-r4` (M8), whose files are larger; it may need R2 then (decided in M8).
  - CSP `connect-src` adds `blob:` so the checked WebAssembly can be handed over from memory.
- **Status:** approved by the owner, 2026-12-08 ("Approve AD-46").

### AD-45: Push sending library
- **Context:** Web Push messages must be encrypted for each device and signed by the server (spec M3 §2.4, Q2). The owner chose to have the Worker do it ("let the cloudflare workers handle the notification encryption"). The usual Node library (`web-push`) does not run on Cloudflare Workers.
- **Options:** `@pushforge/builder` (no dependencies), `@block65/webcrypto-web-push` (one small dependency), or about 200 hand-written lines.
- **Decision (owner's choice, 2026-12-06):** the owner first chose `@pushforge/builder`. While testing it, the request it built used the older draft encryption `aesgcm`; the current standard is `aes128gcm`, and the other library's notes say Apple accepts only the current one. The owner then chose **`@block65/webcrypto-web-push` 2.0.0** (MIT; its one dependency `uint8array-extras` is MIT with no dependencies of its own). Versions are pinned.
- **Consequences:** a test builds a real encrypted request and checks the `aes128gcm` encoding, the VAPID signature header and that the text is not readable in the body. The Worker only posts to the browsers' own push services (Google, Apple, Mozilla, Microsoft). Keys: public key in `wrangler.jsonc`, private key as a Worker secret (SETUP.md §7).
- **Status:** approved (owner, 2026-12-06).

### AD-44: Phone numbers shared by choice
- **Context:** M2 let every signed-in person see a tailor's number (M2 Q2). While planning chat, the owner raised the risk: "If someone is a fake client and wants to steal people's contact details from the platform for mobile money scams… How can we really prevent these kinds of things?" The owner wants the app to model how people already find a tailor (a friend passes on a number and you call), without a "request to connect" step.
- **Decision (owner's choice, 2026-12-06):**
  - Numbers are **hidden by default** for everyone.
  - In a conversation, either person can tap **"Share my number"**; the other person then sees Call. A share can be withdrawn.
  - A tailor may turn on **"Show my number on my workshop"** (off by default); then signed-in people see Call there, as in M2.
  - A tailor never sees a client's number unless the client shares it.
  - Added protections: a safety tip in each new conversation, at most 20 new conversations per account per day, and the WhatsApp check back on before other testers (AD-41). Report and block follow in M6.
- **Not now:** calling inside the app (the owner asked about Uber-style calls). Masked phone numbers cost money per minute; internet calls need relay servers and fail on weak networks; an iPhone web app cannot ring when closed. To revisit with the Android app (M9).
- **Consequences:** M3 spec §1.7; `tailor_phone` returns a number only when the tailor opted in; Privacy Policy §6 updated.
- **Status:** approved (owner, 2026-12-06).

### AD-43: Clear wording and a design pass over the prototype
- **Context:** Owner, looking at the tailor card: the text looked "loose, and verbose", with "no layers to show distinction" between pieces of information, and asked for it to be inspected "as a designer and not just a coder": "This is a fashion application, the design and the code should be on point." The owner did not want more colours. On wording: "We want the communication in this application all round to be clear, saying what it means, and meaning what it says in way that is relevant to the user we will be serving." The owner also noticed regions shown in French ("Nord-Ouest") to English users.
- **Decision:**
  - **Design:** a screen may depart from the prototype (AD-39) when its hierarchy, grouping or wording is weak. Colours, fonts and images stay the prototype's. Each departure is listed in the discussion log.
  - **First changes (M2):** tailor card (workshop name 21 px serif, the size the prototype meant but lost to a CSS conflict; the person's name and the place on their own lines; place with the pin icon; specialties as tags, at most three plus "+N"; a short dashed placeholder instead of two sentences when there are no pieces); shelf tabs on one line with a quieter count; the empty-shelf box in the app's own colours; "Sign in" on the title's line; the workshop place line now includes the city.
  - **Wording:** shelf "Materials in stock" becomes "Materials" (FR "Tissus"); "What I make" kept at the owner's choice (it reads as the tailor speaking, matching "I can make this" in the form); "No pieces yet. You can already send a message."; "No pieces on this shelf yet."
  - **Language:** names are shown in the user's language where an official one exists. Cameroon regions have official English names (North-West, Far North, Adamawa…); the stored value stays the French official name so saved profiles keep working. Country names follow the interface language everywhere. Specialties have French names. Other countries keep their own official region names.
- **Status:** approved (owner, 2026-12-06).

### AD-42: The app fits the screen of any device
- **Context:** Owner: "the application should be able to adjust to the screen of the device accessing it". It had not been written down as a requirement.
- **Decision:**
  - **Phones** (narrowest supported width 320 px, e.g. small Android phones; up to large phones about 430 px): the app fills the screen width. Nothing is cut off, there is no sideways scrolling, and buttons stay at least 44 px tall.
  - **Tablets and computers (768 px and wider):** owner: "what does a responsive screen mean. That is what I want". The layout rearranges to use the whole screen instead of the prototype's phone-width column: the welcome photo and text sit side by side; other screens fill the width with their content in a centred column wide enough to read; the two role cards sit side by side; pop-up sheets become a centred dialog. Colours, fonts, images and wording stay the prototype's. This is the one deliberate exception to AD-39, which still applies in full to phones.
  - **Rotation:** owner chose "Allow both". The installed app turns upright and sideways (manifest `orientation: any`); phones turned sideways (e.g. 812 × 375) use the wide layout.
  - **Device details:** iPhone notch and home-bar areas are respected; heights use `dvh`, so the browser bars don't hide buttons. Typing must not make the page zoom (form text ≥ 16 px where the prototype allows).
- **Verification (T-F-27):** before each release, every new or changed screen is checked at **320, 360, 375, 390 and 430 px** (phones), **812 × 375** (phone sideways), **768 × 1024** and **1024 × 768** (tablet upright and sideways) and **1280 px** (computer): no sideways scrolling, nothing overlapping or cut off. Automated checks run in CI once Playwright end-to-end tests are added (M7). Until then the check is run in the browser and noted in the pull request.
- **Status:** approved (owner requirement).

### AD-41: WhatsApp ownership check on hold (temporary)
- **Context:** The owner put the Meta/WhatsApp setup on hold to keep progressing, and chose open sign-up for testers. They will fix it before the product goes to other testers.
- **Decision:**
  - A switch, `PHONE_CHECK` in `app/wrangler.jsonc`, now set to **`"off"`**. While off:
    - **Sign-up is open:** the number is typed, and the PIN is set without a WhatsApp check. The bot check (Turnstile) is still required.
    - Each profile records **`phone_verified = false`**, and Profile shows "not verified".
    - **Forgot PIN and change number are paused** ("available soon"). Without the check, a PIN reset would let anyone take over someone else's account.
    - Starting a WhatsApp check answers "paused".
  - Setting it to `"whatsapp"` (after the Meta setup in `SETUP.md` §4.3) restores AD-16 as built and tested.
- **Accepted risks while off** (testers only):
  - someone can register a number that isn't theirs;
  - sign-up reveals whether a number already has an account;
  - a tester who forgets their PIN needs help from the team.
- **Before release to other testers:** switch on, and have existing "not verified" accounts confirm their number. That flow is to be specified when the check comes back.
- **Status:** approved (owner, 2026-12-05). Temporary; supersedes AD-16 only while the switch is off.

### AD-40: Roles and tailor trust
- **Context:** The owner does not want every person to automatically hold both client and tailor roles. Tailors should eventually be verifiable as real tailors.
- **Decision:**
  - Each account starts with the one role chosen at sign-up.
  - The prototype's role step stays at sign-in.
  - A second role is added only deliberately, from Profile.
  - In M1, tailor accounts are **self-declared**.
- **Open (OPEN-08):** how a tailor is verified (options in the M1 discussion: admin check of a shop photo or short WhatsApp video call → "Verified" badge; vouching by a tailors' association; business registration; later, client reviews). Decide before public launch. The admin side fits M6.
- **Status:** approved (owner, 2026-12-05). Refines P2.

---

## Outstanding decisions

See `TECHNICAL_ARCHITECTURE.md` §14: OPEN-01 … OPEN-07.

## Deferred decisions

- ~~P17 Body M outputs~~: resolved by AD-28.
- OPEN-03 legal check of EU data location (before public launch).
- Ratings/reviews (P14).
- SMS fallback (P4).
- In-app payments (P5).

## Rejected approaches

| Approach | Why rejected |
|---|---|
| Keep Payload on Figma Cloud | Locked to Figma's platform; owner is leaving Figma hosting |
| Next.js + Supabase | Needs a server host; doesn't match anthro-collect (AD-04) |
| Sending WhatsApp codes to users | Per-message cost (AD-16) |
| Supabase Storage for files | Smaller free allowance than R2 (AD-14) |
| Loading ML code/models from public CDNs | Supply-chain risk, breaks offline use (audit S-13) |
| Paid Supabase Pro at launch | Above budget (AD-01) |

## Change history

| Date | Change |
|---|---|
| 2026-12-02 | Created from Phase 3 Q&A. AD-01 to AD-26 recorded |
| 2026-12-02 | AD-34/AD-35 revised by owner: one "I have read" checkbox + Exit option; no default setting or toggle for improvement use |
| 2026-12-02 | AD-34 (Terms/Privacy as contract), AD-35 (improvement use), AD-36 (face-hidden photos with agreement) |
| 2026-12-02 | AD-31 (three photos), AD-32 (no population warning), AD-33 (standard size chart) |
| 2026-12-02 | Architecture approved; proposed entries approved; AD-27 to AD-30 added (ONNX Runtime Web, `anthro-output/1`, licence, database location) |
| 2026-12-08 | AD-46 proposed (M5): camera files as the app's static files, amending the location in AD-23 |
| 2026-12-08 | AD-46 approved by the owner |
| 2026-12-09 | AD-47 proposed (M8): Body M files in R2 `sc-models` |
| 2026-12-10 | AD-47 approved by the owner |
| 2026-12-10 | AD-48 (own EN/FR Body M warnings) approved by the owner; M8 pilot accuracy check (T-BM-11) dropped |
| 2026-12-10 | AD-49 (sample accounts on the live app) approved by the owner. AD-47 and AD-48 are on the M8 branch |
| 2026-12-10 | AD-50 (tailor privacy), AD-51 (camera photos from the gallery) and AD-52 (device layouts) approved by the owner |
| 2026-12-10 | AD-53 (sign in with Google or email, M9) approved by the owner; built after the adversarial testing window |
| 2026-12-12 | AD-55 (security hardening, phase B) proposed |
| 2026-12-12 | AD-56 (faces on screen, public images only while in use) approved by the owner |
