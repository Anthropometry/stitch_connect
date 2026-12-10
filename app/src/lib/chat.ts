/**
 * M3 chat data (spec §1–2): conversations and messages go straight to Supabase under RLS through
 * the database functions; files and translation go through the Worker. Live updates come from
 * Supabase Realtime, which only delivers rows the person may read.
 */
import { api, ApiError } from './api'
import { supabase } from './supabase'

export type Role = 'client' | 'tailor'
export type Kind = 'text' | 'photo' | 'pdf' | 'voice' | 'system' | 'measurement'

export interface Conversation {
  id: string
  other_id: string | null
  other_name: string
  other_workshop: string
  other_avatar_key: string | null
  other_tone: string
  other_lang: 'en' | 'fr'
  other_deleted: boolean
  other_shared: boolean
  i_shared: boolean
  other_has_phone: boolean
  last_at: string
  last_kind: Kind | null
  last_body: string | null
  last_mine: boolean | null
  last_deleted: boolean | null
  unread: boolean
  archived: boolean
}

export interface Message {
  id: string
  conversation_id: string
  sender_id: string | null
  kind: Kind
  body: string
  lang: 'en' | 'fr'
  file_name: string
  file_size: number | null
  duration: number | null
  piece_id: string | null
  measurement_id?: string | null
  created_at: string
  deleted_at: string | null
}

const fail = (error: { message?: string; code?: string } | null) => {
  if (!error) return
  const m = error.message ?? ''
  if (/too many new conversations/.test(m)) throw new ApiError('chat_limit')
  if (/too many messages/.test(m)) throw new ApiError('rate')
  if (/counterpart deleted/.test(m)) throw new ApiError('counterpart_deleted')
  if (/blocked/.test(m)) throw new ApiError('blocked')
  if (/too late to delete/.test(m)) throw new ApiError('too_late')
  throw new ApiError('server_error')
}

/** The name to show for the other person: workshop for tailors, else their name. */
export const titleOf = (c: Pick<Conversation, 'other_workshop' | 'other_name'>) => c.other_workshop || c.other_name

export async function startConversation(tailorId: string): Promise<string> {
  const { data, error } = await supabase.rpc('start_conversation', { p_tailor: tailorId })
  fail(error)
  return data as string
}

export async function listConversations(role: Role, id?: string): Promise<Conversation[]> {
  const { data, error } = await supabase.rpc('my_conversations', { p_role: role, p_id: id ?? null })
  fail(error)
  return (data ?? []) as Conversation[]
}

export async function fetchMessages(conversationId: string): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages')
    .select('id, conversation_id, sender_id, kind, body, lang, file_name, file_size, duration, piece_id, measurement_id, created_at, deleted_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(2000)
  fail(error)
  return ((data ?? []) as Message[]).map((m) => ({ ...m, duration: m.duration === null ? null : Number(m.duration) }))
}

export async function sendMessage(
  conversationId: string,
  m: { kind: Exclude<Kind, 'system' | 'measurement'>; body?: string; fileId?: string; fileName?: string; duration?: number; pieceId?: string | null },
): Promise<string> {
  const { data, error } = await supabase.rpc('send_message', {
    p_conversation: conversationId,
    p_kind: m.kind,
    p_body: m.body ?? '',
    p_file: m.fileId ?? null,
    p_file_name: m.fileName ?? null,
    p_duration: m.duration ?? null,
    p_piece: m.pieceId ?? null,
  })
  fail(error)
  return data as string
}

const call = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args)
  fail(error)
  return data as unknown
}

export const deleteMessage = (id: string) => call('delete_message', { p_message: id }).then(() => undefined)
export const markRead = (id: string) => call('mark_read', { p_conversation: id }).then(() => undefined)
export const setArchived = (id: string, archived: boolean) =>
  call('set_archived', { p_conversation: id, p_archived: archived }).then(() => undefined)
export const sharePhone = (id: string, on: boolean) => call('share_phone', { p_conversation: id, p_on: on }).then(() => undefined)
export const otherPhone = (id: string) => call('other_phone', { p_conversation: id }).then((p) => (p as string | null) ?? '')
export const recommendTailor = (id: string) => call('recommend_tailor', { p_tailor: id }).then(() => undefined)
export const searchMessages = (role: Role, q: string) =>
  call('search_messages', { p_role: role, q }).then((ids) => new Set((ids as string[] | null) ?? []))

/** A message can be deleted for everyone up to 2 days after sending (owner, M3 Q4). */
export const DELETE_WINDOW_MS = 2 * 24 * 3600 * 1000
export const canDelete = (m: Message, me: string, now = Date.now()) =>
  m.sender_id === me && m.kind !== 'system' && !m.deleted_at && now - new Date(m.created_at).getTime() < DELETE_WINDOW_MS

/** Voice notes: at least 0.8 s (prototype), at most 5 minutes (owner, M3 Q3). */
export const VOICE_MIN_S = 0.8
export const VOICE_MAX_S = 300

// ---------- files ----------

/** Uploads a chat photo, PDF or voice note to the private bucket. Returns the file id. */
export async function uploadChatFile(blob: Blob, accessToken: string): Promise<string> {
  let res: Response
  try {
    res = await fetch('/api/upload?private=1', {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': blob.type || 'application/octet-stream' },
      body: blob,
    })
  } catch {
    throw new ApiError('network')
  }
  const data = (await res.json().catch(() => null)) as { id?: string; error?: string } | null
  if (!res.ok || !data?.id) throw new ApiError(data?.error || 'server_error')
  return data.id
}

const fileUrls = new Map<string, Promise<string>>()
/**
 * A message's file as a local object URL, downloaded once with the person's session (no shareable
 * link exists, D6). Kept for the life of the page.
 */
export function fileUrl(messageId: string, accessToken: string): Promise<string> {
  let p = fileUrls.get(messageId)
  if (!p) {
    p = fetch(`/api/file?m=${encodeURIComponent(messageId)}`, { headers: { authorization: `Bearer ${accessToken}` } })
      .then(async (res) => {
        if (!res.ok) throw new ApiError(res.status === 404 ? 'file_gone' : 'server_error')
        return URL.createObjectURL(await res.blob())
      })
      .catch((e) => {
        fileUrls.delete(messageId)
        throw e instanceof ApiError ? e : new ApiError('network')
      })
    fileUrls.set(messageId, p)
  }
  return p
}

// ---------- translation (AD-19) ----------

const translations = new Map<string, Promise<string>>()
/** The message in the reader's chat language; cached for the life of the page. */
export function translateMessage(messageId: string, accessToken: string): Promise<string> {
  let p = translations.get(messageId)
  if (!p) {
    p = api<{ text: string }>('translate', { message: messageId }, accessToken)
      .then((r) => r.text)
      .catch((e) => {
        translations.delete(messageId)
        throw e
      })
    translations.set(messageId, p)
  }
  return p
}

// ---------- live updates (F12) ----------

/**
 * Calls back on every new or changed message and conversation the person may read. Returns a
 * function that stops listening.
 */
export function onChatChanges(handlers: { message?: (m: Message) => void; conversation?: () => void }): () => void {
  const channel = supabase
    .channel('chat-' + Math.random().toString(36).slice(2))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, (p) => {
      const row = p.new as Message
      if (row && row.id) handlers.message?.({ ...row, duration: row.duration === null ? null : Number(row.duration) })
      handlers.conversation?.()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, () => handlers.conversation?.())
    .subscribe()
  return () => {
    void supabase.removeChannel(channel)
  }
}

/** "1.2 MB", "340 KB". */
export function sizeOf(bytes: number | null): string {
  if (!bytes) return ''
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** "0:07", "4:59". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
