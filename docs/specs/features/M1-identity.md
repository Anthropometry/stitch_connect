# M1: Identity and account

**Status:** approved by the owner, 2026-12-05, with changes: **the role step stays at sign-in** (D1 withdrawn), a second role is added **only from Profile**, the terms box goes on *About you*, chat language is EN/FR, photos come in M2, and the in-app legal text is the English drafts for testing <!-- draft | approved | built | verified — only the owner sets "approved" -->
**Milestone:** M1 (`docs/IMPLEMENTATION_ROADMAP.md`)
**Branch:** `m1-identity`
**Implements:** F1–F6 · AD-15 (phone + PIN), AD-16 (WhatsApp check: user sends us the code), AD-17 (Meta test number), AD-34 (terms checkbox + Exit), AD-39 (design fidelity) · spec P2, P3, P7, P12, P20, P23 · feedback FB-T8, FB-T9, FB-T10, FB-C4/AD (change number with PIN + code), FB-C5

## Goal (one sentence)

People can create an account with their WhatsApp number and a PIN, sign in, reset a forgotten PIN, change their number, edit their profile and delete their account. The screens look exactly like the Figma prototype; the security and the deliberate differences are listed below.

---

> **Amendment (owner, 2026-12-05): WhatsApp check on hold (AD-41).** M1 ships with `PHONE_CHECK = "off"`.
> - **Sign-up:** About you → WhatsApp number → **Set your PIN** (no Verify step). The number is saved as **not verified**.
> - **Paused:** "Forgot PIN?" and Profile → change number show "available soon".
> - **Built and tested, but switched off:** everything about the WhatsApp check below. It comes back with `PHONE_CHECK = "whatsapp"`.

## 1. Screens and flows

All screens are **ported from the prototype** (`StitchFlow.tsx`) with the same markup, classes and wording (AD-39). Components ported verbatim:

- `Icon` (the full icon set);
- `TopBar`, `Sheet` and the toast;
- `PhoneField`, `PlaceFields`, `SpecialtyPicker`, `GenderPicker`;
- `PinInput`, `PinStep`;
- the `Auth` steps;
- `ProfilePage`.

Each screen is compared side by side with `/reference/` at 375 × 812 before the pull request.

### 1.1 Sign-up (prototype: Welcome → Role → About you → Your WhatsApp number → code → Set your PIN)

| Step | Prototype | M1 |
|---|---|---|
| Welcome | Create an account / Sign in | Same (built in M0) |
| Role | "How will you use Stitch Connect?" I need a tailor / I am a tailor | **Same** |
| About you (1 of 3) | Name; workshop (tailor); country, region, city, area (tailor); specialties (tailor) or measurement set (client); chat language | Same fields, plus **D3** (terms checkbox + Exit at the bottom) and **D4/D5/D7** below |
| Your WhatsApp number (2 of 3) | Number → **Send code** (app sends the code) | Same screen. The button says **Continue** and creates a verification request (AD-16) |
| Verify (new screen replacing "Enter verification code") | 6 boxes for a code received on WhatsApp | **D2:** "Verify on WhatsApp", explained below |
| Set your PIN (3 of 3) | PIN + confirm, 4–6 digits | **Same**. Creates the account and signs in |

**D2: Verify on WhatsApp** (AD-16, $0). Drawn with the prototype's own pieces (`page`, `TopBar`, `serif h1`, `muted`, `otp-box`, `btn primary`):

- The title is "Verify on WhatsApp". The text: "Send this code to Stitch Connect on WhatsApp from **+237 6xx xxx xxx**."
- The 6-digit code is shown in the prototype's code boxes, read-only.
- **Open WhatsApp** (primary button) opens WhatsApp with the message `STITCH 482913` ready to send to the business number. The person only taps Send.
- The screen then shows "Waiting for your message…" and **moves on by itself** when the server confirms. It checks every 2 s for up to 10 min.
- **Didn't work?** shows the business number and the code to send by hand, and offers **Get a new code** (after 30 s, as in the prototype's resend timer).
- The code expires after 10 minutes. It is confirmed only when the message comes **from the same number** that was typed.

### 1.2 Sign-in

**Welcome → Role ("Sign in as": I need a tailor / I am a tailor) → Sign in** ("Welcome back": phone + PIN, "Forgot PIN?", "New here? Create an account"). This is **exactly as in the prototype** (owner, 2026-12-05).

- **Role check after the PIN.** Every account starts with **one** role, the one chosen at sign-up. If the PIN is right but the account doesn't have the role chosen (e.g. a client picks "I am a tailor"), the person is signed in and told: "This account is a client account. To also work as a tailor, add a tailor profile in Profile." This message appears **only after a correct PIN**, so it reveals nothing to someone guessing numbers.
- **D6:** every failed sign-in shows one message: **"Check your phone number and PIN and try again."** (FB-T9). After 5 failures: "Too many attempts. Try again in N minutes."

### 1.3 Forgot PIN

Sign in → **Forgot PIN?** → "Reset your PIN" (number) → **Verify on WhatsApp** (D2) → "Set a new PIN" → signed in, with all other devices signed out. The wording is from the prototype.

### 1.4 After sign-in (until M2)

The real home tabs (Tailors / Workshop …) arrive in M2. In M1, signing in opens **Profile**, using the prototype's `ProfilePage` without the tab bar.

### 1.5 Profile (prototype `ProfilePage`)

**Kept:**

- name;
- workshop name and "About your work" (tailor);
- place;
- specialties (tailor);
- "Measurements for" Woman/Man (client);
- chat language;
- phone with **Change**;
- PIN with **Change**;
- **Sign out**.

**Changed or added:**

| ID | Change | Source |
|---|---|---|
| FB-T8 | **Save changes** shows "Saving…" then **"Profile saved"** or the error **right under the button**. Fields with a problem are marked where they are, and the form returns to view state after saving. Accounts missing a location are asked to complete it | FB-T8 |
| D8 | **Change number** needs the **current PIN**, then **Verify on WhatsApp** from the new number. Other devices are signed out (old-number notice: see D15) | AD-36 / P23 |
| D9 | **Interface language** (English / Français) and **Units** (cm / in) rows | AD-07, P7 |
| D10 | **Add a second role from Profile only:** "Also use Stitch Connect as a tailor" (fills workshop, place and specialties) or "…as a client" (measurement set). Nobody gets two roles automatically. With two roles, a switch at the top of Profile. **Tailor accounts are self-declared in M1; how tailors are verified is an open owner decision (OPEN-08, AD-40)** | P2, owner 2026-12-05 |
| D11 | **Delete account** at the bottom: confirm with PIN → deleted → back to Welcome | FB-C5 |
| D12 | **Profile and cover photos come in M2.** File storage is built there. Until then the prototype's initials avatar shows | Roadmap |

### 1.6 Deliberate differences from the prototype (D-list)

- ~~D1: no role step at sign-in~~: **withdrawn by the owner.** The role step stays, as in the prototype.
- **D2:** Verify on WhatsApp replaces "Enter verification code" (AD-16).
- **D3:** **"I have read the Privacy Policy and Terms of Use."** checkbox, unticked, at the bottom of *About you*. Both document names are links that open them in an in-app sheet. **Continue** works only when the box is ticked. **Exit** returns to Welcome and saves nothing (AD-34).
- **D4:** default country **Cameroon (+237)** everywhere a country is chosen (FB-T10). The prototype guessed from the phone, falling back to Ghana.
- **D5:** specialties list **without "Bags and accessories"** (clothing only, P20).
- **D6:** generic sign-in error (FB-T9).
- **D7:** "Language you chat in" offers **English and Français** (P12: translation EN↔FR at launch). The prototype listed 12 languages.
- **D8–D12:** Profile changes above.
- **D13:** Cameroonian placeholders: city "Douala" (prototype "Accra"); area "Akwa, Bonapriso, Bastos…" (prototype "Osu, Madina, Adum…").
- **D14 (found while building):** the prototype's **global** stylesheet affects the live screens (padding on `.page` and `.topbar`), so it is ported verbatim too (AD-39). Without it the screens were 16 px wider than the prototype's.
- **D15 (found while building):** **old number not notified** on change number. A WhatsApp message to the old number would be business-initiated (outside the free 24-hour window), so it would need a paid template. The change is recorded in the audit log instead, and every other device is signed out.

---

## 2. How it works (server side)

### 2.1 Accounts (AD-15)

- **Login id:** the phone number in E.164 becomes the hidden login id `<digits>@phone.stitchconnect.invalid`.
- **Password:** the Supabase password is `HMAC-SHA256(PIN_PEPPER, phone + ":" + pin)`, computed only in the Worker.
- **Sessions:** the app receives a Supabase session (1-hour access token + refresh token) and keeps it with `supabase-js`.
- **Inactivity sign-out:** a daily Worker cron signs out accounts inactive for **90 days** (P3).

### 2.2 Worker routes

| Route | Does | Guards |
|---|---|---|
| `POST /api/verify/start` | Creates a challenge {phone, purpose: signup / reset / change, code hash, expires 10 min} and returns the code + business number | Turnstile; ≤ 1 per 30 s and ≤ 6 per hour per phone; ≤ 20 per hour per IP. For **sign-up**, a number that already has an account gets the same generic reply (no enumeration) |
| `GET /api/verify/status?id=` | `pending` / `confirmed` / `expired` | Challenge id is random; returns nothing else |
| `GET /api/whatsapp` | Meta's webhook check (verify token) | Constant-time compare |
| `POST /api/whatsapp` | Reads incoming messages. If the text holds `STITCH <code>` from the **exact** challenge phone, marks it confirmed and replies "Confirmed ✔ Return to Stitch Connect" (free) | **HMAC signature required**; unknown or forged requests get 401. Always 200 to Meta after a valid signature |
| `POST /api/signup` | Confirmed challenge + details + PIN + terms version → creates the auth user, profile, tailor profile and consent → returns a session | Challenge single-use; all fields validated (same rules as the database) |
| `POST /api/login` | Phone + PIN → session | Turnstile; lockout per account (5 failures → 15 min, doubling) and per IP; one generic error; similar timing for unknown numbers |
| `POST /api/pin/reset` | Confirmed reset challenge + new PIN → new password, all sessions revoked, new session | Single-use challenge |
| `POST /api/pin/change` | Current PIN + new PIN → other sessions revoked | Signed in; lockout counts wrong current PINs |
| `POST /api/phone/change` | Current PIN + confirmed challenge for the new number → phone and login id updated, old number told on WhatsApp, other sessions revoked | Signed in |
| `POST /api/account/delete` | PIN → deletes the auth user (profile, tailor profile and consents follow), writes an audit entry | Signed in |
| Cron (daily) | Delete expired challenges; 90-day inactivity sign-out | n/a |

Every route also gets the M0 protections: security headers, size cap, same-origin check and generic errors. **Phone numbers, PINs, codes and tokens are never logged.**

### 2.3 Database (migration `m1_identity`)

| Change | Detail | Access (RLS) |
|---|---|---|
| `profiles` + columns | `country`, `region`, `city`, `area`, `gender_set` (female/male), `chat_language` (en/fr), `last_role` (client/tailor), `last_seen_at` | Own row only. The user may update name, place, gender set, chat language, UI language, unit and last role. **Not** phone or roles directly |
| `tailor_profiles` (new) | `profile_id`, `workshop_name` (1–80), `bio` (≤ 600), `specialties` (1–5 from the fixed list, no bags/accessories) | Own row read/update. Created by the server. Public read comes in M2 (browse, P1) |
| `verification_challenges` (new) | id, phone, purpose, `code_hash`, created_at, expires_at, confirmed_at, used_at | **No access for app users** (server only) |
| `login_guard` (new) | key (hashed phone or hashed IP), failures, locked_until | Server only |
| `consents` | Server writes `terms_privacy` with version at sign-up | Own read (as M0) |
| `audit_log` | Server writes sign-in failures and lockouts (counts only), PIN reset/change, phone change, account deletion | No access (as M0) |

---

## 3. Owner setup (step-by-step guide added to `docs/SETUP.md` during the build)

1. **Meta:** reuse the Figma version's Meta developer app and its **test number**. Add up to 5 tester WhatsApp numbers to its allowed list. Set the webhook to `https://stitch-connect.patience-sombang.workers.dev/api/whatsapp` with a verify token you choose, and subscribe to **messages**.
2. **Cloudflare Turnstile:** create a widget for `stitch-connect.patience-sombang.workers.dev` (and `localhost`). The site key is public; the secret key goes into a Worker secret.
3. **Worker secrets**, set with `npx.cmd wrangler secret put <NAME>` (typed into the prompt, never into chat):
   - `SUPABASE_SECRET_KEY`;
   - `PIN_PEPPER` (a long random value; **keep an offline copy**: losing it locks everyone out);
   - `META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_ACCESS_TOKEN`, `META_PHONE_NUMBER_ID`;
   - `TURNSTILE_SECRET_KEY`.
4. Say **"approve db push"** for the `m1_identity` migration.

---

## 4. Acceptance criteria (testable)

- [ ] A new client and a new tailor can sign up end to end. Locally this uses a simulated, correctly signed webhook. On the owner's iPhone it uses the Meta test number.
- [ ] A WhatsApp message from a **different** number, an **expired** code, a **reused** challenge or an **unsigned or forged** webhook confirms nothing.
- [ ] Sign-up is impossible without ticking the terms box. **Exit** leaves with nothing saved. The accepted terms version is stored.
- [ ] Sign-in works with the right PIN. Every failure shows exactly "Check your phone number and PIN and try again." The 6th attempt within the window is locked even with the right PIN.
- [ ] Forgot PIN and change PIN work. Afterwards, the other devices' sessions no longer work.
- [ ] Change number needs the current PIN and a confirmed check from the new number.
- [ ] Profile: saving shows "Profile saved" under the button and the form closes. A missing city is marked at the field. Interface language and units persist. Adding the tailor role works.
- [ ] Delete account: after confirming with the PIN, signing in with that number fails generically, and the profile, tailor profile and consents are gone.
- [ ] Default country is Cameroon. Specialties have no "Bags and accessories". Chat language is EN/FR.
- [ ] Every ported screen matches `/reference/` at 375 × 812, except the listed D-items. Differences are noted in the pull request.
- [ ] Every screen fits phones (320–430 px, upright and sideways), tablets (768 × 1024, 1024 × 768) and computers (1280 px) with no sideways scrolling; tablets and computers use the responsive layout (AD-42, T-F-27).
- [ ] CI is green. RLS tests cover every new table (deny cases first). There are no phone numbers, PINs or codes in logs (test).

## 5. Tests to write (from `TEST_STRATEGY.md`)

T-F-01…07, T-F-22 (core) and T-F-24, plus T-SEC-10…16, T-SEC-11 (enumeration), T-SEC-14 (webhook), T-SEC-81 (no personal data in logs), and the RLS matrix for `profiles`, `tailor_profiles`, `verification_challenges` and `login_guard`.

## 6. Dependencies to approve

**None new.** It uses `@supabase/supabase-js` (already installed), Web Crypto in the Worker for HMAC, and Turnstile's own script, which is loaded from `challenges.cloudflare.com`. That host is added to the security policy (CSP) for scripts and frames only.

## 7. Out of scope for M1

Photos (M2), workshop and pieces (M2), browsing (M2), chat (M3), the data download (M6), and the dedicated business number (M7).

## 8. Open questions for the owner

- **Q1:** terms checkbox at the bottom of *About you* (D3). OK?
- **Q2:** no role step at sign-in (D1). OK?
- **Q3:** chat language EN/FR only for now (D7). OK?
- **Q4:** profile and cover photos wait for M2 (D12). OK?
- **Q5:** the Terms and Privacy Policy shown in the app are the approved **English working drafts** until the French versions and the filled-in `[brackets]` are ready. OK for testing?

## Owner feedback (2026-12-10): the security check

Owner: "somethime the cloudfalre turnstile does not aprea on the screen for the person to tick it but restarins the persons from login saying that the the security check is not validated."

Found: the check is invisible while Cloudflare decides; on a slow link its box appeared only after about 15 s. A tap on Sign in before that sent no token, and the server refused it. At sign-up (WhatsApp check paused, AD-41) the token was taken on the number step and used later on the PIN step, so it could expire, and a second try reused a spent token.

Applied:
- Sign in, sign-up and the WhatsApp check now **wait for the check to finish** (up to 60 s) before sending, instead of sending no token.
- A line under the form says "Security check in progress…" while it runs, and "Tick the box above…" when Cloudflare shows its box.
- At sign-up the check sits on the PIN step, and a fresh token is taken for each try.
- If the check cannot load at all (no network, a blocker), the person is told so instead of "complete the security check".
- The server check is unchanged (fails closed).
