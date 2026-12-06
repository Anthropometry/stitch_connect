/**
 * M4b order routes (spec §2.2): POST /api/orders/summarise fills an order's details from the
 * client's recent messages (§1.8). Orders themselves are written by the app through the database
 * functions under RLS; only what needs the server key or Workers AI is here.
 */
import type { Deps } from '../lib/deps'
import { json } from '../lib/http'
import { TRANSLATIONS_PER_DAY } from '../lib/chat'
import { type OrderStore, SUMMARY_MESSAGES, type Summariser } from '../lib/orders'
import { cleanSummary, summariseByRules, type Summary } from '../../src/lib/orderRules'
import { signedInUser } from './auth'

export interface Orders {
  store: OrderStore
  /** Null when the AI binding is missing: the keyword rules fill the order. */
  summarise: Summariser | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * POST /api/orders/summarise { order }: the order's tailor only. Runs only when the client wrote
 * something since the last summary (owner, Q2); each AI run counts against the tailor's daily
 * allowance, shared with translation. When the model fails, is over the allowance or answers
 * something unusable, the keyword rules fill what they can.
 */
export async function summarise(deps: Deps, orders: Orders, request: Request, b: Record<string, unknown>): Promise<Response> {
  const me = await signedInUser(deps, request)
  if (!me) return json(401, { error: 'signed_out' })
  const id = typeof b.order === 'string' ? b.order : ''
  if (!UUID.test(id)) return json(404, { error: 'not_found' })
  const order = await orders.store.summaryOrder(me.userId, id)
  if (!order) return json(404, { error: 'not_found' })

  const lines = await orders.store.summaryMessages(order.conversationId, SUMMARY_MESSAGES)
  const newest = lines.at(-1)?.at
  if (!newest || (order.upto && Date.parse(newest) <= Date.parse(order.upto))) return json(200, { updated: false })

  const today = deps.now().toISOString().slice(0, 10)
  let result: Summary | null = null
  let engine: 'ai' | 'rules' = 'rules'
  if (orders.summarise && (await orders.store.useAi(me.userId, TRANSLATIONS_PER_DAY))) {
    try {
      result = cleanSummary(await orders.summarise(lines, today))
      if (result) engine = 'ai'
    } catch {
      result = null
    }
  }
  if (!result) result = summariseByRules(lines.map((l) => ({ body: l.body, at: new Date(l.at) })))
  await orders.store.applySummary(id, result, engine, newest)
  return json(200, { updated: true, engine })
}
