/**
 * M3 chat helpers for the Worker (spec §2.2–2.3, AD-19): reading a message for translation, the
 * translation cache, the daily AI allowance per person, and the Workers AI translator.
 * Message text is never logged.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export type Lang = 'en' | 'fr'

export interface ChatStore {
  /** A text message `userId` may read, with its language and the reader's chat language. */
  messageForReader(userId: string, messageId: string): Promise<{ body: string; from: Lang; to: Lang } | null>
  cacheGet(hash: string): Promise<string | null>
  cachePut(hash: string, result: string): Promise<void>
  /** Counts one AI use today; false once the person has reached `limit`. */
  useAi(userId: string, limit: number): Promise<boolean>
}

/** Translates text; throws when the model fails or the free allowance is used up. */
export type Translator = (text: string, from: Lang, to: Lang) => Promise<string>

/** Translations per person per day (SEC-62). A busy conversation uses far fewer. */
export const TRANSLATIONS_PER_DAY = 300

/** Cache key: SHA-256 of "from|to|text", hex. The database computes the same to purge on delete. */
export async function translationKey(from: Lang, to: Lang, text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${from}|${to}|${text}`))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function supabaseChat(db: SupabaseClient): ChatStore {
  const ok = <T>(res: { data: T; error: unknown }, what: string): T => {
    if (res.error) throw new Error(`supabase: ${what} failed`)
    return res.data
  }
  return {
    async messageForReader(userId, messageId) {
      const rows = ok(await db.rpc('message_for_reader', { p_user: userId, p_message: messageId }), 'messageForReader') as {
        body: string
        from_lang: Lang
        to_lang: Lang
      }[]
      const r = rows[0]
      return r ? { body: r.body, from: r.from_lang, to: r.to_lang } : null
    },
    async cacheGet(hash) {
      const rows = ok(await db.from('translations').select('result').eq('hash', hash).limit(1), 'cacheGet') as { result: string }[]
      return rows[0]?.result ?? null
    },
    async cachePut(hash, result) {
      ok(await db.from('translations').upsert({ hash, result }), 'cachePut')
    },
    async useAi(userId, limit) {
      return ok(await db.rpc('use_ai', { p_user: userId, p_limit: limit }), 'useAi') as boolean
    },
  }
}

/** The part of the Workers AI binding we use. */
export interface AiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>
}

/** Meta's open M2M100 model on Workers AI (owner, M3 Q1), EN↔FR. */
export const TRANSLATION_MODEL = '@cf/meta/m2m100-1.2b'

export function workersAiTranslator(ai: AiBinding): Translator {
  return async (text, from, to) => {
    const out = (await ai.run(TRANSLATION_MODEL, { text, source_lang: from, target_lang: to })) as { translated_text?: unknown }
    const result = typeof out?.translated_text === 'string' ? out.translated_text.trim() : ''
    if (!result) throw new Error('translation failed')
    return result.slice(0, 8000)
  }
}
