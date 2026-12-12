/** Small HTTP helpers shared by all /api routes. Responses never echo personal data. */
import { readCapped } from './media'

/** Largest request body any /api route accepts in M0 (uploads get their own limits later). */
export const MAX_BODY_BYTES = 64 * 1024

export const json = (status: number, body: unknown, extra: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  })

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * SEC-23: state-changing requests must come from our own origin. Browsers always send Origin on
 * cross-site POSTs; a missing Origin (non-browser client) is allowed and handled by auth later.
 */
export function isForeignOrigin(request: Request, url: URL): boolean {
  if (SAFE_METHODS.has(request.method)) return false
  const origin = request.headers.get('origin')
  return origin !== null && origin !== url.origin
}

/** True when the declared body size is over the limit (SEC-62). */
export function isTooLarge(request: Request, limit = MAX_BODY_BYTES): boolean {
  const length = Number(request.headers.get('content-length') ?? '0')
  return Number.isFinite(length) && length > limit
}

/**
 * Reads a JSON object body: JSON content type only, at most `limit` bytes counted while reading (a body
 * sent without a declared size is capped too, security review 2026-12-11, finding 5). A Response is a refusal.
 */
export async function readJsonBody(request: Request, limit = MAX_BODY_BYTES): Promise<Record<string, unknown> | Response> {
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim()
  if (type !== 'application/json') return json(415, { error: 'unsupported_type' })
  const raw = await readCapped(request, limit)
  if (raw === 'too_large') return json(413, { error: 'too_large' })
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(raw))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json(400, { error: 'bad_request' })
    return parsed as Record<string, unknown>
  } catch {
    return json(400, { error: 'bad_request' })
  }
}
