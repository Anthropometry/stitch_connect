/**
 * M3b push routes (spec §2.2): a device saves or removes its subscription, and the database
 * webhook asks the Worker to notify the other person about a new message.
 */
import type { Deps } from '../lib/deps'
import { safeEqual } from '../lib/crypto'
import { json } from '../lib/http'
import { type Notice, noticeFor, noticeForOrder, type PushStore, type Sender, subscriptionOf } from '../lib/push'
import { signedInUser } from './auth'

export interface Push {
  store: PushStore
  /** Null until the private push key is set (SETUP.md §6): saving devices still works. */
  send: Sender | null
  /** Shared secret the Supabase webhook sends; empty until set, which refuses every call. */
  webhookSecret: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** POST /api/push/subscribe { endpoint, keys: { p256dh, auth } } */
export async function subscribe(deps: Deps, push: Push, request: Request, b: Record<string, unknown>): Promise<Response> {
  const me = await signedInUser(deps, request)
  if (!me) return json(401, { error: 'signed_out' })
  const sub = subscriptionOf(b)
  if (!sub) return json(400, { error: 'bad_request' })
  await push.store.save(me.userId, sub)
  return json(200, { ok: true })
}

/** POST /api/push/unsubscribe { endpoint }: this device stops getting this person's notifications. */
export async function unsubscribe(deps: Deps, push: Push, request: Request, b: Record<string, unknown>): Promise<Response> {
  const me = await signedInUser(deps, request)
  if (!me) return json(401, { error: 'signed_out' })
  const endpoint = typeof b.endpoint === 'string' ? b.endpoint : ''
  if (!endpoint || endpoint.length > 1000) return json(400, { error: 'bad_request' })
  await push.store.remove(me.userId, endpoint)
  return json(200, { ok: true })
}

/**
 * POST /api/push/send: called by the Supabase database webhooks, with the shared secret in
 * `x-webhook-secret`: on each new message (M3b), and on each order update (M4b, told only when the
 * status changed). What to say is read again from the database (the webhook's copy is not trusted).
 * Answers at once; sending continues in the background.
 */
export async function send(push: Push, request: Request, b: Record<string, unknown>, wait: (p: Promise<unknown>) => void): Promise<Response> {
  const given = request.headers.get('x-webhook-secret') ?? ''
  if (!push.webhookSecret || !given || !safeEqual(given, push.webhookSecret)) return json(401, { error: 'unauthorized' })
  const record = (b.record && typeof b.record === 'object' ? b.record : {}) as Record<string, unknown>
  const old = (b.old_record && typeof b.old_record === 'object' ? b.old_record : {}) as Record<string, unknown>
  const id = typeof record.id === 'string' ? record.id : ''
  if (!UUID.test(id)) return json(400, { error: 'bad_request' })
  if (b.type === 'INSERT' && b.table === 'messages') {
    if (!push.send) return json(202, { sent: 0 })
    wait(deliver(push, id).catch(() => {}))
    return json(202, { ok: true })
  }
  if (b.type === 'UPDATE' && b.table === 'orders') {
    if (typeof record.status !== 'string' || record.status === old.status) return json(202, { sent: 0 })
    if (!push.send) return json(202, { sent: 0 })
    wait(deliverOrder(push, id).catch(() => {}))
    return json(202, { ok: true })
  }
  return json(400, { error: 'bad_request' })
}

/** M4b: tells the client that their order's status changed (P13). */
export async function deliverOrder(push: Push, orderId: string): Promise<number> {
  if (!push.send) return 0
  const target = await push.store.orderTarget(orderId)
  if (!target) return 0
  return sendAll(push, target.recipient, noticeForOrder(target), orderId.replace(/-/g, ''))
}

/** Sends to every device of the other person; forgets devices the push service no longer knows. */
export async function deliver(push: Push, messageId: string): Promise<number> {
  if (!push.send) return 0
  const target = await push.store.target(messageId)
  if (!target) return 0
  return sendAll(push, target.recipient, noticeFor(target), target.conversationId.replace(/-/g, ''))
}

export async function sendAll(push: Push, recipient: string, notice: Notice, topic: string): Promise<number> {
  const send = push.send
  if (!send) return 0
  const devices = await push.store.subscriptions(recipient)
  if (!devices.length) return 0
  let sent = 0
  await Promise.all(
    devices.map(async (d) => {
      try {
        const status = await send(d, notice, topic)
        if (status === 404 || status === 410) await push.store.forget(d.endpoint)
        else if (status >= 200 && status < 300) sent++
      } catch {
        // One device failing must not stop the others; nothing about it is logged.
      }
    }),
  )
  return sent
}
