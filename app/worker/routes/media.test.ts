/**
 * M2 upload, media and clean-up (T-SEC-52 upload corpus, T-SEC-63 quota, bucket not listable), and
 * M3 private chat files (T-SEC-03: participants only; T-SEC-52 with PDFs and voice notes).
 */
import { beforeEach, describe, expect, it } from 'vitest'
import worker, { type Env, handleApi } from '../index'
import { type Bucket, type FileMime, type FileStore, MAX_PRIVATE_BYTES, MAX_UPLOAD_BYTES, QUOTA_BYTES, sniffFile, sniffImage } from '../lib/media'
import { fakeDeps } from '../test/fakes'
import { cleanFiles, type Media, serve } from './media'
import { JPEG, PNG, WEBP } from '../test/images'

const ORIGIN = 'https://stitch-connect.example.workers.dev'

class MemBucket implements Bucket {
  objects = new Map<string, { body: Uint8Array; type: string }>()
  async put(key: string, body: Uint8Array, o: { httpMetadata: { contentType: string } }) {
    this.objects.set(key, { body, type: o.httpMetadata.contentType })
  }
  async get(key: string) {
    const o = this.objects.get(key)
    return o ? { body: new Blob([o.body as Uint8Array<ArrayBuffer>]).stream(), size: o.body.byteLength, httpEtag: `"${key}"` } : null
  }
  async delete(keys: string[]) {
    for (const k of keys) this.objects.delete(k)
  }
}

class MemFiles implements FileStore {
  rows: { id: string; key: string; owner: string; size: number; at: string; dead?: boolean; bucket?: string; mime?: string }[] = []
  /** message id → who may read its file, and which file (stands in for the database check). */
  access = new Map<string, { users: string[]; fileId: string }>()
  /** measurement set id → who may read its file now (owner, active shares). */
  sets = new Map<string, { users: string[]; fileId: string }>()
  failInsert = false
  constructor(private clock: () => Date) {}
  async usage(owner: string, since: string) {
    const mine = this.rows.filter((r) => r.owner === owner)
    return { bytes: mine.reduce((a, r) => a + r.size, 0), recent: mine.filter((r) => r.at > since).length }
  }
  async insert(f: { key: string; ownerId: string; size: number; bucket?: string; mime: string }) {
    if (this.failInsert) throw new Error('db down')
    const id = crypto.randomUUID()
    this.rows.push({ id, key: f.key, owner: f.ownerId, size: f.size, at: this.clock().toISOString(), bucket: f.bucket, mime: f.mime })
    return id
  }
  async toDelete(max: number) {
    return this.rows
      .filter((r) => r.dead)
      .slice(0, max)
      .map((r) => ({ id: r.id, key: r.key, bucket: (r.bucket ?? 'sc-public') as 'sc-public' | 'sc-private' }))
  }
  async messageFile(userId: string, messageId: string) {
    const a = this.access.get(messageId)
    const row = a && a.users.includes(userId) ? this.rows.find((r) => r.id === a.fileId) : undefined
    return row ? { key: row.key, mime: row.mime as FileMime } : null
  }
  async measurementFile(userId: string, setId: string) {
    const a = this.sets.get(setId)
    const row = a && a.users.includes(userId) ? this.rows.find((r) => r.id === a.fileId) : undefined
    return row ? { key: row.key, mime: row.mime as FileMime } : null
  }
  /** Keys still in use (stands in for the database check). */
  live = new Set<string>()
  async publicLive(key: string) {
    return this.live.has(key)
  }
  async forget(ids: string[]) {
    this.rows = this.rows.filter((r) => !ids.includes(r.id))
  }
}

const text = (s: string) => new TextEncoder().encode(s)

let f: ReturnType<typeof fakeDeps>
let media: Media & { bucket: MemBucket; files: MemFiles; privateBucket: MemBucket }
let token: string
let userId: string

beforeEach(async () => {
  f = fakeDeps()
  media = { bucket: new MemBucket(), files: new MemFiles(f.deps.now), privateBucket: new MemBucket() }
  userId = await f.auth.createUser('t@x', 'pw')
  token = (await f.auth.signIn('t@x', 'pw'))!.session.access_token
})

const upload = (body: BodyInit | null, headers: Record<string, string> = {}) =>
  handleApi(
    new Request(`${ORIGIN}/api/upload`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'image/jpeg', origin: ORIGIN, ...headers },
      body,
    }),
    { SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '' } as Env,
    f.deps,
    () => {},
    media,
  )

describe('magic bytes', () => {
  it('recognises JPEG, PNG and WebP only', () => {
    expect(sniffImage(JPEG)).toBe('image/jpeg')
    expect(sniffImage(PNG)).toBe('image/png')
    expect(sniffImage(WEBP)).toBe('image/webp')
    expect(sniffImage(text('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull()
    expect(sniffImage(text('GIF89a'))).toBeNull()
    expect(sniffImage(text('%PDF-1.7'))).toBeNull()
    expect(sniffImage(new Uint8Array([0xff, 0xd8]))).toBeNull()
  })
})

describe('POST /api/upload', () => {
  it('DENY: signed-out callers', async () => {
    token = 'nope'
    expect((await upload(JPEG)).status).toBe(401)
    expect(media.bucket.objects.size).toBe(0)
  })

  it('DENY: an SVG, and an HTML file sent as a JPEG (T-SEC-52)', async () => {
    const svg = await upload(text('<svg onload="alert(1)"/>'), { 'content-type': 'image/svg+xml' })
    const html = await upload(text('<html><script>alert(1)</script>'), { 'content-type': 'image/jpeg' })
    expect([svg.status, html.status]).toEqual([415, 415])
    expect(media.bucket.objects.size).toBe(0)
  })

  it('DENY: a 9 MB image, whether or not its size is declared', async () => {
    const big = new Uint8Array(9 * 1024 * 1024)
    big.set(JPEG)
    expect((await upload(big)).status).toBe(413)
    const stream = new Response(big).body
    const res = await handleApi(
      new Request(`${ORIGIN}/api/upload`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, origin: ORIGIN },
        body: stream,
        duplex: 'half',
      } as RequestInit),
      {} as Env,
      f.deps,
      () => {},
      media,
    )
    expect(res.status).toBe(413)
    expect(media.bucket.objects.size).toBe(0)
  })

  it('DENY: an empty body', async () => {
    expect((await upload(new Uint8Array())).status).toBe(400)
  })

  it('DENY: more than 20 uploads an hour', async () => {
    for (let i = 0; i < 20; i++) expect((await upload(JPEG)).status).toBe(200)
    expect((await upload(JPEG)).status).toBe(429)
    f.advance(3_600_001)
    expect((await upload(JPEG)).status).toBe(200)
  })

  it('DENY: going over the 200 MB quota (T-SEC-63)', async () => {
    media.files.rows.push({ id: 'old', key: 'k', owner: userId, size: QUOTA_BYTES - 5, at: '2000-01-01' })
    expect(await (await upload(JPEG)).json()).toEqual({ error: 'quota' })
  })

  it('DENY: other sites cannot upload (SEC-23)', async () => {
    expect((await upload(JPEG, { origin: 'https://evil.example' })).status).toBe(403)
  })

  it('stores a JPEG, PNG and WebP under random keys, typed by content', async () => {
    const bodies = [JPEG, PNG, WEBP]
    const out = []
    for (const b of bodies) out.push((await (await upload(b, { 'content-type': 'text/html' })).json()) as { id: string; key: string })
    expect(out.map((o) => o.key.split('.')[1])).toEqual(['jpg', 'png', 'webp'])
    for (const o of out) expect(o.key).toMatch(/^[0-9a-f]{32}\.(jpg|png|webp)$/)
    expect([...media.bucket.objects.values()].map((o) => o.type)).toEqual(['image/jpeg', 'image/png', 'image/webp'])
    expect(media.files.rows.map((r) => r.owner)).toEqual([userId, userId, userId])
  })

  it('stores a picture without its location or camera details (security review, finding 4)', async () => {
    const gps = [...'Exif\0\0GPS 5.6N 0.2W'].map((c) => c.charCodeAt(0))
    const withExif = new Uint8Array([...JPEG.subarray(0, 20), 0xff, 0xe1, 0, gps.length + 2, ...gps, ...JPEG.subarray(20)])
    expect((await upload(withExif)).status).toBe(200)
    const stored = [...media.bucket.objects.values()][0]
    const text = new TextDecoder('latin1').decode(stored.body as Uint8Array)
    expect(text).not.toContain('GPS')
    expect(text).toContain('JFIF')
    expect(media.files.rows[0].size).toBe(JPEG.length)
  })

  it('accepts files up to 8 MB (larger than the 64 KB API limit)', async () => {
    const b = new Uint8Array(MAX_UPLOAD_BYTES)
    b.set(JPEG)
    expect((await upload(b)).status).toBe(200)
  })

  it('removes the stored object if the database write fails', async () => {
    media.files.failInsert = true
    expect((await upload(JPEG)).status).toBe(500)
    expect(media.bucket.objects.size).toBe(0)
  })

  it('answers 503 until the bucket is bound', async () => {
    const res = await handleApi(
      new Request(`${ORIGIN}/api/upload`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JPEG }),
      {} as Env,
      f.deps,
    )
    expect(res.status).toBe(503)
  })
})

describe('GET /media/<key>', () => {
  const get = (path: string, init: RequestInit = {}) => serve(media.bucket, path, new Request(ORIGIN + path, init))

  it('DENY: the bucket cannot be listed or reached with odd keys', async () => {
    await media.bucket.put('a'.repeat(32) + '.jpg', JPEG, { httpMetadata: { contentType: 'image/jpeg' } })
    for (const p of ['/media/', '/media/?list-type=2', '/media/../secret', '/media/' + 'a'.repeat(32) + '.svg', '/media/x.jpg']) {
      expect((await get(p)).status, p).toBe(404)
    }
    expect((await get('/media/' + 'a'.repeat(32) + '.jpg', { method: 'DELETE' })).status).toBe(405)
  })

  it('serves an image with its checked type and a one-hour cache (finding 4)', async () => {
    const { key } = (await (await upload(PNG)).json()) as { key: string }
    const res = await get(`/media/${key}`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG)
    const again = await get(`/media/${key}`, { headers: { 'if-none-match': res.headers.get('etag')! } })
    expect(again.status).toBe(304)
  })

  it('serves an image only while it is in use; a removed one stops at once (owner, 2026-12-12)', async () => {
    const { key } = (await (await upload(PNG)).json()) as { key: string }
    const check = (k: string) => media.files.publicLive(k)
    const at = () => serve(media.bucket, `/media/${key}`, new Request(ORIGIN + `/media/${key}`), check)
    expect((await at()).status).toBe(404)
    media.files.live.add(key)
    expect((await at()).status).toBe(200)
    media.files.live.delete(key)
    const gone = await at()
    expect(gone.status).toBe(404)
    expect(gone.headers.get('cache-control')).toBe('no-store')
    // The check failing (database down) refuses too.
    const broken = await serve(media.bucket, `/media/${key}`, new Request(ORIGIN + `/media/${key}`), async () => {
      throw new Error('down')
    })
    expect(broken.status).toBe(404)
  })

  it('goes through the Worker with security headers (nosniff)', async () => {
    const env = {
      SUPABASE_URL: '',
      SUPABASE_PUBLISHABLE_KEY: '',
      ASSETS: { fetch: async () => new Response('app') },
      PUBLIC_BUCKET: media.bucket,
    } as unknown as Env
    const res = await worker.fetch(new Request(`${ORIGIN}/media/nothing.jpg`) as never, env, {
      waitUntil: () => {},
    } as unknown as ExecutionContext)
    expect(res.status).toBe(404)
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })
})

describe('daily clean-up', () => {
  it('deletes marked files from storage and forgets them; keeps the rest', async () => {
    const a = (await (await upload(JPEG)).json()) as { key: string }
    const b = (await (await upload(JPEG)).json()) as { key: string }
    media.files.rows.find((r) => r.key === a.key)!.dead = true
    expect(await cleanFiles(media)).toBe(1)
    expect([...media.bucket.objects.keys()]).toEqual([b.key])
    expect(media.files.rows.map((r) => r.key)).toEqual([b.key])
  })
})

// ---------- M3: private chat files ----------

const PDF = text('%PDF-1.7\n1 0 obj')
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81])
const OGG = text('OggS\x00\x02\x00\x00')
const M4A = new Uint8Array([0, 0, 0, 0x20, ...text('ftypM4A '), 0, 0, 0, 0])

const uploadPrivate = (body: BodyInit, headers: Record<string, string> = {}) =>
  handleApi(
    new Request(`${ORIGIN}/api/upload?private=1`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream', origin: ORIGIN, ...headers },
      body,
    }),
    {} as Env,
    f.deps,
    () => {},
    media,
  )
const getFile = (message: string, bearer = token, param = 'm') =>
  handleApi(
    new Request(`${ORIGIN}/api/file?${param}=${message}`, { headers: { authorization: `Bearer ${bearer}` } }),
    {} as Env,
    f.deps,
    () => {},
    media,
  )

describe('magic bytes for chat files', () => {
  it('recognises images, PDF, WebM, Ogg and MP4 audio only', () => {
    expect([JPEG, PDF, WEBM, OGG, M4A].map(sniffFile)).toEqual(['image/jpeg', 'application/pdf', 'audio/webm', 'audio/ogg', 'audio/mp4'])
    for (const bad of ['<html><script>', '<svg/>', 'PK\x03\x04zip', '#!/bin/sh', 'MZ\x90\x00']) expect(sniffFile(text(bad)), bad).toBeNull()
  })
})

describe('POST /api/upload?private=1', () => {
  it('stores PDFs and voice notes in the private bucket only; the key is not returned', async () => {
    for (const b of [PDF, WEBM, OGG, M4A, JPEG]) {
      const res = await uploadPrivate(b)
      expect(res.status).toBe(200)
      const out = (await res.json()) as Record<string, string>
      expect(out.key).toBeUndefined()
      expect(out.id).toBeTruthy()
    }
    expect(media.privateBucket.objects.size).toBe(5)
    expect(media.bucket.objects.size).toBe(0)
    expect(media.files.rows.map((r) => r.bucket)).toEqual(Array(5).fill('sc-private'))
  })

  it('DENY: HTML, SVG and scripts, even named as PDF (T-SEC-52)', async () => {
    for (const bad of ['<html><body>', '<svg onload=alert(1)>', '<script>alert(1)</script>']) {
      expect((await uploadPrivate(text(bad), { 'content-type': 'application/pdf' })).status).toBe(415)
    }
    expect(media.privateBucket.objects.size).toBe(0)
  })

  it('DENY: a PDF is never accepted as a public image', async () => {
    expect((await upload(PDF)).status).toBe(415)
  })

  it('allows 15 MB, refuses more', async () => {
    const ok = new Uint8Array(MAX_PRIVATE_BYTES)
    ok.set(PDF)
    expect((await uploadPrivate(ok)).status).toBe(200)
    const big = new Uint8Array(MAX_PRIVATE_BYTES + 1)
    big.set(PDF)
    expect((await uploadPrivate(big)).status).toBe(413)
  })

  it('answers 503 until the private bucket is bound', async () => {
    media.privateBucket = null as unknown as MemBucket
    expect((await uploadPrivate(PDF)).status).toBe(503)
  })
})

describe('GET /api/file (T-SEC-03)', () => {
  const MSG = '11111111-1111-4111-8111-111111111111'
  let otherToken: string
  beforeEach(async () => {
    await f.auth.createUser('o@x', 'pw')
    otherToken = (await f.auth.signIn('o@x', 'pw'))!.session.access_token
    const { id } = (await (await uploadPrivate(PDF)).json()) as { id: string }
    media.files.access.set(MSG, { users: [userId], fileId: id })
  })

  it('a participant gets the file with its checked type, never cached', async () => {
    const res = await getFile(MSG)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/pdf')
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PDF)
  })

  it('DENY: a non-participant, a signed-out caller and a bad id all get nothing', async () => {
    expect((await getFile(MSG, otherToken)).status).toBe(404)
    expect((await getFile(MSG, 'nope')).status).toBe(401)
    expect((await getFile('../etc')).status).toBe(404)
    expect((await getFile('22222222-2222-4222-8222-222222222222')).status).toBe(404)
  })

  it('a measurement file goes to its owner and tailors it is shared with; a message id is not a set id (T-SEC-05)', async () => {
    const SET = '33333333-3333-4333-8333-333333333333'
    media.files.sets.set(SET, { users: [userId], fileId: media.files.rows[0].id })
    expect((await getFile(SET, token, 's')).status).toBe(200)
    expect((await getFile(SET, otherToken, 's')).status).toBe(404)
    expect((await getFile(MSG, token, 's')).status).toBe(404)
    expect((await getFile(SET, token, 'm')).status).toBe(404)
    expect((await getFile('../x', token, 's')).status).toBe(404)
  })

  it('DENY: private files are not reachable through /media', async () => {
    const key = [...media.privateBucket.objects.keys()][0]
    expect((await serve(media.bucket, `/media/${key}`, new Request(`${ORIGIN}/media/${key}`))).status).toBe(404)
  })
})

describe('daily clean-up across buckets', () => {
  it('deletes each file from its own bucket', async () => {
    await upload(JPEG)
    await uploadPrivate(PDF)
    for (const r of media.files.rows) r.dead = true
    expect(await cleanFiles(media)).toBe(2)
    expect(media.bucket.objects.size + media.privateBucket.objects.size).toBe(0)
    expect(media.files.rows).toHaveLength(0)
  })

  it('keeps private files on record until the private bucket is bound', async () => {
    await uploadPrivate(PDF)
    media.files.rows[0].dead = true
    expect(await cleanFiles({ ...media, privateBucket: null })).toBe(0)
    expect(media.files.rows).toHaveLength(1)
  })
})
