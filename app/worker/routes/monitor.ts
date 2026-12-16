/**
 * M10 measuring monitor (AD-57): POST /api/measure-event { outcome, reason?, engine? }.
 * One row per measuring attempt; no photo, height, weight or measurement is sent. When the database
 * raises an alert (30% of recent attempts refused or failed), every admin device gets a push.
 * Nothing about the caller is logged.
 */
import type { Deps } from '../lib/deps'
import { json } from '../lib/http'
import type { Notice } from '../lib/push'
import { signedInUser } from './auth'
import { type Push, sendAll } from './push'

export type Outcome = 'measured' | 'retake' | 'refused' | 'failed'
const OUTCOMES: readonly string[] = ['measured', 'retake', 'refused', 'failed']
const REASON = /^[a-zA-Z0-9_.-]{1,40}$/

export interface MonitorStore {
  /** 'limited' after 60 attempts in an hour from one person. */
  record(userId: string, outcome: Outcome, reason: string | null, engine: string | null): Promise<{ alert: boolean; bad: number; total: number } | 'limited'>
  adminIds(): Promise<string[]>
}

export function alertNotice(bad: number, total: number): Notice {
  return {
    title: 'Measuring alert',
    body: `${bad} of the last ${total} measuring attempts were refused or failed.`,
    url: '/admin?tab=measuring',
    tag: 'measure-alert',
  }
}

export async function measureEvent(
  deps: Deps,
  store: MonitorStore,
  push: Push | null,
  request: Request,
  b: Record<string, unknown>,
  wait: (p: Promise<unknown>) => void,
): Promise<Response> {
  const me = await signedInUser(deps, request)
  if (!me) return json(401, { error: 'signed_out' })
  const outcome = b.outcome
  const reason = b.reason ?? null
  const engine = b.engine ?? null
  if (typeof outcome !== 'string' || !OUTCOMES.includes(outcome)) return json(400, { error: 'bad_request' })
  if (reason !== null && (typeof reason !== 'string' || !REASON.test(reason))) return json(400, { error: 'bad_request' })
  if (engine !== null && (typeof engine !== 'string' || engine.length < 1 || engine.length > 80)) return json(400, { error: 'bad_request' })

  const r = await store.record(me.userId, outcome as Outcome, reason, engine)
  if (r === 'limited') return json(429, { error: 'too_many' })
  if (r.alert && push?.send) {
    const notice = alertNotice(r.bad, r.total)
    wait(
      store
        .adminIds()
        .then((ids) => Promise.all(ids.map((id) => sendAll(push, id, notice, 'measurealert'))))
        .catch(() => {}),
    )
  }
  return json(200, { ok: true })
}
