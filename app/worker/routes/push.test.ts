/**
 * M3b push (spec §1.6, §2.2): device subscriptions, the webhook route that refuses calls without
 * the shared secret, who gets told what, and a real encrypted request built by the library (AD-45).
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { type Env, handleApi } from '../index'
import { isPushService, MAX_DEVICES, noticeFor, noticeForOrder, type OrderTarget, type PushStore, type Subscription, subscriptionOf, type Target, webPushSender } from '../lib/push'
import { fakeDeps } from '../test/fakes'
import { deliver, type Push } from './push'

const ORIGIN = 'https://stitch-connect.example.workers.dev'
const MSG = '11111111-1111-4111-8111-111111111111'
const CONV = '22222222-2222-4222-8222-222222222222'
const SECRET = 'webhook-secret-for-tests-0123456789'
const P256 = 'B' + 'a'.repeat(86)
const AUTH = 'a'.repeat(22)
const sub = (n: number): Subscription => ({ endpoint: `https://fcm.googleapis.com/fcm/send/dev${n}`, p256dh: P256, auth: AUTH })

class MemPush implements PushStore {
  subs: (Subscription & { user: string })[] = []
  targets = new Map<string, Target>()
  orders = new Map<string, OrderTarget>()
  async target(id: string) {
    return this.targets.get(id) ?? null
  }
  async orderTarget(id: string) {
    return this.orders.get(id) ?? null
  }
  async subscriptions(user: string) {
    return this.subs.filter((s) => s.user === user).map(({ endpoint, p256dh, auth }) => ({ endpoint, p256dh, auth }))
  }
  async save(user: string, s: Subscription) {
    this.subs = this.subs.filter((x) => x.endpoint !== s.endpoint)
    this.subs.unshift({ ...s, user })
  }
  async remove(user: string, endpoint: string) {
    this.subs = this.subs.filter((x) => !(x.user === user && x.endpoint === endpoint))
  }
  async forget(endpoint: string) {
    this.subs = this.subs.filter((x) => x.endpoint !== endpoint)
  }
}

let f: ReturnType<typeof fakeDeps>
let store: MemPush
let sent: { endpoint: string; title: string; body: string; url: string; topic: string }[]
let status: number
let push: Push
let token: string
let userId: string
let waits: Promise<unknown>[]

const target = (over: Partial<Target> = {}): Target => ({
  recipient: 'tailor-1',
  conversationId: CONV,
  role: 'tailor',
  senderName: 'Client One',
  kind: 'text',
  body: 'Hello, a dress for March please',
  lang: 'fr',
  preview: true,
  ...over,
})

beforeEach(async () => {
  f = fakeDeps()
  store = new MemPush()
  sent = []
  status = 201
  waits = []
  push = {
    store,
    send: async (s, n, topic) => {
      sent.push({ endpoint: s.endpoint, title: n.title, body: n.body, url: n.url, topic })
      return status
    },
    webhookSecret: SECRET,
  }
  userId = await f.auth.createUser('c@x', 'pw')
  token = (await f.auth.signIn('c@x', 'pw'))!.session.access_token
})

const call = (path: string, body: unknown, headers: Record<string, string> = {}, p: Push | null = push) =>
  handleApi(
    new Request(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    }),
    {} as Env,
    f.deps,
    (w) => waits.push(w),
    null,
    null,
    p,
  )
const me = () => ({ authorization: `Bearer ${token}`, origin: ORIGIN })
const hook = (body: unknown, secret = SECRET) => call('/api/push/send', body, { 'x-webhook-secret': secret })
const insert = { type: 'INSERT', table: 'messages', record: { id: MSG, body: 'ignored' } }

describe('DENY: webhook and device routes', () => {
  it('the webhook refuses a missing or wrong secret, and an unset one', async () => {
    store.targets.set(MSG, target())
    expect((await call('/api/push/send', insert)).status).toBe(401)
    expect((await hook(insert, 'wrong-secret')).status).toBe(401)
    expect((await hook(insert, '')).status).toBe(401)
    expect((await call('/api/push/send', insert, { 'x-webhook-secret': '' }, { ...push, webhookSecret: '' })).status).toBe(401)
    expect(sent).toHaveLength(0)
  })

  it('the webhook refuses anything but a new message', async () => {
    for (const b of [
      { ...insert, type: 'UPDATE' },
      { ...insert, table: 'conversations' },
      { ...insert, record: { id: 'not-a-uuid' } },
      { type: 'INSERT', table: 'messages' },
    ])
      expect((await hook(b)).status).toBe(400)
  })

  it('subscribe and unsubscribe need a signed-in person', async () => {
    expect((await call('/api/push/subscribe', { endpoint: sub(1).endpoint, keys: { p256dh: P256, auth: AUTH } })).status).toBe(401)
    expect((await call('/api/push/unsubscribe', { endpoint: sub(1).endpoint })).status).toBe(401)
  })

  it('only the browsers\' own push services are accepted as addresses', async () => {
    for (const endpoint of [
      'https://evil.example/push',
      'http://fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com.evil.example/x',
      'https://user:pw@fcm.googleapis.com/x',
      'https://fcm.googleapis.com:8443/x',
      'not a url',
    ]) {
      const r = await call('/api/push/subscribe', { endpoint, keys: { p256dh: P256, auth: AUTH } }, me())
      expect(r.status).toBe(400)
    }
    expect(store.subs).toHaveLength(0)
  })

  it('routes answer 503 until the server key is set', async () => {
    expect((await call('/api/push/subscribe', {}, me(), null)).status).toBe(503)
    expect((await call('/api/push/send', insert, { 'x-webhook-secret': SECRET }, null)).status).toBe(503)
  })
})

describe('devices', () => {
  it('saves this device for the person and removes it again', async () => {
    const ok = await call('/api/push/subscribe', { endpoint: sub(1).endpoint, keys: { p256dh: P256, auth: AUTH } }, me())
    expect(ok.status).toBe(200)
    expect(store.subs).toEqual([{ ...sub(1), user: userId }])
    expect((await call('/api/push/unsubscribe', { endpoint: sub(1).endpoint }, me())).status).toBe(200)
    expect(store.subs).toHaveLength(0)
    expect((await call('/api/push/unsubscribe', {}, me())).status).toBe(400)
  })

  it('subscriptionOf checks the keys', () => {
    const base = { endpoint: sub(1).endpoint, keys: { p256dh: P256, auth: AUTH } }
    expect(subscriptionOf(base)).toEqual(sub(1))
    expect(subscriptionOf({ ...base, keys: { p256dh: 'short', auth: AUTH } })).toBeNull()
    expect(subscriptionOf({ ...base, keys: { p256dh: P256, auth: 'x' } })).toBeNull()
    expect(subscriptionOf({ ...base, keys: { p256dh: P256 + '!', auth: AUTH } })).toBeNull()
    expect(subscriptionOf({ endpoint: base.endpoint })).toBeNull()
    expect(isPushService('https://web.push.apple.com/abc')).toBe(true)
    expect(isPushService('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true)
    expect(isPushService('https://wns2-par02p.notify.windows.com/w/?token=x')).toBe(true)
    expect(MAX_DEVICES).toBe(10)
  })
})

describe('sending', () => {
  it('a new message notifies every device of the other person, in the background', async () => {
    store.targets.set(MSG, target())
    await store.save('tailor-1', sub(1))
    await store.save('tailor-1', sub(2))
    await store.save(userId, sub(3))
    const r = await hook(insert)
    expect(r.status).toBe(202)
    await Promise.all(waits)
    expect(sent.map((s) => s.endpoint).sort()).toEqual([sub(1).endpoint, sub(2).endpoint])
    expect(sent[0]).toMatchObject({
      title: 'Nouveau message de Client One',
      body: 'Hello, a dress for March please',
      url: `/chat/${CONV}`,
      topic: CONV.replace(/-/g, ''),
    })
  })

  it('devices the push service no longer knows are forgotten; failures do not stop the others', async () => {
    store.targets.set(MSG, target())
    await store.save('tailor-1', sub(1))
    status = 410
    expect(await deliver(push, MSG)).toBe(0)
    expect(store.subs).toHaveLength(0)

    await store.save('tailor-1', sub(1))
    await store.save('tailor-1', sub(2))
    let n = 0
    const flaky: Push = { ...push, send: async () => (n++ === 0 ? Promise.reject(new Error('down')) : 201) }
    expect(await deliver(flaky, MSG)).toBe(1)
    expect(store.subs).toHaveLength(2)
  })

  it('nothing is sent without a target, devices or the private key', async () => {
    await store.save('tailor-1', sub(1))
    expect(await deliver(push, MSG)).toBe(0)
    store.targets.set(MSG, target({ recipient: 'nobody' }))
    expect(await deliver(push, MSG)).toBe(0)
    store.targets.set(MSG, target())
    expect(await deliver({ ...push, send: null }, MSG)).toBe(0)
    expect((await call('/api/push/send', insert, { 'x-webhook-secret': SECRET }, { ...push, send: null })).status).toBe(202)
    expect(sent).toHaveLength(0)
  })
})

describe('notice text', () => {
  it('uses the reader\'s language, the file kind, and hides the text when asked', () => {
    expect(noticeFor(target({ lang: 'en' })).title).toBe('New message from Client One')
    expect(noticeFor(target({ kind: 'photo', body: '' })).body).toBe('Photo')
    expect(noticeFor(target({ kind: 'measurement', body: '' })).body).toBe('Mesures')
    expect(noticeFor(target({ kind: 'measurement', body: '', lang: 'en' })).body).toBe('Measurements')
    expect(noticeFor(target({ kind: 'voice', body: '', lang: 'en' })).body).toBe('Voice note')
    expect(noticeFor(target({ kind: 'pdf', body: '' })).body).toBe('PDF')
    expect(noticeFor(target({ preview: false })).body).toBe('')
    expect(noticeFor(target({ senderName: '' })).title).toBe('Nouveau message de Utilisateur supprimé')
    const long = noticeFor(target({ body: 'x'.repeat(300) })).body
    expect(long).toHaveLength(120)
    expect(long.endsWith('…')).toBe(true)
  })
})

// ---------- the library, for real ----------

const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

describe('webPushSender (encryption by @block65/webcrypto-web-push)', () => {
  it('builds a signed, encrypted request to the device\'s push service', async () => {
    const vapid = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
    const jwk = await crypto.subtle.exportKey('jwk', vapid.privateKey)
    const keys = { publicKey: b64url(await crypto.subtle.exportKey('raw', vapid.publicKey)), privateKey: jwk.d! }
    const device = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
    const s: Subscription = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/device-1',
      p256dh: b64url(await crypto.subtle.exportKey('raw', device.publicKey)),
      auth: b64url(crypto.getRandomValues(new Uint8Array(16))),
    }
    expect(subscriptionOf({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } })).toEqual(s)

    const seen: { url: string; init: RequestInit }[] = []
    const fetcher = (async (url: string, init: RequestInit) => {
      seen.push({ url, init })
      return new Response(null, { status: 201 })
    }) as unknown as typeof fetch
    const status = await webPushSender(keys, fetcher)(s, noticeFor(target()), CONV.replace(/-/g, ''))
    expect(status).toBe(201)
    expect(seen[0].url).toBe(s.endpoint)
    const h = new Headers(seen[0].init.headers)
    expect(h.get('content-encoding')).toBe('aes128gcm')
    expect(h.get('authorization')!.endsWith(`, k=${keys.publicKey}`)).toBe(true)
    expect(h.get('authorization')).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/)
    expect(h.get('ttl')).toBe(String(24 * 3600))
    expect(h.get('urgency')).toBe('high')
    expect(h.get('topic')).toBe(CONV.replace(/-/g, ''))
    // The text is encrypted: it does not appear in the body sent to the push service.
    const body = new TextDecoder().decode(seen[0].init.body as Uint8Array)
    expect(body).not.toContain('Client One')
  })
})

describe('order status (M4b, P13)', () => {
  const ORDER = '33333333-3333-4333-8333-333333333333'
  const order = (over: Partial<OrderTarget> = {}): OrderTarget => ({
    recipient: 'client-1',
    conversationId: CONV,
    orderId: ORDER,
    workshop: 'Atelier Éclat',
    status: 'ready',
    what: 'Kaba',
    lang: 'en',
    preview: true,
    ...over,
  })
  const update = (status: string, old: string) => ({ type: 'UPDATE', table: 'orders', record: { id: ORDER, status }, old_record: { id: ORDER, status: old } })

  it('a status change tells every device of the client', async () => {
    store.orders.set(ORDER, order())
    await store.save('client-1', sub(1))
    const res = await hook(update('ready', 'sewing'))
    expect(res.status).toBe(202)
    await Promise.all(waits)
    expect(sent).toEqual([{ endpoint: sub(1).endpoint, title: 'Atelier Éclat', body: 'Your order is ready for pickup · Kaba', url: `/chat/${CONV}`, topic: ORDER.replace(/-/g, '') }])
  })

  it('nothing for other changes, an order not shown yet, or without the secret', async () => {
    await store.save('client-1', sub(1))
    expect((await hook(update('ready', 'ready'))).status).toBe(202)
    expect((await hook(update('ready', 'sewing'))).status).toBe(202) // no target: not shown to the client
    expect((await call('/api/push/send', update('ready', 'sewing'))).status).toBe(401)
    expect((await hook({ ...update('ready', 'sewing'), table: 'measurements' })).status).toBe(400)
    await Promise.all(waits)
    expect(sent).toHaveLength(0)
  })

  it('French text, and the inbox when there is no conversation', () => {
    expect(noticeForOrder(order({ lang: 'fr', status: 'sewing', what: '' }))).toEqual({
      title: 'Atelier Éclat',
      body: 'Votre commande est en couture',
      url: `/chat/${CONV}`,
      tag: `order-${ORDER}`,
    })
    expect(noticeForOrder(order({ conversationId: null })).url).toBe('/messages')
  })

  it('lock-screen text off: no status and no garment, only "Order update" (security review, finding 8)', () => {
    expect(noticeForOrder(order({ preview: false }))).toMatchObject({ title: 'Atelier Éclat', body: 'Order update' })
    expect(noticeForOrder(order({ preview: false, lang: 'fr' })).body).toBe('Mise à jour de commande')
  })
})
