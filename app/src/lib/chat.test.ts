/**
 * M3 chat data against a fake Supabase client and a fake fetch: checks the calls sent, the
 * shaping of rows, the error mapping, and the caches for files and translations.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Result = { data: unknown; error: unknown }
const calls: { table?: string; rpc?: string; args?: unknown; chain: [string, unknown[]][] }[] = []
let next: Result[] = []
const take = (): Result => next.shift() ?? { data: null, error: null }
const listeners: { table: string; cb: (p: { new: unknown }) => void }[] = []
const removed: unknown[] = []

function builder(entry: (typeof calls)[number]) {
  const result = take()
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'order', 'limit', 'eq'])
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
    channel: () => {
      const ch = {
        on: (_e: string, f: { table: string }, cb: (p: { new: unknown }) => void) => {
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

const c = await import('./chat')
const { ApiError } = await import('./api')

const fetchMock = vi.fn()
beforeEach(() => {
  calls.length = 0
  next = []
  listeners.length = 0
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

const code = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError)
    return (e as InstanceType<typeof ApiError>).code
  }
  throw new Error('did not fail')
}

describe('database calls', () => {
  it('startConversation calls the function with the tailor', async () => {
    next = [{ data: 'conv-1', error: null }]
    expect(await c.startConversation('t1')).toBe('conv-1')
    expect(calls[0]).toMatchObject({ rpc: 'start_conversation', args: { p_tailor: 't1' } })
  })

  it('maps database errors to app errors', async () => {
    const err = (message: string) => [{ data: null, error: { message } }]
    next = err('too many new conversations today')
    expect(await code(c.startConversation('t1'))).toBe('chat_limit')
    next = err('too many messages')
    expect(await code(c.sendMessage('x', { kind: 'text', body: 'hi' }))).toBe('rate')
    next = err('counterpart deleted')
    expect(await code(c.sendMessage('x', { kind: 'text', body: 'hi' }))).toBe('counterpart_deleted')
    next = err('too late to delete')
    expect(await code(c.deleteMessage('m'))).toBe('too_late')
    next = [{ data: null, error: {} }]
    expect(await code(c.markRead('x'))).toBe('server_error')
  })

  it('listConversations passes the role and optional id', async () => {
    next = [{ data: null, error: null }, { data: [{ id: 'a' }], error: null }]
    expect(await c.listConversations('client')).toEqual([])
    expect(await c.listConversations('tailor', 'a')).toEqual([{ id: 'a' }])
    expect(calls[0].args).toEqual({ p_role: 'client', p_id: null })
    expect(calls[1].args).toEqual({ p_role: 'tailor', p_id: 'a' })
  })

  it('fetchMessages reads oldest first and turns durations into numbers', async () => {
    next = [{ data: [{ id: 'm1', duration: '4.5' }, { id: 'm2', duration: null }], error: null }]
    const list = await c.fetchMessages('conv')
    expect(list.map((m) => m.duration)).toEqual([4.5, null])
    expect(calls[0].table).toBe('messages')
    expect(calls[0].chain).toContainEqual(['eq', ['conversation_id', 'conv']])
    expect(calls[0].chain).toContainEqual(['order', ['created_at', { ascending: true }]])
    next = [{ data: null, error: null }]
    expect(await c.fetchMessages('conv')).toEqual([])
  })

  it('sendMessage fills unused fields with null', async () => {
    next = [{ data: 'm1', error: null }]
    expect(await c.sendMessage('conv', { kind: 'voice', fileId: 'f', duration: 3 })).toBe('m1')
    expect(calls[0].args).toEqual({
      p_conversation: 'conv',
      p_kind: 'voice',
      p_body: '',
      p_file: 'f',
      p_file_name: null,
      p_duration: 3,
      p_piece: null,
    })
  })

  it('small actions call their functions', async () => {
    next = [
      { data: null, error: null },
      { data: null, error: null },
      { data: null, error: null },
      { data: '+237600000000', error: null },
      { data: null, error: null },
      { data: null, error: null },
      { data: ['a', 'b'], error: null },
      { data: null, error: null },
    ]
    await c.deleteMessage('m')
    await c.setArchived('x', true)
    await c.sharePhone('x', false)
    expect(await c.otherPhone('x')).toBe('+237600000000')
    expect(await c.otherPhone('x')).toBe('')
    await c.recommendTailor('t')
    expect(await c.searchMessages('client', 'robe')).toEqual(new Set(['a', 'b']))
    expect(await c.searchMessages('tailor', 'x')).toEqual(new Set())
    expect(calls.map((x) => x.rpc)).toEqual([
      'delete_message',
      'set_archived',
      'share_phone',
      'other_phone',
      'other_phone',
      'recommend_tailor',
      'search_messages',
      'search_messages',
    ])
    expect(calls[1].args).toEqual({ p_conversation: 'x', p_archived: true })
    expect(calls[6].args).toEqual({ p_role: 'client', q: 'robe' })
  })
})

describe('rules and formatting', () => {
  const msg = (over: Partial<import('./chat').Message> = {}) =>
    ({ id: 'm', sender_id: 'me', kind: 'text', deleted_at: null, created_at: new Date(0).toISOString(), ...over }) as import('./chat').Message

  it('canDelete: own, not system, not deleted, within 2 days', () => {
    expect(c.canDelete(msg(), 'me', 1000)).toBe(true)
    expect(c.canDelete(msg(), 'me', c.DELETE_WINDOW_MS)).toBe(false)
    expect(c.canDelete(msg(), 'other', 1000)).toBe(false)
    expect(c.canDelete(msg({ kind: 'system' }), 'me', 1000)).toBe(false)
    expect(c.canDelete(msg({ deleted_at: 'x' }), 'me', 1000)).toBe(false)
  })

  it('titleOf prefers the workshop name', () => {
    expect(c.titleOf({ other_workshop: 'Atelier', other_name: 'Ana' })).toBe('Atelier')
    expect(c.titleOf({ other_workshop: '', other_name: 'Ana' })).toBe('Ana')
  })

  it('sizeOf and clock', () => {
    expect(c.sizeOf(null)).toBe('')
    expect(c.sizeOf(100)).toBe('1 KB')
    expect(c.sizeOf(340 * 1024)).toBe('340 KB')
    expect(c.sizeOf(1.25 * 1024 * 1024)).toBe('1.3 MB')
    expect(c.clock(7.9)).toBe('0:07')
    expect(c.clock(299)).toBe('4:59')
    expect(c.clock(-3)).toBe('0:00')
  })
})

describe('files', () => {
  it('uploadChatFile posts to the private upload and returns the id', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'f1' }), { status: 200 }))
    expect(await c.uploadChatFile(new Blob(['x'], { type: 'audio/webm' }), 'tok')).toBe('f1')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/upload?private=1')
    expect(init.headers).toEqual({ authorization: 'Bearer tok', 'content-type': 'audio/webm' })
  })

  it('uploadChatFile reports server and network errors', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'bad_file' }), { status: 400 }))
    expect(await code(c.uploadChatFile(new Blob(['x']), 'tok'))).toBe('bad_file')
    fetchMock.mockResolvedValueOnce(new Response('oops', { status: 500 }))
    expect(await code(c.uploadChatFile(new Blob(['x']), 'tok'))).toBe('server_error')
    fetchMock.mockRejectedValueOnce(new TypeError('offline'))
    expect(await code(c.uploadChatFile(new Blob(['x']), 'tok'))).toBe('network')
  })

  it('fileUrl downloads once and caches; failures are retried', async () => {
    const create = vi.fn(() => 'blob:1')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create }))
    fetchMock.mockResolvedValueOnce(new Response('bytes', { status: 200 }))
    expect(await c.fileUrl('m-ok', 'tok')).toBe('blob:1')
    expect(await c.fileUrl('m-ok', 'tok')).toBe('blob:1')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/file?m=m-ok')

    fetchMock.mockResolvedValueOnce(new Response('', { status: 404 }))
    expect(await code(c.fileUrl('m-gone', 'tok'))).toBe('file_gone')
    fetchMock.mockResolvedValueOnce(new Response('', { status: 500 }))
    expect(await code(c.fileUrl('m-gone', 'tok'))).toBe('server_error')
    fetchMock.mockRejectedValueOnce(new TypeError('offline'))
    expect(await code(c.fileUrl('m-gone', 'tok'))).toBe('network')
  })
})

describe('translation', () => {
  it('translateMessage asks the Worker once per message', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: 'Bonjour' }), { status: 200 }))
    expect(await c.translateMessage('m-t', 'tok')).toBe('Bonjour')
    expect(await c.translateMessage('m-t', 'tok')).toBe('Bonjour')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('a failed translation is not cached', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'ai_limit' }), { status: 429 }))
    await expect(c.translateMessage('m-f', 'tok')).rejects.toBeInstanceOf(ApiError)
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: 'Hi' }), { status: 200 }))
    expect(await c.translateMessage('m-f', 'tok')).toBe('Hi')
  })
})

describe('live updates', () => {
  it('passes messages and conversation changes on, and stops', () => {
    const message = vi.fn()
    const conversation = vi.fn()
    const stop = c.onChatChanges({ message, conversation })
    const [msgs, convs] = listeners
    expect(msgs.table).toBe('messages')
    msgs.cb({ new: { id: 'm1', duration: '2' } })
    expect(message).toHaveBeenCalledWith({ id: 'm1', duration: 2 })
    msgs.cb({ new: { id: 'm2', duration: null } })
    expect(message).toHaveBeenLastCalledWith({ id: 'm2', duration: null })
    msgs.cb({ new: {} })
    expect(message).toHaveBeenCalledTimes(2)
    convs.cb({ new: {} })
    expect(conversation).toHaveBeenCalledTimes(4)
    stop()
    expect(removed).toHaveLength(1)
  })
})
