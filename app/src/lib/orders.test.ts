/**
 * M4b order data against a fake Supabase client: the calls sent, the shaping of rows, the error
 * mapping, one summary run per order at a time, and the deadline, ordering and balance helpers.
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
  for (const m of ['select', 'order', 'limit', 'eq', 'in'])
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

const o = await import('./orders')
const { ApiError } = await import('./api')

beforeEach(() => {
  calls.length = 0
  next = []
  listeners.length = 0
  removed.length = 0
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const app = { kind: 'app' as const, id: 'client-1' }
const walk = { kind: 'walk' as const, id: 'walk-1' }
const fails = (message: string) => ({ data: null, error: { message } })

describe('clients', () => {
  it('reads the client list, adds and invites walk-ins', async () => {
    next = [
      { data: [{ id: 'x' }], error: null },
      { data: null, error: null },
      { data: 'walk-9', error: null },
      { data: null, error: null },
    ]
    expect(await o.fetchClients()).toEqual([{ id: 'x' }])
    expect(await o.fetchClients()).toEqual([])
    const id = await o.addWalkIn({
      name: 'Awa',
      phone: null,
      gender: 'female',
      minor: true,
      parentName: 'Mum',
      parentPhone: '+237600000000',
      consentVersion: 'v1',
    })
    expect(id).toBe('walk-9')
    expect(calls[2]).toMatchObject({ rpc: 'add_walk_in', args: { p_name: 'Awa', p_minor: true, p_parent_name: 'Mum', p_consent_version: 'v1' } })
    await o.inviteWalkIn('walk-9')
    expect(calls[3]).toMatchObject({ rpc: 'invite_walk_in', args: { p_walk_in: 'walk-9' } })
  })

  it('reads and saves the private note by the right column', async () => {
    next = [
      { data: [{ body: 'Prefers loose sleeves' }], error: null },
      { data: [], error: null },
    ]
    expect(await o.fetchNote(app)).toBe('Prefers loose sleeves')
    expect(calls[0].chain).toContainEqual(['eq', ['client_id', 'client-1']])
    expect(await o.fetchNote(walk)).toBe('')
    expect(calls[1].chain).toContainEqual(['eq', ['walk_in_id', 'walk-1']])
    await o.saveNote(walk, 'Hi')
    expect(calls[2]).toMatchObject({ rpc: 'save_client_note', args: { p_client: null, p_walk_in: 'walk-1', p_body: 'Hi' } })
    await o.saveNote(app, 'Hi')
    expect(calls[3].args).toMatchObject({ p_client: 'client-1', p_walk_in: null })
  })

  it('saves a set the tailor takes, new or edited', async () => {
    next = [
      { data: 'set-1', error: null },
      { data: 'set-1', error: null },
      { data: 'set-2', error: null },
    ]
    expect(await o.saveClientSet({ client: app, label: 'Main', height: 170, values: { bust: 90 }, notes: '' })).toBe('set-1')
    expect(calls[0].args).toMatchObject({ p_id: null, p_client: 'client-1', p_walk_in: null, p_file: null })
    await o.saveClientSet({ id: 'set-1', label: 'Main', height: null, values: {}, notes: 'n', fileId: 'f1' })
    expect(calls[1].args).toMatchObject({ p_id: 'set-1', p_client: null, p_walk_in: null, p_file: 'f1' })
    await o.saveClientSet({ client: walk, label: 'Kid', height: null, values: {}, notes: '' })
    expect(calls[2].args).toMatchObject({ p_client: null, p_walk_in: 'walk-1' })
  })
})

describe('orders', () => {
  it('reads orders with numbers and empty details filled in', async () => {
    next = [
      { data: [{ id: 'o1', price_agreed: '40000', deposit_paid: null, details: null }], error: null },
      { data: null, error: null },
    ]
    const [first] = await o.fetchOrders()
    expect(first).toMatchObject({ id: 'o1', price_agreed: 40000, deposit_paid: null, details: {} })
    expect(calls[0].table).toBe('orders')
    expect(await o.fetchOrders()).toEqual([])
  })

  it('reads fittings and references only when there are orders', async () => {
    expect(await o.fetchFittings([])).toEqual([])
    expect(await o.fetchRefs([])).toEqual([])
    expect(calls).toHaveLength(0)
    next = [
      { data: [{ id: 'f1' }], error: null },
      { data: null, error: null },
      { data: [{ order_id: 'o1' }], error: null },
      { data: null, error: null },
    ]
    expect(await o.fetchFittings(['o1'])).toEqual([{ id: 'f1' }])
    expect(calls[0].chain).toContainEqual(['in', ['order_id', ['o1']]])
    expect(await o.fetchFittings(['o1'])).toEqual([])
    expect(await o.fetchRefs(['o1'])).toEqual([{ order_id: 'o1' }])
    expect(calls[2]).toMatchObject({ rpc: 'order_refs', args: { p_orders: ['o1'] } })
    expect(await o.fetchRefs(['o1'])).toEqual([])
  })

  it('sends every order change to its database function', async () => {
    next = [
      { data: 'o1', error: null },
      { data: 'o2', error: null },
    ]
    expect(await o.createOrder(app, { details: { what: 'Kaba' }, deadline: '2026-12-24', price: 25000, deposit: 10000 })).toBe('o1')
    expect(calls[0].args).toEqual({ p_client: 'client-1', p_walk_in: null, p_details: { what: 'Kaba' }, p_deadline: '2026-12-24', p_price: 25000, p_deposit: 10000 })
    await o.createOrder(walk, { details: {}, deadline: null })
    expect(calls[1].args).toMatchObject({ p_client: null, p_walk_in: 'walk-1', p_price: null, p_deposit: null })
    await o.updateOrder('o1', { details: {}, deadline: null, price: 40000, deposit: 10000 })
    await o.setOrderStatus('o1', 'ready')
    await o.addFitting('o1', '2026-12-20', 'First fitting')
    await o.deleteFitting('f1')
    await o.setReference('o1', { piece: 'p1' }, true)
    await o.setReference('o1', { message: 'm1' }, false)
    await o.dismissNudge('c1')
    await o.deleteOrder('o1')
    expect(calls.slice(2).map((c) => [c.rpc, c.args])).toEqual([
      ['update_order', { p_order: 'o1', p_details: {}, p_deadline: null, p_price: 40000, p_deposit: 10000 }],
      ['set_order_status', { p_order: 'o1', p_status: 'ready' }],
      ['add_fitting', { p_order: 'o1', p_date: '2026-12-20', p_body: 'First fitting' }],
      ['delete_fitting', { p_id: 'f1' }],
      ['set_order_reference', { p_order: 'o1', p_piece: 'p1', p_message: null, p_on: true }],
      ['set_order_reference', { p_order: 'o1', p_piece: null, p_message: 'm1', p_on: false }],
      ['dismiss_nudge', { p_conversation: 'c1' }],
      ['delete_order', { p_order: 'o1' }],
    ])
  })

  it('reads when "Not an order" was last said', async () => {
    next = [
      { data: [{ dismissed_at: '2026-12-06T10:00:00Z' }], error: null },
      { data: [], error: null },
    ]
    expect(await o.nudgeDismissedAt('c1')).toBe('2026-12-06T10:00:00Z')
    expect(await o.nudgeDismissedAt('c1')).toBeNull()
  })

  it('maps database errors to the messages people see', async () => {
    const cases: [string, string][] = [
      ['too many walk-ins today', 'rate'],
      ['too many orders today', 'rate'],
      ['too many references', 'too_many_references'],
      ['too many fittings', 'too_many_fittings'],
      ['too many sets', 'too_many_sets'],
      ['value out of range', 'out_of_range'],
      ['no values', 'no_values'],
      ['bad amount', 'bad_amount'],
      ['bad deadline', 'bad_deadline'],
      ['order started', 'order_started'],
      ['piece not available', 'file_gone'],
      ['photo not available', 'file_gone'],
      ['something else', 'server_error'],
    ]
    for (const [message, code] of cases) {
      next = [fails(message)]
      const e = await o.setOrderStatus('o1', 'new').catch((x) => x)
      expect(e).toBeInstanceOf(ApiError)
      expect(e.code).toBe(code)
    }
    next = [{ data: null, error: {} }]
    expect((await o.fetchOrders().catch((x) => x)).code).toBe('server_error')
  })
})

describe('client side', () => {
  it('reads the client’s orders and invites, and answers an invite', async () => {
    next = [
      { data: [{ id: 'o1', price_agreed: 5000, deposit_paid: '1000' }], error: null },
      { data: null, error: null },
      { data: [{ id: 'i1' }], error: null },
      { data: null, error: null },
    ]
    expect(await o.clientOrders()).toEqual([{ id: 'o1', price_agreed: 5000, deposit_paid: 1000 }])
    expect(await o.clientOrders()).toEqual([])
    expect(await o.myInvites()).toEqual([{ id: 'i1' }])
    expect(await o.myInvites()).toEqual([])
    await o.answerInvite('i1', false)
    expect(calls[4]).toMatchObject({ rpc: 'answer_invite', args: { p_invite: 'i1', p_accept: false } })
  })

  it('listens to order changes until stopped', () => {
    const handler = vi.fn()
    const stop = o.onOrderChanges(handler)
    expect(listeners.map((l) => l.table)).toEqual(['orders'])
    listeners[0].cb()
    expect(handler).toHaveBeenCalledTimes(1)
    stop()
    expect(removed).toHaveLength(1)
  })
})

describe('summariseOrder', () => {
  it('opening the file twice in a row makes one request (each run is a counted model call)', async () => {
    let release: (v: Response) => void = () => {}
    const fetchMock = vi.fn(() => new Promise<Response>((r) => (release = r)))
    vi.stubGlobal('fetch', fetchMock)
    const a = o.summariseOrder('order-1', 'tok')
    const b = o.summariseOrder('order-1', 'tok')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    release(new Response(JSON.stringify({ updated: true }), { status: 200, headers: { 'content-type': 'application/json' } }))
    expect(await a).toBe(true)
    expect(await b).toBe(true)
    // Done: the next open may ask again.
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ updated: false }), { status: 200, headers: { 'content-type': 'application/json' } })),
    )
    expect(await o.summariseOrder('order-1', 'tok')).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('helpers', () => {
  it('daysUntil, firstOrder and balanceOf', () => {
    const now = new Date(2026, 11, 6, 22, 0)
    expect(o.daysUntil('2026-12-20', now)).toBe(14)
    expect(o.daysUntil('2026-12-05', now)).toBe(-1)
    const list = [
      { id: 'a', status: 'delivered' as const, deadline: null, created_at: '2026-12-01' },
      { id: 'b', status: 'sewing' as const, deadline: '2026-12-30', created_at: '2026-12-02' },
      { id: 'c', status: 'new' as const, deadline: '2026-12-10', created_at: '2026-12-03' },
    ]
    expect(o.firstOrder(list)?.id).toBe('c')
    expect(o.firstOrder([list[0]])?.id).toBe('a')
    expect(o.firstOrder([])).toBeNull()
    expect(o.balanceOf({ price_agreed: 40000, deposit_paid: 15000 })).toBe(25000)
    expect(o.balanceOf({ price_agreed: 40000, deposit_paid: null })).toBe(40000)
    expect(o.balanceOf({ price_agreed: 10000, deposit_paid: 15000 })).toBe(0)
    expect(o.balanceOf({ price_agreed: null, deposit_paid: 15000 })).toBeNull()
  })

  it('deadline colour: amber at 3 days or less, red when late, plain when closed', () => {
    const now = new Date(2026, 11, 8, 9, 0)
    expect(o.deadlineTone('2026-12-20', false, now)).toBe('')
    expect(o.deadlineTone('2026-12-12', false, now)).toBe('')
    expect(o.deadlineTone('2026-12-11', false, now)).toBe('soon')
    expect(o.deadlineTone('2026-12-08', false, now)).toBe('soon')
    expect(o.deadlineTone('2026-12-07', false, now)).toBe('late')
    expect(o.deadlineTone('2026-12-07', true, now)).toBe('')
  })

  it('byDeadline: nearest first, no deadline last, then newest', () => {
    const r = (id: string, deadline: string | null, created_at: string) => ({ id, deadline, created_at })
    const sorted = [
      r('none-old', null, '2026-12-01'),
      r('late', '2026-12-30', '2026-12-01'),
      r('none-new', null, '2026-12-05'),
      r('soon', '2026-12-10', '2026-12-01'),
      r('soon2', '2026-12-10', '2026-12-02'),
    ]
      .sort(o.byDeadline)
      .map((x) => x.id)
    expect(sorted.slice(0, 3)).toEqual(['soon', 'soon2', 'late'])
    expect(sorted.slice(3)).toEqual(['none-new', 'none-old'])
    expect(o.isOpen('ready')).toBe(true)
    expect(o.isOpen('cancelled')).toBe(false)
  })
})
