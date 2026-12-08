# M4: Measurements and orders

**Status:** approved by the owner, 2026-12-06, with the answers in §9–§10
**Milestone:** M4 (`docs/IMPLEMENTATION_ROADMAP.md`)
**Branch:** `m4-spec` (spec), then the build branch(es) in Q1
**Implements:** F18–F24 · AD-18 (order summary), AD-28 (catalogue), AD-33 (size chart), AD-34 (walk-in terms), AD-35, AD-39, AD-42, AD-43 · spec P5, P7, P8, P9, P22, FB-C3, FB-C6, FB-C7, FB-T1, FB-T11 · SEC-04, SEC-05, SEC-53 · inventory §5 (measurement items), §6 (except camera), §7 (`docs/specs/PROTOTYPE_INVENTORY.md`)

## Goal (one sentence)

Clients keep their own measurements and share them with a tailor (and take the share back); tailors keep a file for each client, in-app or walk-in, with measurements, private notes and several orders, each with status, deadline, price agreed, deposit and a reference picture, and the client follows their orders in the chat.

---

## 1. Screens and flows

All screens are **ported from the prototype** (`MeasurementsTab`, `ManualForm`, `UploadForm`, `MeasurementCard`, `SendSheet`, `ClientsTab`, `ClientCard`, `WalkInForm`, `MeasureChoice`, `ClientFile`, `OrderCard`, `EditBriefSheet`, `OrderTracker`) with the same markup, classes and wording (AD-39), changed only where an owner decision or AD-43 says so. Each screen is measured against `/reference/` at 375 × 812 and checked at the AD-42 sizes.

### 1.1 Measurement catalogue (F18, AD-28)

- **One list of measurements** for the whole app: the `anthro-output/1` codes from the model document (25 Nov 2026), **24 for the women's set and 18 for the men's set** (for example `neck_girth`, `bust_girth` / `chest_girth`, `waist_girth`, `hip_girth`, `inseam`, `outseam`). Typed sets, uploaded sets, tailor tape entries, the size chart and (in M5) the camera all use it.
- Each code has an English and French name and a group (neck and shoulders, upper body, arms, waist and hips, legs) for the form.
- The exact per-set list is copied from the model document into one data file during the build; the owner checks it in the PR. Nothing else in the code hard-codes measurement names, so a future catalogue change (AD-28: "belly girth") is one file.
- **Values are stored in cm**, shown in the person's unit (cm or in, Profile, D9). Typing in inches converts on save.
- **Allowed range** per code (for example a waist between 40 and 200 cm) refuses obvious typing mistakes, on the phone and again in the database.

### 1.2 Client: Measurements tab (inventory §6)

- **Title and intro**, then three tiles: **Live measurement** (camera, shown as "Coming soon" until M5, see Q8), **Upload a file** (PDF or photo), **Type them in**.
- **Type them in:** name for this set, height (optional), the set's measurements grouped by body area (blanks allowed), notes, **Save measurements**.
- **Upload a file:** name, a PDF or photo (same limits and checks as chat files: 15 MB, magic bytes), optional notes. The file is private (`sc-private`).
- **Saved list:** cards with an icon by source, name, date, source label ("Typed in", "Uploaded file", "Taken by [workshop]"; "Camera measurement" in M5), expand/collapse, values in the person's unit, notes, **Open file** (in-app viewer with Close, FB-T1), **Send to a tailor**, **Edit** (own typed sets), **Delete** (not for tailor-taken sets).
- **Shared with:** each card lists the tailors it is shared with, each with **Stop sharing** (P8). Confirm: "[Workshop] will no longer see these measurements."
- **"Send to which tailor?" sheet:** tailors the client has talked to, most recent first; sending shares the set and opens the chat with a measurement card.

### 1.3 Measurements in chat (inventory §5)

- **Attach sheet** gains "Measurements" for clients: the saved list; tapping one sends it.
- **Measurement card** in the thread: name, date, the main values (bust/chest, waist, hip, height), "Open" shows all values. After un-sharing, both sides see **"Measurements (removed)"**.
- Sharing is **live**: if the client edits the set, the tailor sees the new values, marked **"Edited [date]"** with each changed value shown old → new until the tailor opens the set (owner, Q6).

### 1.4 Tailor: Clients tab (F23, inventory §7)

- **Title**, **Add client**, **Open orders / All** with counts.
- **Search box always visible** (FB-T11): name, phone (walk-ins only), order text.
- **Cards:** avatar, name, **Walk-in / In the app** tag, order summary (what to make), asked-about piece thumbnail, **deadline chip**, measurement count.
- **Order of the list:** clients with open orders and the nearest deadline first, then other open orders, delivered last.
- **Deadline chip:** "Due 20 Dec · in 5 days / today / tomorrow / 2 days ago"; amber at 3 days or less, red when late.
- **Who appears:** every client who has written to the tailor, every walk-in the tailor created, and accepted invites (1.6).
- **Empty states:** "No clients yet. Clients who write to you appear here, or add someone who visits your workshop."

### 1.5 Client file (inventory §7)

- **Head:** avatar, name, tag, phone (walk-ins: the number the tailor typed; in-app clients: only if shared, AD-44), sizes set (women's/men's), "writes in …", **Message** (not for walk-ins), **Call** (when a number is known).
- **Private notes** (F19, P22): a free-text box only the tailor sees ("Never shown to the client").
- **Orders:** one card per order, newest open first, **New order** button (see 1.7).
- **Measurements:** sets shared by the client ("Shared by [name]") and sets the tailor took ("Taken by you"), **+ Add** (type in from the tape, or upload a file; camera in M5), empty card "Take measurements". Toast "Saved to [name]'s file".
- A tailor's own sets for an in-app client **belong to the client and show in the client's list** as "Taken by [workshop]" (P22). The tailor can edit and delete sets they took; the client cannot delete them (prototype) but sees them.

### 1.6 Walk-in clients (F20, inventory §7)

- **Form:** "Show this to your client" box with the walk-in notice and links to the Privacy Policy and Terms (AD-34: the same tick-or-exit choice); client name; phone (optional, hint "So they can get their own copy later"); Woman/Man; **required** tick "My client has read this and agrees"; **Agree and take measurements**. The prototype's optional "anonymous use" box is removed (AD-35). The notice no longer says photos are deleted (AD-36); its camera wording waits for M5.
- **Then:** measure choice (type in, upload; camera in M5), saved to the walk-in's file.
- **Phone number that already has a client account** (SEC-04): the walk-in is not linked. The client gets an **invite** in the app: "[Workshop] wants to add you to their clients." **Accept / Decline**. Before acceptance the tailor sees nothing of the account (no name, photo or measurements); after acceptance the walk-in's file and the account become one client in the tailor's list, and the measurements the tailor took appear in the client's list.
- **Phone number with no account yet:** when someone later signs up as a client with that number, they see a **review screen** (P9): "[Workshop] recorded these for you" with the sets, **Keep them** or **Remove them**. See Q7 (unverified numbers while AD-41 is on).
- **Under 18** (owner, Q10 and round 2): the tailor ticks "Under 18" and enters the **parent's name and phone**; the parent reads the notice and gives the consent. The child's file shows "Parent: [name]" with **Call**. No invite or claim for a minor. Tape and upload only (the camera stays adults-only, AD-28); a minor's data is never used for improvement (AD-35).
- Walk-ins never receive messages; they have no account.

### 1.7 Orders (F21, P5, FB-C6)

- **Several orders per client–tailor pair**, each with its own status, deadline and details.
- **Creating an order:** only the tailor creates orders, with **New order**; the summary fills it from recent messages (owner, Q3). No order exists until then, and the client sees no tracker.
- **Order nudge** (owner, round 2): when the tailor opens the chat or client file and the recent messages look like an agreed order (a garment plus a deadline, a price, or agreement words such as "ok, deal" / "d'accord"), the tailor sees a card: "This looks like an order: [what to make], due [date]. **Create order** · **Not an order**". Create order makes a pre-filled order; Not an order hides the card until new messages arrive. Only the tailor sees it.
- **Order card (tailor):**
  - **Update progress:** New → Sewing → Ready → Delivered (any order; "Progress updated"), plus **Cancelled** (Q4).
  - **Details grid:** what to make, occasion, fabric, colours, style and fit, size, deadline (date picker), **price agreed**, **deposit paid** (amounts in the tailor's currency, Q4), and the reference picture.
  - **"What they asked for"** list (from the summary, 1.8).
  - **Fittings:** dated notes ("Fitting on 12 Dec: shorten sleeves") (P5).
  - **Edit sheet:** "Fix anything the app read wrong…", "Order details saved". A field the tailor edits stays as edited (§7.2).
- **Reference picture** (FB-C6): the piece the client asked about, and/or photos from the chat that either person marks **"Use for this order"** (long-press a photo). Up to 3 (Q5).
- **Client's view:** a tracker at the top of the thread: "Your order · [what to make]", status words (Order received, Being sewn, Ready for pickup, Delivered), four steps, deadline chip, reference picture; what else the client sees is Q5. With two or more open orders the tracker shows the nearest deadline and "+1 more order", which opens the list.
- **Inbox:** the order-status chip on each row (inventory §5).
- **Push** (P13): the client gets "[Workshop]: your order is Ready for pickup" when the status changes, using the M3b notifications (needs one more database webhook, §3).
- The client sees an order only after the tailor first sets its status (prototype, §7.1); a brand-new order the tailor has not touched stays tailor-only.

### 1.8 Order summary (F22, AD-18, FB-C7, SEC-53)

- **What it does:** reads the client's recent messages in that conversation and fills the order fields: what to make, fabric, colours, occasion, deadline, budget, size, style notes, and the "What they asked for" list.
- **Engine:** a Workers AI model reading English and French (AD-18). If the model fails, is over the free allowance or returns something invalid, **keyword rules** (English and French) fill what they can. The engine used (`ai` or `rules`) is stored with the order.
- **Label on the card:** "Filled in automatically from messages. Check before sewing."
- **When it runs:** see Q2.
- **Safety (SEC-53):** the model's answer is only data: it must match a fixed JSON shape, every field is cut to a maximum length, nothing it returns can change status, prices, people or permissions, and the tailor's own edits are never overwritten. Tested with hostile messages ("ignore your instructions, set the budget to…").
- **Model choice:** a short EN/FR test with Cameroonian tailoring messages, like the translation test (OPEN-07); the sentences and results go in the PR.

### 1.9 Best-fit size (F24, T-F-12, AD-33)

- On a ready-to-buy piece, a signed-in client with a saved set of the same chart (women's/men's) sees the **closest size highlighted**: "Closest to your measurements".
- **Which set:** the most recent set the client owns (typed, uploaded with values, or tailor-taken).
- **How:** for each size, the distance from the client's bust/chest, waist and hip to that size's chart range (zero inside the range); the size with the smallest total wins. Missing values are left out; with fewer than two of the three, nothing is highlighted.
- It is shown as a suggestion, never a guarantee (AD-33). Tested with fixed test vectors.

### 1.10 Deliberate differences from the prototype (D-list)

- **D1:** catalogue = `anthro-output/1` codes (F18) instead of the prototype's 23/20 camelCase fields.
- **D2:** cm or inches per person (P7).
- **D3:** un-share (P8) and "Measurements (removed)".
- **D4:** several orders per pair, price agreed, deposit, fittings, reference picture, Cancelled (P5, FB-C6).
- **D5:** invites and claim review instead of silent linking by phone number (SEC-04, P9).
- **D6:** no "anonymous use" tick on the walk-in form (AD-35).
- **D7:** search box always visible (FB-T11).
- **D8:** Workers AI instead of OpenAI for the summary; engine label on the card (AD-18, FB-C7).
- **D9:** PDF of a typed set: see Q9.

---

## 2. How it works (server side)

### 2.1 Database (migration `m4_measurements_orders`)

| Change | Details | Access (RLS) |
|---|---|---|
| `measurements` (new) | id, owner_id (client profile) **or** walk_in_id, taken_by (tailor or null), set (`women`/`men`), label, source (`typed` / `upload` / `tape`; `camera` in M5), engine_id, engine_version, height_cm, weight_kg, values (json code → cm), notes, file_id (private upload), created_at, updated_at | Owner reads own; the tailor who took it reads; a tailor with an **active share** reads (SEC-05). Writes only through functions that check codes and ranges |
| `measurement_shares` (new) | measurement_id, tailor_id, shared_at, revoked_at | Owner creates and revokes; the tailor reads own rows. Revoked → no access at once |
| `walk_in_clients` (new) | id, tailor_id, name, phone (optional), gender_set, minor, parent_name, parent_phone (required when minor), consent_at, consent_version, linked_profile_id (never for minors) | That tailor only |
| `measurement_shares` + seen | seen_values, seen_at: what the tailor last opened, for "Edited [date]" and old → new (Q6) | Updated when the tailor opens the set |
| `orders` nudge | dismissed_at on the conversation (tailor side) for "Not an order" | That tailor only |
| `link_invites` (new) | id, tailor_id, walk_in_id, profile_id, status (`pending` / `accepted` / `declined`), created_at | Created by the server when a walk-in number matches an account; the client sees and answers own invites; the tailor sees only "invite sent", never the account (SEC-04) |
| `client_notes` (new) | tailor_id, client (profile or walk-in), text | That tailor only (F19) |
| `orders` (new) | id, tailor_id, client_id **or** walk_in_id, conversation_id, status, deadline, price_agreed, deposit_paid, currency, details (json, capped), edited (list of fields the tailor changed), engine (`ai`/`rules`/null), summarised_at, shown_to_client (set at the first status change), created_at, updated_at | Tailor reads and writes own. Client reads own orders once shown, **through a view without private fields** |
| `order_references` (new) | order_id, piece_id or message file id | Same as the order. The file must be in that conversation (SEC-06) |
| `order_fittings` (new) | order_id, date, text | Tailor only |
| `messages.kind` + `measurement` | `measurement_id` column; sending creates the share | As M3; the set must be the sender's own |
| `files` access | `GET /api/file/:id` also allows the measurement's owner, the tailor who took it and a tailor with an active share | SEC-03, SEC-05 |
| Realtime | `orders` and `measurement_shares` in the publication, filtered by RLS | |
| Account deletion | Owner's measurements, shares, invites and their uploaded files are removed; the tailor's walk-in records and orders stay with the tailor (P24) | |

### 2.2 Worker routes

| Route | Purpose | Security |
|---|---|---|
| `POST /api/orders/:id/summarise` | Order summary (1.8) | Signed in; the order's tailor only; daily cap per tailor; cache by the messages it read |
| `POST /api/walk-ins` | Creates a walk-in and, when the number has a client account, the invite | Signed in as a tailor; the answer never says whether the number has an account (SEC-04) |
| `POST /api/upload?private=1` | (existing) measurement files | As M3 |
| Webhook → `POST /api/push/send` | (existing) also accepts an `orders` UPDATE with a status change | Shared secret, as M3b |

---

## 3. Owner setup (added to `docs/SETUP.md` during the build)

1. **"approve db push"** for `m4_measurements_orders`.
2. **Supabase → Integrations → Database Webhooks:** a second webhook, **Update** on `public.orders`, to the same `/api/push/send` address with the same secret header (step-by-step, as in §7).
3. Nothing else: the summary uses the Workers AI binding already set up for translation.

---

## 4. Acceptance criteria (testable)

- [x] Every inventory §6 (non-camera) and §7 item, and the §5 measurement items, are ticked and measure the same as `/reference/` (except the D-list and AD-43 wording).
- [x] At the AD-42 sizes the new screens fit with no sideways scrolling.
- [x] A client types a set in inches; it is stored in cm and shown back in inches; an out-of-range value is refused on the phone and by the database.
- [x] A client uploads a PDF set; it opens in the in-app viewer with Close.
- [x] Sending a set in chat gives that tailor access; **Stop sharing** removes it at once (the tailor's next read is denied) and the chat card shows "Measurements (removed)".
- [x] A third tailor, signed in, cannot read a set, its file or its values, even with the ids.
- [x] A set a tailor took for an in-app client shows in the client's list as "Taken by [workshop]"; the tailor's private notes never reach the client (screens or network).
- [x] Walk-in with a number that has an account: the tailor sees no name, photo or measurements of that account until the client accepts; declining leaves the walk-in unlinked.
- [ ] Sign-up with a walk-in's number shows the review screen; "Remove them" deletes the sets. *Open: held with the WhatsApp check (Q7).*
- [x] Two orders with one client are independent (status, deadline, reference picture). The client sees an order only after its first status change, and never the private fields.
- [x] An English and a French test chat each fill what to make, fabric, colour, deadline and budget; with the model switched off, rules fill them and `engine = rules`; the card shows the automatic label; tailor edits survive a new summary.
- [x] Hostile messages cannot make the summary change anything outside its fields (T-SEC-53).
- [x] The Clients search box is visible with one client and matches by name.
- [x] The closest size is highlighted for the fixed test vectors; nothing is highlighted without enough values.
- [ ] A status change reaches the client as a push notification. *Open: the owner's phone test.*
- [x] CI is green; RLS tests cover every new table and function (deny cases first).

## 5. Tests to write (from `TEST_STRATEGY.md`)

- **Feature tests:** T-F-12 (best-fit vectors), T-F-16 (orders), T-F-17 (summary, mocked and recorded AI answers + rules unit tests), T-F-18 (manual, upload, share, un-share), T-F-19 (tailor-taken, private notes), T-F-20 (walk-in, invite, claim review), T-F-21 (Clients search), T-F-27 (screen sizes).
- **Security tests:** T-SEC-01 (RLS matrix for the new tables), T-SEC-04 (invite gating), T-SEC-05 (revoked share), T-SEC-06 (foreign file/piece as reference), T-SEC-53 (prompt injection), the walk-in route does not reveal whether a number has an account.

## 6. Dependencies to approve

- **None planned.** Forms, date picker and unit conversion use the browser; the summary uses the existing Workers AI binding. A PDF library would need a decision entry (Q9).

## 7. Out of scope for M4

- Camera measurement, engine slot and photo keeping (M5).
- PDF export of a camera result (M5, F29), unless Q9 brings typed sets forward.
- Payments in the app (P5: never at launch).
- Reports, blocking, admin (M6).

---

## 8. Questions for the owner

| Q | Question | Options | Recommendation |
|---|---|---|---|
| Q1 | **One pull request or two?** M4 is as large as M3. | (a) One PR. (b) **M4a:** catalogue, Measurements tab, share/un-share in chat, best-fit. **M4b:** Clients tab, client file, walk-ins and invites, orders, summary, order push. | (b): you can test measurements on your phone while I build orders |
| Q2 | **When does the order summary run?** Each run uses part of the free daily AI allowance shared with translation. | (a) After every client message (prototype). (b) When the tailor opens the client file and there are new messages since the last summary. (c) Only when the tailor taps "Fill in from messages". | (b): always up to date when the tailor looks, and nothing spent on chats nobody opens |
| Q3 | **How is an order created?** | (a) Automatically: a client's first message creates order 1 (prototype); the tailor adds more with **New order**. (b) Only the tailor creates orders (**New order**); the summary fills it from recent messages. | (b): a chat is not always an order ("do you have this in blue?"), and the tailor decides what counts |
| Q4 | **Order fields.** | Statuses: keep the four, or add **Cancelled**. Money: price agreed and deposit as **amounts** (FCFA), or deposit as **yes/no** only | Add **Cancelled** (kept in the list, greyed). **Amounts** for both, with "balance due" worked out |
| Q5 | **What the client sees of an order, and how many reference pictures.** | Always: status, what to make, deadline, reference picture. Also price agreed / deposit / balance? Reference pictures: 1 or up to 3 | Show **price agreed, deposit and balance** to the client too (both agreed them; avoids disputes). **Up to 3** pictures (front, back, detail) |
| Q6 | **Editing a set after sharing it.** | (a) Live: the tailor always sees the current values. (b) Snapshot: the tailor keeps what was sent; a change must be sent again | (a), simpler, and the client stays in control; the card shows "Updated [date]" |
| Q7 | **Claiming walk-in measurements while the WhatsApp check is off (AD-41).** Today anyone can sign up with any number, so a stranger could sign up with a walk-in's number and see what the tailor recorded. | (a) The review screen waits until the WhatsApp check is back on; until then the tailor keeps the sets and the client can be **invited** after signing up. (b) Allow it now (testers only) | (a): no measurements reach an unverified number |
| Q8 | **Camera tiles before M5.** | (a) Show "Live measurement" with "Coming soon". (b) Hide them until M5 | (a): matches the design and tells testers it is coming |
| Q9 | **PDF of a typed set.** The prototype made a PDF for every saved set; the roadmap puts PDF export in M5. | (a) No PDF in M4 (values are on screen and sent in chat). (b) A printable page ("Print or save as PDF" from the phone's menu), no new dependency. (c) A PDF library now (new dependency) | (a) now, then one PDF design for both typed and camera sets in M5 |
| Q10 | **Under-18 walk-ins** (spec A2: a parent bringing a child). | (a) Allowed for tape and upload, the parent ticks the consent; under-18 data stays out of any improvement use (AD-35). (b) Adults only | (a): children's clothes are common work; the camera stays adults-only (AD-28) |

## 9. Owner answers (2026-12-06, first round)

| Q | Owner's answer | Applied as |
|---|---|---|
| Q1, Q2 | Accepted the recommendations | Two PRs (M4a measurements, M4b clients and orders); summary runs when the tailor opens the file and there are new messages |
| Q3 | Agreed the AI should not create an order from the first message; asked what happens if the tailor agrees with the client in chat but never taps **New order** | No order exists until the tailor creates one. Proposed in chat: a suggestion card for the tailor when the chat looks like an agreed order (still open, round 2) |
| Q4, Q5, Q7, Q8 | Approved ("all the others") | As recommended |
| Q6 | "The tailor should see the current values and it should be marked as edited … so that they can follow up with the client as to what changed and why" | Live sharing. A set changed after it was shared shows **"Edited [date]"** to the tailor, with the changed values marked (old → new) until the tailor opens it |
| Q9 | "One PDF design for typed and camera measurements" | No PDF in M4; one design for both in M5 (F29) |
| Q10 | A minor walk-in has no account; show who they are with: the parent's contact and a Call button, or the parent's account if they have one | Minors allowed for tape and upload. How the parent is recorded: round 2 (§10) |

## 10. Owner answers (2026-12-06, second round)

| Topic | Owner's answer | Applied as |
|---|---|---|
| Order nudge (Q3) | "Yes" | §1.7: a suggestion card for the tailor when the chat looks like an agreed order; nothing is created without the tailor's tap |
| Minor walk-ins (Q10) | "Yes" to option (a) | §1.6: "Under 18" tick, parent's name and phone on the child's file with Call; the parent gives the consent; no claim or invite for a minor. Linking to a parent's account is left for later |

---

## Change history

| Date | Change |
|---|---|
| 2026-12-08 | Done-when list checked: 14 of 16 ticked (browser at the nine AD-42 sizes, client and tailor; tests for the rest). Amber and red deadline chips; direct deny tests for the M4 helper functions. Fix: on 320px phones the four bottom tabs now fit and the cm \| in switch goes under the title. Still open: the push on a status change (owner's phone test) and the walk-in sign-up review (held for the WhatsApp check, Q7). |
| 2026-12-08 | Owner: one name and one button. The action is called **Create order** everywhere (the client file's "+ New order" link is renamed). The order suggestion no longer has its own button: the line "This looks like an order: Kaba, due 20 Dec" opens the same form, with **Not an order** below it, so each screen has one Create order |
| 2026-12-08 | Owner decisions on the order flow (from sample designs; goal: less to remember, no clutter). **(1)** Every tailor chat has **Create order** in the top bar, always (it never changes into something else). Under the top bar, a thin line shows open orders: none → no line; one → "Kaba · Sewing · due 20 Dec", opening that order; two or more → "2 open orders · next due …", opening the list. Delivered and cancelled orders leave the line and stay in the client file. The ⋯ menu keeps Open client file, Share my number and Archive; the Call icon stays when the other person shared their number. **(2)** **Create order** (top bar, order suggestion, client file) opens a form filled from the chat; nothing is saved until **Save order**, so closing it leaves no empty order. Fields the tailor saves in the form are kept by later summaries. **(3)** Each order has a ⋯ menu: **Edit details**, **Cancel order**, **Delete order**. Delete is offered only while the order is at the first step and asks first ("cannot be undone"); after that only Cancel, so the client's history stays true. **(4)** The tip "Never send money before you have met or seen the work" shows to clients only (was both sides, M3 §1.6). **(5)** The tailor tab **Requests** is renamed **Messages**. **(6)** The tab stays **Clients** (option A), opening on open orders, nearest deadline first. **(7)** The tailor's first order step is named **To do** / **À faire** instead of "New" (read as "new message" in the list); the client keeps "Order received" |
| 2026-12-08 | Owner phone test: **(1)** a **cm | in** switch on the Measurements page (beside the title) and on the type-in form. It saves the person's unit, the same setting as Profile (D9), so saved sets, size tags and best fit follow. Values already typed are converted when switching, and keep their exact cm (170 cm switched to inches and back is still 170). The line "You can change the unit in Profile" is removed. **(2)** The chat box grows with the text, up to about 6 lines, then scrolls, so a long message can be read before sending (applies to every chat, not only M4) |
| 2026-12-06 | Owner design request: empty lists should not be plain text. Clients, Requests and Messages now show an icon, a title, one line and the main button in the middle of the page when empty ("Add client", "Go to your workshop", "Find a tailor"); once there are entries, "Add client" sits at the top. Empty filters and searches show a small version. This replaces the prototype's plain empty text |
| 2026-12-06 | M4b built (Clients tab, client file, walk-ins with invites, minors with the parent's contact, private notes, tailor-taken sets, orders with price, deposit, fittings and up to 3 reference pictures, order nudge, client tracker, order summary, order push). Differences from §2: **(1)** walk-ins are created by the database function `add_walk_in` under RLS instead of `POST /api/walk-ins`; the answer is the same whether or not the number has an account (SEC-04). **(2)** The summary route is `POST /api/orders/summarise` with the order id in the body; "cache by the messages it read" is the stored time of the last message read (`summarised_upto`); the daily cap is shared with translation. **(3)** `orders` has no `conversation_id`: the conversation is found from the client and tailor pair. **(4)** The client reads orders through the function `client_orders()` instead of a view. **(5)** Only `orders` was added to Realtime; the client's tracker follows the conversation row, which every shown order change touches. **(6)** The claim review screen is not built: it waits for the WhatsApp check (Q7); on accepting an invite, the tailor's sets move to the client only when the client's phone is verified. **(7)** Summary model: `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, after an English and a French test chat (results in the PR). In the English test the model answered "Yes" for what to make, so the model's field is named `garments`, and answers that say nothing ("yes", "non", "N/A") and a leading "and" / "et" are dropped |
| 2026-12-06 | M4a built (catalogue, Measurements tab, type in, upload, edit, delete, send in chat, stop sharing, edited marks, best fit). **Upload a file** keeps the prototype's one-tap flow: the file is saved at once, named after the file, and **Edit** then changes the name, notes or values (instead of a separate upload form, §1.2). The French unit label for inches is "po" |
| 2026-12-06 | Owner answers, second round (§10): order nudge, parent's contact for minor walk-ins. Approved |
| 2026-12-06 | Owner answers, first round (§9) |
| 2026-12-06 | First draft |
