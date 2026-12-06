/** M3 translation route (T-F-15 with a mocked model, T-SEC-62 daily cap). */
import { beforeEach, describe, expect, it } from 'vitest'
import { type Env, handleApi } from '../index'
import { type ChatStore, type Lang, translationKey, TRANSLATIONS_PER_DAY, workersAiTranslator } from '../lib/chat'
import { fakeDeps } from '../test/fakes'
import type { Chat } from './chat'

const ORIGIN = 'https://stitch-connect.example.workers.dev'
const MSG = '11111111-1111-4111-8111-111111111111'

class MemChat implements ChatStore {
  messages = new Map<string, { users: string[]; body: string; from: Lang; to: Lang }>()
  cache = new Map<string, string>()
  uses = 0
  async messageForReader(userId: string, id: string) {
    const m = this.messages.get(id)
    return m && m.users.includes(userId) ? { body: m.body, from: m.from, to: m.to } : null
  }
  async cacheGet(hash: string) {
    return this.cache.get(hash) ?? null
  }
  async cachePut(hash: string, result: string) {
    this.cache.set(hash, result)
  }
  async useAi(_u: string, limit: number) {
    this.uses += 1
    return this.uses <= limit
  }
}

let f: ReturnType<typeof fakeDeps>
let store: MemChat
let calls: string[]
let chat: Chat
let token: string
let userId: string

beforeEach(async () => {
  f = fakeDeps()
  store = new MemChat()
  calls = []
  chat = {
    store,
    translate: async (text, from, to) => {
      calls.push(`${from}>${to}:${text}`)
      return `[${to}] ${text}`
    },
  }
  userId = await f.auth.createUser('c@x', 'pw')
  token = (await f.auth.signIn('c@x', 'pw'))!.session.access_token
  store.messages.set(MSG, { users: [userId], body: 'Bonjour, je peux le faire.', from: 'fr', to: 'en' })
})

const translate = (body: unknown, bearer = token, c: Chat | null = chat) =>
  handleApi(
    new Request(`${ORIGIN}/api/translate`, {
      method: 'POST',
      headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify(body),
    }),
    {} as Env,
    f.deps,
    () => {},
    null,
    c,
  )

describe('POST /api/translate', () => {
  it('translates into the reader language, then serves the same text from the cache', async () => {
    expect(await (await translate({ message: MSG })).json()).toEqual({ text: '[en] Bonjour, je peux le faire.', from: 'fr' })
    expect(await (await translate({ message: MSG })).json()).toEqual({ text: '[en] Bonjour, je peux le faire.', from: 'fr' })
    expect(calls).toHaveLength(1)
    expect(store.cache.has(await translationKey('fr', 'en', 'Bonjour, je peux le faire.'))).toBe(true)
  })

  it('same language: the original, no model call', async () => {
    store.messages.get(MSG)!.to = 'fr'
    expect(await (await translate({ message: MSG })).json()).toEqual({ text: 'Bonjour, je peux le faire.', from: 'fr' })
    expect(calls).toHaveLength(0)
  })

  it('DENY: signed out, not a participant, or a bad id', async () => {
    expect((await translate({ message: MSG }, 'nope')).status).toBe(401)
    store.messages.get(MSG)!.users = ['someone-else']
    expect((await translate({ message: MSG })).status).toBe(404)
    expect((await translate({ message: 'x' })).status).toBe(404)
    expect(calls).toHaveLength(0)
  })

  it(`DENY (T-SEC-62): more than ${TRANSLATIONS_PER_DAY} new translations a day`, async () => {
    store.uses = TRANSLATIONS_PER_DAY
    expect(await (await translate({ message: MSG })).json()).toEqual({ error: 'ai_limit' })
    expect(calls).toHaveLength(0)
  })

  it('a failing model gives translate_failed (the app shows the original); nothing is cached', async () => {
    chat.translate = async () => {
      throw new Error('allowance used up')
    }
    expect((await translate({ message: MSG })).status).toBe(502)
    expect(store.cache.size).toBe(0)
  })

  it('answers 503 until configured', async () => {
    expect((await translate({ message: MSG }, token, null)).status).toBe(503)
    chat.translate = null
    expect((await translate({ message: MSG })).status).toBe(503)
  })
})

describe('Workers AI translator', () => {
  it('sends the model the text and both languages, and trims the answer', async () => {
    const seen: unknown[] = []
    const t = workersAiTranslator({ run: async (model, input) => (seen.push([model, input]), { translated_text: ' Hello ' }) })
    expect(await t('Bonjour', 'fr', 'en')).toBe('Hello')
    expect(seen).toEqual([['@cf/meta/m2m100-1.2b', { text: 'Bonjour', source_lang: 'fr', target_lang: 'en' }]])
  })
  it('throws on an empty or odd answer', async () => {
    await expect(workersAiTranslator({ run: async () => ({}) })('x', 'en', 'fr')).rejects.toThrow()
  })
})
