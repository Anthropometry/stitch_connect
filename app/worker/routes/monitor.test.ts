/** M10 measuring monitor (AD-57): POST /api/measure-event. Deny cases first. */
import { beforeEach, describe, expect, it } from 'vitest'
import { type Env, handleApi } from '../index'
import type { Notice, PushStore, Subscription } from '../lib/push'
import { fakeDeps } from '../test/fakes'
import { alertNotice, type MonitorStore, type Outcome } from './monitor'
import type { Push } from './push'

const ORIGIN = 'https://stitch-connect.example.workers.dev'
const ADMIN = '00000000-0000-4000-8000-0000000000d1'

class MemMonitor implements MonitorStore {
  rows: { userId: string; outcome: Outcome; reason: string | null; engine: string | null }[] = []
  alertNext = false
  limited = false
  async record(userId: string, outcome: Outcome, reason: string | null, engine: string | null) {
    if (this.limited) return 'limited' as const
    this.rows.push({ userId, outcome, reason, engine })
    const alert = this.alertNext
    this.alertNext = false
    return { alert, bad: 6, total: 20 }
  }
  async adminIds() {
    return [ADMIN]
  }
}

const devices: Record<string, Subscription[]> = { [ADMIN]: [{ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: 'k', auth: 'a' }] }
const pushStore = { subscriptions: async (id: string) => devices[id] ?? [], forget: async () => {} } as unknown as PushStore

let f: ReturnType<typeof fakeDeps>
let monitor: MemMonitor
let sent: { endpoint: string; notice: Notice }[]
let push: Push
let token: string
let userId: string
let waits: Promise<unknown>[]

beforeEach(async () => {
  f = fakeDeps()
  monitor = new MemMonitor()
  sent = []
  waits = []
  push = { store: pushStore, webhookSecret: '', send: async (s, n) => (sent.push({ endpoint: s.endpoint, notice: n }), 201) }
  userId = await f.auth.createUser('c@x', 'pw')
  token = (await f.auth.signIn('c@x', 'pw'))!.session.access_token
})

const post = (body: unknown, headers: Record<string, string> = {}, m: MonitorStore | null = monitor) =>
  handleApi(
    new Request(`${ORIGIN}/api/measure-event`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', origin: ORIGIN, ...headers },
      body: JSON.stringify(body),
    }),
    { SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '' } as Env,
    f.deps,
    (p) => waits.push(p),
    null,
    null,
    push,
    null,
    null,
    m,
  )

describe('POST /api/measure-event', () => {
  it('DENY: signed-out callers, other sites, and before the server key is set', async () => {
    expect((await post({ outcome: 'refused' }, { authorization: '' })).status).toBe(401)
    expect((await post({ outcome: 'refused' }, { origin: 'https://evil.example' })).status).toBe(403)
    expect((await post({ outcome: 'refused' }, {}, null)).status).toBe(503)
    expect(monitor.rows).toHaveLength(0)
  })
  it('DENY: bad outcomes, reasons and engines', async () => {
    for (const body of [
      {},
      { outcome: 'great' },
      { outcome: 'refused', reason: 'two words' },
      { outcome: 'refused', reason: 'x'.repeat(41) },
      { outcome: 'refused', reason: 5 },
      { outcome: 'measured', engine: '' },
      { outcome: 'measured', engine: 'x'.repeat(81) },
    ])
      expect((await post(body)).status).toBe(400)
    expect(monitor.rows).toHaveLength(0)
  })
  it('DENY: too many attempts from one person', async () => {
    monitor.limited = true
    expect((await post({ outcome: 'measured' })).status).toBe(429)
  })
  it('records the attempt for the signed-in person only', async () => {
    const res = await post({ outcome: 'refused', reason: 'bm.r.noPerson', engine: 'bodym-r4', userId: 'someone-else' })
    expect(res.status).toBe(200)
    expect(monitor.rows).toEqual([{ userId, outcome: 'refused', reason: 'bm.r.noPerson', engine: 'bodym-r4' }])
    await Promise.all(waits)
    expect(sent).toHaveLength(0)
  })
  it('an alert pushes to every admin device, with counts only', async () => {
    monitor.alertNext = true
    expect((await post({ outcome: 'failed', reason: 'memory' })).status).toBe(200)
    await Promise.all(waits)
    expect(sent).toEqual([{ endpoint: devices[ADMIN][0].endpoint, notice: alertNotice(6, 20) }])
    expect(alertNotice(6, 20).body).toBe('6 of the last 20 measuring attempts were refused or failed.')
  })
})
