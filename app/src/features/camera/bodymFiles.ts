/**
 * M8 Body M r4 on the phone (spec §3): the files and their checks (also loaded inside the Web Worker,
 * so nothing here may import the app's Supabase or page code).
 * Files come from our own address (/models/anthro/r4/, AD-47). MANIFEST.json must have the SHA-256 built in
 * here; every other file must match MANIFEST.json (SEC-70, T-BM-06). ONNX Runtime's WebAssembly is checked
 * against ortFiles.json (AD-46 pattern). A broken download resumes from where it stopped (T-BM-09).
 */
import ORT from './ortFiles.json'
import type { AnthroPerson } from '../../lib/anthro/predict.js'
import { checkBytes, IntegrityError } from './vision'

export const BODYM_BASE = '/models/anthro/r4/'
/** SHA-256 of sc-models anthro/r4/MANIFEST.json (created 2026-12-08). A new model version changes this. */
export const MANIFEST_SHA256 = 'cad3f7d3003adbf7cfa666da0791c34941443174673784141a4853eab3fdfe7e'
/** The files MANIFEST.json names under `use`, with model_config.json (sizes from MANIFEST.json). */
const MODEL_BYTES = 22387663 + 22095811 + 48537
export const bodymBytes = MODEL_BYTES + ORT.files['ort-wasm-simd-threaded.wasm'].bytes
/** Set once the files have downloaded and passed their checks on this phone. */
export const READY_KEY = 'sc.bodymReady'
/** Phones that report less memory than this cannot run Body M (O4); measured in T-BM-09. */
export const MIN_MEMORY_GB = 2

/** O4: what Body M needs from the browser. */
export function canRunHere(g: typeof globalThis = globalThis): boolean {
  if (typeof g.WebAssembly !== 'object' || typeof g.Worker !== 'function') return false
  if (typeof g.OffscreenCanvas !== 'function' || typeof g.createImageBitmap !== 'function') return false
  const mem = (g.navigator as Navigator & { deviceMemory?: number } | undefined)?.deviceMemory
  return !(typeof mem === 'number' && mem < MIN_MEMORY_GB)
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Downloads a file; if the connection breaks, asks for the rest (`Range: bytes=<got>-`) up to `tries` times. */
export async function downloadResumable(fetchFn: Fetch, url: string, onBytes: (n: number) => void = () => {}, tries = 4, pause = 1000): Promise<Uint8Array> {
  const parts: Uint8Array[] = []
  let got = 0
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetchFn(url, got ? { headers: { range: `bytes=${got}-` } } : undefined)
      if (got && res.status === 200) {
        // The server sent the whole file again: start over.
        onBytes(-got)
        parts.length = 0
        got = 0
      } else if (!res.ok) throw new Error(`download ${res.status}`)
      if (!res.body) throw new Error('download')
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        parts.push(value)
        got += value.byteLength
        onBytes(value.byteLength)
      }
      const all = new Uint8Array(got)
      let at = 0
      for (const p of parts) {
        all.set(p, at)
        at += p.byteLength
      }
      return all
    } catch (e) {
      if (attempt >= tries) throw e
      await wait(pause * attempt)
    }
  }
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

/**
 * The `fetch` handed to the model project's loadPackage: resumable downloads, and the trust anchor. The
 * manifest must match MANIFEST_SHA256; each other file must match the manifest's SHA-256 and size.
 */
export function anchoredFetch(fetchFn: Fetch, onBytes: (n: number) => void = () => {}) {
  let manifest: { files?: Record<string, { sha256: string; bytes: number }> } | null = null
  return async (url: URL) => {
    const name = url.pathname.split('/').pop() ?? ''
    const bytes = await downloadResumable(fetchFn, url.href, onBytes)
    const buf = bytes.buffer as ArrayBuffer
    if (name === 'MANIFEST.json') {
      if (hex(await crypto.subtle.digest('SHA-256', buf)) !== MANIFEST_SHA256) throw new IntegrityError(name)
      manifest = JSON.parse(new TextDecoder().decode(bytes))
    } else {
      const want = manifest?.files?.[name]
      if (!want) throw new IntegrityError(name)
      await checkBytes(name, bytes, want)
    }
    return { ok: true, status: 200, arrayBuffer: async () => buf }
  }
}

/** ONNX Runtime's WebAssembly from our own address, checked before use. */
export async function ortWasm(fetchFn: Fetch, onBytes: (n: number) => void = () => {}): Promise<ArrayBuffer> {
  const name = 'ort-wasm-simd-threaded.wasm'
  const bytes = await downloadResumable(fetchFn, '/' + ORT.base + name, onBytes)
  await checkBytes(name, bytes, ORT.files[name])
  return bytes.buffer as ArrayBuffer
}

/** Model catalogue labels (lower case, as in its sentences) → codes, so warnings can name values in our words. */
export function labelsOf(config: unknown): Record<string, string> {
  const cat = (config as { catalogue?: Record<string, { code: string; label: string }> } | null)?.catalogue ?? {}
  return Object.fromEntries(Object.values(cat).map((c) => [c.label.toLowerCase(), c.code]))
}

export type FailKind = 'integrity' | 'download' | 'run'
export type ToWorker = { type: 'load' } | { type: 'measure'; id: number; front: Blob; side: Blob; person: AnthroPerson }
export type FromWorker =
  | { type: 'progress'; n: number }
  | { type: 'ready'; labels: Record<string, string> }
  | { type: 'failed'; kind: FailKind }
  | { type: 'result'; id: number; doc: unknown }
  | { type: 'refused'; id: number; reasons: string[] }
  | { type: 'error'; id: number; kind: FailKind }

