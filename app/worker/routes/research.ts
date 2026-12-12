/**
 * M5 face-hidden photos (spec §1.7, §2.4; AD-36; SEC-100, SEC-107):
 * POST /api/research-photos?m=<camera set>&view=<front|side|back>, the JPEG as the body.
 * Accepted only for a camera set the caller saved with Keep my photos on, once per view, right after
 * saving. Stored in the private sc-research bucket; nobody reads them through the app.
 * Nothing about the caller or the photo is logged.
 */
import type { Deps } from '../lib/deps'
import { json } from '../lib/http'
import { type Bucket, readCapped, sniffImage } from '../lib/media'
import { stripJpeg } from '../lib/stripMeta'
import { signedInUser } from './auth'

const randomHex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('')

export const MAX_RESEARCH_BYTES = 4 * 1024 * 1024
const VIEWS = ['front', 'side', 'back'] as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export interface ResearchStore {
  allowed(userId: string, setId: string, view: string): Promise<boolean>
  add(p: { userId: string; setId: string; view: string; key: string; bytes: number; faces: number }): Promise<void>
  toDelete(max: number): Promise<{ id: string; key: string }[]>
  forget(ids: string[]): Promise<void>
}

export interface Research {
  /** sc-research. Null until the owner creates and binds it (SETUP.md). */
  bucket: Bucket | null
  store: ResearchStore
}

export async function researchPhoto(deps: Deps, research: Research, request: Request, url: URL): Promise<Response> {
  if (!research.bucket) return json(503, { error: 'not_configured' })
  const me = await signedInUser(deps, request)
  if (!me) return json(401, { error: 'signed_out' })

  const setId = url.searchParams.get('m') ?? ''
  const view = url.searchParams.get('view') ?? ''
  const faces = Number(url.searchParams.get('faces') ?? '0')
  if (!UUID.test(setId) || !(VIEWS as readonly string[]).includes(view) || !Number.isInteger(faces) || faces < 0 || faces > 20)
    return json(400, { error: 'bad_request' })
  if (!(await research.store.allowed(me.userId, setId, view))) return json(403, { error: 'forbidden' })

  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > MAX_RESEARCH_BYTES) return json(413, { error: 'too_large' })
  const body = await readCapped(request, MAX_RESEARCH_BYTES)
  if (body === 'too_large') return json(413, { error: 'too_large' })
  // JPEG only, by the file's own first bytes (the face-hiding step makes a fresh JPEG).
  if (body.byteLength === 0 || sniffImage(body) !== 'image/jpeg') return json(415, { error: 'not_a_jpeg' })
  // Stored without location or camera details, whatever the phone sent (security review, finding 2).
  const clean = stripJpeg(body)
  if (!clean) return json(415, { error: 'not_a_jpeg' })

  // A fresh name for every attempt: if two uploads of the same view overlap, the one the database
  // refuses removes only its own file, never the accepted one (security review 2026-12-11, finding 5).
  const key = `research/${setId}/${view}-${randomHex(8)}.jpg`
  await research.bucket.put(key, clean, { httpMetadata: { contentType: 'image/jpeg' } })
  try {
    await research.store.add({ userId: me.userId, setId, view, key, bytes: clean.byteLength, faces })
  } catch {
    // Refused at the last moment (for example a second upload of the same view): remove the file again.
    await research.bucket.delete([key])
    return json(403, { error: 'forbidden' })
  }
  return json(201, { ok: true })
}

/** Daily: delete the photos of people whose account or walk-in record is gone (Privacy Policy §5). */
export async function cleanResearch(research: Research, rounds = 10): Promise<number> {
  if (!research.bucket) return 0
  let n = 0
  for (let i = 0; i < rounds; i++) {
    const batch = await research.store.toDelete(500)
    if (batch.length === 0) break
    await research.bucket.delete(batch.map((b) => b.key))
    await research.store.forget(batch.map((b) => b.id))
    n += batch.length
  }
  return n
}
