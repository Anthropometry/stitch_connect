# Stitch Connect: Product Specification

| | |
|---|---|
| **Status** | **Draft v0.1: awaiting owner validation.** Not approved. |
| **Date** | 2026-12-01 |
| **Phase** | Two (product understanding) |
| **Sources** | Code at baseline commit `1198c37` (see `docs/audit/CODEBASE_AUDIT.md`), owner answers (audit §14), `.figma/make/site.json`, and context from the sibling `anthro-collect` / `Data_Collector` projects |
| **Pending input** | Owner's feedback document on pages and interactions that do not work as intended (§15) |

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

- A1. The primary market is Ghana. English is the UI language for now.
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
| P17 | Body M outputs: which measurements does it predict, and does Stitch Connect need to collect **weight**? | Capture flow changes |

---

## 15. Owner feedback: awaiting

The owner has a separate document describing pages and interactions that do not behave as intended. When it arrives, each item will be:

1. added here, against the affected screen in §6;
2. compared with the current implementation, recording any **conflict** with observed behaviour;
3. tagged as a defect (the build does not do what is intended) or a change (intent differs from the build).

No frontend changes will be made until this spec, including the feedback, is approved.

| # | Screen | Owner feedback | Current behaviour | Conflict? | Type |
|---|---|---|---|---|---|
| (pending) | | | | | |

---

## Change history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-01 | First draft from the Phase One audit and owner answers |
