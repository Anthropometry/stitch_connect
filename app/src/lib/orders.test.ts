/** M4b order helpers: one summary run per order at a time, deadlines, ordering and balance. */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))

const o = await import('./orders')

afterEach(() => {
  vi.unstubAllGlobals()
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
    expect(o.balanceOf({ price_agreed: 40000, deposit_paid: 15000 })).toBe(25000)
    expect(o.balanceOf({ price_agreed: null, deposit_paid: 15000 })).toBeNull()
  })
})
