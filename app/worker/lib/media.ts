/**
 * Public catalogue images (M2 spec §2.1, AD-14, F9): type check by magic bytes, random keys,
 * and the small interfaces the upload, media and clean-up code use (fakes in worker/test).
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp'

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024
export const QUOTA_BYTES = 200 * 1024 * 1024 // per person (SEC-63)
export const UPLOADS_PER_HOUR = 20
export const KEY_PATTERN = /^[a-z0-9]{32}\.(jpg|png|webp)$/

const EXT: Record<ImageMime, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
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

/** A random, unguessable object name: 32 hex characters and the extension. */
export function newKey(mime: ImageMime): string {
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
  insert(f: { key: string; ownerId: string; mime: ImageMime; size: number }): Promise<string>
  toDelete(max: number): Promise<{ id: string; key: string }[]>
  forget(ids: string[]): Promise<void>
}

export function supabaseFiles(db: SupabaseClient): FileStore {
  const ok = <T>(res: { data: T; error: unknown }, what: string): T => {
    if (res.error) throw new Error(`supabase: ${what} failed`)
    return res.data
  }
  return {
    async usage(ownerId, sinceIso) {
      const rows = ok(await db.rpc('file_usage', { p_owner: ownerId, p_since: sinceIso }), 'usage') as { bytes: number; recent: number }[]
      return { bytes: Number(rows[0]?.bytes ?? 0), recent: Number(rows[0]?.recent ?? 0) }
    },
    async insert(f) {
      const row = ok(
        await db.from('files').insert({ key: f.key, owner_id: f.ownerId, mime: f.mime, size: f.size }).select('id').single(),
        'insert',
      ) as { id: string }
      return row.id
    },
    async toDelete(max) {
      return ok(await db.rpc('files_to_delete', { max_rows: max }), 'toDelete') as { id: string; key: string }[]
    },
    async forget(ids) {
      ok(await db.rpc('forget_files', { ids }), 'forget')
    },
  }
}
