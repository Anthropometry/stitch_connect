/** M2 upload, media and clean-up (T-SEC-52 upload corpus, T-SEC-63 quota, bucket not listable). */
import { beforeEach, describe, expect, it } from 'vitest'
import worker, { type Env, handleApi } from '../index'
import { type Bucket, type FileStore, MAX_UPLOAD_BYTES, QUOTA_BYTES, sniffImage } from '../lib/media'
import { fakeDeps } from '../test/fakes'
import { cleanFiles, type Media, serve } from './media'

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
  rows: { id: string; key: string; owner: string; size: number; at: string; dead?: boolean }[] = []
  failInsert = false
  constructor(private clock: () => Date) {}
  async usage(owner: string, since: string) {
    const mine = this.rows.filter((r) => r.owner === owner)
    return { bytes: mine.reduce((a, r) => a + r.size, 0), recent: mine.filter((r) => r.at > since).length }
  }
  async insert(f: { key: string; ownerId: string; size: number }) {
    if (this.failInsert) throw new Error('db down')
    const id = crypto.randomUUID()
    this.rows.push({ id, key: f.key, owner: f.ownerId, size: f.size, at: this.clock().toISOString() })
    return id
  }
  async toDelete(max: number) {
    return this.rows.filter((r) => r.dead).slice(0, max).map((r) => ({ id: r.id, key: r.key }))
  }
  async forget(ids: string[]) {
    this.rows = this.rows.filter((r) => !ids.includes(r.id))
  }
}

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46])
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d])
const WEBP = new TextEncoder().encode('RIFF\x24\x00\x00\x00WEBPVP8 ')
const text = (s: string) => new TextEncoder().encode(s)

let f: ReturnType<typeof fakeDeps>
let media: Media & { bucket: MemBucket; files: MemFiles }
let token: string
let userId: string

beforeEach(async () => {
  f = fakeDeps()
  media = { bucket: new MemBucket(), files: new MemFiles(f.deps.now) }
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

  it('serves an image with its checked type and a long cache life', async () => {
    const { key } = (await (await upload(PNG)).json()) as { key: string }
    const res = await get(`/media/${key}`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG)
    const again = await get(`/media/${key}`, { headers: { 'if-none-match': res.headers.get('etag')! } })
    expect(again.status).toBe(304)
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
