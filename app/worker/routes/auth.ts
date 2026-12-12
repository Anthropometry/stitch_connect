/**
 * M1 identity routes (docs/specs/features/M1-identity.md §2.2). Every handler validates input,
 * fails closed, returns generic error codes and never logs phone numbers, PINs, codes or tokens.
 */
import { codeHash, derivePassword, guardKey, hmacHex, safeEqual, sixDigitCode } from '../lib/crypto'
import type { Deps, Purpose, Session } from '../lib/deps'
import { json } from '../lib/http'
import { finishInput, isPin, isRole, isUuid, loginIdFor, normalisePhone, PHONE_LOGIN_DOMAIN, signupInput, TERMS_VERSION } from '../lib/validate'

export const CODE_TTL_MS = 10 * 60_000
export const CONFIRMED_VALID_MS = 30 * 60_000
export const RESEND_GAP_MS = 30_000
export const MAX_PER_PHONE_HOUR = 6
export const MAX_PER_IP_HOUR = 20
export const LOCK_AFTER = 5
export const IP_LOCK_AFTER = 30

type Body = Record<string, unknown>
const iso = (d: Date) => d.toISOString()
const ago = (deps: Deps, ms: number) => iso(new Date(deps.now().getTime() - ms))
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => json(status, { error, ...extra })
const sessionOut = (session: Session, extra: Record<string, unknown> = {}) => json(200, { session, ...extra })

export const clientIp = (request: Request) => request.headers.get('cf-connecting-ip') ?? ''

/** Bearer token → user id, or null. */
export async function signedInUser(deps: Deps, request: Request): Promise<{ userId: string; token: string } | null> {
  const header = request.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token || token.length > 4096) return null
  const userId = await deps.auth.userIdFromToken(token)
  if (!userId) return null
  // A suspended account is treated as signed out on every route, even with a token issued before the
  // suspension (security review 2026-12-11, finding 3). The appeal uses number and PIN instead.
  const profile = await deps.store.profileById(userId)
  if (profile?.suspended_at) return null
  return { userId, token }
}

// ---------- lockout (SEC-10) ----------

/** Minutes still locked for any of these keys, or 0. */
async function lockedMinutes(deps: Deps, keys: string[]): Promise<number> {
  const now = deps.now().getTime()
  let ms = 0
  for (const k of keys) {
    const g = await deps.store.guardGet(k)
    if (g?.locked_until) ms = Math.max(ms, new Date(g.locked_until).getTime() - now)
  }
  return ms > 0 ? Math.ceil(ms / 60_000) : 0
}

/** Counts a failure and locks from `lockAfter` on, in one database step (security review, finding 5). */
async function recordFailure(deps: Deps, key: string, lockAfter: number, baseMinutes: number) {
  await deps.store.guardFail(key, lockAfter, baseMinutes, iso(deps.now()))
}

/** Checks phone + PIN with lockout. 'locked' (minutes), 'bad', or the signed-in result. */
async function checkPin(deps: Deps, phone: string, pin: string, ip: string) {
  const phoneKey = await guardKey(deps.config.pepper, 'phone', phone)
  const ipKey = await guardKey(deps.config.pepper, 'ip', ip || 'unknown')
  const minutes = await lockedMinutes(deps, [phoneKey, ipKey])
  if (minutes) return { kind: 'locked' as const, minutes }
  const res = await deps.auth.signIn(loginIdFor(phone), await derivePassword(deps.config.pepper, phone, pin))
  if (!res) {
    await recordFailure(deps, phoneKey, LOCK_AFTER, 15)
    await recordFailure(deps, ipKey, IP_LOCK_AFTER, 60)
    await deps.store.audit(null, 'signin_failed')
    return { kind: 'bad' as const }
  }
  await deps.store.guardClear(phoneKey)
  return { kind: 'ok' as const, ...res }
}

// ---------- routes ----------

/** GET /api/config: public settings the app needs (no secrets). */
export const config = (deps: Deps) =>
  json(200, {
    turnstileSiteKey: deps.config.turnstileSiteKey,
    whatsappNumber: deps.config.whatsappNumber,
    termsVersion: TERMS_VERSION,
  })

/** POST /api/verify/start: create a WhatsApp ownership check (AD-16). */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/**
 * POST /api/email/start (M9): sends a 6-digit sign-in code to an email address. The bot check is done
 * here, like every other sign-in step, so Supabase Auth's own CAPTCHA stays off (it would also block the
 * Worker's own phone + PIN sign-ins, which carry no token). Same answer whether or not the address has
 * an account. The address is never logged.
 */
export async function emailStart(deps: Deps, request: Request, b: Body) {
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : ''
  if (email.length > 254 || !EMAIL.test(email)) return fail(400, 'email')
  if (!(await deps.human(b.turnstileToken, clientIp(request), { action: 'verify', hostname: new URL(request.url).hostname }))) {
    return fail(403, 'human')
  }
  if ((await deps.auth.sendEmailCode(email)) === 'rate') return fail(429, 'rate')
  return json(200, { ok: true })
}

export async function verifyStart(deps: Deps, request: Request, b: Body) {
  if (deps.config.phoneCheck === 'off') return fail(503, 'paused')
  if (!deps.config.whatsappNumber) return fail(503, 'not_configured')
  const purpose = b.purpose as Purpose
  if (!['signup', 'reset', 'change'].includes(purpose)) return fail(400, 'bad_request')
  const phone = normalisePhone(b.phone)
  if (!phone) return fail(400, 'phone')
  let requestedBy: string | null = null
  if (purpose === 'change') {
    const me = await signedInUser(deps, request)
    if (!me) return fail(401, 'signed_out')
    requestedBy = me.userId
  } else if (!(await deps.human(b.turnstileToken, clientIp(request), { action: 'verify', hostname: new URL(request.url).hostname }))) {
    return fail(403, 'human')
  }
  const ipHash = await guardKey(deps.config.pepper, 'ip', clientIp(request) || 'unknown')
  const byPhone = await deps.store.recentChallenges({ phone }, ago(deps, 3_600_000))
  const byIp = await deps.store.recentChallenges({ ipHash }, ago(deps, 3_600_000))
  const last = byPhone[0] ? new Date(byPhone[0].created_at).getTime() : 0
  if (deps.now().getTime() - last < RESEND_GAP_MS || byPhone.length >= MAX_PER_PHONE_HOUR || byIp.length >= MAX_PER_IP_HOUR)
    return fail(429, 'rate')
  // Same answer whether or not the number has an account: no enumeration (SEC-11).
  const code = sixDigitCode()
  const id = await deps.store.createChallenge({
    phone,
    purpose,
    codeHash: await codeHash(deps.config.pepper, phone, code),
    ipHash,
    expiresAt: iso(new Date(deps.now().getTime() + CODE_TTL_MS)),
    requestedBy,
  })
  return json(200, { id, code, number: deps.config.whatsappNumber, expiresIn: CODE_TTL_MS / 1000 })
}

/** GET /api/verify/status?id=: pending | confirmed | expired. */
export async function verifyStatus(deps: Deps, url: URL) {
  const id = url.searchParams.get('id')
  if (!isUuid(id)) return fail(400, 'bad_request')
  const c = await deps.store.getChallenge(id)
  if (!c || c.used_at) return json(200, { status: 'expired' })
  if (c.confirmed_at) return json(200, { status: 'confirmed' })
  if (new Date(c.expires_at).getTime() < deps.now().getTime()) return json(200, { status: 'expired' })
  return json(200, { status: 'pending' })
}

/** GET /api/whatsapp: Meta checks the webhook address once. */
export function whatsappVerify(deps: Deps, url: URL) {
  const token = url.searchParams.get('hub.verify_token') ?? ''
  const ok =
    url.searchParams.get('hub.mode') === 'subscribe' &&
    deps.config.metaVerifyToken !== '' &&
    safeEqual(token, deps.config.metaVerifyToken)
  return ok
    ? new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200, headers: { 'content-type': 'text/plain' } })
    : new Response('Forbidden', { status: 403 })
}

interface MetaMessage {
  from?: string
  type?: string
  text?: { body?: string }
}

/** POST /api/whatsapp: incoming messages. Confirms a check only from the exact number (SEC-14). */
export async function whatsappInbound(deps: Deps, request: Request, wait: (p: Promise<unknown>) => void) {
  const raw = await request.text()
  const given = request.headers.get('x-hub-signature-256') ?? ''
  const expected = deps.config.metaAppSecret ? 'sha256=' + (await hmacHex(deps.config.metaAppSecret, raw)) : ''
  if (!expected || !safeEqual(given, expected)) return new Response('Bad signature', { status: 401 })
  let data: { entry?: { changes?: { value?: { messages?: MetaMessage[] } }[] }[] }
  try {
    data = JSON.parse(raw)
  } catch {
    return json(200, { ok: true })
  }
  const messages = (data.entry ?? []).flatMap((e) => (e.changes ?? []).flatMap((c) => c.value?.messages ?? []))
  for (const m of messages.slice(0, 20)) {
    const from = String(m.from ?? '').replace(/\D/g, '')
    const text = m.type === 'text' ? String(m.text?.body ?? '') : ''
    const code = text.match(/\b(\d{6})\b/)?.[1]
    if (!from || !code) continue
    const phone = '+' + from
    const challenge = await deps.store.findOpenChallenge(phone, await codeHash(deps.config.pepper, phone, code), iso(deps.now()))
    if (challenge) {
      await deps.store.confirmChallenge(challenge.id, iso(deps.now()))
      wait(deps.whatsapp(phone, 'Confirmed ✔ Return to Stitch Connect.\nConfirmé ✔ Retournez sur Stitch Connect.'))
    } else {
      wait(
        deps.whatsapp(
          phone,
          'That code did not match. Send it from the number you typed, or get a new code in the app.\n' +
            "Ce code ne correspond pas. Envoyez-le depuis le numéro saisi, ou demandez un nouveau code dans l'application.",
        ),
      )
    }
  }
  return json(200, { ok: true })
}

/**
 * POST /api/signup. With the WhatsApp check on, the number comes from a confirmed check.
 * With it off (AD-41, testers only), the typed number is used, marked not verified, and the bot
 * check is required here instead.
 */
export async function signup(deps: Deps, request: Request, b: Body) {
  const open = deps.config.phoneCheck === 'off'
  // M9 (D2): without the WhatsApp check, a typed number proves nothing, so new people sign up with
  // Google or an email code instead. Existing phone accounts still sign in.
  if (open) return fail(403, 'phone_signup_closed')
  const input = signupInput(b, deps.config.phoneCheck)
  if ('error' in input) return fail(400, input.error)
  if (open && !(await deps.human(b.turnstileToken, clientIp(request), { action: 'signup', hostname: new URL(request.url).hostname }))) return fail(403, 'human')
  const phone = open
    ? input.phone
    : await deps.store.useChallenge(input.challengeId, 'signup', ago(deps, CONFIRMED_VALID_MS), iso(deps.now()))
  if (!phone) return fail(400, 'verify_first')
  const password = await derivePassword(deps.config.pepper, phone, input.pin)
  const userId = await deps.auth.createUser(loginIdFor(phone), password)
  // With the check on, the person proved they own this number, so saying it has an account reveals
  // nothing. With it off this does reveal it: an accepted, temporary risk for testing (AD-41).
  if (userId === 'exists') return fail(409, 'exists')
  try {
    await deps.store.createAccountRows({ ...input, id: userId, phone, phoneVerified: !open })
  } catch (e) {
    await deps.auth.deleteUser(userId)
    throw e
  }
  const res = await deps.auth.signIn(loginIdFor(phone), password)
  if (!res) return fail(500, 'server_error')
  return sessionOut(res.session)
}

/** POST /api/login */
export async function login(deps: Deps, request: Request, b: Body) {
  const phone = normalisePhone(b.phone)
  if (!phone || !isPin(b.pin) || !isRole(b.role)) return fail(401, 'signin')
  if (!(await deps.human(b.turnstileToken, clientIp(request), { action: 'login', hostname: new URL(request.url).hostname }))) return fail(403, 'human')
  const r = await checkPin(deps, phone, b.pin, clientIp(request))
  if (r.kind === 'locked') return fail(429, 'locked', { minutes: r.minutes })
  if (r.kind === 'bad') return fail(401, 'signin')
  const profile = await deps.store.profileById(r.userId)
  if (profile?.suspended_at) {
    // M6: suspended by the admin. The session just made is ended at once.
    await deps.auth.signOutAll(r.session.access_token)
    await deps.store.audit(r.userId, 'signin_suspended')
    // The reason and any appeal are shown, so the person can ask the admin to look again (owner, 2026-12-10).
    return fail(403, 'suspended', { reason: profile.suspended_reason ?? '', appeal: await deps.store.appealStatus(r.userId) })
  }
  const held = b.role === 'client' ? profile?.is_client : profile?.is_tailor
  await deps.store.updateProfile(r.userId, { last_seen_at: iso(deps.now()), ...(held ? { last_role: b.role } : {}) })
  await deps.store.audit(r.userId, 'signin')
  return sessionOut(r.session, { roleMissing: !held })
}

/** POST /api/pin/reset: confirmed WhatsApp check + new PIN. */
export async function pinReset(deps: Deps, b: Body) {
  // Without the WhatsApp check anyone could reset someone else's PIN (account takeover): paused.
  if (deps.config.phoneCheck === 'off') return fail(503, 'paused')
  if (!isUuid(b.challengeId)) return fail(400, 'verify_first')
  if (!isPin(b.pin)) return fail(400, 'pin')
  const phone = await deps.store.useChallenge(b.challengeId, 'reset', ago(deps, CONFIRMED_VALID_MS), iso(deps.now()))
  if (!phone) return fail(400, 'verify_first')
  const profile = await deps.store.profileByPhone(phone)
  if (!profile) return fail(404, 'no_account')
  const password = await derivePassword(deps.config.pepper, phone, b.pin)
  await deps.auth.updateUser(profile.id, { password })
  const res = await deps.auth.signIn(loginIdFor(phone), password)
  if (!res) return fail(500, 'server_error')
  await deps.auth.signOutOthers(res.session.access_token)
  await deps.store.guardClear(await guardKey(deps.config.pepper, 'phone', phone))
  await deps.store.audit(profile.id, 'pin_reset')
  return sessionOut(res.session)
}

/** POST /api/pin/change: current PIN + new PIN (signed in). */
export async function pinChange(deps: Deps, request: Request, b: Body) {
  const me = await signedInUser(deps, request)
  if (!me) return fail(401, 'signed_out')
  if (!isPin(b.currentPin) || !isPin(b.pin)) return fail(400, 'pin')
  const profile = await deps.store.profileById(me.userId)
  if (!profile) return fail(401, 'signed_out')
  // M9: Google and email accounts have no PIN.
  if (!profile.phone) return fail(400, 'no_pin')
  const r = await checkPin(deps, profile.phone, b.currentPin, clientIp(request))
  if (r.kind === 'locked') return fail(429, 'locked', { minutes: r.minutes })
  if (r.kind === 'bad') return fail(403, 'current_pin')
  const password = await derivePassword(deps.config.pepper, profile.phone, b.pin)
  await deps.auth.updateUser(me.userId, { password })
  const res = await deps.auth.signIn(loginIdFor(profile.phone), password)
  if (!res) return fail(500, 'server_error')
  await deps.auth.signOutOthers(res.session.access_token)
  await deps.store.audit(me.userId, 'pin_changed')
  return sessionOut(res.session)
}

/** POST /api/phone/change: current PIN + confirmed check from the new number (signed in). */
export async function phoneChange(deps: Deps, request: Request, b: Body) {
  if (deps.config.phoneCheck === 'off') return fail(503, 'paused')
  const me = await signedInUser(deps, request)
  if (!me) return fail(401, 'signed_out')
  if (!isUuid(b.challengeId)) return fail(400, 'verify_first')
  if (!isPin(b.currentPin)) return fail(400, 'pin')
  const profile = await deps.store.profileById(me.userId)
  if (!profile) return fail(401, 'signed_out')
  if (!profile.phone) return fail(400, 'no_pin')
  const challenge = await deps.store.getChallenge(b.challengeId)
  // The check must have been started by this same account (security review, finding 6).
  if (!challenge || challenge.purpose !== 'change' || challenge.requested_by !== me.userId) return fail(400, 'verify_first')
  if (challenge.phone === profile.phone) return fail(400, 'same_number')
  const r = await checkPin(deps, profile.phone, b.currentPin, clientIp(request))
  if (r.kind === 'locked') return fail(429, 'locked', { minutes: r.minutes })
  if (r.kind === 'bad') return fail(403, 'current_pin')
  if (await deps.store.profileByPhone(challenge.phone)) return fail(409, 'number_taken')
  const newPhone = await deps.store.useChallenge(challenge.id, 'change', ago(deps, CONFIRMED_VALID_MS), iso(deps.now()))
  if (!newPhone) return fail(400, 'verify_first')
  const password = await derivePassword(deps.config.pepper, newPhone, b.currentPin)
  await deps.auth.updateUser(me.userId, { email: loginIdFor(newPhone), password })
  await deps.store.updateProfile(me.userId, { phone: newPhone })
  const res = await deps.auth.signIn(loginIdFor(newPhone), password)
  if (!res) return fail(500, 'server_error')
  await deps.auth.signOutOthers(res.session.access_token)
  await deps.store.audit(me.userId, 'phone_changed')
  return sessionOut(res.session)
}

/** How long ago a Google or email account must have signed in to delete the account or download its data (M9). */
export const REAUTH_MAX_S = 15 * 60

/**
 * Proof for a sensitive step: the PIN for phone accounts; for Google and email accounts, a sign-in in
 * the last 15 minutes (they have no PIN). Returns the refusal, or null when proven.
 */
async function proveItsYou(deps: Deps, request: Request, token: string, phone: string | null, pin: unknown): Promise<Response | null> {
  if (!phone) {
    const who = await deps.auth.identityFromToken(token)
    if (!who) return fail(401, 'signed_out')
    return deps.now().getTime() / 1000 - who.signedInAt > REAUTH_MAX_S ? fail(403, 'reauth') : null
  }
  if (!isPin(pin)) return fail(400, 'pin')
  const r = await checkPin(deps, phone, pin, clientIp(request))
  if (r.kind === 'locked') return fail(429, 'locked', { minutes: r.minutes })
  if (r.kind === 'bad') return fail(403, 'current_pin')
  return null
}

/**
 * POST /api/account/finish (M9): the "Finish your account" step after Google or an email code. Needs a
 * session whose email Supabase Auth has proven, and no profile yet. The number typed is a contact
 * number, saved as not verified (R3).
 */
export async function accountFinish(deps: Deps, request: Request, b: Body) {
  const me = await signedInUser(deps, request)
  if (!me) return fail(401, 'signed_out')
  const who = await deps.auth.identityFromToken(me.token)
  if (!who) return fail(401, 'signed_out')
  if (!who.emailConfirmed || !who.email || who.email.endsWith(PHONE_LOGIN_DOMAIN)) return fail(403, 'identity')
  if (await deps.store.profileById(me.userId)) return fail(409, 'exists')
  const input = finishInput(b)
  if ('error' in input) return fail(400, input.error)
  await deps.store.createIdentityAccount({ ...input, id: me.userId, email: who.email, contactPhone: input.phone })
  return json(200, { ok: true })
}

/** POST /api/account/delete: PIN required (signed in). */
export async function accountDelete(deps: Deps, request: Request, b: Body) {
  const me = await signedInUser(deps, request)
  if (!me) return fail(401, 'signed_out')
  const profile = await deps.store.profileById(me.userId)
  if (!profile) return fail(401, 'signed_out')
  const proof = await proveItsYou(deps, request, me.token, profile.phone, b.pin)
  if (proof) return proof
  // Deleting the auth user removes the profile, workshop and consents (foreign keys cascade).
  await deps.auth.deleteUser(me.userId)
  await deps.store.audit(null, 'account_deleted')
  return json(200, { ok: true })
}

/** POST /api/appeal: a suspended person asks the admin to look again. Number and PIN, as they cannot sign in. */
export async function appeal(deps: Deps, request: Request, b: Body) {
  const phone = normalisePhone(b.phone)
  if (!phone || !isPin(b.pin)) return fail(401, 'signin')
  const text = typeof b.text === 'string' ? b.text.trim().slice(0, 1000) : ''
  if (text.length < 3) return fail(400, 'appeal_text')
  const r = await checkPin(deps, phone, b.pin, clientIp(request))
  if (r.kind === 'locked') return fail(429, 'locked', { minutes: r.minutes })
  if (r.kind === 'bad') return fail(401, 'signin')
  await deps.auth.signOutAll(r.session.access_token)
  const result = await deps.store.submitAppeal(r.userId, text)
  if (result === 'not_suspended') return fail(409, 'not_suspended')
  if (result === 'open') return fail(409, 'appeal_open')
  return json(200, { ok: true })
}

/** M6 Download my data (spec §4): PIN required, once a day, logged. */
export async function accountExport(deps: Deps, request: Request, b: Body) {
  const me = await signedInUser(deps, request)
  if (!me) return fail(401, 'signed_out')
  const profile = await deps.store.profileById(me.userId)
  if (!profile) return fail(401, 'signed_out')
  const proof = await proveItsYou(deps, request, me.token, profile.phone, b.pin)
  if (proof) return proof
  if (await deps.store.auditedSince(me.userId, 'data_exported', ago(deps, 24 * 3_600_000))) return fail(429, 'once_a_day')
  const data = await deps.store.exportData(me.userId)
  await deps.store.audit(me.userId, 'data_exported')
  return json(200, { data })
}

/** Daily cron: expired checks and 90-day inactivity sign-out (P3). */
export async function daily(deps: Deps) {
  await deps.store.deleteOldChallenges(ago(deps, 24 * 3_600_000))
  const n = await deps.store.revokeInactive(90)
  const purged = await deps.store.purgeAudit()
  await deps.store.audit(null, 'cron_daily', { signed_out: n, audit_purged: purged })
}

/**
 * M6 sample accounts (owner, 2026-12-10: tagged "Sample" on the live app). Open only while the
 * SAMPLE_TOKEN secret is set (at least 32 characters, sent as a bearer token), and only for the
 * sample number block. Accounts are made with the live PIN pepper so they sign in normally.
 */
export const SAMPLE_BLOCK = '+23769900'
const sampleAllowed = (deps: Deps, request: Request) => {
  const token = deps.config.sampleToken
  return token.length >= 32 && safeEqual(request.headers.get('authorization') ?? '', `Bearer ${token}`)
}

/** POST /api/samples/account: makes (or signs in to) one sample account; returns its session. */
export async function sampleAccount(deps: Deps, request: Request, b: Body) {
  if (!sampleAllowed(deps, request)) return fail(404, 'not_found')
  const input = signupInput(b, 'off')
  if ('error' in input) return fail(400, input.error)
  if (!input.phone.startsWith(SAMPLE_BLOCK)) return fail(400, 'phone')
  const password = await derivePassword(deps.config.pepper, input.phone, input.pin)
  const userId = await deps.auth.createUser(loginIdFor(input.phone), password)
  if (userId === 'exists') {
    const res = await deps.auth.signIn(loginIdFor(input.phone), password)
    const profile = res ? await deps.store.profileById(res.userId) : null
    if (!res || !profile?.is_sample) return fail(409, 'exists')
    return sessionOut(res.session, { created: false })
  }
  try {
    await deps.store.createAccountRows({ ...input, id: userId, phoneVerified: false })
    await deps.store.markSample(userId)
  } catch (e) {
    await deps.auth.deleteUser(userId)
    throw e
  }
  await deps.store.audit(userId, 'sample_created')
  const res = await deps.auth.signIn(loginIdFor(input.phone), password)
  if (!res) return fail(500, 'server_error')
  return sessionOut(res.session, { created: true })
}

/** POST /api/samples/remove: deletes every sample account (before public launch). */
export async function sampleRemove(deps: Deps, request: Request) {
  if (!sampleAllowed(deps, request)) return fail(404, 'not_found')
  const ids = await deps.store.sampleIds()
  for (const id of ids) await deps.auth.deleteUser(id)
  await deps.store.audit(null, 'samples_removed', { count: ids.length })
  return json(200, { removed: ids.length })
}
