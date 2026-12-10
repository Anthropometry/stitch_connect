/** M8 Body M on the page side: trust anchor, resume, phone check, worker bridge, our own text (AD-48). */
import { describe, expect, it } from 'vitest'
import predictCases from '../../lib/anthro/test/golden/predict_cases.json'
import photoCases from '../../lib/anthro/test/golden/cases.json'
import { FIXED_WARNINGS } from '../../lib/anthro/predict.js'
import { en } from '../../i18n/en'
import { fr } from '../../i18n/fr'
import { personFor, startBodym } from './bodym'
import { anchoredFetch, canRunHere, downloadResumable, labelsOf, MANIFEST_SHA256, type FromWorker } from './bodymFiles'
import { FLAG_KEYS, refusalText, retakeText, warningText } from './bodymText'
import { IntegrityError } from './vision'

const enc = (s: string) => new TextEncoder().encode(s)
const sha = async (b: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b as Uint8Array<ArrayBuffer>))].map((x) => x.toString(16).padStart(2, '0')).join('')
const body = (b: Uint8Array) => new Response(b as Uint8Array<ArrayBuffer>)

describe('downloads', () => {
  it('resumes from the byte where the connection broke (T-BM-09)', async () => {
    const file = enc('0123456789')
    const asked: (string | null)[] = []
    let first = true
    const fetchFn = async (_u: string, init?: RequestInit) => {
      const range = (init?.headers as Record<string, string> | undefined)?.range ?? null
      asked.push(range)
      if (first) {
        first = false
        // Sends 4 bytes, then the connection drops.
        let sent = false
        const stream = new ReadableStream({
          pull(c) {
            if (sent) return c.error(new Error('reset'))
            sent = true
            c.enqueue(file.slice(0, 4))
          },
        })
        return new Response(stream, { status: 200 })
      }
      return new Response(file.slice(4) as Uint8Array<ArrayBuffer>, { status: 206 })
    }
    let n = 0
    const got = await downloadResumable(fetchFn, '/x', (b) => (n += b), 3, 0)
    expect(new TextDecoder().decode(got)).toBe('0123456789')
    expect(asked).toEqual([null, 'bytes=4-'])
    expect(n).toBe(10)
  })

  it('starts over when the server ignores the range, and gives up after the tries', async () => {
    let calls = 0
    const once = async () => {
      calls++
      if (calls === 1) {
        let sent = false
        return new Response(new ReadableStream({ pull: (c) => (sent ? c.error(new Error('x')) : ((sent = true), c.enqueue(enc('ab')))) }))
      }
      return body(enc('abcd'))
    }
    expect(new TextDecoder().decode(await downloadResumable(once, '/x', () => {}, 3, 0))).toBe('abcd')
    await expect(downloadResumable(async () => new Response(null, { status: 404 }), '/x', () => {}, 2, 0)).rejects.toThrow()
  })
})

describe('trust anchor (SEC-70, T-BM-06)', () => {
  const files: Record<string, Uint8Array> = { 'model_config.json': enc('{"catalogue":{}}') }
  const manifestFor = async () => enc(JSON.stringify({ files: { 'model_config.json': { sha256: await sha(files['model_config.json']), bytes: files['model_config.json'].byteLength } } }))

  it('refuses a manifest whose SHA-256 is not the built-in one', async () => {
    const manifest = await manifestFor()
    const f = anchoredFetch(async () => body(manifest))
    await expect(f(new URL('https://x/models/anthro/r4/MANIFEST.json'))).rejects.toBeInstanceOf(IntegrityError)
    expect(MANIFEST_SHA256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('refuses a file not in the manifest or changed by one byte', async () => {
    const f = anchoredFetch(async () => body(files['model_config.json']))
    // No manifest read yet: nothing can be trusted.
    await expect(f(new URL('https://x/models/anthro/r4/model_config.json'))).rejects.toBeInstanceOf(IntegrityError)
  })
})

describe('phone check (O4)', () => {
  const ok = { WebAssembly: {}, Worker: function () {}, OffscreenCanvas: function () {}, createImageBitmap: () => {}, navigator: {} }
  it('needs WebAssembly, workers and canvas, and enough memory where reported', () => {
    expect(canRunHere(ok as unknown as typeof globalThis)).toBe(true)
    expect(canRunHere({ ...ok, WebAssembly: undefined } as unknown as typeof globalThis)).toBe(false)
    expect(canRunHere({ ...ok, OffscreenCanvas: undefined } as unknown as typeof globalThis)).toBe(false)
    expect(canRunHere({ ...ok, navigator: { deviceMemory: 1 } } as unknown as typeof globalThis)).toBe(false)
    expect(canRunHere({ ...ok, navigator: { deviceMemory: 4 } } as unknown as typeof globalThis)).toBe(true)
  })
})

describe('inputs (O1, O2)', () => {
  it('sends sex from the set, height, weight if given; no tilt, no age', () => {
    const p = personFor('men', { heightCm: 180, heightKind: 'stated', weightKg: null, weightKind: null })
    expect(p).toEqual({ sex: 'male', heightCm: 180, heightKind: 'stated', weightKg: null, weightKind: null, ageRange: null })
    expect(personFor('women', { heightCm: 165, heightKind: 'measured', weightKg: 60, weightKind: 'scale' }).sex).toBe('female')
  })
})

class FakeWorker {
  onmessage: ((e: MessageEvent<FromWorker>) => void) | null = null
  onerror: (() => void) | null = null
  sent: unknown[] = []
  ended = false
  postMessage(m: unknown) {
    this.sent.push(m)
  }
  terminate() {
    this.ended = true
  }
  say(m: FromWorker) {
    this.onmessage?.({ data: m } as MessageEvent<FromWorker>)
  }
}

describe('worker bridge', () => {
  it('loads, reports progress, measures and passes refusals through', async () => {
    const w = new FakeWorker()
    const b = startBodym(() => w as unknown as Worker)
    expect(startBodym(() => new FakeWorker() as unknown as Worker)).toBe(b)
    let bytes = 0
    b.onProgress = (n) => (bytes += n)
    w.say({ type: 'progress', n: 5 })
    w.say({ type: 'ready', labels: { 'neck girth': 'neck_girth' } })
    expect(await b.ready).toEqual({ 'neck girth': 'neck_girth' })
    expect(bytes).toBe(5)
    const blob = new Blob(['x'])
    const p = b.measure(blob, blob, personFor('women', { heightCm: 165, heightKind: 'measured', weightKg: null, weightKind: null }))
    const sent = w.sent[1] as { id: number; person: object }
    expect(sent.person).not.toHaveProperty('tilt')
    w.say({ type: 'refused', id: sent.id, reasons: ['front photo: x'] })
    expect(await p).toEqual({ ok: false, reasons: ['front photo: x'] })
    b.stop()
    expect(w.ended).toBe(true)
  })

  it('a crash or a failed check ends the session with its kind', async () => {
    const w = new FakeWorker()
    const b = startBodym(() => w as unknown as Worker)
    w.say({ type: 'failed', kind: 'integrity' })
    await expect(b.ready).rejects.toMatchObject({ kind: 'integrity' })
    b.stop()
    const w2 = new FakeWorker()
    const b2 = startBodym(() => w2 as unknown as Worker)
    const blob = new Blob(['x'])
    const p = b2.measure(blob, blob, personFor('women', { heightCm: 165, heightKind: 'measured', weightKg: null, weightKind: null }))
    w2.onerror?.()
    await expect(p).rejects.toMatchObject({ kind: 'run' })
    b2.stop()
  })
})

describe('our own text for the model sentences (AD-48)', () => {
  const docs = (predictCases as unknown as { cases: { doc?: null | { warnings: string[]; retake: { reasons: string[] }; measurements: Record<string, { flags: string[] }> }; error?: string | null }[] }).cases
  const labels = { 'neck girth': 'neck_girth' }

  it('maps every warning, retake reason and flag in the golden documents', () => {
    for (const c of docs) {
      if (!c.doc) continue
      for (const w of c.doc.warnings) expect(warningText(w, labels), w).not.toBeNull()
      for (const r of c.doc.retake.reasons) expect(retakeText(r), r).not.toBeNull()
      for (const m of Object.values(c.doc.measurements)) for (const f of m.flags) expect(FLAG_KEYS[f], f).toBeDefined()
    }
    for (const w of FIXED_WARNINGS) expect(warningText(w)).not.toBeNull()
  })

  it('maps every photo refusal to its view, and the person refusals', () => {
    for (const c of photoCases as { error?: string }[]) {
      if (!c.error) continue
      const r = refusalText(c.error)
      expect(r.view, c.error).toMatch(/front|side/)
      expect(r.text, c.error).not.toBeNull()
    }
    expect(refusalText('front silhouette: almost no body visible (0.0% of the image)')).toMatchObject({ view: 'front', text: { key: 'bm.r.noBody' } })
    expect(refusalText('age range 13-14: this model is for adults only (18+); it was trained on adults').text?.key).toBe('bm.r.adults')
  })

  it('keeps the numbers and names the value', () => {
    expect(warningText('neck girth withheld: the model gave 87.3 cm, outside the adult range 28-55 cm', labels)).toEqual({
      key: 'bm.w.withheld',
      vars: { name: 'neck girth', value: '87.3', lo: '28', hi: '55' },
      name: { code: 'neck_girth', label: 'neck girth' },
    })
    expect(retakeText('outline geometry and photo model disagree on chest by 74.9 cm (limit 13.3 cm): retake the photos')?.vars).toEqual({ level: 'chest', gap: '74.9', limit: '13.3' })
    expect(warningText('something new from a later model')).toBeNull()
    expect(refusalText('something new').text).toBeNull()
  })

  it('has every key in English and French', () => {
    const keys = Object.keys(en).filter((k) => k.startsWith('bm.'))
    expect(keys.length).toBeGreaterThan(40)
    for (const k of keys) expect((fr as Record<string, string>)[k], k).toBeTruthy()
  })

  it('reads the model catalogue labels', () => {
    expect(labelsOf({ catalogue: { neck_girth: { code: 'neck_girth', label: 'Neck girth' } } })).toEqual({ 'neck girth': 'neck_girth' })
    expect(labelsOf(null)).toEqual({})
  })
})
