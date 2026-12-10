/** M8 Body M files route (spec §3.1, AD-47, F41): allow-list, resume, licence flag. */
import { describe, expect, it } from 'vitest'
import { serveModel, type ModelBucket } from './models'

const bytes = new TextEncoder().encode('0123456789')
const bucket: ModelBucket & { keys: string[] } = {
  keys: [],
  async get(key, options) {
    this.keys.push(key)
    if (!key.startsWith('anthro/r4/')) return null
    const from = options?.range?.offset ?? 0
    return { size: bytes.length, httpEtag: '"e1"', body: new Blob([bytes.slice(from)]).stream() }
  },
}
const get = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
  serveModel(bucket, true, path, new Request('https://x' + path, { method, headers }))

describe('Body M files route', () => {
  it('serves the four allowed files with long caching', async () => {
    for (const f of ['MANIFEST.json', 'model_config.json', 'bodym_r4.fp16.onnx', 'segmenter.fp16.onnx']) {
      const r = await get('/models/anthro/r4/' + f)
      expect(r.status).toBe(200)
      expect(r.headers.get('cache-control')).toContain('immutable')
    }
    const r = await get('/models/anthro/r4/MANIFEST.json')
    expect(r.headers.get('content-type')).toBe('application/json')
    expect(await r.text()).toBe('0123456789')
  })

  it('refuses anything else: other files, versions, paths and methods', async () => {
    bucket.keys = []
    for (const p of [
      '/models/anthro/r4/bodym_r4.onnx',
      '/models/anthro/r4/bodym_r4.int8.onnx',
      '/models/anthro/r3/MANIFEST.json',
      '/models/anthro/r4/../r4/MANIFEST.json',
      '/models/anthro/r4/MANIFEST.json/x',
      '/models/anthro/r4/',
      '/models/anthro/r4/constructor',
    ])
      expect((await get(p)).status).toBe(404)
    expect(bucket.keys).toEqual([])
    expect((await get('/models/anthro/r4/MANIFEST.json', {}, 'POST')).status).toBe(405)
  })

  it('resumes a broken download from a byte offset (T-BM-09)', async () => {
    const r = await get('/models/anthro/r4/segmenter.fp16.onnx', { range: 'bytes=4-' })
    expect(r.status).toBe(206)
    expect(r.headers.get('content-range')).toBe('bytes 4-9/10')
    expect(await r.text()).toBe('456789')
    expect((await get('/models/anthro/r4/segmenter.fp16.onnx', { range: 'bytes=0-3' })).status).toBe(416)
    expect((await get('/models/anthro/r4/segmenter.fp16.onnx', { range: 'bytes=10-' })).status).toBe(416)
  })

  it('serves nothing when BODYM_ALLOWED is off or the bucket is missing (F41)', async () => {
    const req = new Request('https://x/models/anthro/r4/MANIFEST.json')
    expect((await serveModel(bucket, false, '/models/anthro/r4/MANIFEST.json', req)).status).toBe(404)
    expect((await serveModel(null, true, '/models/anthro/r4/MANIFEST.json', req)).status).toBe(404)
  })
})
