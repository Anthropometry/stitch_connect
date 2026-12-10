/**
 * M8 Body M files (AD-47): GET /models/anthro/r4/<file> from the private R2 bucket sc-models. Only the four
 * files the app uses are served (allow-list); read-only; a download that broke off resumes with
 * `Range: bytes=<from>-` (T-BM-09). Off when BODYM_ALLOWED is not "on" (F41, AD-29: non-commercial use).
 * The app checks every byte against MANIFEST.json, whose SHA-256 is built into the app (SEC-70).
 */

export interface ModelObject {
  size: number
  httpEtag: string
  body: ReadableStream | null
}
export interface ModelBucket {
  get(key: string, options?: { range?: { offset: number } }): Promise<ModelObject | null>
}

export const MODEL_PREFIX = '/models/anthro/'
const VERSION = 'r4'
export const BODYM_FILES: Readonly<Record<string, string>> = {
  'MANIFEST.json': 'application/json',
  'model_config.json': 'application/json',
  'bodym_r4.fp16.onnx': 'application/octet-stream',
  'segmenter.fp16.onnx': 'application/octet-stream',
}

const notFound = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } })

export async function serveModel(bucket: ModelBucket | null, allowed: boolean, path: string, request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } })
  if (!allowed || !bucket) return notFound()
  const [version, name, ...rest] = path.slice(MODEL_PREFIX.length).split('/')
  if (version !== VERSION || rest.length || !name || !Object.hasOwn(BODYM_FILES, name)) return notFound()

  // Only "bytes=<from>-" is accepted: enough to resume, nothing else to parse.
  const range = request.headers.get('range')
  const m = range ? /^bytes=(\d{1,10})-$/.exec(range) : null
  if (range && !m) return new Response(null, { status: 416 })
  const from = m ? Number(m[1]) : 0

  const obj = await bucket.get(`anthro/${VERSION}/${name}`, from ? { range: { offset: from } } : undefined)
  if (!obj) return notFound()
  if (from >= obj.size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${obj.size}` } })
  const headers: Record<string, string> = {
    'content-type': BODYM_FILES[name],
    'content-length': String(obj.size - from),
    // A new model version is a new folder, so a file never changes at its address.
    'cache-control': 'public, max-age=31536000, immutable',
    'accept-ranges': 'bytes',
    etag: obj.httpEtag,
  }
  if (from) headers['content-range'] = `bytes ${from}-${obj.size - 1}/${obj.size}`
  if (!from && request.headers.get('if-none-match') === obj.httpEtag) return new Response(null, { status: 304, headers })
  return new Response(request.method === 'HEAD' ? null : obj.body, { status: from ? 206 : 200, headers })
}
