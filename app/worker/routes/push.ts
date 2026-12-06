/**
 * M3b push routes (spec §2.2): a device saves or removes its subscription, and the database
 * webhook asks the Worker to notify the other person about a new message.
 */
import type { Deps } from '../lib/deps'
import { safeEqual } from '../lib/crypto'
import { json } from '../lib/http'
import { noticeFor, type PushStore, type Sender, subscriptionOf } from '../lib/push'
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
 * POST /api/push/send: called by the Supabase database webhook on each new message, with the
 * shared secret in `x-webhook-secret`. The message is read again from the database (the webhook's
 * copy is not trusted). Answers at once; sending continues in the background.
 */
export async function send(push: Push, request: Request, b: Record<string, unknown>, wait: (p: Promise<unknown>) => void): Promise<Response> {
  const given = request.headers.get('x-webhook-secret') ?? ''
  if (!push.webhookSecret || !given || !safeEqual(given, push.webhookSecret)) return json(401, { error: 'unauthorized' })
  const record = (b.record && typeof b.record === 'object' ? b.record : {}) as Record<string, unknown>
  const id = typeof record.id === 'string' ? record.id : ''
  if (b.type !== 'INSERT' || b.table !== 'messages' || !UUID.test(id)) return json(400, { error: 'bad_request' })
  if (!push.send) return json(202, { sent: 0 })
  wait(deliver(push, id).catch(() => {}))
  return json(202, { ok: true })
}

/** Sends to every device of the other person; forgets devices the push service no longer knows. */
export async function deliver(push: Push, messageId: string): Promise<number> {
  const send = push.send
  if (!send) return 0
  const target = await push.store.target(messageId)
  if (!target) return 0
  const devices = await push.store.subscriptions(target.recipient)
  if (!devices.length) return 0
  const notice = noticeFor(target)
  const topic = target.conversationId.replace(/-/g, '')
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
