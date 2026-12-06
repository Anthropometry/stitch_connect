/**
 * M3 chat routes (spec §2.2): POST /api/translate. Conversations and messages themselves go
 * straight to Supabase under RLS; only what needs the server key or Workers AI is here.
 */
import type { Deps } from '../lib/deps'
import { json } from '../lib/http'
import { type ChatStore, TRANSLATIONS_PER_DAY, type Translator, translationKey } from '../lib/chat'
import { signedInUser } from './auth'

export interface Chat {
  store: ChatStore
  translate: Translator | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * POST /api/translate { message }: the message in the reader's chat language (AD-19). Served from
 * the cache when the same text was translated before; otherwise counted against the reader's daily
 * allowance. When the model fails, the app shows the original with a note.
 */
export async function translate(deps: Deps, chat: Chat, request: Request, b: Record<string, unknown>): Promise<Response> {
  const me = await signedInUser(deps, request)
  if (!me) return json(401, { error: 'signed_out' })
  const id = typeof b.message === 'string' ? b.message : ''
  if (!UUID.test(id)) return json(404, { error: 'not_found' })
  const msg = await chat.store.messageForReader(me.userId, id)
  if (!msg || !msg.body) return json(404, { error: 'not_found' })
  if (msg.from === msg.to) return json(200, { text: msg.body, from: msg.from })

  const hash = await translationKey(msg.from, msg.to, msg.body)
  const cached = await chat.store.cacheGet(hash)
  if (cached) return json(200, { text: cached, from: msg.from })

  if (!chat.translate) return json(503, { error: 'not_configured' })
  if (!(await chat.store.useAi(me.userId, TRANSLATIONS_PER_DAY))) return json(429, { error: 'ai_limit' })
  let text: string
  try {
    text = await chat.translate(msg.body, msg.from, msg.to)
  } catch {
    return json(502, { error: 'translate_failed' })
  }
  await chat.store.cachePut(hash, text)
  return json(200, { text, from: msg.from })
}
