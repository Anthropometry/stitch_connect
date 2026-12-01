# Stitch Connect: Codebase Audit (Phase One)

| | |
|---|---|
| **Status** | Draft. Awaiting owner review |
| **Audit date** | 2026-12-01 |
| **Repository** | `Documents/Stitch_connect` (downloaded Figma Make export) |
| **Scope** | Every file in the repository, except `src/app/(payload)/` (Payload-generated) and `pnpm-lock.yaml` (inspected only for dependency versions) |
| **Constraints honoured** | No application code, configuration or dependency changes. No installs. No external services contacted. This file is the only file created. |

---

## 1. Executive summary

**Stitch Connect is further along than a visual prototype, and less secure than it looks.**

1. **It already has a working backend, and the backend is not Supabase.** The Figma Make export is a full-stack **Next.js 16 + Payload CMS 4 (beta)** app. Its database, file storage, admin auth and hosting are supplied by **Figma Cloud** through `@payloadcms/figma` (beta). All live app behaviour runs through one hand-written API route (`src/app/api/stitch/route.ts`, about 2,400 lines). That route has its own phone-number + PIN login, WhatsApp one-time codes, sessions, messaging, measurements, tailor catalogues and order "briefs".
2. **Most user journeys are really implemented, not mocked.** These include sign-up and sign-in, tailor discovery and search, workshop catalogues, chat (text, photos, PDFs, voice notes), measurement capture and storage, walk-in clients, and order status. The main simulated or heuristic piece is **body measurement from the camera**. It uses Google MediaPipe pose detection plus hand-tuned geometry in the browser, which is a stand-in for Body M.
3. **The backend is tied to the Figma Make platform.** Outside Figma Make, the downloaded code has no database, no file storage, no admin login and no deploy target. Those come from platform-owned environment variables that are not in the repo. **Any move to Supabase is a backend replacement, not an add-on.** Any real user data in the Figma Cloud database would need migrating.
4. **There are critical security problems that must be fixed before any real use:**
   - **All uploaded files are publicly listable.** The `media` collection allows anonymous read, so `GET /api/media` returns every chat photo, voice note and measurement PDF.
   - **PIN login has no brute-force protection.** PINs are 4–6 digits, tailor phone numbers are shown publicly, and there is no attempt limit or lockout.
   - **Demo accounts with PIN `1234` are created automatically** on the first request to any empty database, production included.
   - **A tailor can link themselves to any existing client** by typing that client's phone number into the walk-in form. That gives them the client's contact details and lets them message and add measurements without the client agreeing.
   - **Sessions never expire.** Tokens sit in `localStorage`.
   - Unauthenticated AI endpoint, SVG upload/XSS risk, secrets stored in the CMS database, runtime code loaded from a CDN, and more. See §7.
5. **There is no engineering safety net.** The folder is not a git repository. There are no tests, no lint configuration and no CI. TypeScript errors are ignored at build time. Core frameworks are pre-release (beta). The 6,471-line single client component makes change risky.
6. **No Body M model artefact was found in this repository.** Two sibling folders (`Data_Collector`, `anthro-collect`) contain a data-collection app with "BodyM pose" drawings and the same MediaPipe model files. No trained Body M weights were found. See §9.

---

## 2. Technology stack (as found)

| Layer | Technology | Version | Notes |
|---|---|---|---|
| Runtime | Node.js | `.mise.toml`: 24.22.3 (machine has 24.22.1) | `engines`: `^24.22.3 \|\| >=26.13.1` |
| Package manager | pnpm | 10.34.3 (pinned via mise) | **Not installed on this machine**; `node_modules` absent |
| Framework | Next.js (App Router) | 16.4.6 | `output: 'standalone'`, custom image loader |
| UI | React / React DOM | 19.3.1 | Entire app is one `'use client'` component |
| CMS / backend | Payload | **4.0.0-beta.11** | Pre-release |
| Platform adapter | `@payloadcms/figma` | **1.0.0-beta.4** | Supplies DB, storage, admin SSO, secrets (platform-owned) |
| Payload plugins | `plugin-mcp`, `plugin-cloud-storage`, `richtext-lexical` | 4.0.0-beta.11 | MCP plugin is **enabled** (`payload.config.ts:44`) |
| Styling | Tailwind CSS v4 + a large inline CSS string | 4.x | Tailwind is barely used. The live UI is styled by a ~430-line CSS template string inside `StitchFlow.tsx` |
| Fonts | Google Fonts (DM Serif Display, Manrope) | runtime `@import` | Third-party request on every page load |
| Image processing | sharp | 0.35.x | Used by Payload |
| Formatter | oxfmt | 0.73 | No linter configured |
| Language | TypeScript | 6.0.3 | `strict: true` but `ignoreBuildErrors: true`, and heavy use of `any` in the API |
| Hosting | Figma Make deploy → AWS Lambda adapter (`.figma/make/deploy.json`) | n/a | Platform-managed |
| On-device ML (runtime-loaded) | MediaPipe Tasks Vision (Pose Landmarker Lite) | 0.10.14 | Loaded **from jsDelivr and Google Cloud Storage at runtime**, not bundled |
| External APIs | Meta WhatsApp Cloud API (Graph v23.0 / v21.0), OpenAI Responses API (`gpt-4.1-mini`), MyMemory translation (browser), Chrome built-in Translator API (browser) | n/a | See §6 |

**Not present:** Supabase, any test framework, ESLint, CI configuration, Dockerfile, `.env.example`, git history, error monitoring, analytics (GA hook exists but is unconfigured).

---

## 3. Repository structure

```
Stitch_connect/
├── .figma/                     Figma Make lifecycle scripts and settings (install, dev, deploy, site.json)
├── AGENTS.md / CLAUDE.md       Figma Make agent instructions (Payload-centric)
├── next.config.ts              Next + Payload wrapper; ignores TS build errors
├── figma-image-loader.ts       Re-exports Figma's next/image loader
├── package.json, pnpm-lock.yaml, pnpm-workspace.yaml, .mise.toml
├── public/
│   ├── brand/stitch-logo.png       used
│   ├── carousel/carousel-1..5.jpg  used (welcome carousel)
│   ├── stitch-atelier.png (1.9 MB) used only by the orphaned component and styles.css
│   ├── tailor-portraits.png (2.0 MB) used only by the orphaned component
│   └── favicon.svg
└── src/
    ├── app/
    │   ├── (frontend)/         layout.tsx, page.tsx (renders StitchFlow), not-found.tsx, styles.css (72 KB)
    │   │   └── .figma/make/[asset]/route.ts   serves favicon/social image
    │   ├── (payload)/          Payload admin + REST/GraphQL routes (generated, not to be edited)
    │   ├── api/stitch/route.ts      THE application backend (2,429 lines)
    │   ├── api/whatsapp/route.ts    Meta webhook (legacy inbound-code flow)
    │   ├── api/tailor-reply/route.ts OpenAI "AI tailor" chat (unused by live UI)
    │   └── .well-known/oauth-protected-resource/  MCP OAuth metadata
    ├── collections/            Admins, Media, Folders, Tags, Stitch.ts (7 app collections + settings global)
    ├── components/
    │   ├── StitchFlow.tsx      LIVE app: 6,471 lines, one file, all screens + CSS
    │   └── StitchConnect.tsx   ORPHANED earlier prototype (localStorage, simulated data)
    ├── lib/
    │   ├── stitchData.ts       Country/dial-code/region data, phone validation, specialties list
    │   ├── imageStore.ts       IndexedDB helper, used only by orphaned component
    │   ├── payload.ts          getPayloadClient / findBySlug / findByField (template)
    │   ├── make-site-settings.ts, make-custom-code.tsx   Figma Make site/head injection
    ├── payload.config.ts
    └── payload-types.ts        Generated types (IDs are strings)
```

**File count:** 67 files outside `node_modules`. About 590 KB of source, and over 80% of it is in four files (`StitchFlow.tsx`, `StitchConnect.tsx`, `api/stitch/route.ts`, `stitchData.ts`).

---

## 4. Application architecture (as built)

### 4.1 Entry point and routing

- `/`: `src/app/(frontend)/page.tsx` renders `<StitchFlow />` (imported under the name `StitchConnect`, which is confusing).
- **There is effectively one route.** All screens (auth, client app, tailor app) are client-side state machines inside `StitchFlow.tsx`, not Next.js routes. The browser URL never changes, except that a `?t=<tailorId>` deep link opens a workshop (`StitchFlow.tsx:4814`). Back/forward, deep links, SEO and code-splitting are therefore unavailable.
- `/admin`: Payload admin (Figma SSO, CMS editors only).
- `/api/stitch`: single POST endpoint. Its `op` field selects one of 29 operations (RPC style). Multipart POSTs are file uploads.
- `/api/whatsapp`, `/api/tailor-reply`, `/api/[...slug]` (Payload REST), `/api/graphql`, `/api/graphql-playground`, `/.well-known/oauth-protected-resource`.

### 4.2 Component hierarchy (live app)

```
StitchFlow (root: token boot, toast, sign-out)           StitchFlow.tsx:5969
├── Splash / WelcomeCarousel
├── Auth  (welcome → role → details → phone → code → pin | signin | forgot → forgotCode → forgotPin)   :1599
├── ClientApp  (views: tailors, workshop, inbox, thread, measure, capture, manual, profile)          :4824
│   ├── Tailors (directory + "nearby" filter + piece search)   :4407
│   ├── TailorWorkshop / Workshop / PieceViewer / RecommendSheet
│   ├── Inbox / Thread (text, file, voice Recorder, measurement share, translation)   :4337 / :3999
│   ├── ClientMeasurements / CaptureFlow → LiveCamera → analyse() / ManualMeasure     :4663 / :3614
│   ├── OrderTracker
│   └── ProfilePage
└── TailorApp  (views: workshop, requests, clients, client, thread, walkIn, measureChoice, addMeasure, camera, profile)   :5754
    ├── Workshop + AddPieceSheet
    ├── ClientsList → ClientFile → BriefCard / BriefEditor
    ├── WalkInForm (consent capture)
    ├── MeasureChoice → CaptureFlow / ManualMeasure
    └── Thread / ProfilePage
```

### 4.3 State management

- Local `useState` throughout, passed down as props. No global store, no data-fetching library.
- **Server state is refreshed by polling** with a custom `usePoll` hook every 5–20 s per screen (`StitchFlow.tsx:188`; 7 call sites). There is no realtime channel and no push notifications.
- Browser storage: `localStorage` holds the session token (`stitch-token`), per-device read receipts (`stitch-seen`) and a translation cache (`stitch-translations`).

### 4.4 Backend (`src/app/api/stitch/route.ts`)

- Every call runs Payload's Local API with **`overrideAccess: true`** forced on all operations (`withOverride`, `route.ts:2383`). Collection access rules are bypassed. **All authorisation lives in hand-written checks inside each `op`.**
- Custom auth:
  - phone + PIN, hashed with scrypt and a random salt (`route.ts:87`);
  - session token is 24 random bytes, stored as a SHA-256 hash in `stitch-sessions` and sent in the `x-stitch-token` header;
  - **no expiry** on sessions.
- One-time codes:
  - 6-digit, scoped to phone, 10-minute life, 5 attempts;
  - sent as a WhatsApp Authentication template through the Meta Graph API. The app tries to create that template itself if it is missing.
  - Rate limits: one request per 20 s and six per 15 min **per phone only**.
- "Client briefs":
  - after every client message, a rules engine (keyword lists for garments, fabrics, colours, dates) extracts order details;
  - if `APP_OPENAI_API_KEY` is set, OpenAI `gpt-4.1-mini` does the extraction instead, from the **last 40 client messages**;
  - tailors can edit the brief and set an order status (`new → in-progress → ready → delivered`).
- **Auto-seeding:** if the accounts collection is empty, the first request creates two tailors and one client, all with PIN `1234`, plus pieces and a message (`route.ts:1342`).

### 4.5 Data model (Payload collections)

| Collection | Purpose | Key fields | Access rule (direct REST) |
|---|---|---|---|
| `admins` | CMS editors (Figma SSO) | email | admins only |
| `media` | **All** uploads: avatars, covers, piece photos, chat files, voice notes, measurement PDFs | alt, file | **`read: () => true` (public)** |
| `folders`, `tags` | Media organisation | name | Payload defaults |
| `stitch-accounts` | Clients and tailors (one table, `role` field) | phone (unique), pinHash (hidden), name, studio, location (country/region/city/area), specialties, gender, walkIn, addedBy | any Payload user |
| `stitch-sessions` | Login sessions | token (hash), account, viaCodeAt | any Payload user |
| `stitch-codes` | OTPs + proofs | phone, purpose, codeHash, proofHash, attempts, expiry | any Payload user |
| `stitch-briefs` | One per tailor–client pair: extracted order + status | extracted (json), edits (json), status, deadline, origin, consentAt | any Payload user |
| `stitch-pieces` | Tailor catalogue ("What I make" / "Ready to buy") | name, about, price (text incl. currency), image | any Payload user |
| `stitch-measurements` | Body measurements | owner, addedBy, sharedWith[], source, height, values (json, 23 fields), file (PDF) | any Payload user |
| `stitch-messages` | Chat messages | client, tailor, from, kind (text/file/voice/measurement), text, file, measurement, piece, system | any Payload user |
| `stitch-settings` (global) | WhatsApp/Meta config **including access token**, legacy Twilio/Arkesel keys | metaAccessToken etc. | any Payload user |

"Any Payload user" is `Boolean(req.user)`. Today only `admins` can log in to Payload, so this means "CMS admins". It becomes a serious hole the moment any other Payload auth collection is added.

There is **no "order" entity**. Orders are the `status` field on a brief, and there is one brief per tailor–client pair. A client cannot have two separate orders with the same tailor.

---

## 5. Functional feature inventory

**Legend:**

- ✅ **Implemented**: real backend, persisted.
- 🟡 **Partial / heuristic**: works but not to production standard.
- 🔵 **Simulated / mock**.
- ⚪ **Orphaned**: code present but not reachable.
- ❌ **Missing**.

Dependency tags:

- **[BE]** needs backend migration if leaving Payload.
- **[BM]** needs Body M.
- **[3P]** third-party service.
- **[?]** needs product clarification.

### 5.1 Onboarding and account

| Feature | Status | Evidence | Notes |
|---|---|---|---|
| Splash + welcome carousel | ✅ | `StitchFlow.tsx:970,1015` | Static images |
| Role choice (client/tailor) | ✅ | Auth `role` step | One role per phone number |
| Sign-up with WhatsApp OTP + PIN | ✅ [BE][3P] | `sendCode`, `verifyCode`, `signup` ops | **Fails entirely if Meta WhatsApp is not configured.** The old on-screen "test mode" is hidden and unused. |
| Sign-in (phone + PIN) | ✅ [BE] | `signin` op | No lockout (see S-2) |
| Forgot PIN (OTP) | ✅ [BE][3P] | `resetPin` op | Revokes all sessions. Good. |
| Change PIN / change phone | ✅ [BE] | `setPin`, `changePhone` | Neither revokes other sessions |
| Profile edit, avatar, tailor cover, bio, specialties, location, language | ✅ [BE] | `updateMe` | |
| Sign out | ✅ | `signout` | Deletes the current session only |
| Email/password, social login | ❌ | n/a | Product uses phone-first identity [?] |
| Account deletion / data export | ❌ | n/a | Privacy-law gap (§7, S-15) |

### 5.2 Client experience

| Feature | Status | Evidence | Notes |
|---|---|---|---|
| Tailor directory + "nearby" filter (city/region/country) | ✅ | `tailors` op, `Tailors` :4407 | Returns up to 500 tailors in one call, filtered in the browser |
| Search pieces and tailors | ✅ | `search` op | `like` match on up to 4 words |
| Workshop page (catalogue, call, message) | ✅ | `workshop` op | Shows the tailor's phone (`tel:` link) |
| Recommend a tailor (WhatsApp/SMS/native share + note to tailor) | ✅ | `recommend` op, :2379 | |
| Messaging: text, photo/PDF, voice note, piece reference | ✅ [BE] | `threads`, `messages`, `send` | Polling. No push. Read receipts are per device only. |
| Message translation | 🟡 [3P] | `translateText` :311 | Chrome on-device Translator if available, otherwise **sends message text to MyMemory (free public API)** |
| Camera measurement (front/back/side, voice-guided) | 🟡 [BM] | `CaptureFlow` :3614, `analyse` :3118 | MediaPipe Pose + segmentation, then hand-tuned ratios. Falls back to height-ratio guesses, flagged "estimated". **Photos stay on device**, and only values plus a generated PDF are uploaded. |
| Manual measurement entry (23 fields, female/male sets) | ✅ | `ManualMeasure` :2866 | |
| Upload a measurement file | ✅ | `ClientMeasurements` upload :4684 | |
| Share measurements with a tailor (via chat) | ✅ | `send` kind `measurement` | Adds the tailor to `sharedWith`. **No un-share.** |
| Measurement PDF | ✅ | `makePdf` :573 | Hand-written PDF generator in the browser |
| Order status tracker | ✅ | `OrderTracker`, `messages` op | Visible once the tailor sets a status |
| Payments, quotes, invoices | ❌ | n/a | [?] |
| Ratings / reviews | ❌ | n/a | [?] |
| Appointments / fittings booking | ❌ | n/a | [?] |
| Notifications (push/WhatsApp/email) | ❌ | n/a | [?] |

### 5.3 Tailor experience

| Feature | Status | Evidence | Notes |
|---|---|---|---|
| Manage workshop pieces (add/remove; "make" vs "ready" with price) | ✅ | `addPiece`, `removePiece` | **No edit.** Price is free text with a currency symbol. |
| Client list ("requests"/"clients"), sorted by deadline | ✅ | `clients` op | Refreshes up to 15 stale briefs **synchronously on read** (slow) |
| Client file: shared measurements + brief | ✅ | `clientFile` | |
| AI/rules order brief extraction | 🟡 [3P] | `rulesExtract`, `aiExtract` | Sends client messages to OpenAI when the key is set |
| Edit brief, set order status | ✅ | `updateBrief` | |
| Walk-in client (consent checkbox, optional phone, anonymous option) | ✅ | `addWalkIn` | **Phone linking flaw (S-4)** |
| Measure a client (camera/manual) | 🟡 [BM] | `addClientMeasurement` | Same heuristic engine |
| Walk-in can later claim account by signing up | ✅ | `claimable()` | |

### 5.4 Admin / operations

| Feature | Status | Notes |
|---|---|---|
| Payload admin at `/admin` (Figma SSO) | ✅ (platform) | Can browse and edit all app data, including messages and measurements |
| WhatsApp settings + "last sending problem" diagnostics | ✅ | Stored in a CMS global |
| Moderation, reporting abuse, blocking users | ❌ | [?] |
| Audit logging | ❌ | Only `console.error` |

### 5.5 Orphaned / dead code

| Item | Notes |
|---|---|
| `src/components/StitchConnect.tsx` (1,016 lines) | Earlier prototype. Data in `localStorage`, **simulated measurements** ("DEMO MEASUREMENTS — SIMULATED RESULTS"), demo PIN `1234`, demo OTP `123456`, SHA-256 PIN in browser. Not imported anywhere. |
| `src/lib/imageStore.ts` | IndexedDB image store. Used only by the orphan. |
| `src/app/api/tailor-reply/route.ts` | OpenAI "AI tailor" auto-reply. Only the orphan calls it, **but it is still deployed and unauthenticated.** |
| `src/app/api/whatsapp/route.ts` | Inbound "send us your code" flow (`provider: 'wa-in'`). The app now only creates `wa-out` codes, so this path is dead but still exposed. |
| `src/app/(frontend)/styles.css` (72 KB) | Styles for the orphan. Contains no `.sf` (live app) selectors. Still loaded globally, with possible class-name collisions (`.btn`, `.field`). |
| `public/stitch-atelier.png`, `public/tailor-portraits.png` (≈3.9 MB) | Referenced only by the orphan/legacy CSS |
| Settings fields for Twilio, Arkesel, `whatsappProvider: test` | Kept "so saved data is not lost". They store credentials that are no longer used. |

---

## 6. Existing integrations

| Integration | Where | Direction | Data sent | Config |
|---|---|---|---|---|
| **Figma Cloud** (DB, storage, admin SSO, deploy) | `@payloadcms/figma`, `.figma/make/*` | server | All app data | Platform-owned env vars (`FIGMA_CONTENT_API_*`, `FIGMA_OAUTH_CLIENT_ID`, …), **not in repo** |
| **Meta WhatsApp Cloud API** | `route.ts:375–604`, `api/whatsapp` | server → Meta | Phone number + OTP | Env vars `WHATSAPP_*` / `APP_META_*`, **or token stored in CMS global** |
| **OpenAI Responses API** | `route.ts:1147` (briefs), `api/tailor-reply` | server → OpenAI | **Client chat messages (up to 40 × 800 chars)** | `APP_OPENAI_API_KEY` |
| **MyMemory translation** | `StitchFlow.tsx:338` | **browser → third party** | Message text, unauthenticated | none |
| **Chrome Translator API** | `StitchFlow.tsx:321` | on-device | n/a | n/a |
| **MediaPipe (jsDelivr + Google Storage)** | `StitchFlow.tsx:3011–3047` | browser fetches **executable JS/WASM** + model | none (inference on-device) | Hard-coded URLs, version pinned to 0.10.14, **no integrity check** |
| **Web Speech API** | `useSpeaker` :3291 | on-device | n/a | Voice guidance |
| **MediaRecorder / getUserMedia** | Recorder, LiveCamera | on-device | n/a | Camera + mic |
| **Google Fonts** | `styles.css:1` | browser → Google | IP/UA | n/a |
| **Payload MCP plugin** | `payload.config.ts:44` | server endpoint | Depends on plugin defaults | OAuth-protected. **Exposure needs verification.** |
| Google Analytics | `layout.tsx` | browser | n/a | Hook present, not configured |

---

## 7. Security observations

Severity uses a pragmatic scale: **Critical** means exploitable now with high impact; **High**; **Medium**; **Low**. Every item is an observation from reading the code. None has been exploited or tested against a live deployment. OWASP Top 10 2025 categories are noted (A01 Broken Access Control … A10 Mishandling of Exceptional Conditions).

| ID | Severity | Finding | Where | OWASP |
|---|---|---|---|---|
| **S-1** | **Critical** | **Every uploaded file is publicly listable and downloadable.** `media` has `read: () => true`, and Payload's REST/GraphQL routes are mounted. So `GET /api/media` lists every chat photo, voice note, avatar and measurement PDF, and each `alt` includes the uploader's name. Measurement PDFs contain names and body measurements. | `collections/Media.ts:7`, `api/stitch/route.ts:1485` | A01 |
| **S-2** | **Critical** | **No brute-force protection on PIN login.** A 4-digit PIN has 10,000 possibilities. There is no per-account or per-IP attempt limit and no lockout. Tailor phone numbers are published in the app (`tel:` links, `tailors` op). | `route.ts:1600` | A07 |
| **S-3** | **Critical** | **Auto-seeded accounts with PIN `1234`** are created on the first request to an empty database, in any environment. If they exist in production, they are live backdoor-style accounts with known credentials. | `route.ts:1342–1454`, `:2399` | A07 / A02 |
| **S-4** | **High** | **A tailor can attach themselves to any existing client by phone number.** `addWalkIn` with a phone that belongs to an existing client reuses that account and creates a brief. The tailor then counts as "connected": they can read the client's name, phone and location via `clientFile`, message them, and write measurements into the client's profile, all without the client's consent. | `route.ts:2264–2341`, `connected()` :1307 | A01 / A06 |
| **S-5** | **High** | **Sessions never expire and are stored in `localStorage`.** Any XSS or shared device leads to permanent account takeover until manual sign-out. Changing PIN or phone does not revoke other sessions. | `route.ts:335`, `StitchFlow.tsx:122–140` | A07 |
| **S-6** | **High** | **Uploads trust the client-declared MIME type.** `image/*` is accepted, so `image/svg+xml` passes. If storage serves the file from the app origin with that content type, this is **stored XSS**, which combined with S-5 steals tokens. There is no magic-byte check and no re-encoding. Needs verification against Figma storage's serving domain and headers. | `route.ts:1471–1493` | A05 / A03 |
| **S-7** | **High** | **Unauthenticated, unlimited OpenAI proxy** (`/api/tailor-reply`) is still deployed even though the live UI does not use it. It is a cost-abuse and prompt-injection surface (caller-supplied `tailor` name goes into system instructions). Functional bug: `prompt` is validated but not sent. | `api/tailor-reply/route.ts` | A01 / A06 |
| **S-8** | **High** | **Hand-written authorisation with `overrideAccess: true` everywhere.** Collection access rules give no defence in depth: one missed check in any of 29 ops exposes all data. | `route.ts:2383` | A01 |
| **S-9** | **Medium** | **Object references are not ownership-checked.** `fileId` (send/saveMeasurement/addClientMeasurement), `imageId` (addPiece) and `avatarId`/`coverId` (updateMe) accept any media ID, and the response returns that media's URL. With S-1 every ID is discoverable. | `route.ts:1848, 1973, 2038, 1696` | A01 (IDOR) |
| **S-10** | **Medium** | **Account enumeration / profile lookup.** `sendCode` says "That number already has an account". `messages`/`send` return `pub()` (name, phone, location) for any opposite-role account ID. A tailor can look up any client by ID. | `route.ts:1532, 1911, 1945` | A01 / A07 |
| **S-11** | **Medium** | **OTP abuse / cost pumping.** Rate limits are per phone number only, with no per-IP or global cap. WhatsApp authentication messages are billed per message in many markets. | `route.ts:565` | A06 |
| **S-12** | **Medium** | **Secrets stored in the CMS database.** The Meta access token (and legacy Twilio/Arkesel credentials) can live in the `stitch-settings` global as plain text. Anyone with admin access (and possibly the MCP plugin) can read them. | `collections/Stitch.ts:288–376` | A02 / A04 |
| **S-13** | **Medium** | **Runtime remote code loading.** MediaPipe JS/WASM is `import()`-ed from jsDelivr and the model from Google Storage, with no Subresource Integrity and no Content-Security-Policy. A compromised CDN path becomes code execution in the app origin. It also breaks offline use. | `StitchFlow.tsx:3011–3027` | A03 / A08 |
| **S-14** | **Medium** | **Personal data sent to third parties without disclosure.** Client messages go to OpenAI (server) and MyMemory (browser, unauthenticated free API). There is no privacy notice or consent in the UI. | `route.ts:1147`, `StitchFlow.tsx:338` | Privacy |
| **S-15** | **Medium** | **No data-subject rights.** There is no account deletion, data export, message deletion or measurement un-share. Deleting a measurement leaves its PDF in public media. Relevant to Ghana's Data Protection Act, 2012 (Act 843) and GDPR if EU users are served. Body measurements and photos are sensitive personal data. | n/a | Privacy |
| **S-16** | **Medium** | **No security headers.** CSP, HSTS, `frame-ancestors`/X-Frame-Options, Referrer-Policy and Permissions-Policy (camera/mic) are all missing. | `next.config.ts` | A02 (Misconfig) |
| **S-17** | **Medium** | **Pre-release dependencies in production.** Payload 4.0.0-beta.11 and `@payloadcms/figma` 1.0.0-beta.4. `pnpm install --no-frozen-lockfile` in `.figma/make/install` lets the lockfile drift at install time. | `package.json`, `.figma/make/install` | A03 |
| **S-18** | **Low** | Brute-forcing a leaked PIN hash offline is trivial (10⁴–10⁶ keyspace), regardless of scrypt. The PIN model itself is weak if the database is breached. | `route.ts:87` | A04 |
| **S-19** | **Low** | Weak logging. `console.error` only, with no audit trail for sign-in, PIN reset, phone change or admin actions, and no alerting. The WhatsApp webhook always returns 200 and swallows errors. | various | A09 |
| **S-20** | **Low** | Generic error handler is good (no stack traces to clients). However, `aiExtract` failures silently pause AI for 10 min per Lambda instance. Module-level state (`seeding`, `aiPausedUntil`) is unreliable on serverless. | `route.ts:1145, 1340` | A10 |
| **S-21** | **Low** | Head/body "custom code" injection via `.figma/make/site.json` uses `dangerouslySetInnerHTML`. The source is trusted (repo/Figma settings) but is not reviewed. | `lib/make-custom-code.tsx` | A08 |
| **S-22** | Info | `/api/graphql-playground` and the MCP endpoint are mounted. Confirm both are disabled or properly protected in production. | `(payload)/api/*`, `payload.config.ts:44` | A02 |

**Positive controls already present:**

- PINs and OTPs are hashed (scrypt / SHA-256) and compared in constant time.
- OTP attempts are limited; OTP proofs are single-use and time-limited.
- Session tokens are random and stored hashed.
- The WhatsApp webhook verifies the HMAC signature.
- Input lengths are clamped (`clean()`).
- Measurement values are allowlisted and range-checked.
- The upload size cap is 15 MB.
- Server-side role checks exist on tailor/client-specific ops.
- Error responses are generic.
- Camera photos never leave the device.
- No hard-coded secrets were found in the repository (pattern scan for OpenAI, Meta, AWS, Google keys, JWTs and private keys).

---

## 8. Technical debt and maintainability

1. **Monolithic files.**
   - `StitchFlow.tsx` is 6,471 lines and holds about 60 components, an icon set, a PDF writer, a translation client, ML geometry and 430 lines of CSS in a string.
   - `route.ts` is 2,429 lines and holds auth, OTP, NLP extraction, seeding, uploads and 29 ops.
   - This makes review, testing and parallel work hard.
2. **Untyped backend.** `Doc = Record<string, any>` and `p: any` are used throughout, and `payload-types.ts` is ignored, so field typos are not caught. This is compounded by `typescript.ignoreBuildErrors: true`.
3. **No version control.** The folder is not a git repository, so there is no baseline to diff against.
4. **No tests, linter or CI.**
5. **Duplicated domain lists.**
   - Measurement field keys exist in both `route.ts:32` and `StitchFlow.tsx` (`FIELDS`).
   - Languages are duplicated (`LANGS`).
   - Specialties are shared via `stitchData.ts`, which is good, but other lists are not shared.
6. **Polling at 5–20 s intervals on serverless (Lambda)** means cost and latency scale linearly with open screens. Some reads do heavy work: `clients` loads up to 3,000 messages and 3,000 measurements and runs up to 15 synchronous brief refreshes.
7. **Unbounded and unpaginated queries** (`limit: 500/2000/3000`) in `tailors`, `threads` and `clients`.
8. **Data model shortcuts.**
   - One brief per tailor–client pair, so there are no multiple orders.
   - Prices are free text.
   - Specialties are a `" | "`-joined string.
   - Walk-in clients without a phone get a fake phone value `walkin-<hex>` in the unique phone column.
   - Location has both a legacy `location` field and the structured fields.
9. **Dead code and assets** (§5.5): about 1,200 lines and about 4 MB of images.
10. **Styling is split three ways**: unused global CSS, an inline CSS string, and Tailwind that is barely used. The project guidance (AGENTS.md) prefers Tailwind.
11. **Accessibility is not audited.** Interactive elements are mostly `<button>`, which is good. Focus management in sheets, colour contrast and screen-reader labels need a dedicated pass.
12. **Internationalisation.** UI copy is English-only and hard-coded. Twelve languages are supported only for message translation and voice prompts.
13. **Environment drift.** The local Node version is 24.22.1 against a required ≥24.22.3, and pnpm is not installed.

---

## 9. Body M: current state and integration gap

**In this repository:** there is no Body M code, model file or reference. The camera measurement is built from:

- **MediaPipe Pose Landmarker Lite** (33 landmarks + segmentation mask), loaded at runtime from CDNs, running in the browser with a WebGL GPU delegate and CPU fallback;
- a **hand-tuned geometric model** (`analyse()`, `StitchFlow.tsx:3118`):
  - pixel scale is calibrated from the user-entered height;
  - widths are measured from the front mask and depths from the side mask;
  - girths come from Ramanujan's ellipse perimeter;
  - any value outside 0.55–1.7× a height-ratio prior is replaced with that prior and flagged "estimated".

**Integration surface already in place, which is useful:**

- `LiveCamera` gives voice-guided front/back/side capture with pose validation (`judge()`).
- `Shot` objects provide landmarks, mask and the photo as a data URL.
- `analyse(shots, heightCm)` returns `{ values, estimated }` using 23 named fields (female/male sets).
- `ValuesEditor` provides human review and correction before saving.
- **Photos are never uploaded.** Only the final numbers and a PDF leave the device, which already matches the on-device goal.

So Body M could replace `analyse()` (and possibly the pose step) behind the same interface, provided its outputs map to the 23-field schema.

**Outside this repository (observed, not audited):**

- `Documents/Data_Collector` and `Documents/anthro-collect` appear to be copies of one Vite + Supabase + Cloudflare Worker PWA named `anthro-collect`. It includes `BodyMPose.tsx` (capture pose drawings), MediaPipe `pose_landmarker_lite.task`, `blaze_face_short_range.tflite`, plus `specs/`, `docs/` and `irb-drafts/` folders.
- This looks like the **data-collection pipeline for training Body M**. No trained Body M weights (`.tflite/.onnx/.pt/.h5/.keras/.mlmodel/.safetensors`) were found within four directory levels of `Documents`.

**Unknowns blocking the Body M architecture (questions in §12):**

- framework, format, size, inputs/outputs and accuracy;
- whether it needs segmentation or depth;
- target devices (mobile web vs native app);
- licence of the training data. "BodyM" is also the name of a public body-measurement dataset, whose licence terms should be checked if it was used.

---

## 10. Missing infrastructure

| Area | Present | Missing |
|---|---|---|
| Version control | none | Git repo, branch protection, `.gitignore` already fine |
| Environments | Figma preview + Figma publish | Separate dev/staging/prod databases, seed policy per environment, `.env.example` |
| Backend portability | Figma Cloud only | Runnable local backend; the code cannot start a database outside Figma Make |
| Auth hardening | basic | Lockout/rate limiting, session expiry/rotation, device/session list, audit log |
| Abuse prevention | per-phone OTP limits | IP/global rate limiting (edge/WAF), bot protection on sign-up |
| File security | size cap | Private storage, signed URLs, content sniffing, image re-encoding, AV scan |
| Observability | `console.error` | Error tracking (e.g. Sentry), structured logs, uptime/alerts, security event logging |
| Testing | none | Unit, integration, E2E, access-control tests, ML regression set |
| CI/CD | Figma deploy scripts | Lint/typecheck/test/audit gates, dependency scanning (Dependabot/Renovate), secret scanning |
| Realtime | polling | Push or realtime channel; notifications |
| Privacy | none | Privacy notice, consent records, retention policy, deletion/export flows, DPA with processors |
| Model delivery | CDN at runtime | Versioned, integrity-checked, self-hosted model + runtime assets |

---

## 11. Non-destructive checks performed

| Check | Result |
|---|---|
| Full file inventory | 67 files outside `node_modules`. Every non-generated source file was read or outlined. Core files (`route.ts`, collections, auth/measurement/root sections of `StitchFlow.tsx`) were read line by line. |
| Import graph | `StitchConnect.tsx`, `imageStore.ts`, `/api/tailor-reply` are unreachable from the live UI |
| Secret scan (regex for common key formats) | **No secrets found** in source/config. No `.env*` files present. |
| Env var inventory | Referenced: `APP_OPENAI_API_KEY`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_OTP_TEMPLATE`, `WHATSAPP_OTP_LANGUAGE`, `WHATSAPP_GRAPH_VERSION`, `APP_META_PHONE_NUMBER_ID`, `APP_META_ACCESS_TOKEN`, `APP_WHATSAPP_VERIFY_TOKEN`, `APP_WHATSAPP_APP_SECRET`, `FIGMA_*` (platform), `NEXT_PUBLIC_SITE_URL` |
| Dependency versions (from lockfile) | next 16.4.6, react 19.3.1, payload/@payloadcms/* 4.0.0-beta.11, @payloadcms/figma 1.0.0-beta.4, sharp 0.35.5, graphql 16.15.0, html-react-parser 5.2.17, monaco-editor 0.55.1 |
| Build / typecheck / tests | **Not run.** `node_modules` is absent, pnpm is not installed, and installing was out of scope for this phase. No test suite exists. A build outside Figma Make would also fail without platform env vars. |
| Dependency vulnerability audit (`pnpm audit`) | **Not run.** It requires pnpm and sends the dependency list to the npm registry. Recommended as the first action in Phase Two once tooling is approved. |
| Body M search | See §9 |

---

## 12. Areas requiring clarification

**Platform and backend**

1. Is the app currently **published with real users or real data** in Figma Cloud? If so, data migration and continuity become a requirement.
2. Do you intend to **leave Figma Make** (self-host / Vercel + Supabase), or keep publishing through Figma? Supabase means replacing Payload's role as database, auth and storage. It is a backend rewrite of `route.ts` and the collections, not a bolt-on. Staying on Payload but self-hosting with Postgres is a smaller-change alternative to evaluate in Phase 3.
3. Should the **Payload admin panel** (staff browsing all messages and measurements) continue to exist in some form?

**Product**

4. **Phone + PIN** as the only login. Is this a deliberate choice for the target market (Ghana/West Africa, WhatsApp-first users)? Or are email/password and passkeys acceptable? This drives the Supabase Auth design (Supabase supports phone OTP via providers, but not PIN login natively).
5. **Orders.** Should a client be able to have multiple concurrent orders with the same tailor? Are payments, quotes, deposits or appointments in scope?
6. **AI features.** Should client messages be sent to OpenAI for brief extraction? Should the unused "AI tailor auto-reply" exist at all?
7. **Translation.** Is sending messages to MyMemory acceptable, or must translation be on-device/first-party only?
8. **Walk-in clients.** What should happen when a tailor enters a phone number that already belongs to a client? (Recommended: invite or consent flow, not silent linking.)
9. Target platforms: **mobile web/PWA only**, or native iOS/Android later? This strongly affects Body M packaging.
10. Target regions and languages for the UI. Which data-protection regimes apply (Ghana Act 843, Nigeria NDPA, GDPR)?

**Body M**

11. Where is the trained Body M model, and what is its framework, format, size, input (single/multi-view photos? height? landmarks?) and output (which measurements, units, uncertainty)?
12. Are `Data_Collector` and `anthro-collect` part of this project? Should they be in scope for Phase 3?
13. What data was Body M trained on, and under what licence or consent terms (including any IRB approvals referenced in `anthro-collect/irb-drafts`)? This determines whether commercial deployment is permitted.

**Housekeeping**

14. May I initialise a **git repository** (local only, no remote) as the very first step of Phase Two, so every subsequent change is reviewable?
15. Do you have the separate **feedback document** on non-working pages ready? It feeds Phase Two.

---

## 13. Recommended next steps

**Immediate (before any further users touch the deployed app):**

- If a deployment is live, **close the four critical/high exposures without waiting for the full architecture**: S-1 public media, S-2 PIN brute force, S-3 seeded `1234` accounts, S-7 open AI proxy. These are small, contained changes, but they need your explicit approval under the governance rules.
- Rotate any Meta or OpenAI credentials that were pasted into the CMS settings global (S-12).

**Phase Two (product understanding):**

1. Initialise git and commit the untouched export as the baseline (pending your approval, Q14).
2. Write `docs/specs/PRODUCT_SPEC.md` from this audit, then merge in your feedback document and list conflicts.
3. Install the pinned toolchain (mise/pnpm) in a controlled way and run `pnpm audit`, typecheck and a local build to establish the real error baseline. This needs your approval because it installs dependencies.

**Phase Three onward (proposed documentation layout, created only when each phase starts):**

```
docs/
├── PROJECT_DECISIONS.md          central ADR log (source of truth)
├── IMPLEMENTATION_ROADMAP.md
├── GITHUB_DISCUSSION.md
├── audit/CODEBASE_AUDIT.md       ← this document
├── specs/PRODUCT_SPEC.md
├── architecture/TECHNICAL_ARCHITECTURE.md
├── architecture/BODY_M_INTEGRATION.md   (likely needed separately, given its scope)
├── security/SECURITY_SPEC.md
└── testing/TEST_STRATEGY.md
```

**Early architecture decisions to frame (not decided here):**

- Supabase vs self-hosted Payload as the backend.
- Phone/PIN vs phone OTP vs email auth.
- Break `StitchFlow.tsx` into real Next.js routes and modules, preserving the current visual design.
- Self-host MediaPipe/Body M assets with integrity checks.
- Replace polling with realtime.
- Introduce private storage with signed URLs.

---

## 14. Owner responses and follow-up findings (2026-12-01)

### 14.1 Answers recorded

| # | Question | Owner's answer | Consequence for later phases |
|---|---|---|---|
| Q1 | Live users / real data? | **No.** The current accounts belong to testers only. | No production data migration is required. Tester data can be discarded or re-seeded. The "immediate" fixes in §13 can wait for the planned rebuild unless the Figma deployment stays public. |
| Q2 | Leave Figma Make hosting? | **Yes.** Free alternatives are being explored. | Backend replacement is in scope. Hosting comparison goes into the Phase 3 architecture. |
| Q4 | Phone + PIN login? | **Deliberate.** Many target users have no email address. | Keep phone + PIN. The sibling `anthro-collect` project already implements phone + 6-digit PIN on Supabase Auth (phone number as an internal username, rate-limited login), which is a proven pattern to evaluate. |
| Q9 | Platform? | **Designed as a native app**, and APK distribution is wanted. | Packaging options (PWA, TWA, Capacitor, React Native) go into Phase 3. |
| Q11 | Body M model? | **Being fine-tuned.** It will be provided in a later session. | The Body M integration design waits for the model artefact. |
| Q12 | Sibling folders in scope? | **Context only**, mainly for the model-building side. | Read for context, not modified. |
| Q13 | Training data licence? | Body M **is related to the public BodyM dataset**, whose licence is **non-commercial**. | **Blocking decision for any commercial release** (see 14.3). |
| Q14 | Git? | **Approved.** Local repo initialised. GitHub remote `Anthropometry/stitch_connect` added. **Nothing pushed.** | Baseline commit `2dd2d6d` holds the untouched export. |

### 14.2 Body M context from `Data_Collector` / `anthro-collect` (read-only)

- `anthro-collect` is a **student research project at Ashesi University**. It collects consented tape measurements plus face-hidden front/side/back photos from about 900 Ghanaian participants, to train a photo-to-measurement model.
- Stack: Vite + React PWA, Cloudflare Worker, R2 private buckets, Supabase (Auth + Postgres with RLS). The project runs on free tiers and follows spec-driven governance (`POLICY.md`, `DISCUSSION.md`, `specs/F#`).
- **BodyM r4 input contract** (from `Data_Collector/specs/F9-practice-set2.md`):
  - inputs: 5 channels at 256 × 128 (front mask, side mask, height, weight, sex);
  - 25 outline measurements taken from a 960 × 720 canvas mask (body 832 px tall);
  - masks must be pure black and white, with the arms clear of the torso on the front view;
  - weight is used; when it is missing, a typical value is filled in with a warning.
- Planned on-phone runtime: **ONNX Runtime Web**.
  - Segmentation: DeepLabV3-MobileNetV3 (ONNX, torchvision), not yet delivered.
  - Current fallback: MediaPipe pose lite.
  - `F9` states the outline-cutting tool must be **"the same in this app and in Stitch Connect"**.
  - The JavaScript ports of `to_bodym` / `crop_pad_resize` must match Python exactly, checked against fixtures.
- **Gaps in Stitch Connect against this contract:**
  - Stitch Connect does not ask for **weight**.
  - It does not produce or keep binary **masks** in the BodyM canvas format.
  - Its side-view instructions differ from the BodyM pose (side view: arms close to the body, feet together).
  - Its 23 output fields need mapping to Body M's measurement set.
  - MediaPipe is loaded from a CDN, whereas anthro-collect self-hosts it with a SHA-256 record.

### 14.3 Licence risk (to be resolved, not legal advice)

The public BodyM dataset is licensed for **non-commercial use**. A model trained or fine-tuned on it may carry that restriction. Stitch Connect is a marketplace that is likely to become commercial. Options to evaluate before any commercial launch:

1. Seek written permission or a commercial licence from the dataset owner.
2. Train a model only on data you hold rights to, such as the anthro-collect dataset, within its consent and ethics approval terms.
3. Keep Stitch Connect explicitly non-commercial and research-only until resolved.

Ashesi's research office or legal adviser should confirm. The same check applies to any other pretrained component (for example parametric 3D body models, which often carry non-commercial licences).

### 14.4 AI brief extraction: is it live?

- The LLM summary runs **only if the `APP_OPENAI_API_KEY` secret is set** in the Figma Make environment. That value is not visible from the code.
- Without the key, every brief comes from the **rules engine** (keyword lists for garments, fabrics, colours, dates).
- The UI never shows which engine produced a brief: the `.engine` style exists but no element uses it.
- To check: in Payload Admin → *Client briefs*, the `engine` field reads `ai` or `rules` for each brief.

### 14.5 Repository hygiene note

Git for Windows here has system-level `core.autocrlf=true`. Files are committed with LF, but a fresh checkout on Windows writes CRLF, which can break the `.figma/make/*` bash scripts. Proposed fix (needs approval): add `* text=auto eol=lf` to `.gitattributes`.
