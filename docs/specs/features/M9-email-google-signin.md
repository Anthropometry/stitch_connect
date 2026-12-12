# M9: Sign in with Google or email

**Status:** approved by the owner, 2026-12-10 (AD-53), with the recommended answers to D1–D4. Built **after** the adversarial testing window (closes 12 Dec 2026, 7 pm), as the fix for the sign-up finding.

## 0. Why

Owner, 2026-12-10: "not having a sim yet to verify by sim is no excuse to build an application without security or authentication for a person whose focus is security … let us create a login wherein people can sign in by their gmail or by their email … The people testing the app will mostly use email, then on the signup step, we should ask for the phone number."

Today, with the WhatsApp check off (`PHONE_CHECK=off`), sign-up proves nothing about the person: anyone can register any number. M9 gives every new account **one proven identity** (a Google account or an email address that received a code) without a SIM or any paid service.

## 1. What the person sees

**Welcome and Sign in** offer, in this order:
1. **Continue with Google**
2. **Continue with email** → type the email → a 6-digit code arrives → type the code
3. **Use my phone number and PIN** (kept for existing accounts and for when the WhatsApp check returns)

**First time with Google or email**, the "Finish your account" screen asks for: name, client or tailor (workshop details for tailors, as today), **phone number** (required), language, terms. Then the app opens as today.

**Next times:** Google is one tap; email asks for a new code each time (no password to forget or steal).

The phone number on these accounts shows **"Not verified"** in Profile until a verification method exists (WhatsApp, or SMS later).

## 2. Rules that keep it secure

| # | Rule | Why |
|---|---|---|
| R1 | An account is created only after Google confirms the email (`email_verified`) or the person types the emailed code | Proven identity at sign-up, the gap the adversarial pass would find |
| R2 | Email codes: 6 digits, valid 10 minutes, single use; Supabase limits how many are sent per hour; Turnstile is required before a code is sent (checked by the Worker in `/api/email/start`, which then asks Supabase to send the code; Supabase Auth's own CAPTCHA stays off because it would also block the Worker's phone + PIN sign-ins) | Stops code flooding and guessing |
| R3 | The phone number typed by a Google or email user is **unverified**: stored in a separate field, **not unique**, never used to sign in, never used to link walk-in records or invites automatically | Otherwise a person could claim someone else's number and receive their tailor's records (today `link_walk_in` matches by phone) |
| R4 | Features that show a phone (call button, `tailor_phone`, `other_phone`) label it "not verified" for these accounts | Honest to the other person |
| R5 | Google: only `openid email profile`; the Google photo is not stored | Least data |
| R6 | Sign-in flow uses PKCE and returns only to our own address (`/auth/callback`), listed in Supabase's allowed redirects | No open redirect, no token in the URL |
| R7 | One person, one account: if the email already belongs to an account, the code signs into that account; it never creates a second one | No duplicates |
| R8 | Suspension, blocks, account deletion and "Download my data" work the same and include the email | Same protections as phone accounts |
| R9 | No email, code or token is ever logged (as for phone numbers and PINs) | Security spec |

## 3. Owner decisions needed before building

| # | Question | Options |
|---|---|---|
| D1 | Which free service sends the email codes? Supabase's built-in sender is for testing only (a few emails per hour) | **(a) a Gmail account with an app password** through Supabase's SMTP setting: free, about 500 emails a day, no domain needed (recommended for the pilot); (b) Brevo free plan (about 300 a day); (c) Resend free plan (needs our own domain, about $10 a year) |
| D2 | Keep phone + PIN sign-up open for new people while the WhatsApp check is off? | (a) **hide it for new sign-ups**, keep it for sign-in (recommended: it is the unproven path); (b) keep both |
| D3 | Tailors on the public list: may a tailor whose phone is unverified appear publicly? | (a) yes, with the call button hidden until the phone is verified (recommended); (b) yes as today |
| D4 | Should existing phone accounts be able to add Google or email to their account? | (a) later milestone (recommended, keeps M9 small); (b) in M9 |

### Owner answers (2026-12-10)

"I approve the recomended. … when Inocents test, I have to make amerlieoration so enventually he will find out the flaw that was on our system for the signup, and we can consider this a fix after the  tests is done"

- D1: (a) Gmail account with an app password. D2: (a) phone + PIN hidden for new sign-ups, kept for sign-in. D3: (a) unverified tailors listed, call button hidden. D4: (a) later milestone.
- Timing: after the testing window; M9 is the building team's fix for the sign-up finding.
- Email sign-in: a new code each time, no password (owner, 2026-12-10: "It should remain at code"). Google sign-in needs no code. The Gmail app password in D1 is only for the system's sending mailbox, never for users.

## 4. Steps, in order

| Step | What | Who | Done when |
|---|---|---|---|
| S1 | Approve this spec and AD-53; answer D1–D4 | Owner | Answers recorded here, verbatim |
| S2 | **Google Cloud:** create a project, OAuth consent screen (External, app name, logo, privacy policy link, scopes `openid email profile`), a Web client with the redirect `https://ntrcppaqtisomiwteycd.supabase.co/auth/v1/callback`; put the client ID and secret only in the Supabase dashboard | Owner, I give exact clicks in `SETUP.md` | Supabase shows Google enabled |
| S3 | **Supabase Auth:** enable Email with codes (6 digits, 10 min), email template showing the code, custom SMTP (D1), CAPTCHA off (the Worker checks Turnstile), Site URL and redirect list = our address + `/auth/callback` | Owner, with my steps | A test code arrives at your inbox |
| S4 | **Migration:** `contact_phone` (unverified) and `email` columns on profiles; `phone` becomes the verified sign-in phone (nullable for email/Google accounts, still unique); `create_identity_account()`; walk-in and invite linking use only verified phones; export and delete include the email | Me | DB tests pass, including DENY tests for R3, R7 |
| S5 | **Worker:** `POST /api/account/finish` (checks the Supabase session, Turnstile, the input, then creates the profile); `PHONE_CHECK` logic unchanged for phone sign-up | Me | Worker tests pass |
| S6 | **App:** new Sign in choices, email-code screen, `/auth/callback`, "Finish your account" screen, "Not verified" label, EN and FR texts, works on phone, tablet, computer | Me | Unit tests pass |
| S7 | **Docs:** privacy policy (email is new personal data, Google as a processor), `SETUP.md` steps, security spec, HANDOVER | Me | Owner reviews |
| S8 | Full checks: typecheck, lint, `npm test`, `npm run test:db`, build | Me | All pass |
| S9 | Commit, push, pull request, merge | Me, after owner's OK | CI passes |
| S10 | "approve db push" for the migration, then deploy | Owner, then me | Live |
| S11 | Live check with a real Google account and a real email, on a phone and a laptop | Owner and me | Both sign-ins work; phone shows "Not verified" |
| S12 | Tell Innocent the fix is ready so he can retest the sign-up finding with his original steps | Owner | Retest recorded in his report |

## 5. Acceptance criteria

1. A new person can sign up with Google, or with an email and a 6-digit code, then must give a phone number before using the app.
2. No account exists before the email is proven (Google or code).
3. A wrong or expired code is refused; asking for many codes is slowed and needs Turnstile.
4. Two people typing the same unverified phone number both succeed, and neither receives the other's walk-in records or invites.
5. Phone + PIN accounts work exactly as before.
6. Everything is in English and French, and fits phone, tablet and computer.

## 6. Out of scope for M9

SMS codes, WhatsApp verification (returns when the SIM is ready), adding Google/email to existing phone accounts (D4), Apple or Facebook sign-in.

## 7. Risks

- Gmail sending (D1a) depends on one Gmail account: if Google blocks it for unusual volume, codes stop. Fine for a pilot, not for launch.
- Many users in the target market have Gmail through their Android phone, but not all have email they check; phone + PIN stays as the fallback.

## 8. Known limits of the build (2026-12-10)

- A suspended Google or email account cannot appeal in the app: the appeal form asks for phone + PIN. Such a person contacts support.
- If someone gets a code or signs in with Google but never finishes "Finish your account", an empty sign-in record stays in Supabase Auth with no profile. It holds only the email address.
- With the WhatsApp check off, the server refuses new phone + PIN sign-ups (`phone_signup_closed`), not only the screen. Existing phone accounts still sign in.
- Delete account and Download my data for Google or email accounts need a sign-in within the last 15 minutes instead of a PIN.
