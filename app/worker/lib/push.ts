/**
 * M3b push helpers (spec §1.6, §2.4, AD-20, AD-45): device subscriptions, what to tell whom, and
 * sending through the phone's push service (Google for Android, Apple for iPhone). The message is
 * encrypted for the device (RFC 8291 aes128gcm, VAPID) by @block65/webcrypto-web-push (AD-45); the
 * push service cannot read it.
 * Message text, numbers and push addresses are never logged.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { buildPushPayload } from '@block65/webcrypto-web-push'
import { en } from '../../src/i18n/en'
import { fr } from '../../src/i18n/fr'

export interface Subscription {
  endpoint: string
  p256dh: string
  auth: string
}

export interface Target {
  recipient: string
  conversationId: string
  role: 'client' | 'tailor'
  senderName: string
  kind: 'text' | 'photo' | 'pdf' | 'voice' | 'measurement'
  body: string
  lang: 'en' | 'fr'
  preview: boolean
}

/** M4b: an order's status changed (P13). */
export interface OrderTarget {
  recipient: string
  /** The pair's conversation, or null (a walk-in who accepted an invite may have none). */
  conversationId: string | null
  orderId: string
  workshop: string
  status: OrderStatus
  what: string
  lang: 'en' | 'fr'
  /** The person's lock-screen choice (notify_preview): off hides the status and the garment. */
  preview: boolean
}
export type OrderStatus = 'new' | 'sewing' | 'ready' | 'delivered' | 'cancelled'

export interface PushStore {
  /** Who to notify about a message, or null when nobody should be (system note, deleted, gone). */
  target(messageId: string): Promise<Target | null>
  /** The client to tell about an order, or null while the order is not shown to them. */
  orderTarget(orderId: string): Promise<OrderTarget | null>
  subscriptions(userId: string): Promise<Subscription[]>
  /** Saves this device for the person (a device moves to whoever subscribed last). */
  save(userId: string, s: Subscription): Promise<void>
  remove(userId: string, endpoint: string): Promise<void>
  /** The push service said this address no longer exists. */
  forget(endpoint: string): Promise<void>
}

/** What the service worker shows. */
export interface Notice {
  title: string
  body: string
  url: string
  tag: string
}

/** Sends one notice to one device; returns the push service's HTTP status. */
export type Sender = (s: Subscription, n: Notice, topic: string) => Promise<number>

/** Devices kept per person; older ones are dropped. */
export const MAX_DEVICES = 10

/** Only the browsers' own push services, so the Worker never posts to an address a person chose. */
export function isPushService(endpoint: string): boolean {
  let u: URL
  try {
    u = new URL(endpoint)
  } catch {
    return false
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false
  const h = u.hostname
  return (
    h === 'fcm.googleapis.com' ||
    h === 'updates.push.services.mozilla.com' ||
    h.endsWith('.push.apple.com') ||
    h.endsWith('.notify.windows.com')
  )
}

const B64URL = /^[A-Za-z0-9_-]+$/
/** A browser PushSubscription as JSON, checked; null when anything is off. */
export function subscriptionOf(b: Record<string, unknown>): Subscription | null {
  const endpoint = typeof b.endpoint === 'string' ? b.endpoint : ''
  const keys = (b.keys && typeof b.keys === 'object' ? b.keys : {}) as Record<string, unknown>
  const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh : ''
  const auth = typeof keys.auth === 'string' ? keys.auth : ''
  if (endpoint.length > 1000 || !isPushService(endpoint)) return null
  if (!B64URL.test(p256dh) || p256dh.length < 80 || p256dh.length > 100) return null
  if (!B64URL.test(auth) || auth.length < 16 || auth.length > 30) return null
  return { endpoint, p256dh, auth }
}

const TEXT = { en, fr }
const KIND_WORD = { voice: 'chat.voice', photo: 'chat.photo', pdf: 'chat.pdf', measurement: 'chat.measurements' } as const
const PREVIEW_CHARS = 120

/** "New message from Amina" and, unless the person hid it, the first words or the file kind. */
export function noticeFor(t: Target): Notice {
  const words = TEXT[t.lang] ?? en
  const body = !t.preview
    ? ''
    : t.kind === 'text'
      ? t.body.length > PREVIEW_CHARS
        ? t.body.slice(0, PREVIEW_CHARS - 1).trimEnd() + '…'
        : t.body
      : words[KIND_WORD[t.kind]]
  return {
    title: words['push.title'].replace('{name}', t.senderName || words['chat.deletedUser']),
    body,
    url: `/chat/${t.conversationId}`,
    tag: t.conversationId,
  }
}

const STATUS_WORD = {
  new: 'push.order.new',
  sewing: 'push.order.sewing',
  ready: 'push.order.ready',
  delivered: 'push.order.delivered',
  cancelled: 'push.order.cancelled',
} as const

/**
 * "Atelier Éclat" / "Your order is ready for pickup · Kaba", in the client's language. With lock-screen
 * text off, only "Order update" (security review 2026-12-11, finding 8), like messages show no words.
 */
export function noticeForOrder(t: OrderTarget): Notice {
  const words = TEXT[t.lang] ?? en
  const status = words[STATUS_WORD[t.status]]
  const what = t.what.length > 60 ? t.what.slice(0, 59).trimEnd() + '…' : t.what
  return {
    title: t.workshop || words['chat.deletedUser'],
    body: !t.preview ? words['push.order.update'] : what ? `${status} · ${what}` : status,
    url: t.conversationId ? `/chat/${t.conversationId}` : '/messages',
    tag: `order-${t.orderId}`,
  }
}

export function supabasePush(db: SupabaseClient): PushStore {
  const ok = <T>(res: { data: T; error: unknown }, what: string): T => {
    if (res.error) throw new Error(`supabase: ${what} failed`)
    return res.data
  }
  return {
    async target(messageId) {
      const rows = ok(await db.rpc('push_target', { p_message: messageId }), 'pushTarget') as {
        recipient: string
        conversation_id: string
        recipient_role: 'client' | 'tailor'
        sender_name: string
        kind: Target['kind']
        body: string
        ui_language: string
        preview: boolean
      }[]
      const r = rows[0]
      if (!r) return null
      return {
        recipient: r.recipient,
        conversationId: r.conversation_id,
        role: r.recipient_role,
        senderName: r.sender_name,
        kind: r.kind,
        body: r.body,
        lang: r.ui_language === 'fr' ? 'fr' : 'en',
        preview: r.preview,
      }
    },
    async orderTarget(orderId) {
      const rows = ok(await db.rpc('order_push_target', { p_order: orderId }), 'orderTarget') as {
        recipient: string
        conversation_id: string | null
        workshop: string
        status: OrderStatus
        what: string
        ui_language: string
        preview: boolean
      }[]
      const r = rows[0]
      if (!r) return null
      return {
        preview: r.preview === true,
        recipient: r.recipient,
        conversationId: r.conversation_id,
        orderId,
        workshop: r.workshop,
        status: r.status,
        what: r.what,
        lang: r.ui_language === 'fr' ? 'fr' : 'en',
      }
    },
    async subscriptions(userId) {
      return ok(
        await db.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', userId).order('created_at', { ascending: false }).limit(MAX_DEVICES),
        'subscriptions',
      ) as Subscription[]
    },
    async save(userId, s) {
      ok(await db.from('push_subscriptions').upsert({ user_id: userId, ...s, created_at: new Date().toISOString() }, { onConflict: 'endpoint' }), 'save')
      const rows = ok(
        await db.from('push_subscriptions').select('id').eq('user_id', userId).order('created_at', { ascending: false }).range(MAX_DEVICES, MAX_DEVICES + 50),
        'older',
      ) as { id: string }[]
      if (rows.length) ok(await db.from('push_subscriptions').delete().in('id', rows.map((r) => r.id)), 'trim')
    },
    async remove(userId, endpoint) {
      ok(await db.from('push_subscriptions').delete().eq('user_id', userId).eq('endpoint', endpoint), 'remove')
    },
    async forget(endpoint) {
      ok(await db.from('push_subscriptions').delete().eq('endpoint', endpoint), 'forget')
    },
  }
}

/** The site address, given to push services as the sender's contact (no personal email). */
export const PUSH_CONTACT = 'https://stitch-connect.patience-sombang.workers.dev'

/** Real sender: encrypts for the device and posts to its push service. */
export function webPushSender(keys: { publicKey: string; privateKey: string }, fetcher: typeof fetch = fetch): Sender {
  const vapid = { subject: PUSH_CONTACT, publicKey: keys.publicKey, privateKey: keys.privateKey }
  return async (s, n, topic) => {
    const req = await buildPushPayload(
      { data: { title: n.title, body: n.body, url: n.url, tag: n.tag }, options: { ttl: 24 * 3600, urgency: 'high', topic } },
      { endpoint: s.endpoint, expirationTime: null, keys: { p256dh: s.p256dh, auth: s.auth } },
      vapid,
    )
    const res = await fetcher(s.endpoint, req)
    return res.status
  }
}
