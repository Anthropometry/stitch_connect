/**
 * File routes: POST /api/upload (M2 public images; M3 chat files with ?private=1), GET /media/<key>
 * (public images), GET /api/file?m=<message id> (private chat files, participants only, SEC-03),
 * GET /api/file?s=<measurement set id> (a set's file: owner and tailors it is shared with, SEC-05),
 * and the daily clean-up. Nothing about the caller or the file content is logged.
 */
import type { Deps } from '../lib/deps'
import { json } from '../lib/http'
import {
  type Bucket,
  type FileStore,
  KEY_PATTERN,
  PRIVATE_KEY_PATTERN,
  MAX_PRIVATE_BYTES,
  MAX_UPLOAD_BYTES,
  MIME_BY_EXT,
  newKey,
  QUOTA_BYTES,
  readCapped,
  sniffFile,
  sniffImage,
  UPLOADS_PER_HOUR,
} from '../lib/media'
import { stripImageMeta } from '../lib/stripMeta'
import { signedInUser } from './auth'

export interface Media {
  bucket: Bucket
  files: FileStore
  /** sc-private (M3): chat files. Null until the owner creates and binds it. */
  privateBucket?: Bucket | null
}

/**
 * POST /api/upload: the raw file as the body. Public images by default; with ?private=1 a chat
 * photo, PDF or voice note into sc-private. Returns the new file's id and key.
 */
export async function upload(deps: Deps, media: Media, request: Request, url?: URL): Promise<Response> {
  const isPrivate = url?.searchParams.get('private') === '1'
  if (isPrivate && !media.privateBucket) return json(503, { error: 'not_configured' })
  const me = await signedInUser(deps, request)
  if (!me) return json(401, { error: 'signed_out' })

  const max = isPrivate ? MAX_PRIVATE_BYTES : MAX_UPLOAD_BYTES
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > max) return json(413, { error: 'too_large' })
  const body = await readCapped(request, max)
  if (body === 'too_large') return json(413, { error: 'too_large' })
  if (body.byteLength === 0) return json(400, { error: 'empty' })

  // The declared type is ignored: only the file's own first bytes count.
  const mime = isPrivate ? sniffFile(body) : sniffImage(body)
  if (!mime) return json(415, { error: isPrivate ? 'bad_file' : 'not_an_image' })
  // Pictures are stored without location or camera details, public and chat ones alike (finding 4).
  const isImage = mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp'
  const clean = isImage ? stripImageMeta(body, mime) : body
  if (!clean) return json(415, { error: isPrivate ? 'bad_file' : 'not_an_image' })

  const since = new Date(deps.now().getTime() - 3_600_000).toISOString()
  const use = await media.files.usage(me.userId, since)
  if (use.recent >= UPLOADS_PER_HOUR) return json(429, { error: 'rate_limited' })
  if (use.bytes + clean.byteLength > QUOTA_BYTES) return json(413, { error: 'quota' })

  const key = newKey(mime)
  const bucket = isPrivate ? media.privateBucket! : media.bucket
  await bucket.put(key, clean, { httpMetadata: { contentType: mime } })
  try {
    const id = await media.files.insert({ key, ownerId: me.userId, mime, size: clean.byteLength, bucket: isPrivate ? 'sc-private' : 'sc-public' })
    // A private key is never needed by the app (files are fetched by message id).
    return json(200, isPrivate ? { id, mime } : { id, key })
  } catch (e) {
    await bucket.delete([key])
    throw e
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * GET /api/file?m=<message id>: a chat file, only for the two people in the conversation (SEC-03).
 * GET /api/file?s=<set id>: a measurement file, only for its owner and tailors it is shared with now.
 */
export async function privateFile(deps: Deps, media: Media, request: Request, url: URL): Promise<Response> {
  if (!media.privateBucket) return json(503, { error: 'not_configured' })
  const me = await signedInUser(deps, request)
  if (!me) return json(401, { error: 'signed_out' })
  const set = url.searchParams.get('s')
  const id = set ?? url.searchParams.get('m') ?? ''
  if (!UUID.test(id)) return json(404, { error: 'not_found' })
  const file = set !== null ? await media.files.measurementFile(me.userId, id) : await media.files.messageFile(me.userId, id)
  // Same answer for "no such message" and "not yours": nothing to learn by guessing (SEC-03).
  if (!file || !PRIVATE_KEY_PATTERN.test(file.key)) return json(404, { error: 'not_found' })
  const obj = await media.privateBucket.get(file.key)
  if (!obj) return json(404, { error: 'not_found' })
  return new Response(obj.body, {
    status: 200,
    headers: {
      // The type comes from the checked record, never from stored metadata or the request.
      'content-type': file.mime,
      'content-length': String(obj.size),
      'cache-control': 'private, no-store',
      'content-disposition': 'inline',
    },
  })
}

/**
 * GET /media/<key>: a public catalogue image. Cached for an hour only (was a year): a removed piece's
 * photo is deleted by the hourly clean-up, so it stops being served within about two hours (finding 4).
 */
export async function serve(bucket: Bucket, path: string, request: Request, live?: (key: string) => Promise<boolean>): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } })
  }
  const key = path.slice('/media/'.length)
  if (!KEY_PATTERN.test(key)) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } })
  // Only images still in use are served (owner, 2026-12-12); a failed check fails closed.
  if (live && !(await live(key).catch(() => false))) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } })
  const obj = await bucket.get(key)
  if (!obj) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } })
  const headers = {
    // The type comes from the checked extension, never from stored metadata.
    'content-type': MIME_BY_EXT[key.split('.')[1]],
    'content-length': String(obj.size),
    'cache-control': 'public, max-age=3600',
    'content-disposition': 'inline',
    etag: obj.httpEtag,
  }
  if (request.headers.get('if-none-match') === obj.httpEtag) return new Response(null, { status: 304, headers })
  return new Response(request.method === 'HEAD' ? null : obj.body, { status: 200, headers })
}

/** Daily: delete replaced, abandoned and orphaned files from storage, then forget them. */
export async function cleanFiles(media: Media, rounds = 10): Promise<number> {
  let n = 0
  for (let i = 0; i < rounds; i++) {
    const batch = await media.files.toDelete(500)
    if (batch.length === 0) break
    const done: string[] = []
    for (const [name, bucket] of [['sc-public', media.bucket], ['sc-private', media.privateBucket]] as const) {
      const files = batch.filter((f) => (f.bucket ?? 'sc-public') === name)
      // Private files wait until the private bucket is bound; they are never forgotten unremoved.
      if (files.length === 0 || !bucket) continue
      await bucket.delete(files.map((f) => f.key))
      done.push(...files.map((f) => f.id))
    }
    if (done.length === 0) break
    await media.files.forget(done)
    n += done.length
  }
  return n
}
