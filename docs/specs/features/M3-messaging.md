# M3: Messaging

**Status:** approved by the owner, 2026-12-06 ("Approve, build M3a"), with the answers in §9–§10; returning people start fresh
**Milestone:** M3 (`docs/IMPLEMENTATION_ROADMAP.md`)
**Branch:** `m3-messaging`
**Implements:** F12–F17 · AD-09 (Realtime), AD-14 (`sc-private`), AD-19 (translation), AD-20 (push), AD-39 (design fidelity), AD-42 (responsive), AD-43 (clear wording) · spec P1, P12, P13, P24 · AD-44 (numbers shared by choice, replaces M2 Q2) · M2 Q4 (Message/Ask buttons) · inventory §3 (recommend note), §5, §8 (`docs/specs/PROTOTYPE_INVENTORY.md`)

## Goal (one sentence)

A signed-in client and a tailor talk in one live conversation (text, photos, PDFs, voice notes and "about this piece" references), each reading the other in their own language (English or French), with unread counts, archive, search and a notification when the app is closed.

---

## 1. Screens and flows

All screens are **ported from the prototype** (`Inbox`, `Thread`, `VoiceRecorder`, `VoicePlayer`, `AttachSheet`, `FileViewer`, message bubbles) with the same markup, classes and wording (AD-39), improved for wording where AD-43 applies. Each screen is measured against `/reference/` at 375 × 812 and checked at the AD-42 sizes. Every item in inventory §5 (except the measurement and order items, M4) and §8 is ticked before the pull request.

### 1.1 Who can talk to whom (spec §4, audit S-10)

- **A client starts a conversation** with any tailor: Message on a workshop, or Ask on a piece.
- **A tailor replies** but cannot open a conversation with a client who never wrote (walk-in clients come in M4 with consent).
- **One conversation per client–tailor pair.** A person who is both client and tailor (P2) has separate conversations in each role.
- **Visitors** still go to sign-up (M2 Q4).

### 1.2 Inbox (inventory §5)

- **Title:** client "Messages", tailor "Requests".
- **Rows:** avatar, name (workshop name for tailors), last message preview ("You: …", "Voice note", "Photo", "PDF", "Piece: [name]", or the translated text), date, unread dot. The order-status chip comes in M4.
- **Tab badge** with the number of conversations that have unread messages.
- **Search box** over names and message text (F17).
- **Archive:** swipe or long-press → "Archive". Archived conversations sit under an "Archived" link at the bottom; a new message brings a conversation back.
- **Empty states:** client "No messages yet. Find a tailor and say hello."; tailor "No requests yet. Clients who write to you appear here."

### 1.3 Thread (inventory §5)

- **Top bar:** back, avatar and name (tap opens the workshop; for a tailor, the client file arrives in M4), **Call** (phone link, see 1.7).
- **Language banner** when the other person writes in another language: "[Name] writes in French. Their messages are translated for you."
- **Messages:** bubbles, **date dividers** ("Today", "Yesterday", "Mon 3 Dec"), time under each message, "Sending…" then sent.
- **Translation (F16):** a translated message shows the translation with "Translated from French · see original"; it fades while translating; "Could not translate. Showing the original." on failure.
- **Piece reference (F14):** a card "About this piece" (photo, name, price) above the message. Ask on a piece opens the thread with an "Asking about" bar (with remove) and a ready first message: "Hi, is this still available?" (Ready to buy) or "Hi, I would like this made." (What I make), or "Hi, do you still have this material?" (Materials, new).
- **Empty thread:** "Say hello and tell [name] what you would like made."
- **Composer:** attach, text box (up to 4,000 characters), send; **microphone** when the box is empty.
- **Live updates (F12):** new messages appear within 2 s without reloading.
- **Read:** opening a thread marks it read on every device.
- **Delete for everyone** (owner, Q4): long-press your own message → "Delete for everyone", allowed **up to 2 days** after sending. Both sides then see "Message deleted"; a deleted photo, PDF or voice note is removed from storage. No editing, no pinning.

### 1.4 Files (F13)

- **Attach sheet "Send something":** "Photo or PDF". (The client's "Measurements" option arrives in M4.)
- **Photos:** resized on the phone like M2 (1600 px, JPEG, location data removed), shown as image bubbles; tap opens the full-screen viewer with Close.
- **PDFs:** file chip with name and size, "Tap to open"; opens in the in-app viewer with Close (FB-T1).
- **Voice notes:** hold or tap the microphone; recorder with delete, red dot, timer, send; **minimum 0.8 s** ("Hold on a little longer…"); maximum: **Q3**. Player with play/pause, progress bar and time.
- **Limits:** see Q3.

### 1.5 Recommend note (inventory §3, from M2)

When a signed-in person recommends a workshop, the tailor gets a system line in their conversation with that person: "[Name] shared your workshop with a friend." The sender sees "You shared this workshop with a friend." **At most once per 6 hours per person** (prototype rule). Wording changed from the prototype's "recommended … to a friend" (AD-43) so the tailor reads it as a share, not as a client on the way.

### 1.6 Notifications (F15, AD-20)

- **Web Push:** "New message from [name]" with the first words. Tapping opens the thread. No text is shown on the lock screen if the person turns on "Hide message text" (see Q5).
- **Asking permission:** not at first launch. After a person sends their first message, a small card offers "Get a notification when [name] replies". The phone's own prompt appears only after a tap.
- **iPhone:** works only when the app is added to the Home Screen (iOS 16.4+). An iPhone user who is not installed sees "Add Stitch Connect to your Home Screen to get notifications" with the two steps.
- **Profile → App:** "Notifications" on/off.
- **No push while the thread is open** on that device.

### 1.7 Phone numbers: shared by choice (AD-44, replaces M2 Q2)

- **Numbers are hidden by default** for everyone, signed in or not.
- **In a conversation**, either person can tap **"Share my number"** (confirm: "[Name] will see your number and can call you."). The other person then sees **Call** in the thread. Sharing can be withdrawn; the number then disappears from the other side.
- **Tailors may choose "Show my number on my workshop"** in Profile (off by default). Then every signed-in person sees **Call** on that workshop, as in M2.
- **A tailor never sees a client's number unless the client shares it** (the owner's rule "unless a client reaches out first" is kept: a tailor cannot start a conversation, and the number needs the client's tap).
- **Safety tip**, shown once at the top of every new conversation: "Never send money before you have met or seen the work." Clients only (owner, 2026-12-08, M4 change history).
- **New conversations per account:** at most 20 per day (stops one account messaging every tailor).
- **Calling inside the app** (like Uber): not in M3; see §9.

### 1.8 Deleted accounts (P24, F17)

- The other person keeps the conversation, **archived and searchable**. The deleted person shows as **"Deleted user"** with the initials avatar.
- Composer, Call and attach are replaced by: **"This person is no longer on Stitch Connect."**
- The photos, PDFs and voice notes they sent in the conversation **stay** in the other person's copy (owner, Q6).

### 1.9 Deliberate differences from the prototype (D-list)

- **D1:** live updates (Realtime) instead of polling every 5 s.
- **D2:** read state stored on the server, shared across devices (prototype: per device).
- **D3:** translation EN↔FR only, on our own server (AD-19); the prototype used the browser's translator and MyMemory.
- **D4:** archive, search (F17), deleted-user behaviour (P24).
- **D5:** push notifications (P13).
- **D6:** private files served only to the two participants (prototype: public links, audit S-1).
- **D7:** tailors cannot open conversations with strangers (audit S-10).
- **D8:** "Materials" ready message, since M2 added that shelf.

---

## 2. How it works (server side)

### 2.1 Database (migration `m3_messaging`)

| Change | Details | Access (RLS) |
|---|---|---|
| `conversations` (new) | id, client_id, tailor_id (unique pair), created_at, last_message_at, archived_by_client, archived_by_tailor, read_at_client, read_at_tailor | The two participants read; created only by `start_conversation` (client side); each side updates only its own archived/read fields |
| `messages` (new) | id, conversation_id, sender_id, kind (`text` / `photo` / `pdf` / `voice` / `system`), body (≤ 4,000), lang (`en` / `fr`), file_id, piece_id, duration (voice), created_at, deleted_at | Participants read. Insert only as yourself, in your own conversation, after checks: the file must be yours and private; the piece must belong to that conversation's tailor (SEC-06). **No edits.** Delete for everyone only through `delete_message` (sender, within 2 days) |
| `files` + `bucket = 'private'` | Reuses the M2 table; private files are attached to one message | Owner reads own rows; participants see them only through `messages` |
| `translations` (new) | hash of (text, from, to), result, created_at | Worker only |
| `push_subscriptions` (new) | profile_id, endpoint, keys, created_at | Own rows; the Worker reads to send |
| `profiles` + columns | `notify` (on/off), `notify_hide_text` (Q5), `show_phone` (tailors, off by default, AD-44) | Own row |
| `phone_shares` (new) | conversation_id, sharer_id, created_at | The sharer inserts and deletes own; participants read |
| `start_conversation(tailor)` (function) | Returns the existing conversation or creates one; refuses if the caller is not a client, or the tailor is the caller or deleted | Signed-in clients |
| `shared_phone(conversation)` (function) | The other person's number, only if they shared it in this conversation | Signed-in participant |
| `tailor_phone(tailor)` (changed from M2) | Returns the number only if the tailor turned on `show_phone` | Signed-in |
| `delete_message(id)` (function) | Sender only, within 2 days; clears the text, marks the file for removal | Signed-in |
| Daily limit | `start_conversation` refuses a 21st new conversation in 24 hours | |
| Realtime | `messages` and `conversations` in the Realtime publication, filtered by RLS | |

### 2.2 Worker routes

| Route | Purpose | Security |
|---|---|---|
| `POST /api/upload?private=1` | Chat photos, PDFs and voice notes into `sc-private` | Signed in; magic bytes (JPEG, PNG, WebP, PDF, WebM/Ogg/MP4 audio); size limits (Q3); M2 quota and hourly limit |
| `GET /api/file/:id` | Streams a private file | Signed in; the database must show the caller is a participant of the message's conversation (SEC-03); `Cache-Control: private, no-store`; `nosniff`; PDFs sent as attachments-safe types only |
| `POST /api/translate` | Translates one message EN↔FR with Workers AI; cache first | Signed in; participant only; per-person daily cap (SEC-62); when the free allowance is used up, returns "show original" |
| `POST /api/push/subscribe` and `/unsubscribe` | Saves or removes this device's push subscription | Signed in |
| Database webhook → `POST /api/push/send` (internal) | Sends Web Push for a new message to the other participant | Shared secret; never callable by users |
| `POST /api/recommend` | Adds the recommend note (1.5) | Signed in; 6-hour limit in the database |
| (existing) cron | + clean up unattached private files after 24 h | |

The app shows private images, PDFs and voice notes by fetching them with the person's session and showing them from memory (no shareable link exists).

### 2.3 Translation (AD-19, OPEN-07)

- Each message stores the sender's chat language. A reader whose chat language differs gets the translation.
- **Model:** a Workers AI translation model chosen after a short EN/FR quality test with Cameroonian tailoring phrases (OPEN-07). The test sentences and results go in the PR.
- **Cache:** the same text is never translated twice.
- **Privacy:** chat text is processed by Cloudflare, which already hosts the app. The Privacy Policy already says so ("processing message text to … translate").

### 2.4 Push (AD-20)

- VAPID keys: public key in the app config, private key as a **Worker secret** (owner sets it, §3).
- Sending: see Q2 (one small library, or hand-written).
- **Privacy:** notifications travel through Google's (Android) or Apple's (iPhone) push service. The Privacy Policy does not mention this yet; see Q7.
- The service worker gains a `push` and `notificationclick` handler. This changes the PWA setup from generated to a small custom service worker that still precaches the app (vite-plugin-pwa `injectManifest`). No new dependency.

---

## 3. Owner setup (step-by-step guide added to `docs/SETUP.md` during the build)

1. **Cloudflare → R2 → Create bucket** `sc-private`, Western Europe, public access off.
2. **Workers AI:** nothing to create; I add the binding to `wrangler.jsonc`. The free allowance needs no payment method. Tell me if Cloudflare asks for one.
3. **Push keys:** I give you one command that creates the keys on your PC; you paste the private one into `npx.cmd wrangler secret put VAPID_PRIVATE_KEY`. It never goes in chat or Git.
4. **Supabase → Database Webhooks:** one webhook on new messages to the Worker (step-by-step with screenshots of where to click), with a secret you set the same way.
5. **"approve db push"** for `m3_messaging`.

---

## 4. Acceptance criteria (testable)

- [ ] Every M3 inventory item is ticked and measures the same as `/reference/` (except the D-list and AD-43 wording).
- [ ] At the AD-42 sizes, inbox and thread fit with no sideways scrolling; the composer stays above the iPhone keyboard.
- [ ] Two phones: a message appears on the other within 2 s; unread dot and tab badge update; opening clears them on both devices of the reader.
- [ ] A tailor cannot start a conversation with a client who never wrote (database refuses).
- [ ] Photo, PDF and voice note send, show and open in the in-app viewer with Close. A voice note under 0.8 s is refused with the message.
- [ ] A third person, signed in, cannot read the conversation, its messages, or download its files (403), even with the file id.
- [ ] A message referencing another tailor's piece or someone else's file is refused.
- [ ] A French message shows in English to an English reader with "see original"; the same text a second time is served from the cache.
- [ ] Recommend note appears once; a second recommend within 6 h adds nothing.
- [ ] Push arrives on Android Chrome and on an installed iPhone; tapping opens the thread.
- [ ] Archive, unarchive on new message, search by name and by message text work.
- [ ] After one side deletes their account: "Deleted user", notice instead of the composer, thread still searchable.
- [ ] No number appears anywhere (screens or network responses) until its owner shares it in that conversation, or a tailor turns on "Show my number on my workshop". Withdrawing a share hides it again.
- [ ] Delete for everyone works up to 2 days and is refused after; both sides see "Message deleted".
- [ ] A 21st new conversation in one day is refused.
- [ ] CI is green; RLS tests cover every new table and function (deny cases first).

## 5. Tests to write (from `TEST_STRATEGY.md`)

- **Feature tests:** T-F-14 (chat), T-F-15 (translation, mocked AI), T-F-22 chat side (deleted counterpart), T-F-23 (push, manual on devices), T-F-27 (screen sizes).
- **Security tests:** T-SEC-01 (RLS matrix for the new tables), T-SEC-02 (numbers only when shared, AD-44), T-SEC-03 (private files), T-SEC-06 (foreign file/piece), T-SEC-52 (upload corpus incl. audio and PDF), T-SEC-62 (translate cap), push-send route refuses calls without the secret.

## 6. Dependencies to approve

- **No new dependency for chat, files, voice or translation.** Realtime is already in `@supabase/supabase-js`; voice uses the browser's recorder; translation is a Worker binding.
- **Push:** see Q2.

## 7. Out of scope for M3

- Sending measurements in chat, order tracker and order status in the inbox (M4).
- Report and block, admin tools (M6).
- Translation into local languages (after launch, P12).
- WhatsApp check switched back on (AD-41; before other testers, separate small PR).

## 8. Questions for the owner

| Q | Question | Options | Recommendation |
|---|---|---|---|
| Q1 | **One pull request or two?** M3 is the largest milestone so far. | (a) One PR for all of M3. (b) **M3a:** chat, files, voice, pieces, archive, search, deleted users. **M3b:** translation and push (they need the AI model test and the push keys). | (b): you can test chat on your phone sooner, and M3b's setup does not block it |
| Q2 | **Push sending.** Web Push messages must be encrypted in a standard way. | (a) A small, widely used library for Workers (one new dependency, decision entry). (b) Hand-written with the browser crypto built into Workers (~200 lines, more to test). | (a), a library made for Cloudflare Workers with no other dependencies; I name it and check its licence and activity before adding |
| Q3 | **Limits.** The prototype stops voice notes at **2 minutes**; the product spec says **10 minutes**. Files: the spec says **15 MB**. | Voice 2 min or 10 min; files 15 MB | Voice **5 min** (about 2.5 MB; long enough to explain a style, short enough for slow data), files **15 MB** |
| Q4 | **Delete a sent message?** The prototype had no edit or delete. | (a) No delete (prototype). (b) "Delete for everyone" within 1 hour, leaving "Message deleted". | (a) for M3; revisit after testers |
| Q5 | **Notification text on the lock screen.** | (a) Show the first words. (b) Only "New message from [name]". (c) A Profile switch, (a) by default | (c) |
| Q6 | **Files of a deleted account.** P24 keeps the conversation for the other person. | (a) Their photos, PDFs and voice notes are removed too; the other person sees "File removed". (b) Kept with the conversation | (a): deletion should remove what the person uploaded; their text stays as "Deleted user" per P24 (the legal check on keeping text is still open) |
| Q7 | **Privacy Policy line for notifications.** Push messages pass through Google's or Apple's push service. | (a) Add one line to the policy's list of services now (your wording to approve). (b) Leave it for the legal review | (a), so the policy matches what the app does when testers use it |

## 9. Owner answers (2026-12-06, first round)

| Q | Owner's answer | Applied as |
|---|---|---|
| Q1 | Leaning towards building chat and translation together; asked whether that adds complexity and whether open models can translate | Chat and translation together in M3a, push in M3b (§10). Translation model: an open model on Workers AI (e.g. Meta's m2m100), chosen after the EN/FR test (OPEN-07) |
| Q2 | "Yes, let the cloudflare workers handle the notification encryption" | Push encryption done in the Worker (library or hand-written still to settle in the build; a library gets a decision entry) |
| Q3 | "Alright settle for 5 minutes of voice note length" | Voice notes up to **5 minutes**; files up to **15 MB** |
| Q4 | "Only the delete for everyone is needed here"; no pin feature | **Delete for everyone**, leaving "Message deleted"; up to 2 days (§10). No pinning |
| Q5 | "Go ahead with the description of the lock screen notifications" | First words shown by default; Profile switch to hide them |
| Q6 | "If someone deletes their account, the other party … should still have the conversation, perhaps their styles as well" | The other person keeps the conversation **including the photos, PDFs and voice notes** sent in it. Privacy Policy §7 and §8 updated to match |
| Q7 | Asked the difference between Google and Apple push; "If yes, then add it" | Line added to Privacy Policy §6 (the service used depends on the phone, not on a choice) |
| 1.7 | "Yes, that should be the case, unless a client reaches out to them first" | Tailors see a client's number only after the client writes. Then refined by the owner's choice on contact sharing (§10, AD-44) |

## 10. Owner answers (2026-12-06, second round)

| Topic | Owner's answer | Applied as |
|---|---|---|
| Contact sharing | Chose "Hidden by default. In a conversation, each person can tap 'Share my number'; the other then sees Call. Tailors may choose to show their number on their workshop (off by default)." Asked whether calling could happen inside the app, like Uber | §1.7, AD-44. Calling inside the app is **not in M3**: explained in chat (cost per minute for masked numbers, or relay servers and weak-network failures for internet calls; iPhone web apps cannot ring when closed). To revisit with the Android app (M9) |
| Delete for everyone | "Within 2 days" | §1.3: up to 2 days after sending |
| Recommend note | "If it will not cost us anything, we can keep it"; asked whether it gives the tailor false hope if the friend never calls | Kept (costs nothing: one message row). Wording changed to "shared your workshop with a friend" so it reads as a share, not a client on the way (§1.5) |
| Pull requests | "Chat+translation, then push" | **M3a:** chat, files, voice, pieces, delete, archive, search, number sharing, deleted users, recommend note, translation. **M3b:** push notifications |

**Still open:** a person who deletes their account and returns with the same number. Recommendation given in chat: they start fresh (numbers are reassigned by networks, and deletion must forget the person); the other side keeps the old conversation.

---

## Change history

| Date | Change |
|---|---|
| 2026-12-06 | First draft |
| 2026-12-06 | Owner answers recorded (§9, §10); contact sharing by choice (AD-44); delete for everyone; chat files kept after account deletion; split M3a/M3b |
| 2026-12-06 | M3b built (push). Push library `@block65/webcrypto-web-push` (AD-45). The service worker keeps being generated and loads a small `push-sw.js` (`importScripts`) instead of switching to a custom build (§2.4): same result, less to change. A thread that is open and in front closes its notice at once (browsers must show something for every push). Setup in `SETUP.md` §7 |
| 2026-12-06 | M3a built (chat, translation, files, voice notes, number sharing, recommend note). PDFs open in a sheet with Open / Save instead of inside the page (phones and the page's security rules do not show PDFs reliably). Setup in `SETUP.md` §6 |
