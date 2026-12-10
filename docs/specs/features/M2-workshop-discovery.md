# M2: Workshop and discovery

**Status:** approved by the owner, 2026-12-05 ("Yes I approve the spec"), with the answers in §8 <!-- draft | approved | built | verified — only the owner sets "approved" -->
**Milestone:** M2 (`docs/IMPLEMENTATION_ROADMAP.md`)
**Branch:** `m2-workshop`
**Implements:** F7–F11 · AD-14 (R2 files), AD-33 (size chart), AD-39 (design fidelity), AD-42 (responsive) · spec P1, P6, P18, P19, P20 (garment type), P21 · feedback FB-T2, FB-T3, FB-T4, FB-T5, FB-T6, FB-C1 · M1 D12 (photos) · inventory §2 (photos), §3, §4, §8 (`docs/specs/PROTOTYPE_INVENTORY.md`)

## Goal (one sentence)

Tailors set up their workshop (photo, cover, pieces on three shelves, ready-to-buy sizes), and anyone, signed in or not, can find tailors near them, search styles and open a workshop, all looking exactly like the prototype.

---

## 1. Screens and flows

All screens are **ported from the prototype** (`Workshop`, `PieceSheet`, `AddPieceSheet`, `ImageViewer`, `PieceViewer`, `RecommendSheet`, `Tailors`, `TailorWorkshop`, `TabBar`, `Swatch`, `CoverImg`, `PhotoButton`, `Loading`) with the same markup, classes and wording (AD-39). Each screen is measured side by side with `/reference/?as=client` and `/reference/?as=tailor` at 375 × 812, and checked at the AD-42 sizes. Every item in inventory §2 (photos), §3, §4 and §8 is ticked before the pull request.

### 1.1 App frame (inventory §8)

- **Tab bars** exactly as the prototype:
  - **client:** Tailors · Messages · Measurements · Profile;
  - **tailor:** Workshop · Requests · Clients · Profile.
  - The Profile tab shows the person's avatar.
- **Landing after sign-in:** the client lands on **Tailors**, the tailor on **Workshop**. M1 opened Profile until now.
- **Tabs whose screens come later** (Messages, Requests: M3; Measurements, Clients: M4): see **Q3**.
- **Toast** for 2.8 s (already built).

### 1.2 Profile photos (inventory §2, D12 from M1)

- **Avatar:**
  - "Add a photo" / "Change photo" chip with the camera icon, "Uploading…" while sending, and "Remove";
  - toast "Profile picture updated".
- **Tailor cover:**
  - "Add cover or logo" / "Change cover" on the cover, and "Remove cover";
  - toast "Cover picture updated";
  - the cover photo always fills the whole cover, cropped from the centre (owner feedback 2026-12-10, §9; replaces "a logo or square picture sits whole in the middle").
- **Personal colour:** every account gets its own warm colour, picked at random from the prototype's eight browns when the account is created. Existing accounts get one in the migration. It colours the cover and the initials avatar.

### 1.3 Workshop (inventory §3)

**Header:**
- Cover with:
  - Back (visitor);
  - pencil "Edit workshop" (owner, opens Profile);
  - share "Recommend to a friend" (visitor).
- Avatar, workshop name, person's name, place with pin icon, specialty chips, bio.
- Owner hint when there is no bio: "Add a photo and a cover so clients recognise you. Tap the pencil."
- Visitor buttons: **Message** and **Call** (see Q2 and Q4).

**Three shelves (FB-T2, P18)** as tabs with counts: **What I make · Ready to buy · Materials in stock**.

**Add (FB-T3, FB-T4):**
- An **Add** button sits **above the grid**, always visible (owner only).
- It opens the form **on the shelf being viewed**.
- The prototype's "Add a piece" tile at the end of the grid stays as well.

**Grid:**
- photo, or the prototype's colour swatch with the first letter;
- name;
- price (Ready to buy) or "Made to measure";
- visitor empty state "Nothing here yet."

**Piece sheet:**
- **Front/back photos, swipeable** (FB-T6).
- Kicker for the shelf; name; price; description.
- **Size chips** (Ready to buy, see 1.5). **Sold sizes are greyed out.**
- **Visitor:** "Ask [name] to reserve it" / "Ask [name] about this" (see Q4).
- **Owner:** **Edit** (P6) and "Remove from workshop".

**Add / edit form** (prototype `AddPieceSheet`, extended):

| Field | What I make | Ready to buy | Materials in stock |
|---|---|---|---|
| Front photo | optional (swatch if none) | optional | **required** (P18: images of cloth) |
| Back photo | optional | optional | no |
| Garment type (P20, see Q6) | **required** | **required** | no |
| Name ("Kaba and slit" placeholder) | required | required | required |
| Description | optional | optional | optional |
| Price, in the shop's currency (see Q9) | no | **required** | no (see Q9) |
| Sizes XS–XL + "sized for women / men" (see Q7) | no | **at least one** | no |
| Sold, per size (P6) | no | in edit | no |

- **Messages:** "Give the piece a name." / "Add a price for pieces that are ready to buy." / "Choose at least one size."
- **Buttons and toasts:** "Put it in the workshop"; toasts "Added to your workshop", "Saved", "Removed".

**Photo viewer:** full screen; swipe between front and back; Escape and the close button close it.

### 1.4 Recommend and shared links (inventory §3)

- **Recommend sheet:** WhatsApp, SMS, Copy link ("Link copied"), More (the phone's share menu).
- **Link format:** `/t/<tailor id>` opens that workshop for anyone. The prototype's `/?t=<id>` form is also accepted.
- **"The tailor is told"** (a system note in their chat) comes in **M3**, with chat. Limit: once per 6 hours per person.

### 1.5 Ready-to-buy sizes (P19, AD-33)

- **The tailor only ticks sizes** (XS, S, M, L, XL) and whether they are for women or men. There are no measurement fields.
- **Tapping a size chip** opens the prototype-styled **size tag**: that size's reference body measurements from the built-in chart, in the viewer's unit. Visitors see cm; signed-in people see their own setting.
- **The size chart** is a data file in the app (women's and men's tables, catalogue codes, source and date recorded in the file). **The owner approves the table before merge (Q5).**
- **The best-fit highlight** ("closest to your measurements") needs saved measurements, so it comes in **M4** (F24). The size tag is built so that M4 only adds the highlight.

### 1.6 Find a tailor (inventory §4, FB-C1)

- **Header:** "Hi [first name]" (signed in) and "Find your tailor".
- **Automatic ranking with section labels** (FB-C1): **In [city] → In [country] → In [continent] → Elsewhere**. Each country gets its continent in the country data.
  - **Visitors:** see **Q8**.
- **Optional filters** kept from the prototype:
  - **Where:** Anywhere / In city / In country / In continent (owner's order; the prototype's region option is replaced);
  - **Style:** All styles + specialties.
- **Tailor card:**
  - avatar, workshop name;
  - **"New" tag** (joined in the last 7 days);
  - person's name, place, **"near you"** (same city);
  - craft line, a strip of up to 4 pieces;
  - or "Workshop is still being set up. You can already send a message."
- **Search** (from 2 letters, after 0.3 s):
  - matches piece names, descriptions, garment types, workshop names and specialties;
  - ignores capitals and accents (é = e);
  - shows "Searching every workshop…";
  - **results:** "N pieces for '…'" grid with the tailor's mini-avatar, then "Tailors";
  - **no results:** the prototype's advice text.
- **Empty states:** "No tailors match. Try a wider area or another style." / "No tailors yet."
- **Visitors (P1)** can browse everything above. They do not see phone numbers, and Message asks them to sign up (see Q1, Q2, Q4).

### 1.7 Deliberate differences from the prototype (D-list)

- **D1:** three shelves (FB-T2).
- **D2:** Add button above the grid; the form opens on the current shelf (FB-T3/T4).
- **D3:** front and back photos, swipeable (FB-T6).
- **D4:** edit pieces; mark sold per size (P6).
- **D5:** garment type required (P20).
- **D6:** sizes from the built-in chart (P19, AD-33).
- **D7:** ranking city → country → continent → elsewhere with labels (FB-C1); the region filter is replaced by continent.
- **D8:** browsing without an account (P1).
- **D9:** link `/t/<id>`.
- **D10:** Cameroon placeholders (FCFA prices; Douala, Akwa examples), as in M1 D13.
- **D11:** live data loads when a screen opens and refreshes on pull/return. The prototype's background polling every 15–20 s is dropped (live updates arrive with M3).

---

## 2. How it works (server side)

### 2.1 Files (AD-14, F9)

- **Bucket `sc-public`** (R2), bound to the Worker. Public catalogue only: avatars, covers, piece and material photos. Chat and measurement files come later, in the separate private bucket.
- **On the phone:** photos are resized and re-encoded to JPEG before upload, which also removes location data:
  - avatar: 800 px;
  - cover: 1600 px;
  - piece and material photos: 1600 px.
- **`POST /api/upload`** (signed in only):
  - **checks:**
    - the type is confirmed by the file's **magic bytes** (JPEG, PNG, WebP only; SVG, HTML and anything else refused);
    - at most **8 MB**;
    - **per-person quota 200 MB** (SEC-63);
    - **20 uploads per person per hour**;
  - **storage:** random object names; one `files` row per file, with its owner.
  - **returns:** the file id.
- **`GET /media/<key>`:** served by the Worker from `sc-public` with a long cache life, `nosniff` and the right content type. The bucket itself is not listable or reachable directly.
- **Clean-up:**
  - replacing or removing a photo, or removing a piece, marks the old file;
  - the daily cron deletes marked files and files never attached after 24 hours;
  - account deletion removes the person's public files.

### 2.2 Worker routes

| Route | Purpose | Security |
|---|---|---|
| `POST /api/upload` | See 2.1 | Signed in; magic bytes; size, quota and rate limits |
| `GET /media/<key>` | Public catalogue images | Read-only; only keys recorded in `files` |
| (existing) cron | + file clean-up | |

Pieces, sizes, profile photos and search go **straight to Supabase** under RLS, as profile editing does in M1. No new Worker route is needed for them.

### 2.3 Database (migration `m2_workshop`)

| Change | Details | Access (RLS) |
|---|---|---|
| `files` (new) | id, bucket, key, owner_id, mime, size, created_at, attached, delete_after | Owner reads own rows; written by the Worker only |
| `profiles` + columns | `avatar_file`, `tone` (one of 8 colours) | Own row (as M1); the colour is set by the server |
| `tailor_profiles` + column | `cover_file` | Own row update (as M1) |
| `pieces` (new) | tailor_id, shelf (`make` / `ready` / `material`), garment_type (fixed list, null for materials), name (1–80), description (≤ 600), price (whole number, ready only), currency (from the shop's country), photo_front, photo_back, tone, status (`active` / `removed`), created_at, updated_at | **Anyone reads active pieces.** The owner tailor inserts/updates/removes their own. Rules enforced in the database: price and sizes only on Ready to buy, a photo required on Materials, garment type on clothing shelves |
| `piece_sizes` (new) | piece_id, size (XS–XL), chart (`women` / `men`), sold | Anyone reads; the owner tailor writes |
| `public_tailors` (view) | Tailor id, name, workshop, bio, specialties, shop place, avatar and cover URLs, colour, joined date. **No phone number** | Anyone reads |
| `search_catalogue(q)` (function) | Pieces and tailors matching `q`, accent- and case-insensitive, capped at 60 results | Anyone; read-only |

`profiles` and `tailor_profiles` stay **own-row only**: the public sees tailors only through `public_tailors`. Where the phone number appears is Q2.

---

## 3. Owner setup (step-by-step guide added to `docs/SETUP.md` during the build)

1. **Cloudflare → R2 → Create bucket** named `sc-public`, location **Western Europe** (near the database). Cloudflare may ask you to switch on R2 and add a payment method even though use stays within the free 10 GB. Tell me if it does, so we can decide together.
2. I add the bucket to `wrangler.jsonc`. **Deploys fail until step 1 is done.**
3. **"approve db push"** for the `m2_workshop` migration.

No new secrets.

---

## 4. Acceptance criteria (testable)

- [ ] Every M2 inventory item (§2 photos, §3, §4, §8) is ticked, and each screen measures the same as `/reference/` at 375 × 812 (except the D-list).
- [ ] At the AD-42 sizes, every new screen fits with no sideways scrolling.
- [ ] A tailor adds a piece on each shelf. The form opens on the shelf being viewed, and the Add button is visible with 20+ pieces.
- [ ] Front and back photos show and swipe. An edited piece keeps its changes. A sold size is greyed out.
- [ ] Ready to buy needs a price and at least one size. Materials needs a photo. Clothing shelves need a garment type. All of these are refused by the database as well as by the form.
- [ ] Tapping a size shows the chart values in cm, and in inches for an inch user.
- [ ] Avatar and cover upload, change and remove. The cover photo always fills the cover (§9).
- [ ] A visitor (not signed in) can rank, filter, search, open a workshop and a piece, but sees **no phone number anywhere** (including in network responses). Message asks them to sign up.
- [ ] Ranking puts same-city tailors first, then same country, then same continent, then elsewhere, under labels.
- [ ] Search for "kaba" finds a piece named "Kaba et slit" and "KABA". Searching "e" finds nothing (2-letter minimum).
- [ ] `/t/<id>` opens the workshop, signed in or not.
- [ ] Uploads:
  - an SVG, an HTML file renamed `.jpg` and a 9 MB image are refused;
  - the bucket cannot be listed;
  - removed photos disappear from storage after the daily clean-up.
- [ ] CI is green; RLS tests cover every new table and view (deny cases first).

## 5. Tests to write (from `TEST_STRATEGY.md`)

- **Feature tests:**
  - T-F-08 (browse before sign-up);
  - T-F-09 (ranking);
  - T-F-10 (shelves);
  - T-F-11 (photos, edit, sold);
  - T-F-12 (size tags and chart integrity; best-fit vectors in M4);
  - T-F-13 (garment type required; classifier warning and reports in M6);
  - T-F-27 (screen sizes).
- **Security tests:**
  - T-SEC-01 (RLS matrix for `files`, `pieces`, `piece_sizes`, `public_tailors`);
  - T-SEC-02 (phone visibility);
  - T-SEC-52 (upload corpus);
  - T-SEC-63 (quota);
  - public bucket not listable.

## 6. Dependencies to approve

**None new.**
- Image resizing uses the browser's canvas, as the prototype does.
- The magic-byte check is about 30 lines of code.
- Swiping uses CSS scroll-snap.
- R2 is part of the existing Cloudflare account (AD-14).

## 7. Out of scope for M2

- Chat, and the tailor's "you were recommended" note (M3).
- Measurements and the best-fit highlight (M4).
- Clothing classifier warning, reports and admin hiding (M6).
- Orders (M4).

## 8. Owner answers (2026-12-05)

| Q | Question | Owner's answer | Applied as |
|---|---|---|---|
| Q1 | How visitors start browsing | "Yes implement the look around feature" | A **"Look around first"** link under the two welcome buttons opens Find a tailor. Shared links open workshops directly |
| Q2 | Who sees a tailor's phone number | "Yes, the signed in people can call the tailors" | Signed-in people see **Call** on every workshop. Visitors never see a number. Clients' numbers stay hidden from tailors until a conversation exists (M3) |
| Q3 | Tabs not built yet | "Alright we can do that" | All four tabs show, as in the prototype. Unbuilt tabs show a short "Coming in the next update" message |
| Q4 | Message / Ask before chat exists | "Putting that arrives in the next update is really not necessary, because no one will be testing as we build… the sign up page to know our tailors is the right choice" | **Visitors** go to the sign-up page. **Signed in:** no "next update" note; the buttons are wired to chat when M3 lands |
| Q5 | Size chart source | "Let us use the US style chart" | A published US chart (women's and men's), with its link, recorded in the data file. The full table goes in the pull request for the owner's approval before merge |
| Q6 | Garment types | Asked what happens when a type (e.g. a traditional dress from a particular community) is missing, and whether tailors can ask for additions; chose **"Traditional wear + request"** | The 14 proposed types, kept in a **database table** (not code), so an admin can add types later from the M6 dashboard without new code. A missing type: the tailor picks **Traditional wear** and gives the real name in the piece name (search finds it). A **"Suggest a type"** link stores the request for the admin (read in M6) |
| Q7 | Sizes for women / men | Not objected to (asked only about the materials price) | Women / Men choice beside the sizes |
| Q8 | Ranking for visitors | "Visitors can see Cameroon first or tailors in any order. It could be random for them, and then a small search button, where they can search the dress or location even" | Visitors see tailors in **random order** (shuffled each visit). **Search also matches places** (city, region, country) for everyone |
| Q9 | Prices and materials | Asked whether material should be priced per yard; chose **"Optional, with a unit"** | Prices are whole numbers in the shop's currency (e.g. "15 000 FCFA"). Materials get an **optional price with a unit: per yard, per metre or per piece** |

**Changes to the sections above from these answers:**
- §1.3: the Materials row gets an optional price with a unit. The garment type field has a "Suggest a type" link under it.
- §1.6: visitors are shuffled instead of ranked; search covers places too.
- §2.3: new tables:
  - `garment_types` (id, name_en, name_fr, active; anyone reads, admin writes);
  - `type_suggestions` (tailor_id, text ≤ 60, created_at; the tailor inserts own, the admin reads in M6).

  `pieces.garment_type` references `garment_types`. `pieces` gets `price_unit` (`yard` / `metre` / `piece`, materials only).

## 9. Owner feedback (2026-12-10)

| # | Owner's words | Applied as |
|---|---|---|
| F1 | "a card for a tailor whether in app or on the leistng shoul not list everything the tailor can sew or hanve selected becuase it make it look very corwdy" | Tailor cards and search rows show **at most two specialties**, then "+N". When a style is chosen in the filter, that style is shown first. The workshop page itself still lists all of them |
| F2 | "the back cover on the tialors pages on the listing, takes an image and does not spread it to the who backcover space which make it look terrible" | The cover photo **always fills** the whole cover, cropped from the centre. No more photo in the middle with empty bands |
| F3 | "if a tailor soes not have a back cover, then a dress lsited becomes enlisted as the back cover. No that should not be the case" | The app never uses a piece as a cover; this came from the **sample accounts**, whose covers reused piece photos. Sample covers are now workshop or fabric pictures that are not listed as pieces |
| F4 | "the edit pencil fo the back cover should be different from the one on the small profile" | The cover button is a dark glass chip with a picture icon ("Change cover"); the profile photo keeps the teal camera chip ("Change photo"). On the owner's workshop page, the pencil on the cover is now a labelled "Edit workshop" chip, so it is not mistaken for a cover button |
| F5 | "yes enforce the tailor privacy" | AD-50: the public sees the workshop name and town only. `public_tailors.name` is the workshop name and `area` is empty; search no longer matches the personal name or area. The tailor's own workshop preview shows the same |
| F6 | (seen in the audit) workshop names cut to "Bata…" on a 375 px phone by the NEW and SAMPLE tags | The tags go under the name when there is no room |
