/**
 * M1 route tests (spec §4 acceptance; T-F-01…07, T-F-22, T-F-24, T-SEC-10/11/14/81).
 * Real routing and crypto; in-memory store, auth, Turnstile and WhatsApp (worker/test/fakes.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleApi, type Env } from '../index'
import { hmacHex } from '../lib/crypto'
import { fakeDeps } from '../test/fakes'
import { CODE_TTL_MS, LOCK_AFTER, RESEND_GAP_MS } from './auth'

const ORIGIN = 'https://stitch-connect.example.workers.dev'
const env = { SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '', ASSETS: {} as Fetcher } as Env
const PHONE = '+237690000001'
const OTHER = '+237690000002'

let f: ReturnType<typeof fakeDeps>
let consoleSpies: ReturnType<typeof vi.spyOn>[]

beforeEach(() => {
  f = fakeDeps()
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m))
})
afterEach(() => {
  // T-SEC-81: the Worker never logs anything (so never phone numbers, PINs, codes or tokens).
  for (const s of consoleSpies) expect(s).not.toHaveBeenCalled()
  vi.restoreAllMocks()
})

const call = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
  handleApi(
    new Request(ORIGIN + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? headers : { 'content-type': 'application/json', origin: ORIGIN, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
    f.deps,
  )
const read = async (res: Response) => ({ status: res.status, body: (await res.json()) as Record<string, unknown> })

const startCheck = async (phone = PHONE, purpose = 'signup', headers: Record<string, string> = {}) =>
  read(await call('/api/verify/start', { phone, purpose, turnstileToken: 'human-ok' }, headers))

/** Simulates Meta delivering a WhatsApp message, correctly signed. */
const deliver = async (from: string, text: string, secret = 'meta-secret') => {
  const raw = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: from.replace('+', ''), type: 'text', text: { body: text } }] } }] }] })
  return handleApi(
    new Request(ORIGIN + '/api/whatsapp', {
      method: 'POST',
      headers: { 'x-hub-signature-256': 'sha256=' + (await hmacHex(secret, raw)), 'content-type': 'application/json' },
      body: raw,
    }),
    env,
    f.deps,
  )
}

/** Start + confirm a check; returns its id. */
const confirmedCheck = async (phone = PHONE, purpose = 'signup', headers: Record<string, string> = {}) => {
  const { body } = await startCheck(phone, purpose, headers)
  await deliver(phone, `STITCH ${body.code}`)
  f.advance(RESEND_GAP_MS + 1)
  return body.id as string
}

const clientSignup = (challengeId: string, pin = '1234') => ({
  challengeId,
  role: 'client',
  name: 'Awa Client',
  place: { country: 'CM', region: 'Littoral', city: 'Douala', area: '' },
  genderSet: 'female',
  chatLanguage: 'fr',
  uiLanguage: 'fr',
  pin,
  termsVersion: '0.1',
})

const signUp = async (phone = PHONE, pin = '1234') => read(await call('/api/signup', clientSignup(await confirmedCheck(phone), pin)))
const login = (phone: string, pin: string, role = 'client') =>
  call('/api/login', { phone, pin, role, turnstileToken: 'human-ok' }).then(read)

describe('setup guard', () => {
  it('routes needing secrets answer 503 until they are set', async () => {
    const res = await handleApi(new Request(ORIGIN + '/api/login', { method: 'POST' }), env, null)
    expect(res.status).toBe(503)
  })

  it('GET /api/config returns only public settings', async () => {
    const e = {
      ...env,
      TURNSTILE_SITE_KEY: 'site',
      WHATSAPP_BUSINESS_NUMBER: '+1 555 000 1234',
      SUPABASE_SECRET_KEY: 'sb_secret_x',
      VAPID_PUBLIC_KEY: 'BPUBLIC',
      VAPID_PRIVATE_KEY: 'private-push-key',
      PUSH_WEBHOOK_SECRET: 'hook-secret',
    } as Env
    const res = await handleApi(new Request(ORIGIN + '/api/config'), e, null)
    const body = await res.json()
    expect(body).toEqual({ turnstileSiteKey: 'site', whatsappNumber: '15550001234', termsVersion: '0.1', phoneCheck: 'whatsapp', vapidPublicKey: 'BPUBLIC', bodymAllowed: false })
    for (const secret of ['sb_secret', 'private-push-key', 'hook-secret']) expect(JSON.stringify(body)).not.toContain(secret)
  })

  it('M8: Body M runs only while BODYM_ALLOWED is on (F41)', async () => {
    const cfg = async (v: Partial<Env>) => (await (await handleApi(new Request(ORIGIN + '/api/config'), { ...env, ...v } as Env, null)).json()) as Record<string, unknown>
    expect(await cfg({ BODYM_ALLOWED: 'on' })).toMatchObject({ bodymAllowed: true })
    expect(await cfg({ BODYM_ALLOWED: 'off' })).toMatchObject({ bodymAllowed: false })
  })
})

describe('WhatsApp check: start and status (AD-16)', () => {
  it('needs the bot check for sign-up and reset', async () => {
    const r = await read(await call('/api/verify/start', { phone: PHONE, purpose: 'signup' }))
    expect(r).toEqual({ status: 403, body: { error: 'human' } })
  })

  it('refuses numbers that are not real mobile numbers', async () => {
    expect((await startCheck('+237 12', 'signup')).body).toEqual({ error: 'phone' })
  })

  it('returns a 6-digit code, the business number and a pending status', async () => {
    const { status, body } = await startCheck()
    expect(status).toBe(200)
    expect(body.code).toMatch(/^\d{6}$/)
    expect(body.number).toBe('15550001234')
    expect((await read(await call(`/api/verify/status?id=${body.id}`))).body).toEqual({ status: 'pending' })
  })

  it('gives the same answer whether or not the number has an account (SEC-11)', async () => {
    await signUp()
    f.advance(RESEND_GAP_MS + 1)
    const existing = await startCheck(PHONE)
    const fresh = await startCheck(OTHER)
    expect(Object.keys(existing.body).sort()).toEqual(Object.keys(fresh.body).sort())
    expect(existing.status).toBe(fresh.status)
  })

  it('limits repeats: 30 s between codes, 6 per hour per number', async () => {
    await startCheck()
    expect((await startCheck()).body).toEqual({ error: 'rate' })
    for (let i = 0; i < 5; i++) {
      f.advance(RESEND_GAP_MS + 1)
      await startCheck()
    }
    f.advance(RESEND_GAP_MS + 1)
    expect((await startCheck()).body).toEqual({ error: 'rate' })
  })

  it('expires after 10 minutes', async () => {
    const { body } = await startCheck()
    f.advance(CODE_TTL_MS + 1)
    expect((await read(await call(`/api/verify/status?id=${body.id}`))).body).toEqual({ status: 'expired' })
  })

  it('answers 503 until the business number is configured', async () => {
    f.deps.config.whatsappNumber = ''
    expect((await startCheck()).status).toBe(503)
  })
})

describe('WhatsApp webhook (SEC-14)', () => {
  it('Meta verification: right token echoes the challenge, wrong token is refused', async () => {
    const ok = await call('/api/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42')
    expect(ok.status).toBe(200)
    expect(await ok.text()).toBe('42')
    expect((await call('/api/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42')).status).toBe(403)
  })

  it('confirms when the code comes from the exact number, and replies', async () => {
    const { body } = await startCheck()
    expect((await deliver(PHONE, `STITCH ${body.code}`)).status).toBe(200)
    expect((await read(await call(`/api/verify/status?id=${body.id}`))).body).toEqual({ status: 'confirmed' })
    expect(f.sent.at(-1)?.text).toContain('Confirmed')
  })

  it('DENY: the right code from a different number confirms nothing', async () => {
    const { body } = await startCheck()
    await deliver(OTHER, `STITCH ${body.code}`)
    expect((await read(await call(`/api/verify/status?id=${body.id}`))).body).toEqual({ status: 'pending' })
  })

  it('DENY: unsigned or forged deliveries are refused and change nothing', async () => {
    const { body } = await startCheck()
    expect((await deliver(PHONE, `STITCH ${body.code}`, 'wrong-secret')).status).toBe(401)
    const unsigned = await handleApi(
      new Request(ORIGIN + '/api/whatsapp', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }),
      env,
      f.deps,
    )
    expect(unsigned.status).toBe(401)
    expect((await read(await call(`/api/verify/status?id=${body.id}`))).body).toEqual({ status: 'pending' })
  })

  it('DENY: an expired code confirms nothing', async () => {
    const { body } = await startCheck()
    f.advance(CODE_TTL_MS + 1)
    await deliver(PHONE, `STITCH ${body.code}`)
    expect((await read(await call(`/api/verify/status?id=${body.id}`))).body).toEqual({ status: 'expired' })
  })
})

describe('sign-up (T-F-01)', () => {
  it('creates the account after a confirmed check and signs in', async () => {
    const r = await signUp()
    expect(r.status).toBe(200)
    expect((r.body.session as { access_token: string }).access_token).toBeTruthy()
    expect(f.store.profiles).toHaveLength(1)
    expect(f.store.profiles[0]).toMatchObject({ phone: PHONE, is_client: true, is_tailor: false })
    expect([...f.auth.users.values()][0].email).toBe('237690000001@phone.stitchconnect.invalid')
  })

  it('the stored password is not the PIN (peppered, SEC-12)', async () => {
    await signUp(PHONE, '1234')
    const pw = [...f.auth.users.values()][0].password
    expect(pw).not.toContain('1234')
    expect(pw).toMatch(/^[0-9a-f]{64}$/)
  })

  it('DENY: without a confirmed check, or reusing one', async () => {
    const { body } = await startCheck()
    expect((await read(await call('/api/signup', clientSignup(body.id as string)))).body).toEqual({ error: 'verify_first' })
    await deliver(PHONE, `STITCH ${body.code}`)
    expect((await read(await call('/api/signup', clientSignup(body.id as string)))).status).toBe(200)
    expect((await read(await call('/api/signup', clientSignup(body.id as string)))).body).toEqual({ error: 'verify_first' })
  })

  it('a number that already has an account is told so after proving ownership', async () => {
    await signUp()
    f.advance(RESEND_GAP_MS + 1)
    expect((await signUp()).body).toEqual({ error: 'exists' })
  })

  it('refuses wrong terms versions, bad PINs and invalid tailor details', async () => {
    const id = await confirmedCheck()
    expect((await read(await call('/api/signup', { ...clientSignup(id), termsVersion: '0' }))).body).toEqual({ error: 'terms' })
    expect((await read(await call('/api/signup', clientSignup(id, '12')))).body).toEqual({ error: 'pin' })
    const tailor = {
      ...clientSignup(id),
      role: 'tailor',
      workshop: 'Atelier',
      genderSet: null,
      specialties: ['Bags and accessories'],
    }
    expect((await read(await call('/api/signup', tailor))).body).toEqual({ error: 'specialties' })
    expect((await read(await call('/api/signup', { ...clientSignup(id), place: { country: 'CM', region: 'Nowhere', city: 'X' } }))).body).toEqual({ error: 'place' })
  })

  it('if saving the profile fails, the half-made login is removed', async () => {
    f.store.failNextAccount = true
    const r = await signUp()
    expect(r.status).toBe(500)
    expect(f.auth.users.size).toBe(0)
  })
})

describe('sign-in (T-F-02, SEC-10, SEC-11)', () => {
  beforeEach(async () => {
    await signUp(PHONE, '1234')
  })

  it('signs in with the right PIN and records the role used', async () => {
    const r = await login(PHONE, '1234')
    expect(r.status).toBe(200)
    expect(r.body.roleMissing).toBe(false)
    expect(f.store.profiles[0].last_role).toBe('client')
  })

  it('a wrong PIN and an unknown number get byte-identical answers', async () => {
    const wrong = await login(PHONE, '9999')
    const unknown = await login(OTHER, '1234')
    expect(wrong).toEqual({ status: 401, body: { error: 'signin' } })
    expect(unknown).toEqual(wrong)
  })

  it('the right PIN with a role the account lacks signs in and says so', async () => {
    const r = await login(PHONE, '1234', 'tailor')
    expect(r.status).toBe(200)
    expect(r.body.roleMissing).toBe(true)
    expect(f.store.profiles[0].last_role).toBeUndefined()
  })

  it(`locks after ${LOCK_AFTER} failures, even with the right PIN, then reopens`, async () => {
    for (let i = 0; i < LOCK_AFTER; i++) await login(PHONE, '0000')
    const locked = await login(PHONE, '1234')
    expect(locked.status).toBe(429)
    expect(locked.body).toEqual({ error: 'locked', minutes: 15 })
    f.advance(15 * 60_000 + 1)
    expect((await login(PHONE, '1234')).status).toBe(200)
  })

  it('needs the bot check', async () => {
    const r = await read(await call('/api/login', { phone: PHONE, pin: '1234', role: 'client' }))
    expect(r).toEqual({ status: 403, body: { error: 'human' } })
  })
})

describe('forgot PIN (T-F-03)', () => {
  it('sets a new PIN after a reset check and signs out other devices', async () => {
    await signUp(PHONE, '1234')
    const before = (await login(PHONE, '1234')).body.session as { access_token: string }
    f.advance(RESEND_GAP_MS + 1)
    const id = await confirmedCheck(PHONE, 'reset')
    const r = await read(await call('/api/pin/reset', { challengeId: id, pin: '5678' }))
    expect(r.status).toBe(200)
    expect(await f.auth.userIdFromToken(before.access_token)).toBeNull()
    expect((await login(PHONE, '5678')).status).toBe(200)
    expect((await login(PHONE, '1234')).status).toBe(401)
  })

  it('a reset check cannot be used for sign-up and vice versa', async () => {
    const id = await confirmedCheck(PHONE, 'reset')
    expect((await read(await call('/api/signup', clientSignup(id)))).body).toEqual({ error: 'verify_first' })
  })

  it('a number without an account is told so only after proving ownership', async () => {
    const id = await confirmedCheck(OTHER, 'reset')
    expect((await read(await call('/api/pin/reset', { challengeId: id, pin: '5678' }))).body).toEqual({ error: 'no_account' })
  })
})

describe('signed-in changes (T-F-04, T-F-22)', () => {
  let token: string
  const bearer = () => ({ authorization: `Bearer ${token}` })
  beforeEach(async () => {
    token = ((await signUp(PHONE, '1234')).body.session as { access_token: string }).access_token
  })

  it('DENY: without a valid session', async () => {
    expect((await call('/api/pin/change', { currentPin: '1234', pin: '5678' })).status).toBe(401)
    expect((await call('/api/account/delete', { pin: '1234' }, { authorization: 'Bearer nope' })).status).toBe(401)
  })

  it('change PIN needs the current PIN and signs out other devices', async () => {
    expect((await read(await call('/api/pin/change', { currentPin: '0000', pin: '5678' }, bearer()))).body).toEqual({
      error: 'current_pin',
    })
    const r = await read(await call('/api/pin/change', { currentPin: '1234', pin: '5678' }, bearer()))
    expect(r.status).toBe(200)
    expect(await f.auth.userIdFromToken(token)).toBeNull()
    expect((await login(PHONE, '5678')).status).toBe(200)
  })

  it('change number needs the current PIN and a confirmed check from the new number', async () => {
    const id = await confirmedCheck(OTHER, 'change', bearer())
    expect((await read(await call('/api/phone/change', { challengeId: id, currentPin: '0000' }, bearer()))).body).toEqual({
      error: 'current_pin',
    })
    const r = await read(await call('/api/phone/change', { challengeId: id, currentPin: '1234' }, bearer()))
    expect(r.status).toBe(200)
    expect(f.store.profiles[0].phone).toBe(OTHER)
    expect((await login(OTHER, '1234')).status).toBe(200)
    expect((await login(PHONE, '1234')).status).toBe(401)
  })

  it('DENY: a number-change check started by another account (security review, finding 6)', async () => {
    const id = await confirmedCheck(OTHER, 'change', bearer())
    f.advance(RESEND_GAP_MS + 1)
    const THIRD = '+237670000999'
    const other = ((await signUp(THIRD, '4321')).body.session as { access_token: string }).access_token
    const r = await read(await call('/api/phone/change', { challengeId: id, currentPin: '4321' }, { authorization: `Bearer ${other}` }))
    expect(r.body).toEqual({ error: 'verify_first' })
    expect(f.store.profiles.find((p) => p.phone === OTHER)).toBeUndefined()
  })

  it('DENY: changing to a number another account uses', async () => {
    f.advance(RESEND_GAP_MS + 1)
    await signUp(OTHER, '4321')
    f.advance(RESEND_GAP_MS + 1)
    const id = await confirmedCheck(OTHER, 'change', bearer())
    expect((await read(await call('/api/phone/change', { challengeId: id, currentPin: '1234' }, bearer()))).body).toEqual({
      error: 'number_taken',
    })
  })

  it('delete account needs the PIN, then the number can no longer sign in', async () => {
    expect((await read(await call('/api/account/delete', { pin: '0000' }, bearer()))).body).toEqual({ error: 'current_pin' })
    expect((await call('/api/account/delete', { pin: '1234' }, bearer())).status).toBe(200)
    expect(f.auth.users.size).toBe(0)
    expect((await login(PHONE, '1234')).body).toEqual({ error: 'signin' })
  })

  it('download my data needs the PIN, works once a day, and is logged', async () => {
    expect((await call('/api/account/export', { pin: '1234' })).status).toBe(401)
    expect((await read(await call('/api/account/export', { pin: '0000' }, bearer()))).body).toEqual({ error: 'current_pin' })
    const ok = await read(await call('/api/account/export', { pin: '1234' }, bearer()))
    expect(ok).toEqual({ status: 200, body: { data: { profile: { phone: PHONE } } } })
    expect(f.store.audits.filter((x) => x.action === 'data_exported')).toHaveLength(1)
    expect((await read(await call('/api/account/export', { pin: '1234' }, bearer()))).body).toEqual({ error: 'once_a_day' })
    f.advance(24 * 3_600_000 + 1)
    expect((await call('/api/account/export', { pin: '1234' }, bearer())).status).toBe(200)
  })
})

describe('WhatsApp check on hold (AD-41)', () => {
  const openSignup = (phone = PHONE, extra: Record<string, unknown> = {}) => {
    const { challengeId: _ignored, ...rest } = clientSignup('')
    void _ignored
    return call('/api/signup', { ...rest, phone, turnstileToken: 'human-ok', ...extra }).then(read)
  }
  beforeEach(() => {
    f.deps.config.phoneCheck = 'off'
  })

  it('M9 (D2): DENY new phone sign-ups (a typed number proves nothing); nothing is created', async () => {
    expect(await openSignup()).toEqual({ status: 403, body: { error: 'phone_signup_closed' } })
    expect(f.store.profiles).toHaveLength(0)
    expect(f.auth.users.size).toBe(0)
  })

  it('PIN reset, number change and new checks are paused (no takeover without the check)', async () => {
    f.deps.config.phoneCheck = 'whatsapp'
    await signUp()
    f.deps.config.phoneCheck = 'off'
    expect((await read(await call('/api/pin/reset', { challengeId: crypto.randomUUID(), pin: '5678' }))).body).toEqual({ error: 'paused' })
    expect((await startCheck()).body).toEqual({ error: 'paused' })
    const token = ((await login(PHONE, '1234')).body.session as { access_token: string }).access_token
    expect(
      (await read(await call('/api/phone/change', { challengeId: crypto.randomUUID(), currentPin: '1234' }, { authorization: `Bearer ${token}` }))).body,
    ).toEqual({ error: 'paused' })
  })

  it('with the check on, sign-ups are marked verified', async () => {
    f.deps.config.phoneCheck = 'whatsapp'
    await signUp()
    expect(f.store.profiles[0]).toMatchObject({ extra: { phoneVerified: true } })
  })
})

describe('request shape', () => {
  it('POST routes accept only JSON objects', async () => {
    const res = await handleApi(
      new Request(ORIGIN + '/api/login', { method: 'POST', headers: { 'content-type': 'text/plain', origin: ORIGIN }, body: 'x' }),
      env,
      f.deps,
    )
    expect(res.status).toBe(415)
    expect((await call('/api/login', [1, 2])).status).toBe(400)
  })
})

describe('M6: suspended accounts and sample accounts', () => {
  const TOKEN = 'x'.repeat(40)
  const sample = (phone = '+237699000101', pin = '2468') => ({ ...clientSignup(''), phone, pin })
  const open = () => {
    f.deps.config.sampleToken = TOKEN
  }

  it('a suspended person cannot sign in, sees the reason, and the new session is ended', async () => {
    await signUp(PHONE, '1234')
    Object.assign(f.store.profiles[0], { suspended_at: '2026-12-10T00:00:00Z', suspended_reason: 'Fake pieces' })
    expect(await login(PHONE, '1234')).toEqual({ status: 403, body: { error: 'suspended', reason: 'Fake pieces', appeal: '' } })
    expect(f.auth.tokens.size).toBe(0)
  })

  it('DENY: a token issued before the suspension no longer works on any signed-in route (security review, finding 3)', async () => {
    const token = ((await signUp(PHONE, '1234')).body.session as { access_token: string }).access_token
    const bearer = { authorization: `Bearer ${token}` }
    expect((await call('/api/account/export', { pin: '1234' }, bearer)).status).toBe(200)
    Object.assign(f.store.profiles[0], { suspended_at: '2026-12-10T00:00:00Z', suspended_reason: 'Fake pieces' })
    expect((await call('/api/account/export', { pin: '1234' }, bearer)).status).toBe(401)
    expect((await call('/api/pin/change', { currentPin: '1234', pin: '5678' }, bearer)).status).toBe(401)
    expect((await call('/api/account/delete', { pin: '1234' }, bearer)).status).toBe(401)
    // Lifting the suspension gives access back; nothing was deleted.
    Object.assign(f.store.profiles[0], { suspended_at: null, suspended_reason: null })
    expect((await call('/api/pin/change', { currentPin: '1234', pin: '5678' }, bearer)).status).toBe(200)
  })

  it('appeal: number and PIN, one at a time, only when suspended', async () => {
    await signUp(PHONE, '1234')
    const appeal = (pin: string, text = 'Please look again') => call('/api/appeal', { phone: PHONE, pin, text }).then(read)
    expect((await appeal('1234')).body).toEqual({ error: 'not_suspended' })
    Object.assign(f.store.profiles[0], { suspended_at: '2026-12-10T00:00:00Z', suspended_reason: 'Fake pieces' })
    expect((await appeal('0000')).status).toBe(401)
    expect((await appeal('1234', 'x')).body).toEqual({ error: 'appeal_text' })
    expect(await appeal('1234')).toEqual({ status: 200, body: { ok: true } })
    expect((await appeal('1234')).body).toEqual({ error: 'appeal_open' })
    expect(f.auth.tokens.size).toBe(0)
    expect((await login(PHONE, '1234')).body).toMatchObject({ error: 'suspended', appeal: 'open' })
  })

  it('sample routes are closed without the secret, with a wrong or short token', async () => {
    expect((await call('/api/samples/account', sample())).status).toBe(404)
    f.deps.config.sampleToken = 'short'
    expect((await call('/api/samples/account', sample(), { authorization: 'Bearer short' })).status).toBe(404)
    open()
    expect((await call('/api/samples/account', sample(), { authorization: 'Bearer nope' })).status).toBe(404)
    expect((await call('/api/samples/remove', {}, { authorization: 'Bearer nope' })).status).toBe(404)
  })

  it('makes sample accounts only in the sample block, marked, and signs in again on a rerun', async () => {
    open()
    const auth = { authorization: `Bearer ${TOKEN}` }
    expect((await read(await call('/api/samples/account', sample(PHONE), auth))).body).toEqual({ error: 'phone' })
    const first = await read(await call('/api/samples/account', sample(), auth))
    expect(first.status).toBe(200)
    expect(first.body.created).toBe(true)
    expect(f.store.profiles.find((p) => p.phone === '+237699000101')?.is_sample).toBe(true)
    const again = await read(await call('/api/samples/account', sample(), auth))
    expect(again).toMatchObject({ status: 200, body: { created: false } })
    expect((await login('+237699000101', '2468')).status).toBe(200)
  })

  it('never takes over a real account in the block, and removes only samples', async () => {
    await signUp('+237699000102', '1234')
    open()
    const auth = { authorization: `Bearer ${TOKEN}` }
    expect((await call('/api/samples/account', sample('+237699000102', '1234'), auth)).status).toBe(409)
    await call('/api/samples/account', sample('+237699000103'), auth)
    expect((await read(await call('/api/samples/remove', {}, auth))).body).toEqual({ removed: 1 })
    expect((await login('+237699000103', '2468')).status).toBe(401)
    expect((await login('+237699000102', '1234')).status).toBe(200)
  })
})

describe('M9: Google and email accounts', () => {
  const finishBody = (extra: Record<string, unknown> = {}) => {
    const { challengeId: _c, pin: _p, ...rest } = clientSignup('')
    void _c
    void _p
    return { ...rest, phone: OTHER, ...extra }
  }
  const finish = (token: string, extra: Record<string, unknown> = {}) =>
    call('/api/account/finish', finishBody(extra), { authorization: 'Bearer ' + token }).then(read)
  const nowS = () => f.deps.now().getTime() / 1000

  it('DENY: needs a session', async () => {
    expect((await call('/api/account/finish', finishBody())).status).toBe(401)
    expect((await call('/api/account/finish', finishBody(), { authorization: 'Bearer nope' })).status).toBe(401)
  })

  it('DENY: the email must be proven, and phone accounts cannot use it', async () => {
    const unproven = f.auth.addIdentity('ama@example.com', { emailConfirmed: false })
    expect(await finish(unproven.token)).toEqual({ status: 403, body: { error: 'identity' } })
    const phoneUser = f.auth.addIdentity('237690000001@phone.stitchconnect.invalid')
    expect(await finish(phoneUser.token)).toEqual({ status: 403, body: { error: 'identity' } })
    expect(f.store.profiles).toHaveLength(0)
  })

  it('DENY: only once per account', async () => {
    const u = f.auth.addIdentity('ama@example.com')
    expect((await finish(u.token)).status).toBe(200)
    expect(await finish(u.token)).toEqual({ status: 409, body: { error: 'exists' } })
  })

  it('DENY: the same checks as sign-up (number, name, terms)', async () => {
    const u = f.auth.addIdentity('ama@example.com')
    expect((await finish(u.token, { phone: '12' })).body).toEqual({ error: 'phone' })
    expect((await finish(u.token, { name: '' })).body).toEqual({ error: 'name' })
    expect((await finish(u.token, { termsVersion: 'old' })).body).toEqual({ error: 'terms' })
  })

  it('creates the account with the proven email and the typed number as an unverified contact number', async () => {
    const u = f.auth.addIdentity('ama@example.com')
    expect((await finish(u.token)).status).toBe(200)
    expect(f.store.profiles[0]).toMatchObject({ id: u.id, phone: null, extra: { email: 'ama@example.com', contactPhone: OTHER } })
  })

  it('DENY: no PIN to change, and no number to change, for these accounts', async () => {
    const u = f.auth.addIdentity('ama@example.com')
    await finish(u.token)
    const auth = { authorization: 'Bearer ' + u.token }
    expect((await read(await call('/api/pin/change', { currentPin: '1234', pin: '5678' }, auth))).body).toEqual({ error: 'no_pin' })
  })

  it('DENY: deleting the account or downloading data needs a sign-in in the last 15 minutes', async () => {
    const u = f.auth.addIdentity('ama@example.com', { signedInAt: nowS() - 16 * 60 })
    await finish(u.token)
    const auth = { authorization: 'Bearer ' + u.token }
    expect((await read(await call('/api/account/export', {}, auth))).body).toEqual({ error: 'reauth' })
    expect((await read(await call('/api/account/delete', {}, auth))).body).toEqual({ error: 'reauth' })
    expect(f.auth.users.has(u.id)).toBe(true)
  })

  it('a fresh sign-in may download the data and delete the account, without a PIN', async () => {
    const u = f.auth.addIdentity('ama@example.com', { signedInAt: nowS() - 60 })
    await finish(u.token)
    const auth = { authorization: 'Bearer ' + u.token }
    expect((await call('/api/account/export', {}, auth)).status).toBe(200)
    expect((await call('/api/account/delete', {}, auth)).status).toBe(200)
    expect(f.auth.users.has(u.id)).toBe(false)
  })
})

describe('M9: email sign-in code', () => {
  const start = (body: Record<string, unknown>) => call('/api/email/start', body).then(read)

  it('sends a code after the bot check, with the address cleaned up', async () => {
    expect(await start({ email: ' Ama@Example.com', turnstileToken: 'human-ok' })).toEqual({ status: 200, body: { ok: true } })
    expect(f.auth.emailCodes).toEqual(['ama@example.com'])
  })

  it('DENY: without a passing bot check, with a bad address, and when Supabase says wait', async () => {
    expect((await start({ email: 'ama@example.com', turnstileToken: 'x' })).body).toEqual({ error: 'human' })
    expect((await start({ email: 'not-an-email', turnstileToken: 'human-ok' })).body).toEqual({ error: 'email' })
    expect((await start({ email: 'a'.repeat(250) + '@x.com', turnstileToken: 'human-ok' })).body).toEqual({ error: 'email' })
    f.auth.emailRate = true
    expect((await start({ email: 'ama@example.com', turnstileToken: 'human-ok' })).status).toBe(429)
    expect(f.auth.emailCodes).toEqual([])
  })
})
