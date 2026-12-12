/**
 * Files (M2 spec §2.1, M3 spec §2.2, AD-14, F9, F13): type check by magic bytes, random keys,
 * and the small interfaces the upload, media and clean-up code use (fakes in worker/test).
 * Public catalogue images go to sc-public; chat photos, PDFs and voice notes to sc-private.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp'
export type FileMime = ImageMime | 'application/pdf' | 'audio/webm' | 'audio/ogg' | 'audio/mp4'
export type BucketName = 'sc-public' | 'sc-private'

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024
/** Chat files: 15 MB (owner, M3 Q3). */
export const MAX_PRIVATE_BYTES = 15 * 1024 * 1024
export const QUOTA_BYTES = 200 * 1024 * 1024 // per person (SEC-63)
export const UPLOADS_PER_HOUR = 20
export const KEY_PATTERN = /^[a-z0-9]{32}\.(jpg|png|webp)$/

export const PRIVATE_KEY_PATTERN = /^[a-z0-9]{32}\.(jpg|png|webp|pdf|webm|ogg|m4a)$/

const EXT: Record<FileMime, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
}
export const MIME_BY_EXT: Record<string, ImageMime> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

/** The real type of an image from its first bytes; null for anything else (SVG, HTML, PDF…). */
export function sniffImage(b: Uint8Array): ImageMime | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (b.length >= 8 && png.every((v, i) => b[i] === v)) return 'image/png'
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to))
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  return null
}

/**
 * The real type of a chat file from its first bytes: an image, a PDF, or a voice note (WebM, Ogg,
 * or MP4/M4A as iPhones record). Null for anything else (HTML, SVG, scripts, archives…).
 */
export function sniffFile(b: Uint8Array): FileMime | null {
  const image = sniffImage(b)
  if (image) return image
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to))
  if (b.length >= 5 && ascii(0, 5) === '%PDF-') return 'application/pdf'
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm'
  if (b.length >= 4 && ascii(0, 4) === 'OggS') return 'audio/ogg'
  if (b.length >= 12 && ascii(4, 8) === 'ftyp') return 'audio/mp4'
  return null
}

/** A random, unguessable object name: 32 hex characters and the extension. */
export function newKey(mime: FileMime): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return [...bytes].map((x) => x.toString(16).padStart(2, '0')).join('') + '.' + EXT[mime]
}

/** Reads a request body, giving up as soon as it passes `max` bytes. */
export async function readCapped(request: Request, max: number): Promise<Uint8Array | 'too_large'> {
  if (!request.body) return new Uint8Array()
  const reader = request.body.getReader()
  const parts: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await reader.cancel()
      return 'too_large'
    }
    parts.push(value)
  }
  const out = new Uint8Array(total)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.byteLength
  }
  return out
}

/** The part of an R2 bucket the Worker uses. */
export interface Bucket {
  put(key: string, body: Uint8Array, options: { httpMetadata: { contentType: string } }): Promise<unknown>
  get(key: string): Promise<{ body: ReadableStream; size: number; httpEtag: string } | null>
  delete(keys: string[]): Promise<void>
}

export interface FileStore {
  usage(ownerId: string, sinceIso: string): Promise<{ bytes: number; recent: number }>
  insert(f: { key: string; ownerId: string; mime: FileMime; size: number; bucket?: BucketName }): Promise<string>
  toDelete(max: number): Promise<{ id: string; key: string; bucket?: BucketName }[]>
  forget(ids: string[]): Promise<void>
  /** A message's private file, only if `userId` takes part in its conversation (SEC-03). */
  messageFile(userId: string, messageId: string): Promise<{ key: string; mime: FileMime } | null>
  /** A measurement set's file, only for its owner, the tailor who took it, or one it is shared with (SEC-05). */
  measurementFile(userId: string, measurementId: string): Promise<{ key: string; mime: FileMime } | null>
  /** A public image still in use: attached, not replaced or removed, owner not suspended. */
  publicLive(key: string): Promise<boolean>
}

export function supabaseFiles(db: SupabaseClient): FileStore {
  const ok = <T>(res: { data: T; error: unknown }, what: string): T => {
    if (res.error) throw new Error(`supabase: ${what} failed`)
    return res.data
  }
  return {
    async publicLive(key) {
      return (ok(await db.rpc('public_file_live', { p_key: key }), 'publicLive') as boolean) === true
    },
    async usage(ownerId, sinceIso) {
      const rows = ok(await db.rpc('file_usage', { p_owner: ownerId, p_since: sinceIso }), 'usage') as { bytes: number; recent: number }[]
      return { bytes: Number(rows[0]?.bytes ?? 0), recent: Number(rows[0]?.recent ?? 0) }
    },
    async insert(f) {
      const row = ok(
        await db
          .from('files')
          .insert({ key: f.key, owner_id: f.ownerId, mime: f.mime, size: f.size, bucket: f.bucket ?? 'sc-public' })
          .select('id')
          .single(),
        'insert',
      ) as { id: string }
      return row.id
    },
    async toDelete(max) {
      return ok(await db.rpc('files_to_delete', { max_rows: max }), 'toDelete') as { id: string; key: string; bucket: BucketName }[]
    },
    async messageFile(userId, messageId) {
      const rows = ok(await db.rpc('message_file', { p_user: userId, p_message: messageId }), 'messageFile') as {
        key: string
        mime: FileMime
      }[]
      return rows[0] ?? null
    },
    async measurementFile(userId, measurementId) {
      const rows = ok(await db.rpc('measurement_file', { p_user: userId, p_measurement: measurementId }), 'measurementFile') as {
        key: string
        mime: FileMime
      }[]
      return rows[0] ?? null
    },
    async forget(ids) {
      ok(await db.rpc('forget_files', { ids }), 'forget')
    },
  }
}
