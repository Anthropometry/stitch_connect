# Stitch Connect: Product Specification

| | |
|---|---|
| **Status** | **v1.0: APPROVED by owner on 2026-12-01.** P17 (Body M outputs) is deferred until the model is delivered. Changes after approval go through `docs/PROJECT_DECISIONS.md`. |
| **Date** | 2026-12-01 |
| **Phase** | Two (product understanding) |
| **Sources** | Code at baseline commit `1198c37` (see `docs/audit/CODEBASE_AUDIT.md`), owner answers (audit §14), `.figma/make/site.json`, and context from the sibling `anthro-collect` / `Data_Collector` projects |
| **Pending input** | Answers to open questions §14 (P1–P24) |

### How to read this document

Every statement carries a tag:

- **[O] Observed**: read directly from the code. The current build does this.
- **[I] Inferred**: my reading of the intent behind the code or the design. **Please confirm or correct.**
- **[Q] Question**: cannot be established from the code. Listed again in §14.

This spec describes **what the product is and should do**. It deliberately says nothing about which backend, framework or hosting to use. That belongs to the Phase 3 architecture.

---

## 1. Product purpose and problem

**One sentence [I]:** Stitch Connect connects people who want custom-made clothing with independent tailors, mainly in Ghana and West Africa. It lets them find each other, agree on what to make, share accurate body measurements without meeting first, and follow the order until it is delivered.

**Problems it addresses [I]:**

1. **Discovery.** Good tailors are found mostly by word of mouth. Clients struggle to find a tailor near them who makes a particular style (kaba and slit, kente, suits, bridal).
2. **Measurements.** Getting measured usually needs a visit to the shop. Measurements are kept on paper and get lost, and clients cannot take them to another tailor.
3. **Order communication.** Orders are agreed over scattered WhatsApp chats and voice notes, and the details are easy to forget (fabric, deadline, style).
4. **Tailor admin.** Tailors keep client measurements and order details in notebooks.
5. **Access.** Many intended users have **no email address** (owner, confirmed). They use WhatsApp heavily and may chat in languages other than English.

The site description in `.figma/make/site.json` says **[O]**: "Connects clients with professional tailors for custom clothing, using guided camera sessions, editable simulated measurements, messaging, and order tracking."

---

## 2. Target users

| User | Description | Core needs |
|---|---|---|
| **Client** | Adult wanting garments made (traditional or Western wear). Often on a low-to-mid-range Android phone, may have no email, uses WhatsApp **[I]** | Find a suitable tailor nearby; see their work; ask about pieces; send measurements without travelling; know when the order is ready |
| **Tailor** | Independent tailor or small workshop owner **[I]** | Show their work; receive and track requests; keep each client's measurements and order details in one place; measure walk-in clients quickly |
| **Walk-in client** | Someone measured in the shop by a tailor, who may never install the app **[O]** | Be measured with consent; optionally claim their record later to get their own copy |
| **Operator / admin** | Stitch Connect staff **[I]** | Configure WhatsApp code sending; inspect data for support. Today this is done through the Payload admin panel **[O]** |

**Region [I]:** Ghana first. Evidence: Ghana-based seed data, GH₵ prices, Ghanaian garment and fabric vocabulary (kaba, kente, fugu, batakari). All countries are selectable, with region lists and currency symbols **[O]**.

**Platform:** Designed as a **native mobile app** (owner, confirmed). The current build is a mobile-width web app (max width 480 px) **[O]**. APK distribution is wanted.

---

## 3. Core capabilities

1. **Account and identity:** phone number + PIN; phone verified by a WhatsApp code; one role per number (client *or* tailor) **[O]**.
2. **Tailor discovery:** a directory sorted by closeness (same city → region → country), filtered by specialty, with search across piece names and descriptions **[O]**.
3. **Workshop (tailor storefront):** profile, cover, bio, specialties, location, and two shelves: *Made to measure* (no price) and *Ready to buy* (price required) **[O]**.
4. **Messaging:** one conversation per client–tailor pair. It supports text, photos, PDFs, voice notes, measurement cards and "asking about this piece" references, plus optional automatic translation **[O]**.
5. **Measurements:**
   - three ways to record them: camera (guided front/back/side photos and voice prompts), typed by hand, or uploaded file **[O]**;
   - every measurement set produces a PDF **[O]**;
   - a client shares a set by sending it to a tailor in chat **[O]**.
6. **Order brief and tracking:**
   - the system extracts what the client wants from their messages (garments, fabric, colours, style, size, budget, deadline, occasion) **[O]**;
   - the tailor corrects it and sets progress (New → Sewing → Ready → Delivered) **[O]**;
   - the client sees that progress **[O]**.
7. **Walk-in clients:** the tailor creates a client record in the shop after the client agrees, then measures them **[O]**.
8. **Recommendation:** a client shares a tailor's link via WhatsApp, SMS or the phone's share sheet, and the tailor is told **[O]**.
9. **Body measurement from photos (Body M):** the long-term engine behind capability 5. Today a heuristic stand-in is used **[O]**. See §9.

---

## 4. Roles and permissions

### 4.1 Roles

| Role | How it is obtained | Notes |
|---|---|---|
| Visitor | Not signed in | Sees only the welcome screen, sign-up and sign-in **[O]** |
| Client | Signs up as "I need a tailor" | |
| Tailor | Signs up as "I am a tailor" | Must give a workshop name, location and at least one specialty **[O]** |
| Walk-in client (unclaimed) | Created by a tailor | Has no PIN and cannot sign in until claimed **[O]** |
| CMS admin | Figma SSO today | Full access to all data **[O]**. Whether this role should exist after leaving Figma: **[Q]** |

A phone number holds **one** account, so the same person cannot be both client and tailor with one number **[O]**. Whether that is intended: **[Q]**.

### 4.2 Permission matrix (intended behaviour)

The intended rules are inferred from the server checks **[I]**. Where the current build breaks them, the cell says so and gives the audit finding.

| Action | Visitor | Client | Tailor | Notes |
|---|---|---|---|---|
| Browse tailors, workshops, pieces | ✗ | ✓ | ✓ | Requires sign-in today **[O]**. Should browsing be public before sign-up? **[Q]** |
| See a tailor's phone number | ✗ | ✓ | ✓ | Shown as "Call" **[O]** |
| Message a tailor | ✗ | ✓ any tailor | n/a | |
| Message a client | ✗ | n/a | Only clients who contacted them or were added as walk-ins **[I]** | Current build lets a tailor message any client by ID (audit S-10) |
| See a client's name, phone and location | ✗ | own | Only connected clients **[I]** | Current build leaks this (S-4, S-10) |
| Create / edit / delete own measurements | ✗ | ✓ | n/a | |
| Share a measurement with a tailor | ✗ | ✓ (via chat) | n/a | No way to *un-share* **[O]** |
| See a client's measurements | ✗ | own | Only ones shared with them or taken by them **[O]** | |
| Add measurements to a client's file | ✗ | n/a | Connected clients only **[O]** | |
| Delete a measurement | ✗ | own | Ones they took **[O]** | |
| Manage workshop pieces | ✗ | ✗ | Own only **[O]** | Add and remove only; no edit **[O]** |
| Edit order brief / set status | ✗ | ✗ (view status only) | Own clients **[O]** | |
| Create a walk-in client | ✗ | ✗ | ✓ with recorded consent **[O]** | Linking to an existing account by number must not bypass the client's consent **[I]** (S-4) |
| View all data | ✗ | ✗ | ✗ | CMS admin only **[O]** |

---

## 5. User journeys

### 5.1 Sign-up

All steps are **[O]**.

1. **Welcome:** a carousel of five photos, the tagline "Tailors and clients, *together.*", and the buttons **Create an account** and **Sign in**.
2. **Role:** "I need a tailor" or "I am a tailor".
3. **About you (step 1 of 3):**
   - name;
   - *tailor only:* workshop name;
   - country, region (from a list) and city; tailors also give their area;
   - *tailor:* 1–5 specialties from a fixed list of 18;
   - *client:* women's or men's measurement set;
   - the language they chat in (12 options).
4. **WhatsApp number (step 2 of 3):** the country code is preset from the chosen country, and the number is checked against that country's length rules. **Send code** sends a 6-digit code to WhatsApp.
5. **Code:** the user enters the code, with a countdown and a resend option. Five wrong attempts lock the code, and it expires after 10 minutes.
6. **Set PIN (step 3 of 3):** a 4–6 digit PIN, entered twice. The account is created and the user is signed in.

**Claiming a walk-in record [O]:** if the number belongs to an unclaimed walk-in client, signing up as a client takes over that record. The client then sees the measurements the tailor took. Whether the claimant should first be shown and asked to accept what the tailor recorded: **[Q]**.

### 5.2 Sign-in, forgotten PIN and sign-out

- **Sign-in [O]:** role → phone + PIN → into the app. The role picked must match the account.
- **Forgot PIN [O]:** phone → WhatsApp code → new PIN. All other sessions are signed out.
- **Sign-out [O]:** from Profile. Ends this device's session only.
- **Staying signed in [O]:** the user stays signed in indefinitely on that device. The intended session length is **[Q]**.

### 5.3 Client journey (main path)

```
Tailors tab ──► workshop ──► piece ──► "Ask about this" ──► chat (piece attached, draft text)
     │                                                        │
     │                                   send measurements ◄──┤
     ▼                                                        ▼
Measurements tab ──► camera / type / upload ──► saved set ──► "Send to which tailor?"
                                                              │
                                     tailor sets progress ──► order card in chat
                                     (Order received → Being sewn → Ready for pickup → Delivered)
```

### 5.4 Tailor journey (main path)

```
Workshop tab: add pieces (made to measure / ready to buy) ──► clients find them
Requests tab: inbox of client conversations (unread badge)
Clients tab: list sorted by nearest deadline ──► client file:
        order brief (auto-extracted, editable) · progress · notes · measurements
        ──► add measurements (camera / tape / upload)
"New client" (walk-in): consent screen shown to client ──► measure ──► client file
```

---

## 6. Screen-by-screen functionality

The app has **two tab bars**, one per role. Screens without a tab bar are sub-screens with a back button **[O]**.

### 6.1 Shared screens

| Screen | Purpose | Key interactions and expected behaviour |
|---|---|---|
| **Splash** | Brand while the app loads the session | Shows for about 1.7 s, then the app opens signed in, or shows Welcome **[O]** |
| **Welcome, Role, About you, WhatsApp number, Code, Set PIN, Sign in, Reset PIN** | Account access | See §5.1–5.2. Errors appear inline in plain language **[O]** |
| **Profile** | Manage own details | Photo (and cover + bio for tailors); name; workshop name; location; specialties or measurement set; chat language; change phone (with a WhatsApp code); change PIN (needs the current PIN); sign out **[O]**. No account deletion **[O]**. Deletion is required by privacy law **[I]** |
| **Chat (thread)** | Conversation between one client and one tailor | Text up to 4,000 characters; attach a photo or PDF (≤15 MB); voice note (hold to record, up to 10 min); client can send a saved measurement set; a piece reference shows above the message; **Translate** toggles each message into the reader's language; "Call" opens the phone dialler. New messages appear within about 5 s (polling) **[O]**. Read state is stored per device only **[O]** |
| **Image / piece viewer** | Full-screen photo | **[O]** |

### 6.2 Client screens (tabs: Tailors · Messages · Measurements · Profile)

| Screen | Purpose | Key interactions and expected behaviour |
|---|---|---|
| **Tailors ("Find your tailor")** | Discover tailors and pieces | Search box ("a style, like kaba, or a tailor") returns matching pieces and tailors; **Where** filter: Anywhere / my city / region / country; **Specialisation** filter; tailor cards show workshop, location, specialties and up to 4 pieces; tailors the client has already chatted with appear first **[O]** |
| **Workshop (tailor's page)** | Tailor storefront | Cover, avatar, bio, location, specialties; **Message**, **Call**, **Recommend to a friend**; *Made to measure* and *Ready to buy* shelves **[O]** |
| **Piece sheet** | One item | Photo or colour swatch, description, price (ready-to-buy only); **Ask about this** opens chat with the draft "Hi, I would like this made." or "Hi, is this still available?" **[O]** |
| **Recommend sheet** | Share a tailor | WhatsApp / SMS / copy link / native share, using a deep link `/?t=<tailorId>`. The tailor gets a system message, at most once per 6 h **[O]** |
| **Messages** | Inbox | One row per tailor with the last message, an unread dot and the order status if set **[O]** |
| **Measurements** | Own measurement sets | **Live measurement** (camera), **Upload a file** (PDF or photo), **Type them in**; a list of saved sets (label, source, date, values, PDF); delete; **Send to which tailor?** **[O]** |
| **Live measurement: intro** | Prepare the capture | Height in cm (100–230 required); voice guide on/off; tips (fitted clothes, 2 m of space, phone at waist height) **[O]** |
| **Live measurement: camera** | Guided capture | Voice and on-screen prompts ("Step back so your feet are in the picture", "Turn to your side"…) until each of front, back and side is accepted, with an automatic shutter **[O]** |
| **Live measurement: review** | Check results | Three thumbnails; editable values for 23 measurements (20 for the men's set); values the engine could not measure are marked *estimated*; label; **Save as PDF** or **Measure again**. Photos are not uploaded **[O]** |
| **Type in your sizes** | Manual entry | Height, any of the measurement fields, notes; blanks allowed **[O]** |

### 6.3 Tailor screens (tabs: Workshop · Requests · Clients · Profile)

| Screen | Purpose | Key interactions and expected behaviour |
|---|---|---|
| **Workshop (own)** | Manage storefront | Same layout as the client view, plus **Add a piece** and **Edit workshop**; tapping a piece offers **Remove** **[O]**. Editing a piece is not possible **[O]**. Wanted? **[Q]** |
| **Add a piece** | New catalogue item | Shelf (Made to measure / Ready to buy), name, description, price (required for ready-to-buy; the tailor's currency is added automatically), optional photo **[O]** |
| **Requests** | Inbox of client conversations | Unread badge on the tab **[O]** |
| **Clients** | Client list | Search; each row shows the client, a summary of what they want, the deadline chip (days left / overdue), origin (walk-in or in-app), status and measurement count; sorted with open orders with deadlines first and delivered last; **New client** **[O]** |
| **Client file** | Everything about one client | Contact (call / chat); piece they asked about; **Order details** card (what to make, fabric, colours, style and fit, size, budget, occasion, deadline from a date picker, tailor's private notes); "What they asked for" (extracted requests); **Update progress**; measurements (shared and own); **Add measurements** **[O]** |
| **New client (walk-in)** | Register someone in the shop | A notice to show the client ("Your photos are used to work out your measurements, then deleted…"); name; optional phone; measurement set; **required** consent tick; **optional** "allows anonymous use to improve accuracy" tick; then choose camera / tape / upload **[O]** |
| **Measure choice** | How to record | Camera (same flow as the client's, with voice prompts addressing the client), type in from the tape, or upload **[O]** |

---

## 7. Key workflows and state

### 7.1 Order lifecycle

**[O]**, with intent marked where inferred.

```
(no brief) ──client sends first message──► NEW ──tailor──► SEWING (in-progress) ──► READY ──► DELIVERED
                                            ▲                 (tailor can set any status in any order)
walk-in created ─────────────────────────────┘
```

- **One brief per client–tailor pair [O].** A second garment for the same client overwrites the same record. Whether to support **multiple separate orders per pair** is **[Q]** (owner's earlier question 5).
- The client sees the status only after the tailor first sets it **[O]**.
- Quotes, deposits, payments, fitting appointments, cancellation and order history: **not present [O]**. Whether they are wanted: **[Q]**.

### 7.2 Brief extraction

- **When it runs [O]:** after every client message (in the background) and when a tailor opens a client whose brief is out of date.
- **Engine:** the LLM (OpenAI) if a key is configured, otherwise keyword rules **[O]**. The key's presence in the current deployment is unknown.
- **Tailor edits win [O]:** a corrected field stays corrected even when new messages arrive.
- **Policy [Q]:** which engine, which provider, and whether clients must be told or asked for consent. AI and translation alternatives are listed in the audit reply and will be decided in Phase 3.

### 7.3 Measurement lifecycle

```
capture (camera / manual / upload) ──► saved set (owner = client) ──► PDF generated
        │                                         │
        │ (tailor capture: owner = client,        └─► shared with tailor X when sent in chat
        │  addedBy = tailor, visible to that tailor)
        ▼
 client may delete own sets; tailor may delete sets they took
```

- **Units [O]:** centimetres only. An inch option, which is common among tailors, is **[Q]**.
- **Camera photos are processed on the device and never stored [O].** This is a product promise, also stated on the walk-in consent screen. It must be kept **[I]**.
- **Un-sharing:** not possible **[O]**; should be **[I]**.

### 7.4 Phone verification

- **Codes [O]:** WhatsApp only. SMS existed in the past but is switched off.
- **Without WhatsApp configured [O]:** sign-up and PIN reset cannot work at all.
- **Users without WhatsApp:** whether they must be supported (SMS fallback, at a cost) is **[Q]**.

---

## 8. Feature dependencies

| Feature | Depends on |
|---|---|
| Everything after sign-up | Account + session (§5.1) → WhatsApp code delivery |
| Discovery "nearby" | Structured location (country/region/city) on both accounts |
| Asking about a piece | Workshop pieces |
| Sending measurements | At least one saved measurement set + a conversation with the tailor |
| Order brief | Client messages (and shared measurements, which are listed in the brief) |
| Order status for client | Tailor sets status on the brief |
| Tailor measuring a client | Client connected (has messaged) **or** walk-in with consent |
| Camera measurement | Camera permission, the pose model download (first use), height input. Future: Body M (§9) |
| Translation | Browser translator or external translation service |
| Walk-in claim | Walk-in created with a phone number, then sign-up with that number |

---

## 9. Body M dependency

| Item | Current state | Target |
|---|---|---|
| Engine | MediaPipe pose landmarks + silhouette → hand-tuned geometry, calibrated by height **[O]** | **Body M** on the device (owner) |
| Inputs collected | Height (cm); front, back and side photos **[O]**; measurement set (women's/men's) from the profile | Body M r4 needs **front and side body outlines (black-and-white masks), height, weight, sex** (from `Data_Collector/specs/F9-practice-set2.md`) **[O, sibling]**. **Weight is not collected today.** |
| Pose guidance | Front: arms slightly out; back: arms slightly out; side: arms hanging **[O]** | Must follow the **BodyM pose** used in data collection (side: arms close, feet together) **[I]** |
| Outputs | 23 named measurements in cm, with "estimated" flags **[O]** | Body M's own measurement set (25 outline measurements are an *input* feature; the predicted outputs are to be confirmed) **[Q]** |
| Human review | User or tailor edits values before saving **[O]** | Keep: predictions remain editable and are marked as estimates **[I]** |
| Privacy | Photos never leave the device **[O]** | Keep **[I]** |
| Licence | n/a | Body M relates to the non-commercial BodyM dataset. **This blocks commercial release until resolved** (audit §14.3) |

**Features that depend on Body M:** only *Live measurement* (client and tailor). Everything else works without it, so the rest of the product can ship before Body M is ready, using the current engine or a "type in / upload" path.

---

## 10. External services (product view)

| Need | Current service | Product requirement |
|---|---|---|
| Phone verification codes | Meta WhatsApp Cloud API **[O]** | Must reach users on WhatsApp; costs per message **[I]** |
| Order brief summarisation | OpenAI (optional) **[O]** | Alternatives under review **[Q]** |
| Message translation | Chrome on-device translator → MyMemory **[O]** | Must cover target languages (Twi/Akan is missing today) **[Q]** |
| Pose model | MediaPipe from public CDNs **[O]** | Replaced or joined by Body M |
| Sharing | WhatsApp / SMS / native share links **[O]** | |
| Fonts | Google Fonts **[O]** | |

---

## 11. Data the product collects, processes and stores

| Data | From whom | Stored? | Who can see it (intended) | Sensitivity |
|---|---|---|---|---|
| Phone number | All | Yes | Self; the other party in a conversation (shown for calling) | Personal |
| PIN | All | Hashed only | Nobody | Credential |
| Name, photo | All | Yes | Others in the app | Personal |
| Location (country/region/city/area) | All | Yes | Tailor location is public in the app; client location is used for "nearby" | Personal |
| Workshop details, specialties, bio, cover, pieces, prices | Tailors | Yes | All signed-in users | Business, public |
| Measurement set (women's/men's) | Clients | Yes | Self; connected tailors | Personal, sex-related |
| Chat language | All | Yes | Self | Low |
| Messages, photos, files, voice notes | Both | Yes | The two participants | Personal; may contain anything |
| Body measurements, height, PDF | Clients / tailors | Yes | Owner; tailors it is shared with; the tailor who took it | **Sensitive** (body data) |
| Camera photos (front/back/side) | Clients / walk-ins | **No.** Processed on the device and discarded **[O]** | Nobody | **Highly sensitive** |
| Order brief (garments, fabric, budget, deadline, notes) | Derived from client messages + tailor edits | Yes | That tailor; the client sees status, garments and deadline | Personal / commercial |
| Walk-in consent + "anonymous use" consent with timestamp | Tailor on behalf of client | Yes | Tailor; operator | Consent record |
| Session tokens | System | Hashed | n/a | Credential |
| Verification codes | System | Hashed, short-lived | n/a | Credential |
| Read state, translation cache | Device | Device only | Self | Low |
| Messages sent to OpenAI / MyMemory | Clients | By those providers, per their terms | Third parties | **Disclosure needed** **[I]** |

**Gaps [I]:** no privacy notice, no in-app consent to third-party processing, no retention periods, no account deletion or data export, and no use defined for the "anonymous use to improve accuracy" consent. Is that data meant to feed Body M training? **[Q]**

---

## 12. Existing versus planned

| Area | Existing (works today) | Planned / requested | Unknown |
|---|---|---|---|
| Accounts | Phone + PIN, WhatsApp code, reset, change phone/PIN | Session expiry, lockout (security) | SMS fallback; one person with both roles |
| Discovery | Directory, nearby, specialty filter, search | n/a | Public browsing before sign-up; ratings/reviews |
| Workshop | Add/remove pieces, two shelves | Edit pieces? | Stock/quantity for ready-to-buy |
| Messaging | Text, files, voice, measurements, pieces, translation | Realtime instead of polling (architecture) | Push / WhatsApp notifications |
| Measurements | Camera (heuristic), manual, upload, PDF, share | **Body M on device** | Inches; un-share; measurement history per garment |
| Orders | One brief per pair, 4 statuses, tailor notes | n/a | Multiple orders, quotes, payments, fittings, delivery |
| Walk-ins | Consent, measure, claim later | Safe linking to existing accounts | n/a |
| Distribution | Mobile web (Figma-hosted) | **Native app / APK**, new hosting | iOS |
| Admin | Payload admin (Figma SSO) | n/a | What operators need after migration |
| Orphaned prototype (`StitchConnect.tsx`) | Not reachable | Remove? | Contains ideas (catalogue fields such as sizing, fabrics, customisation; "Measurement review" comparing simulated, client and tailor values) that may be wanted **[Q]** |

---

## 13. Assumptions

These are my assumptions, to be confirmed or corrected.

- A1. ~~The primary market is Ghana.~~ **Decided (§17):** Cameroon is the first market. The UI is in English or French, as the user chooses.
- A2. Clients and tailors are adults (no child accounts). Walk-ins may include children being measured by a parent's tailor **[Q]**.
- A3. Payments happen outside the app (cash / mobile money in person).
- A4. Tailors are independent. There are no multi-staff workshops or shared tailor logins.
- A5. A tailor's phone number may be shown to clients. A client's number is shown only to tailors they are connected with.
- A6. Camera photos must never be stored or uploaded, for any feature.
- A7. Measurements are guidance for the tailor, always confirmed at a fitting. They are never presented as exact.
- A8. The product will be commercial eventually, which makes the Body M licence question blocking.

---

## 14. Open product questions

| # | Question | Why it matters |
|---|---|---|
| P1 | Should people browse tailors **before** signing up? | Growth vs privacy; affects which data is public |
| P2 | Can one person be both a client and a tailor (same phone)? | Data model and sign-in |
| P3 | How long should a sign-in last on a device? | Security vs convenience for users who forget PINs |
| P4 | Must users **without WhatsApp** be able to sign up (SMS at a cost)? | Reach vs cost |
| P5 | Multiple orders per client–tailor pair? Quotes, deposits, payments (mobile money), fitting appointments? | Biggest data-model decision |
| P6 | Should tailors be able to **edit** pieces and mark ready-to-buy items as sold? | Small feature gap |
| P7 | Inches as well as cm? | Tailor habits |
| P8 | Should clients be able to **un-share** measurements from a tailor? | Privacy expectation |
| P9 | When a walk-in claims their account, should they review or accept what the tailor recorded? | Consent and accuracy |
| P10 | What is the "anonymous use to improve accuracy" consent for: Body M training? If so, what data would be kept, given that photos are not stored? | Ethics / IRB alignment with anthro-collect |
| P11 | AI brief extraction and translation: which provider, if any, and is user consent required? | Privacy, cost |
| P12 | Which UI languages besides English (Twi, Ewe, Ga, Hausa, French)? | Reach; translation choice |
| P13 | Notifications: should new messages and status changes reach users when the app is closed (push or WhatsApp)? | Engagement; cost |
| P14 | Ratings / reviews of tailors? | Trust in discovery |
| P15 | What should operators (admins) be able to do: support, moderation, blocking abusive users? | Admin scope after leaving Payload |
| P16 | Anything from the old prototype (`StitchConnect.tsx`) you want brought back, e.g. richer catalogue fields or a side-by-side "measurement review"? | Scope |
| P17 | Body M outputs: which measurements does it predict, and does Stitch Connect need to collect **weight**? The owner has confirmed that the camera flow will change to the **BodyM pose** | Capture flow changes |
| P18 | **Materials in stock** (FB-T2): what does a material entry hold (name, fabric type, colour, photo, quantity in yards/metres, price per yard)? Can clients pick a material when ordering? | Data model |
| P19 | **Ready-to-buy sizes** (FB-T5): which size system (S/M/L, UK 8–20, EU, free text)? One item or quantity per size? Mark as sold? | Data model |
| P20 | **Platform scope** (FB-T7): clothing only, or also bags, accessories and shoes made by tailors? | Specialty list, listing rules, moderation |
| P21 | **Primary market** (FB-T10): is Cameroon the first market (default +237, French/English UI, XAF currency), with Ghana second? | Language, currency, legal regime, WhatsApp pricing |
| P22 | **Tailor-recorded measurements visible to the client** (FB-C3): keep (recommended) or hide? | Privacy, trust |
| P23 | **Lost phone number** (FB-C4): with phone change removed, how does someone recover their account (support/admin process, or start a new account)? | Support process, admin tools |
| P24 | **Delete account** (FB-C5): what happens to the other party's copy of the conversation, the tailor's records of a client (orders, notes), and walk-in clients the tailor created? | Data retention rules |

---

## 15. Owner feedback from testing (received 2026-12-01)

Each item was traced to the code at baseline `1198c37`. Nothing has been changed yet.

**Type** says what kind of item it is:

- **Defect**: the build does not do what it was designed to do.
- **Change**: new or different behaviour requested.
- **Decision**: needs a product choice before it can be built.

**Cause** is my code-level explanation. Items marked *(hypothesis)* must be confirmed by reproducing them during implementation.

### 15.1 Tested as a tailor

| ID | Screen | Owner feedback (summary) | Current behaviour / cause | Conflict with current build | Type | Proposed requirement |
|---|---|---|---|---|---|---|
| FB-T1 | Client file → measurement card | Opening an uploaded measurement file showed it with no back button, so the page had to be reloaded | Upload works. **Open PDF/file** is a plain link opened in a new browser tab (`target="_blank"`). Inside the Figma preview frame, an installed web app or a phone app shell, that "tab" replaces the app and has no way back | Yes | Defect | Files (PDF, images) open in an **in-app viewer** with a visible Back/Close control; download/share is offered from the viewer |
| FB-T2 | Workshop | Materials in stock are not listed. Wants **three tabs**: my catalogue, ready to buy, materials in stock | Only two shelves exist: *What I make* and *Ready to buy* | Yes | Change | Add a third shelf, **Materials in stock** (fabrics/cloth the tailor holds). Details to confirm: P18 |
| FB-T3 | Workshop | Make **Add a piece** a button placed **above** the grid (or always visible), so it does not get lost under a long catalogue | The add tile is the **last item in the grid**, so it scrolls out of sight as the catalogue grows | Yes | Change | A persistent **Add** button at the top of the shelf (or floating), always visible regardless of catalogue length |
| FB-T4 | Workshop → Add a piece | Adding from the *Ready to buy* tab opens the form set to *What I make* | Confirmed. The add form always starts on "I can make this" and ignores the tab the tailor is on | Yes | Defect | The add form **opens on the shelf the tailor is viewing** (and later on *Materials* for that tab) |
| FB-T5 | Ready to buy | Show the **available sizes** of a ready-to-buy dress | There is no size field. Sizes can only go in free-text description | Yes | Change | Ready-to-buy pieces get **available sizes** (multi-select or list; format: P19), shown on the piece sheet and card |
| FB-T6 | Add a piece (both shelves) | Allow **front and back photos** of the garment | One photo per piece | Yes | Change | Up to **two photos per piece, labelled Front and Back** (back optional); the viewer lets clients swipe between them |
| FB-T7 | Profile → specialties | The list includes **Bags and accessories**. Should the platform allow that? How to stop tailors listing shoes and other non-clothing items? | "Bags and accessories" is one of the 18 fixed specialties. Nothing restricts what a piece is | Partly | Decision | Owner to decide scope (P20). If clothing-only: remove that specialty, state the rule in the tailor terms, and add **reporting + admin removal** of listings. Automatic image checks are possible later but not reliable enough to depend on |
| FB-T8 | Profile → Save changes | After **Save changes** the form did not close and it was unclear whether it saved. It had not saved. **Profile update does not work** | *(hypothesis, two causes)* (a) The profile form requires a valid **country, region and city**. Tester accounts created by the automatic seed (and any made before location was required) have none, so the save is refused. (b) The error message is printed at the **very bottom of the page**, below the PIN section, so the refusal is invisible; the button simply reappears. The form also never collapses on success | Yes | Defect | Saving shows a clear **success or error message next to the button**; missing required fields are highlighted where they are; on success the form returns to a read-only state. Existing accounts with no location are asked to complete it |
| FB-T9 | Sign in | Signing in with someone else's number said "You can't sign in with this number". Wants a **generic** message: check the phone number and PIN | Confirmed. The server gives **different messages** for an unknown number / wrong role ("You can't sign in with this number") and a wrong PIN ("That PIN is not right…"). That tells an attacker which numbers have accounts (audit S-2/S-10) | Yes | Defect (security) | One generic message for every failed sign-in, shown as a pop-up: **"Check your phone number and PIN and try again."** The same rule applies to "Forgot PIN" (no hint whether the number exists) |
| FB-T10 | Sign in / sign up | Make **Cameroon** the default country code | The default is guessed from the phone's language/region settings, falling back to a fixed country | Yes | Change | Default country **Cameroon (+237)**, still changeable. **This changes market assumption A1** (see P21) |
| FB-T11 | Clients | Make clients **searchable by name** | Search by name/phone/order **already exists**, but the search box only appears once a tailor has **more than 5 clients**, so testers never saw it | Partly | Defect (discoverability) | The search box is always visible on the Clients page |

### 15.2 Tested as a client

| ID | Screen | Owner feedback (summary) | Current behaviour / cause | Conflict with current build | Type | Proposed requirement |
|---|---|---|---|---|---|---|
| FB-C1 | Tailors → "Where" filter | The everywhere/near-me dropdown does not work: "Anywhere" appears and disappears. Wants automatic proximity: **same city → same country → same continent → anywhere** | The dropdown only offers options for location fields the client has filled. A client with no city/region/country (tester accounts, or anyone affected by FB-T8) sees only "Anywhere", so it looks broken. There is no continent data | Yes | Defect + Change | Replace the manual filter with an **automatic ranking**: tailors in the client's city first, then their country, then their continent, then the rest of the world, with section labels. Keep an optional override filter. Needs a continent for each country (a data addition). Depends on FB-T8 so clients have a location |
| FB-C2 | Tailors → style filter | The style dropdown works but opens **outside the app** on a laptop | It is the browser's built-in dropdown, which the operating system draws outside the narrow app column on desktop. On phones it opens the system picker | No (expected browser behaviour) | Decision (minor) | On phones the system picker is acceptable. For the native app, use an **in-app bottom sheet** picker for consistency. Low priority |
| FB-C3 | Client → Measurements | Learned that a file a tailor saves under a client's measurements **also shows to the client** | By design today: measurements a tailor records for a client belong to the client and appear in their list | No | Decision | Owner to confirm whether this is wanted (P22). Recommendation: **keep it.** The data is about the client, who has a right to see it, and walk-in sign-up promises "get your own copy later". Label it clearly ("Taken by …"). Add a separate **tailor-private notes** field for anything the client should not see |
| FB-C4 | Profile | Users should **not** be able to change their phone number, only their PIN | "Change phone number" with WhatsApp verification exists | Yes | Change | Remove phone change from the profile. **Consequence:** someone who loses their number needs a support process, or a new account. Recommend a **"contact support"** path handled by an admin after identity checks (P23) |
| FB-C5 | Profile (both roles) | Add **Delete account** for tailors and clients | Missing | Yes | Change | **Delete account** in Profile, confirmed with the PIN, explaining what is removed. Removes the profile, measurements, uploaded files and sessions; anonymises their side of conversations (exact rules: P24). Also required by data-protection law (§16) |
| FB-C6 | Order details | Show an **image of the desired final garment** if the client shared one | The brief shows the **piece the client asked about** (with its photo) to the tailor only. Photos the client sends in chat are not linked to the order | Partly | Change | Order details show a **reference image**: the asked-about piece's photo and/or photos the client marks as "this is what I want" in chat (or the tailor pins from chat). Visible to tailor and client |
| FB-C7 | Order details | Doesn't know how to test the **LLM order compilation** | It runs only if an OpenAI key is configured in the Figma environment. If not, a keyword-based extractor fills the same order card. Nothing in the app shows which one ran | n/a | Explanation + Change | **Test steps (current build):** (1) as a client, message a tailor something like *"I want a kaba and slit in blue French lace for my sister's wedding on 20 December, budget 800"*; (2) wait about 10 s; (3) as that tailor, open **Clients**, then that client. **Order details** should show garment, fabric, colour, occasion, deadline and budget. (4) In Payload Admin, open *Client briefs*, where `engine` shows `ai` or `rules`. **Requirement:** label the card "Filled in automatically from messages; check before sewing", and record which engine was used |

### 15.3 Interactions between feedback items

- FB-T8 (profile save) probably causes FB-C1 (empty "Where" filter). Fix T8 first.
- FB-C4 (no phone change) moves lost-number recovery onto support/admin, which affects P15 (admin scope).
- FB-T2/T5/T6 (materials, sizes, two photos) all extend the **piece** data model. They should be designed together in Phase 3.
- FB-T9 is also a security control; it goes into `SECURITY_SPEC.md`.
- FB-C6 interacts with P5 (multiple orders per client–tailor pair). A reference image belongs to an *order*, so the order model must be decided first.

### 15.4 Screens affected (updates to §6)

The §6 tables describe the **current** build. Once this spec is approved, the target behaviour for these screens is as stated in 15.1–15.2:

- Workshop: three shelves, top Add button, shelf-aware form, sizes, front/back photos.
- Profile: save feedback; no phone change; Delete account.
- Sign-in: generic error; Cameroon default.
- Clients: search always visible.
- Tailors: automatic proximity ranking.
- Order details: reference image; "auto-filled" label.
- File viewing: in-app viewer.

---

## 16. Privacy, terms and consent requirements

**Owner question:** is a privacy and consent framework like the data-collection project's really necessary? **Short answer: yes, in a lighter form.** The two products need different things.

### Why it is needed

Stitch Connect stores **personal data**: names, phone numbers, locations, messages and voice notes. It also stores **body measurements**, which reveal physical characteristics and should be treated as sensitive. And it sends some data to **outside services** (WhatsApp, an AI provider, a translation service).

- **Cameroon (default country):** its personal data protection law (Law No. 2024/017 of 23 December 2024; reference to be verified).
- **Ghana:** Data Protection Act, 2012 (Act 843).
- **EU users, if any:** GDPR.

These laws generally require people to be told what is collected, why, who receives it and how long it is kept. They require a lawful basis or consent, and they give people the right to access and delete their data. This is general information, not legal advice: confirm with Ashesi's legal or research office.

### What Stitch Connect needs

| Item | Needed? | Notes |
|---|---|---|
| **Privacy notice** (plain language, readable before sign-up) | **Yes** | What is collected, why, retention, third parties (WhatsApp, AI, translation), user rights, contact |
| **Terms of use** (accepted at sign-up) | **Yes** | Includes the tailor listing rules (clothing only, if chosen in P20) and acceptable behaviour in chat |
| **Recorded acceptance** (version + date) | **Yes** | Store which version each user accepted |
| **Walk-in consent** | **Yes, already partly built** | Keep the required "agrees to be measured" tick. Show the privacy notice (or a short version) to the client and record it |
| **Separate, optional consent for "improving accuracy" (model training)** | **Only if the data will actually be used for training** | It must be **opt-in, separate from the terms, withdrawable**, and say exactly what is kept. Camera photos are not stored, so today only measurements could be used. If Body M training from Stitch Connect is intended, this must be **aligned with anthro-collect's ethics approval (IRB)**, which likely means research-grade consent and is a larger undertaking. If not intended now, **remove the tick** rather than collect a consent that is never used (P10) |
| **Account deletion and data export** | **Yes** | See FB-C5 |
| **Consent for AI/translation processing** | Depends on the provider chosen (P11) | At minimum, disclose it in the privacy notice. On-device or no-AI options reduce this |

The full research-style consent flow from anthro-collect (signatures, guardians, IRB wording) is **not** needed for normal app use. It is needed only if Stitch Connect becomes a data-collection channel for Body M.

---

## 17. Owner decisions, round 2 (2026-12-01)

| Ref | Decision | Requirement it creates |
|---|---|---|
| P21 / A1 | **Cameroon is the first market.** | Default country Cameroon (+237); prices in **FCFA (XAF)**; Cameroon's data-protection law is the primary regime (§16); seed/demo content should reflect Cameroon. |
| P12 | **The UI language is a user choice: English or French.** English is the default. | All screens are translatable; a language picker appears at first launch and in Profile. This is separate from the existing *chat* language (message translation). |
| P18 | **Materials in stock** entries are **images of cloth/fabric**, with a name and description. | Third workshop shelf, *Materials in stock*; same photo upload as pieces. |
| P19 | **Ready-to-buy sizes: XS, S, M, L, XL.** Tapping a size opens a small **size tag** showing that size's measurements in the viewer's unit (cm or inches). If the viewer has saved measurements, the app **highlights the size closest to their body**. | (a) For each available size, the tailor enters the body measurements the size fits (bust, waist, hip, length at minimum, to be confirmed). (b) A cm/inch preference per user (also resolves P7). (c) A **best-fit comparison** using the viewer's latest measurement set. Compare **body to body** measurements, not flat garment measurements, otherwise the result is wrong by the sewing ease. Show it as a suggestion ("closest to your measurements"), never a guarantee. |
| P20 | **Clothing only, for now.** | Remove "Bags and accessories" from specialties; tailor terms state the rule; listing checks (§17.1). |
| P22 | **Clients see measurements a tailor took of them**, so they can verify them. Confirmed as intended. | Keep the current behaviour; label them "Taken by …"; add tailor-private notes for anything not meant for the client. |
| P24 | **Deleted accounts:** the other person's copy of the conversation is **archived but still searchable**. A tailor who tries to message or call a deleted client (or the reverse) gets a clear notice: **"This person is no longer on Stitch Connect."** | Archive state on conversations; message and call actions are disabled with that notice; the deleted person's profile, phone number, photo and measurements are removed. Whether keeping their *messages* in the counterpart's archive is allowed under the deletion law needs checking. A common pattern keeps the messages but shows the sender as "Deleted user". |
| P23 / FB-C4 | **Keep "Change number", secured with the current PIN plus a WhatsApp code sent to the new number.** This replaces the FB-C4 request to remove it. Lost numbers: users are directed to SIM replacement first; there is no support-assisted transfer at launch. | Change-number flow requires PIN + new-number code; the old number is notified; other sessions are signed out after the change. |

### 17.0 Decisions on P1–P16 (owner agreed with the recommendations; P10 is the owner's own answer)

| Ref | Decision |
|---|---|
| P1 | Visitors can **browse workshops and pieces before signing up**. Messaging, measurements and tailor phone numbers require sign-in. |
| P2 | **One person can be both client and tailor** on the same number, switching roles in Profile. |
| P3 | Sign-in lasts **90 days without use**. Changing the PIN or phone number signs out all other devices. |
| P4 | **WhatsApp codes only at launch.** SMS may be added later if testers need it. |
| P5 | **Multiple orders per client–tailor pair**, each with its own status, deadline and reference image. **No in-app payments at launch.** The tailor can record "price agreed" and "deposit paid". Fittings are dated notes. |
| P6 | Tailors can **edit pieces** and **mark ready-to-buy items sold, per size**. |
| P7 | cm or inches, set per user (see P19). |
| P8 | Clients can **un-share** measurements from a tailor. The tailor keeps measurements they took themselves. |
| P9 | A walk-in client who claims their account first sees a **"Your tailor recorded these for you"** review screen. |
| P10 | **Keep** the optional "allow anonymous use to improve the app's accuracy" consent. Conditions: it is **opt-in**, shown separately from the terms, can be **withdrawn** in Profile, and is stored with the date and consent-text version. It must say exactly what may be used: measurements and order details without name or phone. Photos are never stored. It is offered to app users at sign-up as well as to walk-ins. Data collected under it is **not used for Body M training** until the use has been checked against the anthro-collect ethics approval and the BodyM licence question (audit §14.3). |

| P11 | The **free keyword-based order summary is the default.** Any AI or translation provider is chosen in the architecture phase and disclosed in the privacy notice. |
| P12 | Chat translation covers **English and French at launch**. Local languages (Fulfulde, Ewondo, Duala…) come later. |
| P13 | **Push notifications** (new messages, order status) in the native app. No paid WhatsApp notifications at launch. |
| P14 | Ratings and reviews come **after launch**. |
| P15 | Admins can **remove reported listings, suspend abusive accounts, view sign-up counts and manage WhatsApp settings**. They do not read private messages or measurements unless a user reports a problem. |
| P16 | The side-by-side measurement comparison from the old prototype returns later as part of the **Body M review**. The rest of the old prototype is dropped. |

Only **P17** (Body M outputs and weight) remains open. It waits for the fine-tuned model.

### 17.1 How to check that uploads are clothing (P20)

No automatic check is fully reliable, especially for traditional garments (kaba, kente cloth, agbada), which generic image models often misjudge. The usual approach is **layered**:

1. **Structure.** The tailor must pick a **garment type** (dress, top, trousers, suit, traditional wear…) when adding a piece. There is no "other" option.
2. **Automatic check on the phone (soft).** A small image classifier runs at upload, on the device, with no extra cost or data sent anywhere. If the photo looks like a shoe, bag or other non-clothing item, the tailor sees *"This looks like a shoe. Only clothing can be listed."* They can still submit, but the listing is **flagged for review**. It blocks only on high confidence. Candidates are MediaPipe's image classifier (its general labels include shoes, bags and many garments) or a small model trained on your own photos later.
3. **People.** Clients can **report** a listing, and an admin can hide or remove it. Repeat offenders can be suspended (ties to P15, admin scope).
4. **Optional server-side check later.** A cloud vision service could be added, but it costs money once volume grows and sends tailor images to a third party.

Recommendation: 1 + 2 + 3 at launch. This will be decided in the architecture phase.

### 17.2 Lost phone number: common practice (P23)

How comparable services handle it:

- **Phone-number apps (WhatsApp, mobile money such as MTN MoMo and Orange Money):**
  - the **first route is getting the same number back from the network** (SIM replacement at an MTN/Orange shop with ID), which is standard and quick in Cameroon;
  - after that the account simply works, and a forgotten PIN is reset with the WhatsApp code as today.
- **Deliberate number change:**
  - WhatsApp's "Change number" moves the account to a new number while the user still controls the old one;
  - the safe version requires **the current PIN plus a code sent to the new number**, and notifies the old number.
- **Number lost for good (no SIM replacement possible):**
  - banks and mobile money use **support-assisted recovery with an identity check**;
  - this is costly and is the main route for fraud (SIM-swap and impersonation scams), so small apps usually avoid it or keep it very strict.
- **A risk to know about:** networks **recycle** numbers that stay inactive. A new owner of a recycled number could reset the PIN through WhatsApp and get into the old account. That is a weakness of every phone-only login. It can be reduced by signing out devices and requiring re-verification after long inactivity.

**Recommendation (owner to decide):**

1. Keep a **"Change number" option, but only with the current PIN plus a code on the new number**. This differs from the request in FB-C4 (remove it entirely). It covers people who switch networks, at low risk.
2. For a lost number, **direct users to SIM replacement first**.
3. **No support-assisted transfer at launch.** If the number is gone for good, the user makes a new account (a tailor can re-add their walk-in clients). Revisit once there is an admin team.

---

## Change history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-01 | First draft from the Phase One audit and owner answers |
| 1.0 + AD-34/35/36 | 2026-12-02 | Sign-up checkbox "I have read the Privacy Policy and Terms of Use" (not pre-ticked); continuing means approval; Exit option (contract). Improvement use is part of the accepted policy, with no separate setting (replaces P10). Face-hidden photos kept with a separate agreement (replaces assumption A6). The walk-in notice must no longer say photos are deleted |
| 1.0 + AD-31/33 | 2026-12-02 | Camera keeps **three photos** (AD-31). Ready-to-buy sizes use a **built-in standard US size chart**; the tailor only picks the closest size(s) and types no measurements (AD-33, amends §17 P19 item (a)) |
| 1.0 + AD-28 | 2026-12-02 | P17 resolved via `PROJECT_DECISIONS.md` AD-28. The camera asks height kind, optional weight and age range (adults only), and shows `anthro-output/1` quality, errors and warnings. Measurement codes follow the model catalogue |
| 1.0 | 2026-12-01 | Approved by owner |
| 1.0-rc | 2026-12-01 | Decisions P1–P16 recorded (§17.0); change number kept with PIN + code; only P17 deferred |
| 0.3 | 2026-12-01 | §17: owner decisions (Cameroon first, EN/FR UI choice, materials, XS–XL sizes with best-fit, clothing only, deletion/archive rules); clothing-check and lost-number options |
| 0.2 | 2026-12-01 | Added owner testing feedback (FB-T1–T11, FB-C1–C7) traced to code; privacy/terms/consent requirements (§16); questions P18–P24; A1 under review |
