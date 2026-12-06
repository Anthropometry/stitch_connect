/**
 * M2 file routes (spec §2.1–2.2): POST /api/upload, GET /media/<key>, and the daily clean-up.
 * Nothing about the caller or the file content is logged.
 */
import type { Deps } from '../lib/deps'
import { json } from '../lib/http'
import {
  type Bucket,
  type FileStore,
  KEY_PATTERN,
  MAX_UPLOAD_BYTES,
  MIME_BY_EXT,
  newKey,
  QUOTA_BYTES,
  readCapped,
  sniffImage,
  UPLOADS_PER_HOUR,
} from '../lib/media'
import { signedInUser } from './auth'

export interface Media {
  bucket: Bucket
  files: FileStore
}

/** POST /api/upload: the raw image as the body. Returns the new file's id and key. */
export async function upload(deps: Deps, media: Media, request: Request): Promise<Response> {
  const me = await signedInUser(deps, request)
  if (!me) return json(401, { error: 'signed_out' })

  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES) return json(413, { error: 'too_large' })
  const body = await readCapped(request, MAX_UPLOAD_BYTES)
  if (body === 'too_large') return json(413, { error: 'too_large' })
  if (body.byteLength === 0) return json(400, { error: 'empty' })

  // The declared type is ignored: only the file's own first bytes count.
  const mime = sniffImage(body)
  if (!mime) return json(415, { error: 'not_an_image' })

  const since = new Date(deps.now().getTime() - 3_600_000).toISOString()
  const use = await media.files.usage(me.userId, since)
  if (use.recent >= UPLOADS_PER_HOUR) return json(429, { error: 'rate_limited' })
  if (use.bytes + body.byteLength > QUOTA_BYTES) return json(413, { error: 'quota' })

  const key = newKey(mime)
  await media.bucket.put(key, body, { httpMetadata: { contentType: mime } })
  try {
    const id = await media.files.insert({ key, ownerId: me.userId, mime, size: body.byteLength })
    return json(200, { id, key })
  } catch (e) {
    await media.bucket.delete([key])
    throw e
  }
}

/** GET /media/<key>: a public catalogue image, served with a long cache life. */
export async function serve(bucket: Bucket, path: string, request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } })
  }
  const key = path.slice('/media/'.length)
  if (!KEY_PATTERN.test(key)) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } })
  const obj = await bucket.get(key)
  if (!obj) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } })
  const headers = {
    // The type comes from the checked extension, never from stored metadata.
    'content-type': MIME_BY_EXT[key.split('.')[1]],
    'content-length': String(obj.size),
    'cache-control': 'public, max-age=31536000, immutable',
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
    await media.bucket.delete(batch.map((f) => f.key))
    await media.files.forget(batch.map((f) => f.id))
    n += batch.length
  }
  return n
}
