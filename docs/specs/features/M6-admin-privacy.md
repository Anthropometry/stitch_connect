# M6: Admin, moderation and privacy completion

**Status:** owner answers recorded 2026-12-10 (§9.1); built on `m6-spec`. Items in §9.2 are still open; the build uses the default named there.
**Milestone:** M6 (`docs/IMPLEMENTATION_ROADMAP.md`)
**Branch:** `m6-spec` (spec), then the build branch
**Implements:** F30–F36 · P15, P20 (§17.1), P24 · AD-12 (backups), AD-14 (`sc-backup`) · SEC-07, SEC-08, SEC-13, SEC-16, SEC-42, SEC-80…83, SEC-92, PRV-06 · T-F-13, T-F-25, T-SEC-07, 08, 42, 80, 81 · restore drill

## Goal (one sentence)

People can report and block, an admin can act on reports without reading private data, users can download their data, deleted data really goes, and the database is backed up and can be restored.

---

## 0. Already built (checked 2026-12-09)

| Item | Where | M6 work |
| --- | --- | --- |
| Delete account (PIN, cascade delete) | M1, `/api/account/delete` | Test that nothing is retrievable afterwards (T-SEC-08) |
| "Deleted user" and "This person is no longer on Stitch Connect." | M3 chat | None beyond tests |
| 90-day inactivity sign-out, old challenges removed | daily cron `auth.daily` | None beyond tests |
| Orphan file cleanup (chat files, kept photos) | daily cron | Extend to every bucket; report failures (SEC-92) |
| Audit log table (written by server code) | M0 | Admin screen reads it; log check (T-SEC-80/81) |
| Garment type required; tailor requests for a missing type | M2 | Admin reads the requests and adds types |

## 1. Report and block (F30)

### 1.1 Report

- **What can be reported:** a piece listing, a workshop, a person (from a chat), a message (§9 Q1).
- **Reasons (fixed list):** not clothing, offensive, fraud or scam, harassment, other (with a short note). §9 Q2.
- One report per reporter per item; a thank-you note; the reporter's name is never shown to the person reported.
- **Message reports** attach the reported message and the 10 before it, so the admin sees only that (P15: no reading chats unless a report is attached).

### 1.2 Block

- From a chat or a profile: **Block**. Effects (§9 Q3): neither can message or call the other; the blocked person does not see the blocker's workshop in search; the conversation stays in the blocker's archive.
- Unblock from Profile → Blocked people.
- The blocked person is not told.

## 2. Admin (F31, P15)

- **Who:** admins are listed in a table only the database owner can change (no screen to make admins). First admin: the owner's account (§9 Q4).
- **Where:** an Admin section in the same app, visible only to admins; every admin call checked in the database (T-SEC-07) and written to the audit log.
- **Screens:**
  1. **Reports queue:** open reports with the item, reason, count; actions: hide listing, dismiss, suspend person.
  2. **Flagged listings:** pieces the clothing check flagged (§3); keep or hide.
  3. **Suspend / unsuspend** a person, with a reason (§9 Q5 for the effects).
  4. **Counts:** sign-ups per day and week (clients, tailors), active users, sets saved, orders.
  5. **Garment type requests:** add the type or dismiss.
  6. **WhatsApp status:** check on or off (today `PHONE_CHECK` in `wrangler.jsonc`), last webhook time.
  7. **Weekly digest** (§6), if the owner picks the in-app option.
- Admins never see phone numbers, PINs, measurements or chats outside an attached report.

## 3. Clothing check on upload (F32, §17.1)

- When a tailor adds a piece photo, a small image classifier runs on the phone (no photo sent anywhere).
- If it looks like a shoe, bag or other non-clothing item with high confidence: "This looks like a shoe. Only clothing can be listed." The tailor can still post; the listing is **flagged for review** (§2 screen 2).
- **Model:** MediaPipe Image Classifier (EfficientNet-Lite0, about 5 MB), same library as the camera, self-hosted and hash-checked (AD-46 pattern). §9 Q6.
- Downloaded the first time a tailor adds a piece, not for clients.

## 4. Download my data (F33)

- Profile → **Download my data**, PIN required.
- One file (JSON, readable) with: profile, roles, workshop and pieces, measurement sets, shares, orders, clients and walk-ins the person created, consents with dates and versions, and their own messages (§9 Q7).
- Photos and files: a list with download links valid for 24 hours, or left out (§9 Q7).
- Limited to once a day; written to the audit log.

## 5. Deletion and retention (F34)

- Delete account stays immediate (M1). The daily cron then removes every file the person owned, in all buckets, and retries anything unfinished, reporting failures (SEC-92).
- Retention (PRV-06): verification challenges 24 h (done); logs 30 days; audit log 1 year (§9 Q8).

## 6. Backups and alerts (F35, F36)

- **Weekly backup** (AD-12, SEC-42): a GitHub Action dumps the database, encrypts it with the owner's public key (`age`), uploads it to private R2 `sc-backup`. Keeps the last 8.
- **Restore drill:** before launch, restore the latest backup into a local database and check row counts (T-SEC-42).
- **Weekly digest** (SEC-82): lockout spikes, webhook signature failures, error rate, free-tier usage, open reports. Delivery: §9 Q9.

## 7. Owner setup (each step with written instructions when we get there)

1. Create the R2 bucket `sc-backup`.
2. Install `age` and make a key pair; keep the private key offline (not on GitHub, not in chat). Give me only the **public** key.
3. Add GitHub secrets: the database connection string and an R2 token limited to `sc-backup`.
4. "approve db push" for the M6 migration.

## 8. Acceptance criteria (testable)

- [ ] T-F-13: a garment type is required; a shoe test image warns and flags; report → admin hide.
- [ ] T-F-25: admin hides, suspends, sees counts; cannot read a chat without a report.
- [ ] T-SEC-07: every admin call refused to non-admins; every admin action in the audit log.
- [ ] T-SEC-08: after deletion, no phone, name, photo or measurement retrievable by anyone; files gone after the cron.
- [ ] T-SEC-42: the restore drill succeeds.
- [ ] T-SEC-80/81: audit events written; logs contain no phone, PIN or message text.
- [ ] Block: blocked person cannot message or call; unblock restores it.
- [ ] Export contains only the person's own data.
- [ ] Typecheck, lint, all tests, DB tests and build pass; 375 px and 320 px layouts checked.

## 9. Questions for the owner

1. **What can be reported:** listings, workshops, people and messages? Or fewer?
2. **Report reasons:** the list in §1.1, or others?
3. **Block effects:** as in §1.2 (no messages or calls, workshop hidden from them in search)?
4. **Admins:** only you at first? Anyone else?
5. **Suspend effects:** the person cannot sign in, and their workshop and pieces are hidden until unsuspended? Do they see a reason?
6. **Clothing check:** approve the MediaPipe image classifier (about 5 MB, tailors only, on the phone)?
7. **Download my data:** include own messages? Include photos and files (links), or data only?
8. **Audit log kept 1 year?** (Logs 30 days is already decided, PRV-06.)
9. **Weekly digest delivery:** an Admin screen in the app (free, no email set-up), or an email (needs an email service and a secret)? The repository is public, so it cannot be a GitHub issue.
10. **Order of work:** M6 in one build (as M5), or in two parts: (a) report, block, admin, clothing check; (b) export, deletion checks, backups, digest?

### 9.1 Owner answers (2026-12-10)

- **Q1–Q3 (what can be reported, reasons, blocking):** the owner asked what can be reported and how, and under what conditions someone is blocked. Answer given in chat and built: report buttons on a piece, a workshop, and a person from the chat (their last message and the ten before it go with the report); reasons: not clothing or fabric, offensive, scam or fraud, harassment, other. Blocking has no conditions: it is each person's own choice, and it can be undone in Profile → Blocked people.
- **Q4 Admins:** "make just one admin for a start." Admin is a flag on a normal account (no separate role or sign-in); the Admin entry appears in Profile for that account only. Owner: "Create an admin screen in the app, and also the option to send the stats by email."
- **Q6 Clothing check:** "I approve the media pipe photo classifier." Model: MediaPipe EfficientNet-Lite0 (int8, 5.4 MB, Apache-2.0) in `public/models/photo-check/1.0.0/`, hash-checked like AD-46, using the camera's checked WebAssembly.
- **Q7 Download my data:** the owner asked what data people would download. Built as data only (no photos), matching the Privacy Policy promise ("Download my data"): profile, workshop and pieces, measurement sets, walk-in clients, orders, own sent messages, consents, blocked people. PIN required, once a day, logged.
- **Q9 Digest:** the Admin screen shows the numbers and the last 7 days of security events; "Send the numbers by email" opens the admin's own email app with the numbers filled in (no email service, no secret).
- **Q10:** "I want a single build."
- **Sample accounts:** "let us have tagged sample on the live app. Yes use that block of numbers. Put some ghana and Cameroon. You have my permission to download free-licence photos online. Alright do that for the pins and number file." See AD-49.

- **Admin account (2026-12-10):** the owner gave the number of the one admin account. It is set in the database by the owner (SETUP.md §11); the number is not written in the repository.
- **Q5 Suspend effects (2026-12-10):** "The reason for a workshop block should be shown and an appeal route." Built: the admin must give a reason; the person is signed out at once, cannot sign in, and their workshop and pieces are hidden. When they try to sign in they see the reason and can send an appeal (number and PIN, one open appeal at a time). The admin sees appeals in Admin → Suspended and either lifts the suspension or keeps it; the person sees the outcome at their next sign-in attempt and may appeal again.
- **Q8 Audit log (2026-12-10):** "yes keeep the audit log for a year." The daily job removes entries older than one year.

### 9.2 Still open

- Backups (§6): need the owner's setup (`sc-backup` bucket, an age key, GitHub secrets).

## Change history

| Date | Change |
| --- | --- |
| 2026-12-09 | First draft with ten questions |
| 2026-12-10 | Owner answers recorded (§9.1); open items with build defaults (§9.2); sample accounts (AD-49) |
| 2026-12-10 | Admin account chosen; suspension reason shown with an appeal route; audit log kept one year |
