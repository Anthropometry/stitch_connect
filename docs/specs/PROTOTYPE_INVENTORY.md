# Stitch Connect: Prototype detail inventory

**Purpose:** the owner asked that no essential detail of the Figma Make design be missed (2026-12-05). This is a screen-by-screen list of everything the prototype (`src/components/StitchFlow.tsx`, 6,471 lines) shows or does, with the milestone that builds it. Each milestone's feature spec must include its items, and a milestone is not finished until its items are ticked (or changed by a recorded owner decision).

**How to read it:**
- **Milestone** = where it is built (roadmap). **Built** = done and checked against `/reference/`.
- **Owner change** = the owner decided something different from the prototype; the decision is cited.
- **Not in spec before** = the detail was not written in any spec before this inventory. It is now part of the milestone named.
- The visual check for every screen is the side-by-side measurement against `/reference/` (AD-39). On tablets and computers the responsive layout applies (AD-42).

Signed-in prototype screens can be viewed locally at `/reference/?as=client` and `/reference/?as=tailor` (dev only, sample data).

---

## 1. Start, sign-up, sign-in (M1, built)

- [x] Splash: logo mark, 1.7 s (M1).
- [x] Welcome: 5-photo carousel with captions and dots, title, Create an account, Sign in (M0). Owner change: EN/FR switch on the photo (AD-07).
- [x] Role step with two cards and ticks; stays at sign-in (AD-40).
- [x] About you: name, workshop (tailor), country (Cameroon first), region, city, area (tailor, optional), specialties up to five, gender set (client), chat language (M1). Owner change: terms checkbox and Exit (AD-34); Cameroon placeholders (D13).
- [x] Phone step, PIN step, sign-in, role mismatch message (M1). Owner change: WhatsApp check on hold (AD-41).
- [ ] WhatsApp code step (`CodeStep`): turned back on before release to other testers (AD-41).
- [ ] Forgot PIN: paused with AD-41; returns with the WhatsApp check.

## 2. Profile (M1 + M2)

- [x] Client: "Profile" title, initials avatar, About you fields, Woman/Man with hint, Save changes only when something changed, "Profile saved" (M1).
- [x] Tailor: cover band instead of the title, avatar lifted onto the cover, "You and your workshop", workshop name, country of your shop, area, specialties dropdown with ticks (up to five, "You can pick up to five."), About your work (M1).
- [x] Chat section: language you chat in with globe icon (M1). Owner change: EN/FR only (P7).
- [x] Sign-in section: phone number row, PIN row with Change, Sign out (M1). Owner change: number shows "not verified" and change number is paused while AD-41 is on.
- [x] Owner additions: App section (interface language, units), add a second role, delete account (D9–D11).
- [x] **Cover picture: "Add cover or logo" / "Change cover" button on the cover; "Remove cover"** (M2, D12).
- [x] **Cover fit: a wide photo fills the cover; a logo or square picture sits whole in the middle** (M2). *Not in spec before.*
- [x] **Profile photo: "Add a photo" / "Change photo" chip with camera icon, "Uploading…", "Remove"** (M2, D12).
- [x] **Toasts "Cover picture updated" / "Profile picture updated"** (M2).
- [x] **Each account's own colour (`tone`) for the cover and initials avatar** (prototype: a warm brown chosen per person; M1 uses one fixed brown) (M2). *Not in spec before.*
- [ ] Change number panel: new WhatsApp number, "Send code", code step (returns with AD-41).

## 3. Workshop (M2)

- [x] Cover with back button (visitor) or pencil "Edit workshop" (owner, opens Profile); share button "Recommend to a friend" (visitor).
- [x] Head: avatar 76, workshop name (or person's name), person's name, place with pin icon (area, region, country), specialty chips, bio.
- [x] Owner hint when no bio: "Add a photo and a cover so clients recognise you. Tap the pencil."
- [x] Visitor actions: Message, Call (phone link).
- [x] Shelves as tabs with counts. Owner change: **three shelves** (F8) instead of the prototype's two (What I make / Ready to buy).
- [x] Piece grid: photo or colour swatch, name, price (ready) or "Made to measure"; owner's "Add a piece" tile; visitor empty state "Nothing here yet."
- [x] Piece sheet: kicker (shelf), name, price, description; visitor button "Ask [name] to reserve it" / "Ask [name] about this"; owner "Remove from workshop", toast "Removed".
- [x] Add a piece sheet: shelf choice, photo picker, name ("Kaba and slit" placeholder: localise for Cameroon), description, price with currency (ready only, hint to add country), errors "Give the piece a name." / "Add a price…", "Put it in the workshop", toast "Added to your workshop". Owner change: front/back photos, garment type, sizes XS–XL, sold per size (F8, AD-33).
- [x] Full-screen photo viewer (tap a picture; Escape closes).
- [ ] Recommend sheet: WhatsApp, SMS, Copy link ("Link copied"), More (phone share); the tailor is told; chat shows "You recommended this workshop to a friend." (M2 sheet, M3 chat note). *M2 part checked (WhatsApp, SMS, Copy link); telling the tailor waits for M3.*
- [ ] Shared link `/?t=<tailor>` opens that workshop.

## 4. Find a tailor (M2)

- [x] Header "Hi [first name]" and "Find your tailor".
- [x] Search box ("Search a style, like kaba, or a tailor"), clear button, search after 2 letters, "Searching every workshop…" (*not in spec before*), results: "N pieces for '…'" grid with tailor mini-avatar, "Tailors" list, no-result advice text.
- [x] Filters: Where (Anywhere / In city / In region / In country), Style (All styles + specialties). Owner change: proximity order city → country → continent → world (F11).
- [x] Tailor card: avatar, workshop name, **"New" tag for tailors who joined in the last 7 days** (*not in spec before*), person's name, place, **"near you" for the same city** (*not in spec before*), craft line, strip of piece swatches, or "Workshop is still being set up. You can already send a message."
- [ ] Empty states: "No tailors match. Try a wider area or another style." / "No tailors yet."
- [x] Browsing before sign-up (F10).

## 5. Messages (M3)

- [ ] Inbox: title ("Messages" for both; the tailor's was "Requests" until the owner's 2026-12-08 decision), rows with avatar, name, last message preview ("You: ", "Voice note", "Measurements", "Photo or file", translated text), order status chip, date, unread dot; empty-state texts.
- [ ] Tab badges with unread counts.
- [ ] Thread top bar: name (tap opens workshop or client file), Call button.
- [ ] Language banner: "[Name] writes in [language]. Their messages are translated for you."
- [ ] **Date dividers between days** and time under each message (*not in spec before*).
- [ ] **Translated text with "Translated from [language] · see original" toggle, fading while translating, "Could not translate from …"** (*not in spec before*; owner change: EN↔FR only, F16).
- [ ] Piece card on a message ("About this piece") and "Asking about" bar above the composer with remove button.
- [ ] Pre-filled first message from a piece: "Hi, is this still available?" / "Hi, I would like this made."
- [ ] Empty thread: "Say hello and tell [name] what you would like made."
- [ ] Composer: attach, text, send; microphone when empty; "Sending…".
- [ ] Voice notes: recorder with delete, red dot, timer, send; **maximum 2 minutes, minimum 0.8 s ("Hold on a little longer…")** (*not in spec before*); player with play/pause, progress bar and time.
- [ ] Photos as image bubbles; PDFs as file chips with size and "tap to open".
- [x] Attach sheet "Send something": client's saved measurements list, "Photo or PDF" (measurements: M4a).
- [x] Measurement card inside chat; "Measurements (removed)" after un-share (M4a). Owner change: "Edited" marks with old → new values for the tailor (M4 Q6).
- [x] Client's order tracker at the top of the thread (see §7) (M4b).

## 6. Measurements (M4, camera M5)

- [x] Client tab: title, intro, "Live measurement" hero tile ("A voice guides you through three poses"), "Upload a file" (PDF or photo), "Type them in" (M4a). The camera tile says "Coming soon" until M5 (M4 Q8).
- [x] Saved list: cards with icon by source, name, date, source label, expand/collapse, values grid, notes, "Open file", "Send to a tailor", delete (not for tailor-taken) (M4a). Owner changes: values in cm or inches (D9), Edit, "Shared with" and Stop sharing (P8). "Taken by [tailor]" sets arrive with M4b.
- [x] "Send to which tailor?" sheet; opens the chat after sending (M4a). Owner change: only tailors the client has written to.
- [x] Type-in form: name for this set, height (optional), grouped values by body area with women's/men's labels, notes, "Save measurements" (M4a). Owner changes: catalogue = `anthro-output/1` codes (F18); units cm/in (D9); the PDF comes with M5's single PDF design (M4 Q9).
- [ ] Camera intro: "Three photos, one minute", checklist (fitted clothes, two metres of space, phone at waist height), height 100–230 cm required, voice guide toggle with language, enter-by-hand fallback. M5 build: height in the person's unit with its kind, optional weight, 18+ note, Keep my photos tick, first-use download size (spec §1.2). Device test pending.
- [ ] Live camera: close, three-step indicator, voice on/off, outline guide, countdown, spoken and written instructions, loading text, camera-problem messages with "open in its own tab" and enter-by-hand. M5 build: level bar, back camera for tailors, photo checks with reasons and "Take it again" (spec §1.3–1.4). Device test pending.
- [ ] Results: photo thumbnails, values with "estimated" flags, text to check against the tape, "Save as", "Save as PDF", retake. Owner change: front, side and back in the BodyM pose (AD-31); model warnings shown as returned (AD-32); photo keeping only with agreement (AD-36). M5 build: no Save as PDF (owner); one "Estimate from photos" note instead of per-row flags; "edited" mark (spec §1.6). Device test pending.

## 7. Tailor's clients and orders (M4)

- [x] Clients tab (M4b): title, "Add client", Open orders / All with counts, search (owner change: always visible, D7), cards with avatar, name, Walk-in/Virtual tag, order summary, asked-about piece thumbnail, deadline chip, measurement count; empty states.
- [x] Deadline chip: "Due [date] · in N days / today / tomorrow / N days ago", amber when ≤ 3 days, red when late. Amber and red seen in the browser (M4c, 2026-12-08).
- [x] Walk-in form: "Show this to your client" consent box, client name, phone (optional, with hint), Woman/Man, required consent box, optional anonymous-use box, "Agree and take measurements" (M4b). Owner changes: no anonymous-use box (D6); invites (F20); Under 18 with the parent's name and phone (Q10). The claim review waits for the WhatsApp check (Q7).
- [x] Measure choice: camera ("Coming soon", Q8), type in, upload; toasts "Saved to [name]'s file" (M4b; the toast is in the code, the save was seen).
- [x] Client file (M4b): avatar, name, tag, phone, sizes, "writes in …", Message (not for walk-ins), Call, asked-about piece, order card, measurements with "+ Add" and empty card "Take measurements".
- [x] Order card (M4b): "Update progress" New / Sewing / Ready / Delivered ("Progress updated"), details grid (deadline, what to make, occasion, fabric, colours, style and fit, size, budget, your notes), "What they asked for" list, Edit sheet ("Fix anything the app read wrong…", "Order details saved"). Owner change: multiple orders, price agreed, deposit, reference image (F21); automatic summary label (F22).
- [x] Client's tracker (M4b): "Your order · [garments]", status words (Order received, Being sewn, Ready for pickup, Delivered), four steps, deadline chip. Owner change: price agreed, deposit and balance shown to the client (Q5); live updates.

## 8. App frame (M2 onward)

- [x] Client tab bar: Tailors, Messages (badge), Measurements, Profile (shows the person's avatar).
- [x] Tailor tab bar: Workshop, Requests (badge), Clients, Profile (avatar). The tailor lands on Workshop after sign-in (M1 lands on Profile until M2).
- [x] Toast at the bottom for 2.8 s.
- [ ] Signed out automatically when the server says the session ended.
- [ ] Owner change: live updates replace the prototype's polling (Realtime, F12).

---

## Change history

| Date | Change |
|---|---|
| 2026-12-06 | M4b items ticked after a browser check on the local Worker with a test tailor and two test clients (English and French), 375 px and wider |
| 2026-12-06 | M4a items ticked after a two-account browser check on the local Worker (client and tailor, 1024 px and 375 px) |
| 2026-12-06 | M2 items ticked after browser checks on the local Worker (visitor, test client, test tailor; 320–1280 px) |
| 2026-12-05 | First version, from a full read of the prototype after the owner's request |
