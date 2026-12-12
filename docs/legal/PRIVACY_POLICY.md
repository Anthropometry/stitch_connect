# Stitch Connect: Privacy Policy

> **DRAFT v0.1 (2026-12-02), approved by the owner as the working draft; not yet in force.** Written for review. It is not legal advice and must be checked by a qualified person before public launch. A French version will be produced. Text in `[brackets]` must be completed by the operator. This policy must stay consistent with `docs/architecture/TECHNICAL_ARCHITECTURE.md` and `docs/PROJECT_DECISIONS.md`. If the app changes, this policy changes.

**Last updated:** [date] · **Version:** [x.y]

## 1. Who is responsible

[Operator's legal name, address, contact email] ("**we**") decides how your personal data is used in Stitch Connect and is responsible for it. Contact us about privacy at [email].

## 2. In short

- We collect what the app needs: your phone number, name, location (city level), workshop details if you are a tailor, your messages and files, and your measurements.
- **Your PIN** is never stored in a readable form.
- **Unblurred photos of your body never leave your phone.** Face-hidden photos are kept **only if you choose to**.
- Stitch Connect is free. By approving this policy you agree that your measurement data is used to improve the app and its measurement model.
- We do **not** sell your data, show ads, or use tracking or analytics cookies.
- You can see, download and delete your data, and delete your account, from the app.

## 3. What we collect and why

| Data | Why | Legal basis (to confirm with reviewer) |
|---|---|---|
| Phone number (WhatsApp) | Your sign-in identity; checking you own the number; letting people you deal with call you | Contract |
| PIN (stored only as a protected code) | Signing in | Contract |
| Email address (accounts made with Google or an email code) | Your sign-in identity; sending you a one-time sign-in code | Contract |
| Phone number given at sign-up with Google or email (**not verified**) | Letting people you deal with call you; it is never used to sign in | Contract |
| From Google, if you choose "Continue with Google": your email address and that Google has confirmed it. We do not receive your Google password or contacts | Signing you in | Contract |
| Name, profile photo, language, unit (cm/in), city/region/country | Your profile; showing tailors near you | Contract |
| Tailors: workshop name, description, specialties, cover, catalogue photos, materials, prices, sizes | Your public workshop page | Contract |
| Messages, voice notes, photos and files you send | Delivering conversations between you and the other person | Contract |
| Measurements and their inputs (height, weight, age range, sex), and who took them | Your measurement records; sharing them with tailors you choose | Contract |
| Order details (garment, fabric, deadline, status, notes) | Order tracking between client and tailor | Contract |
| Measurements, their inputs and anonymised order details, **without name or phone** | **Improving Stitch Connect and its measurement model** | Your approval of this policy at sign-up |
| **Face-hidden** front, side and back photos | **Only if you choose "Keep my photos"**: improving the measurement model | Your consent |
| Agreements you accepted (Terms, this policy, "Keep my photos") with date and version | Proof of what you agreed to | Legal obligation / legitimate interest |
| Technical records (sign-in attempts, security events, error logs without message contents) | Keeping accounts safe; fixing faults | Legitimate interest |

**Not collected:** email address, contacts, precise GPS location, advertising identifiers, analytics or tracking cookies.

## 4. Camera measurements and photos

- Photos are analysed **on your phone**. The measurement model runs on the phone.
- **Unblurred photos are never uploaded or stored by us.**
- If you choose **"Keep my photos"**, your face is hidden on the phone and location data in the file is removed. Only then are the photos sent to a private storage area. Only the Stitch Connect team working on the measurement model can access them.
- If you do not choose it, the photos are discarded after measuring.
- Photos of people under 18 are never kept.

## 5. Helping improve Stitch Connect

Stitch Connect is free. In exchange, data from using it helps us make it better. This includes training and testing the model that estimates measurements from photos.

- **What is used:** measurements, their inputs (height, weight, age range, sex) and anonymised order details, plus face-hidden photos only if you chose "Keep my photos".
- **What is never used for this:** your name, phone number, message contents, unblurred photos, and data about people under 18.
- **Your agreement:** at sign-up you tick "I have read the Privacy Policy and Terms of Use". Continuing means you approve this use. If you do not approve, you choose **Exit** and no account is created.
- **Photos** are only kept if you choose "Keep my photos" at the camera step.

## 6. Who we share data with

We share data only as needed to run the service:

| Who | What for | Where |
|---|---|---|
| **The other users you deal with** | A tailor you message sees your name and what you send them. **Your phone number is shown only to a person you choose to share it with** in a conversation. Clients see a tailor's public workshop, and the tailor's number only if the tailor chose to show it | In the app |
| **Supabase** (database and sign-in) | Storing accounts and app data | European Union (Ireland) |
| **Cloudflare** (hosting, file storage, AI for order summaries and translation) | Running the app; storing files; **processing message text to fill in order details and translate** | Global network / EU storage [confirm] |
| **Google** (only if you choose "Continue with Google") | Confirming who you are when you sign in with your Google account | Google's servers |
| **Email delivery** (only for accounts that sign in with an email code) | Sending the one-time sign-in code to your email address. [Operator: name the email provider] | Provider's servers |
| **Meta (WhatsApp)** | Receiving the verification message you send to confirm your number | Meta's servers |
| **Google or Apple push service** (only if you turn on notifications) | Delivering new-message notifications to your phone. The notification is encrypted on its way, so the push service cannot read it. Which service is used depends on your phone: Google for Android, Apple for iPhone | Their servers |

These providers act on our instructions. We do **not** sell or rent your data or share it for advertising. We may disclose data if the law requires it.

**International transfers:** some data is stored outside Cameroon (in the EU). [Reviewer: confirm the conditions under Cameroon's personal-data law, e.g. adequacy or safeguards, and any notification duty.]

## 7. How long we keep data

| Data | Kept |
|---|---|
| Account, profile, workshop, measurements | While your account exists |
| Messages, and photos, files and voice notes sent in a conversation | While both accounts exist. If one person deletes their account, the other keeps an archived copy, including what was sent in it, with the sender shown as "Deleted user" |
| Face-hidden photos | Until you delete your account (then deleted within 30 days) |
| Verification codes | Up to 24 hours |
| Security logs | 30 days; security audit events 1 year |
| Backups | Encrypted, overwritten within [x] weeks |
| Inactive accounts | Signed out after 90 days of inactivity. [Decide: deletion after x years of inactivity] |

## 8. Your rights

You can:

- **see and download** your data (Profile → Download my data);
- **correct** your details (Profile);
- **delete your account** (Profile → Delete account): your profile, phone number, photos, measurements and files are removed within 30 days, except what the law requires us to keep. Messages and files you sent in a conversation stay in the other person's archived copy, shown as from "Deleted user" (see §7);
- **object** to other uses, or ask questions, at [email];
- **complain** to the data-protection authority of Cameroon [name and contact, to confirm], or the authority where you live.

We answer requests within [30] days.

## 9. Security

Measures we use:

- encryption in transit;
- access rules enforced by the database itself;
- protected PINs and limits on wrong attempts;
- private storage for files and photos;
- face hiding on the phone;
- encrypted backups;
- regular security testing.

No system is perfectly secure. If a breach affects you, we will tell you and the authorities as the law requires.

## 10. Children

Accounts are for people aged 18 and over. Walk-in clients under 18 may be measured by a tailor only with a parent or guardian present and agreeing. Their photos are never kept, and their data is never used to improve the model.

## 11. Changes

We will tell you in the app about important changes. If a change affects how your data is used, we will ask you to accept the new version.

## 12. Contact

[Operator name] · [privacy email] · [address]
