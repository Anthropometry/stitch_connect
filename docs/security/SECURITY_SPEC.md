# Stitch Connect: Security Specification

| | |
|---|---|
| **Status** | **v1.0: APPROVED by owner on 2026-12-02** |
| **Date** | 2026-12-02 |
| **Builds on** | `docs/audit/CODEBASE_AUDIT.md` §7 (findings S-1…S-22), `docs/architecture/TECHNICAL_ARCHITECTURE.md` v1.0, `docs/PROJECT_DECISIONS.md` |
| **References** | OWASP Top 10:2025, OWASP API Security Top 10:2023, OWASP ASVS 4.0.3/5.0 (Level 2 as target) |

**Principle:** no system is guaranteed secure. This document sets **measurable requirements**, maps each to a **test**, and lists what must pass before each release. "Secure" is claimed only for what has been tested.

Each control has an ID (`SEC-xx`), and each test ID (`T-SEC-xx`) is defined in `docs/testing/TEST_STRATEGY.md`.

---

## 1. Assets and trust boundaries

| Asset | Sensitivity | Where it lives |
|---|---|---|
| Body measurements, height, weight, age range | **High** (physical characteristics) | Supabase `measurements` |
| Camera photos, unblurred | **Highest**, **never stored or sent** | Phone memory only, for seconds |
| Face-hidden photos (with agreement) | High | R2 `sc-research` (AD-36) |
| Phone numbers | High (identity, contact) | `profiles.phone` |
| Messages, voice notes, chat files | High | Supabase + R2 `sc-private` |
| PIN-derived passwords, sessions | Credential | Supabase Auth (hashed) |
| Worker secrets (Supabase secret key, PIN pepper, Meta token/secret, VAPID, Turnstile) | Critical | Cloudflare Worker secrets only |
| Public catalogue (pieces, materials, workshops) | Public by design | Supabase + R2 `sc-public` |
| Model assets (ONNX, JSON) | Integrity-critical, not secret | R2 `sc-public/models` |

**Trust boundaries:**

1. **Phone → Worker:** untrusted input.
2. **Phone → Supabase:** untrusted input, constrained by RLS.
3. **Meta → Worker:** authenticated by HMAC signature.
4. **Worker → Supabase:** trusted, using the secret key, for server-only routes.
5. **Worker → Workers AI:** chat text crosses to Cloudflare's AI.
6. **Admin → dashboard.**

---

## 2. OWASP Top 10:2025 mapping

| OWASP | Where it applies in Stitch Connect | Controls |
|---|---|---|
| **A01 Broken Access Control** | Reading other users' chats, measurements, files, phone numbers; tailor linking to clients; admin functions | SEC-01…SEC-08 |
| **A02 Security Misconfiguration** | RLS disabled on a table, public buckets, missing headers, Supabase dashboard settings, CORS | SEC-20…SEC-24 |
| **A03 Software Supply Chain Failures** | npm dependencies, ONNX Runtime Web, MediaPipe, model files, GitHub Actions | SEC-30…SEC-34 |
| **A04 Cryptographic Failures** | PIN storage, pepper, tokens in transit, backups | SEC-40…SEC-43 |
| **A05 Injection** | SQL via RPC, search filters, HTML in messages, AI prompt injection, file names | SEC-50…SEC-54 |
| **A06 Insecure Design** | Walk-in linking, verification flow, account deletion, cost abuse | SEC-60…SEC-65 |
| **A07 Authentication Failures** | PIN guessing, enumeration, session lifetime, number recycling | SEC-10…SEC-16 |
| **A08 Software and Data Integrity Failures** | Model asset tampering, service-worker cache poisoning, webhook spoofing, CI deploys | SEC-70…SEC-73 |
| **A09 Security Logging and Alerting Failures** | Missing audit trail; no alerts on lockouts or webhook failures | SEC-80…SEC-83 |
| **A10 Mishandling of Exceptional Conditions** | Errors leaking details, failing open on AI/Meta/Supabase errors, partial deletes | SEC-90…SEC-93 |

The OWASP API Security Top 10 is covered by the same controls: API1 (BOLA) → SEC-01/03; API2 (auth) → SEC-10…; API4 (resource consumption) → SEC-62/63; API5 (function-level authorisation) → SEC-07; API8 (misconfiguration) → SEC-20…

---

## 3. Controls

Each row lists the threat, attack scenario, affected component, preventive control, detection, required test and acceptance criteria.

### 3.1 Authorisation (A01)

| ID | Threat / attack | Component | Preventive control | Detection | Test | Acceptance |
|---|---|---|---|---|---|---|
| SEC-01 | **Reading another user's data** by calling Supabase directly with a valid session and another id (BOLA/IDOR) | All tables | **RLS enabled on every table**, default deny, a policy per operation. UUID ids | `audit_log` on denied admin reads; CI check that every table has RLS | T-SEC-01 (RLS matrix: every table × role × operation) | A CI query lists zero tables without RLS; every "may not" case is denied |
| SEC-02 | Phone number harvesting | `profiles` | Phone is readable only by self and the counterpart in an existing conversation (column hidden via a view/RPC) | n/a | T-SEC-02 | Anonymous user, unrelated client and unrelated tailor all get no phone |
| SEC-03 | **Private file access** by guessing or reusing URLs | R2 `sc-private`, `/api/file/:id` | No public bucket access; the Worker checks database permission for every download; short `Cache-Control: private` | Worker logs of 403 spikes | T-SEC-03 | Non-participant → 403; bucket listing impossible; direct R2 URL fails |
| SEC-04 | Tailor links to an existing client by typing their number (audit S-4) | Walk-ins | An invite must be **accepted by the client** before any access | `link_invites` history | T-SEC-04 | Before acceptance the tailor sees no profile, phone or measurements |
| SEC-05 | Tailor reads measurements never shared | `measurements` | Access only via an active `measurement_shares` row or `taken_by = tailor` | n/a | T-SEC-05 | Revoked share → denied immediately |
| SEC-06 | Attaching someone else's file or piece to a message or order | `messages`, `orders`, `files` | Server and RLS checks: a file referenced must be owned by the sender; a piece must belong to that tailor | n/a | T-SEC-06 | Foreign `file_id` → rejected |
| SEC-07 | Non-admin calls admin functions | Admin RPCs and screens | Admin role checked **in the database** (`is_admin()`), not in the UI | `audit_log` for every admin action | T-SEC-07 | Non-admin RPC → error; admin action logged |
| SEC-08 | Deleted user's data still visible | Deletion | Deletion job removes profile data and files; counterpart sees "Deleted user" | Cron report | T-SEC-08 | After deletion: no phone, name, photo or measurement retrievable by anyone |

### 3.2 Authentication (A07)

| ID | Threat / attack | Component | Preventive control | Detection | Test | Acceptance |
|---|---|---|---|---|---|---|
| SEC-10 | **PIN brute force** (4-digit = 10⁴) | `/api/login` | Lockout after 5 failures per account (growing delay), per-IP limits, Turnstile required | `login_guard` table; alert when lockouts exceed a threshold | T-SEC-10 | The 6th try within the window → 429 even with the right PIN; works after the delay |
| SEC-11 | Account enumeration | Sign-in, reset, verify | Identical response, wording and timing for "no account", "wrong PIN" and "wrong role" | n/a | T-SEC-11 | Responses byte-identical (except id); timing difference < 50 ms median |
| SEC-12 | Offline PIN cracking after a database leak | Auth | Supabase password = HMAC(pepper, phone:pin); pepper only in Worker secrets, backed up offline | n/a | T-SEC-12 | The password in Auth cannot be derived from the PIN without the pepper (unit test) |
| SEC-13 | **Session theft or endless sessions** | Sessions | 1 h access tokens; refresh rotation; 90-day inactivity revoke; revoke all other sessions on PIN/phone change | Cron logs | T-SEC-13 | Old refresh token fails after a PIN change; inactive test account revoked by cron |
| SEC-14 | **Verification spoofing** (pretending to own a number) | `/api/whatsapp` | Meta HMAC signature check; sender number must exactly equal the challenge phone; code hashed, 10-min expiry, single use, 5 attempts | Logs of bad signatures | T-SEC-14 | Unsigned/forged webhook → 401; wrong sender → not confirmed; reused code → rejected |
| SEC-15 | **Number change hijack** | `/api/phone/change` | Requires the current PIN **and** a confirmed challenge on the new number; old number notified; sessions revoked | `audit_log` | T-SEC-15 | Missing either factor → rejected |
| SEC-16 | **Recycled phone number** takes over a dormant account via PIN reset | Reset flow | 90-day inactivity sign-out; reset shows only non-sensitive data until the new owner confirms; documented residual risk | `audit_log` on resets | T-SEC-16 (process test) | Residual risk accepted and documented in §6 |

### 3.3 Misconfiguration (A02)

| ID | Control | Test | Acceptance |
|---|---|---|---|
| SEC-20 | Security headers from the Worker: CSP (`default-src 'self'`; `script-src 'self' 'wasm-unsafe-eval'` for ONNX/WASM; `connect-src` limited to self + Supabase + Turnstile), HSTS, `frame-ancestors 'none'`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=(self), geolocation=()` | T-SEC-20 | Header test passes on every route; securityheaders-style check grade A |
| SEC-21 | Supabase settings checklist: email confirm off (hidden ids), sign-ups only through the Worker, CAPTCHA on, minimum password length, Data API exposes only intended schemas, `service_role` key never shipped | T-SEC-21 (manual checklist + CI grep for keys in the bundle) | Checklist signed per release |
| SEC-22 | R2: `sc-private` and `sc-backup` have no public access; `sc-public` is read-only through the Worker | T-SEC-03 | Verified per release |
| SEC-23 | No CORS needed (same origin); `/api` rejects cross-origin requests that change state (Origin check) | T-SEC-23 | A foreign Origin POST → 403 |
| SEC-24 | Production and development keys separated; no test accounts or seed data in production (audit S-3) | T-SEC-24 | A production database query finds no seed accounts |

### 3.4 Supply chain (A03) and integrity (A08)

| ID | Control | Test | Acceptance |
|---|---|---|---|
| SEC-30 | Lockfile committed and `npm ci` only; new dependencies need a decision entry | CI | The build fails if the lockfile changes unexpectedly |
| SEC-31 | `npm audit --audit-level=high` gate (with an allow-list file for accepted risks), Dependabot weekly | T-SEC-31 | No unaccepted high/critical findings |
| SEC-32 | Secret scanning (gitleaks) in CI and as a pre-commit hook | T-SEC-32 | Zero findings |
| SEC-33 | GitHub Actions pinned to commit SHAs; deploy token limited to Worker deploy | Review | Pinned |
| SEC-34 | No runtime code or models from third-party CDNs; MediaPipe/ONNX Runtime self-hosted from npm packages at build time | T-SEC-34 (CSP + network test) | No requests to non-allow-listed hosts during a camera session |
| SEC-70 | **Model assets integrity:** the manifest lists SHA-256 for every asset; the app verifies before load; mismatch → refuse and report | T-SEC-70 | A tampered byte → engine refuses to load |
| SEC-71 | Service worker cache versioned; only same-origin assets cached; update on new deploy | T-SEC-71 | Old cache purged after deploy |
| SEC-72 | Webhooks only accepted with a valid signature (SEC-14) | T-SEC-14 | n/a |
| SEC-73 | Deploy only from CI on `main` after checks; branch protection on `main` | Repo settings | Direct push to `main` blocked |

### 3.5 Cryptography (A04)

| ID | Control | Test |
|---|---|---|
| SEC-40 | TLS everywhere (Cloudflare, Supabase); HSTS | T-SEC-20 |
| SEC-41 | Verification codes and proofs stored as SHA-256 hashes; tokens from a cryptographically secure random source | T-SEC-41 |
| SEC-42 | Weekly backups encrypted (age/GPG) before upload; key held offline by the owner | T-SEC-42 (restore drill) |
| SEC-43 | No secrets in the app bundle, repo or database (audit S-12) | T-SEC-21/32 |

### 3.6 Injection (A05)

| ID | Threat | Control | Test |
|---|---|---|---|
| SEC-50 | SQL injection | supabase-js and parameterised RPCs only; no string-built SQL; `security definer` functions set `search_path` | T-SEC-50 (fuzz RPC inputs) |
| SEC-51 | XSS through messages, names, piece text | React escaping; **no `dangerouslySetInnerHTML`** (lint rule); CSP | T-SEC-51 (payload corpus renders as text) |
| SEC-52 | Malicious uploads (SVG script, polyglots, oversized) | Magic-byte allow-list (JPEG, PNG, WebP, PDF, AAC/MP4/WebM/Ogg audio); size caps; random names; `Content-Disposition` for PDFs; `X-Content-Type-Options: nosniff` | T-SEC-52 |
| SEC-53 | **Prompt injection** in chat altering the order summary | The AI output is **data only**: validated against a JSON schema, field lengths capped, never executed or used for permissions; the tailor reviews it; the card is labelled as automatic | T-SEC-53 (adversarial messages) |
| SEC-54 | Search filter injection | Search via an RPC with escaped `ILIKE` patterns; length limits | T-SEC-50 |

### 3.7 Insecure design and abuse (A06)

| ID | Threat | Control | Test |
|---|---|---|---|
| SEC-60 | Walk-in linking abuse | SEC-04 | T-SEC-04 |
| SEC-61 | Verification spam (challenges for many numbers) | Turnstile + per-IP and per-phone limits; challenges expire; inbound flow costs nothing | T-SEC-61 |
| SEC-62 | **Free-tier exhaustion** (AI allowance, Worker requests, R2) by bots | Auth required for AI/translate/upload; per-user daily caps; Cloudflare rate-limiting rules; Turnstile | T-SEC-62 (load the limits) |
| SEC-63 | Storage abuse | Per-user upload quota (e.g. 200 MB), counted in `files` | T-SEC-63 |
| SEC-64 | Non-clothing or abusive listings | Garment-type requirement, on-phone classifier warning, report + admin removal (spec §17.1) | T-FUNC tests |
| SEC-65 | Harassment in chat | Report and block user; admin suspension | T-FUNC tests |

### 3.8 Logging, alerting (A09) and errors (A10)

| ID | Control | Test |
|---|---|---|
| SEC-80 | `audit_log` (append-only, admin read) for: sign-in success/failure counts, lockouts, PIN reset, phone change, account deletion, admin actions, invite acceptance | T-SEC-80 |
| SEC-81 | **No personal data in logs:** phone, PIN, codes, tokens and message text never logged (lint plus log-sampling test) | T-SEC-81 |
| SEC-82 | Alerts: a weekly digest (GitHub Action) of lockout spikes, webhook signature failures, 5xx rate and free-tier usage | Manual review |
| SEC-83 | Logs kept for 30 days; `audit_log` kept for 1 year | Policy |
| SEC-90 | Generic error messages to users; details only in server logs, with a request id shown to the user | T-SEC-90 |
| SEC-91 | **Fail closed:** if a permission check, signature check or Supabase call errors, deny. If AI fails, fall back to rules. If Meta fails, the challenge stays unconfirmed | T-SEC-91 |
| SEC-92 | Deletion is transactional or resumable; the cron retries incomplete deletions and reports them | T-SEC-08 |
| SEC-93 | Timeouts on every outbound call (Meta, Workers AI, Supabase) | T-SEC-91 |

---

## 4. Body M and on-device data

| ID | Concern | Control | Test |
|---|---|---|---|
| SEC-100 | **Unblurred** photos leaving the phone | The only upload path for camera images accepts **face-hidden** output from the face-hiding step, and only when the `keep_photos` agreement is active (AD-36). Without agreement, no image is uploaded | T-SEC-100 |
| SEC-101 | Photos persisting on the phone | Not written to IndexedDB, cache or the gallery; buffers released after inference and upload | T-SEC-101 |
| SEC-107 | Face-hiding failure (face still visible) | Detector + fixed head-zone cover (anthro-collect F6 Amendment C method); upload refused if no head zone is found; random audit of stored photos by the owner | T-SEC-107 |
| SEC-108 | Access to stored research photos | `sc-research` write-only for the Worker; read only with a separate key held by the owner/model team; access logged; deleted within 30 days of account deletion | T-SEC-108 |
| SEC-102 | Tampered model or runtime | SEC-70 hashes; same-origin only; CSP | T-SEC-70 |
| SEC-103 | Malformed inputs | Validate height 100–230, weight 20–250, sex, adult age range, tilt ≤ 5°; refuse otherwise (contract §Refusals) | T-BM-xx |
| SEC-104 | Misleading outputs | Quality, error and warnings always shown; `rough` never shown as measured; `schema` checked; "estimate, confirm at fitting" | T-BM-xx (UI) |
| SEC-105 | Minors | Age range required for the camera; under 18 refused | T-BM-xx |
| SEC-106 | Licence | `bodym-r4` disabled by a configuration flag if the service becomes commercial (AD-29) | Review |

---

## 5. Privacy controls

| ID | Control |
|---|---|
| PRV-01 | Terms of Use and Privacy Policy (EN/FR) accepted at sign-up as a condition of use, with the version stored in `consents` (AD-34) |
| PRV-02 | Improvement use is described in the Privacy Policy and approved through the sign-up checkbox (not pre-ticked) with an Exit option. Identifiers are removed before training use; under-18 data is excluded (AD-34/35) |
| PRV-02b | Face-hidden photos are kept only with the separate "Keep my photos" agreement and deleted with the account (AD-36) |
| PRV-03 | Data export (JSON + files) on request, and account deletion in-app (spec §6.4) |
| PRV-04 | Data minimisation: no location finer than city/area; no contacts access; no analytics trackers |
| PRV-05 | Processors listed in the notice: Supabase (EU), Cloudflare (hosting, files, AI), Meta (verification messages) |
| PRV-06 | Retention: deleted accounts purged within 30 days; verification challenges 24 h; logs 30 days |

---

## 6. Accepted residual risks

| Risk | Why accepted | Revisit when |
|---|---|---|
| **Temporary (AD-41): WhatsApp check off.** Anyone can register a number that isn't theirs, and sign-up reveals whether a number has an account. Mitigations: testers only, Turnstile, numbers marked not verified, PIN reset and number change paused (no account takeover) | Owner chose to progress without the Meta setup | **Before release to other testers** (switch `PHONE_CHECK` on) |
| Recycled phone numbers can reach dormant accounts via PIN reset | Inherent to phone-only identity; mitigated by inactivity sign-out | Users report it, or an optional extra factor is added |
| Short PINs (4 digits) | Product choice for usability; mitigated by lockout, Turnstile and the pepper | Abuse is seen |
| Chat text processed by Cloudflare Workers AI | Same provider as hosting; disclosed | A privacy complaint, or moving to rules-only |
| Free tiers have no SLA and no provider backups | Budget (AD-01); own weekly backups | Paying users |
| No cloud staging environment | Free-project limit (AD-25) | Budget allows a second project |

---

## 7. Release security checklist

Every release must pass these, recorded in the pull request template:

- [ ] CI green: typecheck, lint (incl. no `dangerouslySetInnerHTML`), unit, RLS matrix, Worker tests, `npm audit`, gitleaks.
- [ ] Every new table has RLS and tests (T-SEC-01).
- [ ] New or changed screens checked at 320–430 px, phone sideways, tablet upright and sideways, and 1280 px: no sideways scrolling or cut-off content (AD-42, T-F-27).
- [ ] New `/api` routes: input validation, size cap, auth, rate limit, generic errors, no personal-data logging.
- [ ] Headers test passes (T-SEC-20).
- [ ] No new third-party host in CSP or network calls without a decision entry.
- [ ] Model or asset change: manifest hashes updated, and a tamper test passes.
- [ ] Database migration reviewed and tested locally; "approve db push" from the owner.
- [ ] Supabase and Cloudflare settings checklist unchanged, or re-verified (SEC-21/22).

**Before public launch, in addition:**

- An external review or self-run OWASP ZAP baseline scan of the production URL.
- A restore drill from backup.
- The legal check (OPEN-03).
- The licence position (AD-29).

---

## Change history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-02 | First draft |
