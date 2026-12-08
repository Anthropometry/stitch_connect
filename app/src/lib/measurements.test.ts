/**
 * M4a measurement data against a fake Supabase client and a fake fetch: the calls sent, numbers
 * read back from text, the error mapping, the file cache and the live listener.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Result = { data: unknown; error: unknown }
type Call = { table?: string; rpc?: string; args?: unknown; chain: [string, unknown[]][] }
const calls: Call[] = []
let next: Result[] = []
const take = (): Result => next.shift() ?? { data: null, error: null }
const listeners: { table: string; cb: () => void }[] = []
const removed: unknown[] = []

function builder(entry: Call) {
  const result = take()
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'order', 'eq', 'in', 'or'])
    b[m] = (...a: unknown[]) => {
      entry.chain.push([m, a])
      return b
    }
  b.then = (ok: (r: Result) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(result).then(ok, bad)
  return b
}

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const entry: Call = { table, chain: [] }
      calls.push(entry)
      return builder(entry)
    },
    rpc: (rpc: string, args: unknown) => {
      calls.push({ rpc, args, chain: [] })
      return Promise.resolve(take())
    },
    channel: () => {
      const ch = {
        on: (_e: string, f: { table: string }, cb: () => void) => {
          listeners.push({ table: f.table, cb })
          return ch
        },
        subscribe: () => ch,
      }
      return ch
    },
    removeChannel: (ch: unknown) => {
      removed.push(ch)
      return Promise.resolve()
    },
  },
}))

const m = await import('./measurements')
const { ApiError } = await import('./api')

const ID = '11111111-1111-4111-8111-111111111111'
const WALK = '22222222-2222-4222-8222-222222222222'
const row = { id: ID, height_cm: '170.5', values: { bust: '92' } }

beforeEach(() => {
  calls.length = 0
  next = []
  listeners.length = 0
  removed.length = 0
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('reading sets', () => {
  it('reads own sets and sets by id, with numbers from text', async () => {
    next = [
      { data: [row], error: null },
      { data: null, error: null },
      { data: [{ ...row, height_cm: null, values: null }], error: null },
    ]
    expect(await m.fetchMySets('me')).toEqual([{ ...row, height_cm: 170.5, values: { bust: 92 } }])
    expect(calls[0].chain).toContainEqual(['eq', ['owner_id', 'me']])
    expect(await m.fetchMySets('me')).toEqual([])
    expect(await m.fetchSets([])).toEqual([])
    expect(await m.fetchSets([ID])).toEqual([{ ...row, height_cm: null, values: {} }])
    expect(calls[2].chain).toContainEqual(['in', ['id', [ID]]])
  })

  it('reads a client file’s sets, ignoring ids that are not ids', async () => {
    expect(await m.fetchClientSets(null, [])).toEqual([])
    expect(await m.fetchClientSets('bad id', ['x),owner_id.neq.(y'])).toEqual([])
    expect(calls).toHaveLength(0)
    next = [
      { data: [row], error: null },
      { data: null, error: null },
    ]
    expect(await m.fetchClientSets(ID, [WALK, 'nope'])).toHaveLength(1)
    expect(calls[0].chain).toContainEqual(['or', [`owner_id.eq.${ID},walk_in_id.in.(${WALK})`]])
    expect(await m.fetchClientSets(null, [WALK])).toEqual([])
    expect(calls[1].chain).toContainEqual(['or', [`walk_in_id.in.(${WALK})`]])
  })

  it('reads shares with what the tailor last saw', async () => {
    expect(await m.fetchShares([])).toEqual([])
    next = [
      {
        data: [
          { measurement_id: ID, seen_height: '160', seen_values: { waist: '70' } },
          { measurement_id: ID, seen_height: null, seen_values: null },
        ],
        error: null,
      },
      { data: null, error: null },
    ]
    expect(await m.fetchShares([ID])).toEqual([
      { measurement_id: ID, seen_height: 160, seen_values: { waist: 70 } },
      { measurement_id: ID, seen_height: null, seen_values: {} },
    ])
    expect(await m.fetchShares([ID])).toEqual([])
  })
})

describe('writing sets', () => {
  it('saves, deletes, sends, stops sharing and marks seen', async () => {
    next = [
      { data: 'set-1', error: null },
      { data: 'set-1', error: null },
      { data: null, error: null },
      { data: 'msg-1', error: null },
    ]
    expect(await m.saveSet({ label: 'Main', height: 170, values: { bust: 90 }, notes: '' })).toBe('set-1')
    expect(calls[0].args).toMatchObject({ p_id: null, p_file: null })
    await m.saveSet({ id: 'set-1', label: 'Main', height: null, values: {}, notes: '', fileId: 'f1' })
    expect(calls[1].args).toMatchObject({ p_id: 'set-1', p_file: 'f1' })
    await m.deleteSet('set-1')
    expect(await m.sendSet('c1', 'set-1')).toBe('msg-1')
    await m.stopSharing('set-1', 't1')
    await m.markSeen('set-1')
    expect(calls.slice(2).map((c) => [c.rpc, c.args])).toEqual([
      ['delete_measurement', { p_id: 'set-1' }],
      ['send_measurement', { p_conversation: 'c1', p_measurement: 'set-1' }],
      ['stop_sharing', { p_measurement: 'set-1', p_tailor: 't1' }],
      ['seen_measurement', { p_measurement: 'set-1' }],
    ])
  })

  it('maps database errors to the messages people see', async () => {
    const cases: [string, string][] = [
      ['too many sets', 'too_many_sets'],
      ['bust out of range', 'out_of_range'],
      ['no values', 'no_values'],
      ['too many messages', 'rate'],
      ['counterpart deleted', 'counterpart_deleted'],
      ['other', 'server_error'],
    ]
    for (const [message, code] of cases) {
      next = [{ data: null, error: { message } }]
      const e = await m.deleteSet('x').catch((x) => x)
      expect(e).toBeInstanceOf(ApiError)
      expect(e.code).toBe(code)
    }
    next = [{ data: null, error: {} }]
    expect((await m.fetchMySets('me').catch((x) => x)).code).toBe('server_error')
  })
})

describe('set files', () => {
  it('fetches a file once, with the session, and tries again after a failure', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:1' }))
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockResolvedValueOnce(new Response('', { status: 500 }))
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(new Response(new Blob(['x'], { type: 'image/png' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    expect((await m.setFileUrl('s1', 'tok').catch((x) => x)).code).toBe('file_gone')
    expect((await m.setFileUrl('s1', 'tok').catch((x) => x)).code).toBe('server_error')
    expect((await m.setFileUrl('s1', 'tok').catch((x) => x)).code).toBe('network')
    expect(await m.setFileUrl('s1', 'tok')).toEqual({ url: 'blob:1', type: 'image/png' })
    expect(await m.setFileUrl('s1', 'tok')).toEqual({ url: 'blob:1', type: 'image/png' })
    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(fetchMock.mock.calls[0]).toEqual(['/api/file?s=s1', { headers: { authorization: 'Bearer tok' } }])
  })

  it('listens to sets and shares until stopped', () => {
    const handler = vi.fn()
    const stop = m.onMeasurementChanges(handler)
    expect(listeners.map((l) => l.table)).toEqual(['measurements', 'measurement_shares'])
    listeners[1].cb()
    expect(handler).toHaveBeenCalledTimes(1)
    stop()
    expect(removed).toHaveLength(1)
  })
})
