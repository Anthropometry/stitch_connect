/**
 * M2 catalogue reads, writes, search and uploads against a fake Supabase client: checks the
 * requests sent, the shaping of rows, and that every failure becomes an ApiError.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Result = { data: unknown; error: unknown }
const calls: { table?: string; rpc?: string; args?: unknown; chain: [string, unknown[]][] }[] = []
let next: Result[] = []
const take = (): Result => next.shift() ?? { data: null, error: null }

function builder(entry: (typeof calls)[number]) {
  const result = take()
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'order', 'limit', 'eq', 'in', 'insert', 'update', 'maybeSingle'])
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
      const entry = { table, chain: [] as [string, unknown[]][] }
      calls.push(entry)
      return builder(entry)
    },
    rpc: (rpc: string, args: unknown) => {
      calls.push({ rpc, args, chain: [] })
      return Promise.resolve(take())
    },
  },
}))

const c = await import('./catalogue')
const { ApiError } = await import('./api')

const row = (id: string, tailor = 't1', extra: Record<string, unknown> = {}) => ({
  id,
  tailor_id: tailor,
  front: { key: `k/${id}-f.jpg` },
  back: null,
  piece_sizes: [
    { size: 'L', sold: false },
    { size: 'XS', sold: true },
  ],
  ...extra,
})

beforeEach(() => {
  calls.length = 0
  next = []
})

describe('reads', () => {
  it('fetchTailors reads the public view, newest first', async () => {
    next = [{ data: [{ id: 'a' }], error: null }]
    expect(await c.fetchTailors()).toEqual([{ id: 'a' }])
    expect(calls[0].table).toBe('public_tailors')
    expect(calls[0].chain).toContainEqual(['order', ['joined_at', { ascending: false }]])
  })

  it('fetchTailor returns null when there is no such tailor', async () => {
    next = [{ data: null, error: null }]
    expect(await c.fetchTailor('x')).toBeNull()
    expect(calls[0].chain).toContainEqual(['eq', ['id', 'x']])
  })

  it('fetchPieces keeps active pieces and turns photo joins into keys and sorted sizes', async () => {
    next = [{ data: [row('p1')], error: null }]
    const [p] = await c.fetchPieces('t1')
    expect(p.front).toBe('k/p1-f.jpg')
    expect(p.back).toBeNull()
    expect(p.sizes.map((s) => s.size)).toEqual(['XS', 'L'])
    expect(calls[0].chain).toContainEqual(['eq', ['status', 'active']])
  })

  it('fetchPreviews keeps at most four pieces per tailor', async () => {
    next = [{ data: ['1', '2', '3', '4', '5'].map((id) => row(id)).concat(row('b1', 't2', { piece_sizes: null })), error: null }]
    const m = await c.fetchPreviews()
    expect(m.get('t1')!.map((p) => p.id)).toEqual(['1', '2', '3', '4'])
    expect(m.get('t2')![0].sizes).toEqual([])
  })

  it('fetchPiecesByIds asks nothing for an empty list', async () => {
    expect(await c.fetchPiecesByIds([])).toEqual([])
    expect(calls).toHaveLength(0)
    next = [{ data: [row('p1')], error: null }]
    expect((await c.fetchPiecesByIds(['p1']))[0].id).toBe('p1')
  })

  it('fetchGarmentTypes reads in list order', async () => {
    next = [{ data: [{ id: 'kaba', name_en: 'Kaba', name_fr: 'Kaba' }], error: null }]
    expect(await c.fetchGarmentTypes()).toHaveLength(1)
    expect(calls[0].chain).toContainEqual(['order', ['sort']])
  })

  it('a database error becomes server_error', async () => {
    next = [{ data: null, error: { message: 'boom' } }]
    await expect(c.fetchTailors()).rejects.toEqual(new ApiError('server_error'))
  })
})

describe('writes', () => {
  it('savePiece sends every field to save_piece and returns the id', async () => {
    next = [{ data: 'new-id', error: null }]
    const id = await c.savePiece({
      id: null,
      shelf: 'ready',
      garment_type: 'kaba',
      name: 'Kaba',
      description: '',
      price: 15000,
      currency: 'XAF',
      price_unit: 'piece',
      size_chart: 'women',
      photo_front: 'f1',
      photo_back: null,
      sizes: ['S', 'M'],
      sold: ['M'],
    })
    expect(id).toBe('new-id')
    expect(calls[0]).toMatchObject({ rpc: 'save_piece', args: { p_shelf: 'ready', p_sizes: ['S', 'M'], p_sold: ['M'] } })
  })

  it('removePiece marks the piece removed', async () => {
    await c.removePiece('p1')
    expect(calls[0].chain).toEqual([
      ['update', [{ status: 'removed' }]],
      ['eq', ['id', 'p1']],
    ])
  })

  it('suggestType stores the text', async () => {
    await c.suggestType('Agbada')
    expect(calls[0].chain).toEqual([['insert', [{ text: 'Agbada' }]]])
  })

  it('tailorPhone gives an empty string when the number is hidden', async () => {
    next = [{ data: null, error: null }]
    expect(await c.tailorPhone('t1')).toBe('')
    next = [{ data: '+237600000000', error: null }]
    expect(await c.tailorPhone('t1')).toBe('+237600000000')
  })
})

describe('searchCatalogue', () => {
  it('passes matching country codes with the typed text', async () => {
    next = [{ data: [{ kind: 'tailor', id: 't1' }], error: null }]
    expect(await c.searchCatalogue('Cameroun')).toEqual({ pieceIds: [], tailorIds: ['t1'] })
    expect(calls).toHaveLength(1)
    expect(calls[0].args).toEqual({ q: 'Cameroun', p_countries: ['CM'] })
  })

  it('a translated name also searches the stored one, without duplicates', async () => {
    next = [
      { data: [{ kind: 'piece', id: 'p1' }], error: null },
      { data: [{ kind: 'piece', id: 'p1' }, { kind: 'tailor', id: 't1' }], error: null },
    ]
    expect(await c.searchCatalogue('North-West')).toEqual({ pieceIds: ['p1'], tailorIds: ['t1'] })
    expect(calls.map((x) => (x.args as { q: string }).q)).toEqual(['North-West', 'Nord-Ouest'])
    expect((calls[1].args as { p_countries: string[] }).p_countries).toEqual([])
  })

  it('one letter matches no country', async () => {
    next = [{ data: null, error: null }]
    await c.searchCatalogue('a')
    expect(calls[0].args).toEqual({ q: 'a', p_countries: [] })
  })

  it('a failed search becomes server_error', async () => {
    next = [{ data: null, error: { message: 'x' } }]
    await expect(c.searchCatalogue('kaba')).rejects.toEqual(new ApiError('server_error'))
  })
})

describe('small helpers', () => {
  it('mediaUrl, currencyOf and symbolOf', () => {
    expect(c.mediaUrl('a/b.jpg')).toBe('/media/a/b.jpg')
    expect(c.mediaUrl(null)).toBe('')
    expect(c.currencyOf('CM')).toBe('XAF')
    expect(c.currencyOf(null)).toBeNull()
    expect(c.symbolOf('CM')).toBe('FCFA')
    expect(c.symbolOf(undefined)).toBe('')
  })
  it('formatPrice falls back to the currency code it does not know', () => {
    expect(c.formatPrice(10, 'ZZZ')).toBe('10 ZZZ')
    expect(c.formatPrice(10, null)).toBe('10')
  })
})

describe('uploads', () => {
  const blob = new Blob(['x'], { type: 'image/jpeg' })
  const reply = (status: number, body: unknown) =>
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))

  it('uploadImage sends the photo with the access token and returns id and key', async () => {
    reply(200, { id: 'f1', key: 'u/f1.jpg' })
    expect(await c.uploadImage(blob, 'tok')).toEqual({ id: 'f1', key: 'u/f1.jpg' })
    const [url, init] = (fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]
    expect(url).toBe('/api/upload')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok')
  })

  it('uploadImage passes on the server error, or server_error when there is none', async () => {
    reply(413, { error: 'too_large' })
    await expect(c.uploadImage(blob, 'tok')).rejects.toEqual(new ApiError('too_large'))
    reply(500, 'not json {')
    await expect(c.uploadImage(blob, 'tok')).rejects.toEqual(new ApiError('server_error'))
  })

  it('uploadImage reports a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))))
    await expect(c.uploadImage(blob, 'tok')).rejects.toEqual(new ApiError('network'))
  })

  it('uploadPhoto reports a file that is not a picture', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => Promise.reject(new Error('bad'))))
    await expect(c.uploadPhoto(new File(['x'], 'a.txt'), 1600, 'tok')).rejects.toEqual(new ApiError('not_an_image'))
  })
})
