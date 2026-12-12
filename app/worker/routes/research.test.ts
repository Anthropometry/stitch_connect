/** M5 face-hidden photos (T-BM-07, T-SEC-100): POST /api/research-photos and the daily clean-up. Deny cases first. */
import { beforeEach, describe, expect, it } from 'vitest'
import { type Env, handleApi } from '../index'
import type { Bucket } from '../lib/media'
import { fakeDeps } from '../test/fakes'
import { cleanResearch, MAX_RESEARCH_BYTES, type Research, type ResearchStore } from './research'

const ORIGIN = 'https://stitch-connect.example.workers.dev'
const SET = '11111111-2222-4333-8444-555555555555'
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46])
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d])

class MemBucket implements Bucket {
  objects = new Map<string, Uint8Array>()
  async put(key: string, body: Uint8Array) {
    this.objects.set(key, body)
  }
  async get() {
    return null
  }
  async delete(keys: string[]) {
    for (const k of keys) this.objects.delete(k)
  }
}

class MemStore implements ResearchStore {
  /** set id → who may store photos for it (the database rule: their camera set, agreement on). */
  sets = new Map<string, string>()
  rows: { id: string; setId: string; view: string; key: string; faces: number; gone?: boolean }[] = []
  async allowed(userId: string, setId: string, view: string) {
    return this.sets.get(setId) === userId && !this.rows.some((r) => r.setId === setId && r.view === view)
  }
  async add(p: { userId: string; setId: string; view: string; key: string; bytes: number; faces: number }) {
    if (!(await this.allowed(p.userId, p.setId, p.view))) throw new Error('not allowed')
    this.rows.push({ id: crypto.randomUUID(), setId: p.setId, view: p.view, key: p.key, faces: p.faces })
  }
  async toDelete(max: number) {
    return this.rows.filter((r) => r.gone).slice(0, max)
  }
  async forget(ids: string[]) {
    this.rows = this.rows.filter((r) => !ids.includes(r.id))
  }
}

let f: ReturnType<typeof fakeDeps>
let research: Research & { bucket: MemBucket; store: MemStore }
let token: string
let userId: string

beforeEach(async () => {
  f = fakeDeps()
  research = { bucket: new MemBucket(), store: new MemStore() }
  userId = await f.auth.createUser('c@x', 'pw')
  token = (await f.auth.signIn('c@x', 'pw'))!.session.access_token
  research.store.sets.set(SET, userId)
})

const post = (body: BodyInit | null, q = `m=${SET}&view=front&faces=1`, headers: Record<string, string> = {}, r: Research | null = research) =>
  handleApi(
    new Request(`${ORIGIN}/api/research-photos?${q}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'image/jpeg', origin: ORIGIN, ...headers },
      body,
    }),
    { SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '' } as Env,
    f.deps,
    () => {},
    null,
    null,
    null,
    null,
    r,
  )

describe('POST /api/research-photos', () => {
  it('DENY: signed-out callers, other sites, and before the bucket is bound', async () => {
    expect((await post(JPEG, undefined, { authorization: '' })).status).toBe(401)
    expect((await post(JPEG, undefined, { origin: 'https://evil.example' })).status).toBe(403)
    expect((await post(JPEG, undefined, {}, { ...research, bucket: null })).status).toBe(503)
    expect((await post(JPEG, undefined, {}, null)).status).toBe(503)
    expect(research.bucket.objects.size).toBe(0)
  })

  it('DENY: someone else’s set, a set without the agreement, or a second photo of a view', async () => {
    research.store.sets.set(SET, 'someone-else')
    expect((await post(JPEG)).status).toBe(403)
    research.store.sets.delete(SET)
    expect((await post(JPEG)).status).toBe(403)
    research.store.sets.set(SET, userId)
    expect((await post(JPEG)).status).toBe(201)
    expect((await post(JPEG)).status).toBe(403)
    expect(research.bucket.objects.size).toBe(1)
  })

  it('DENY: bad set ids, views and face counts', async () => {
    for (const q of [`m=x&view=front`, `m=${SET}&view=top`, `m=${SET}&view=front&faces=-1`, `m=${SET}&view=front&faces=1.5`, `m=${SET}&view=front&faces=99`])
      expect((await post(JPEG, q)).status, q).toBe(400)
  })

  it('DENY: anything but a JPEG, an empty body, more than 4 MB', async () => {
    expect((await post(PNG)).status).toBe(415)
    expect((await post(new TextEncoder().encode('<html>'))).status).toBe(415)
    expect((await post(new Uint8Array(0))).status).toBe(415)
    const big = new Uint8Array(MAX_RESEARCH_BYTES + 1)
    big.set(JPEG)
    expect((await post(big)).status).toBe(413)
    expect((await post(big, undefined, { 'content-length': '' })).status).toBe(413)
    expect(research.bucket.objects.size).toBe(0)
  })

  it('removes the file again when the database refuses at the last moment', async () => {
    research.store.add = async () => {
      throw new Error('not allowed')
    }
    expect((await post(JPEG)).status).toBe(403)
    expect(research.bucket.objects.size).toBe(0)
  })

  it('stores each view once under a key with no name in it', async () => {
    for (const view of ['front', 'side', 'back']) expect((await post(JPEG, `m=${SET}&view=${view}&faces=0`)).status).toBe(201)
    const keys = [...research.bucket.objects.keys()].sort()
    expect(keys).toHaveLength(3)
    keys.forEach((k, i) => expect(k).toMatch(new RegExp(`^research/${SET}/${['back', 'front', 'side'][i]}-[0-9a-f]{16}\\.jpg$`)))
    expect(research.store.rows.map((r) => r.view).sort()).toEqual(['back', 'front', 'side'])
  })

  it('a refused second upload of the same view leaves the accepted photo in place', async () => {
    expect((await post(JPEG)).status).toBe(201)
    const kept = [...research.bucket.objects.keys()]
    // Both passed the first check; the database refuses the second when it writes its row.
    const add = research.store.add.bind(research.store)
    research.store.add = async (p) => {
      if (research.store.rows.some((r) => r.setId === p.setId && r.view === p.view)) throw new Error('not allowed')
      return add(p)
    }
    research.store.allowed = async () => true
    expect((await post(JPEG)).status).toBe(403)
    expect([...research.bucket.objects.keys()]).toEqual(kept)
    expect(research.store.rows).toHaveLength(1)
    expect(research.store.rows[0].key).toBe(kept[0])
  })
})

describe('daily clean-up', () => {
  it('deletes the photos of people who are gone, file and row', async () => {
    await post(JPEG)
    await post(JPEG, `m=${SET}&view=side`)
    expect(await cleanResearch(research)).toBe(0)
    research.store.rows[0].gone = true
    expect(await cleanResearch(research)).toBe(1)
    expect([...research.bucket.objects.keys()]).toEqual([research.store.rows[0].key])
    expect(research.store.rows[0].view).toBe('side')
    expect(research.store.rows).toHaveLength(1)
    expect(await cleanResearch({ ...research, bucket: null })).toBe(0)
  })
})
