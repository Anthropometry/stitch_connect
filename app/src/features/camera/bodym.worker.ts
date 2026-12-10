/**
 * M8 Body M Web Worker (spec §3.2): downloads and checks the files, opens both models in ONNX Runtime Web
 * (single-threaded, WebAssembly only), then measures photo pairs, so the screen stays responsive.
 * Photos stay in this worker's memory only and are dropped after each measurement (SEC-101).
 */
import * as ort from 'onnxruntime-web/wasm'
import { createMeasure, loadPackage, Refused, type Package } from '../../lib/anthro/index.js'
import { anchoredFetch, BODYM_BASE, labelsOf, ortWasm, type FailKind, type FromWorker, type ToWorker } from './bodymFiles'
import { IntegrityError } from './vision'

const post = (m: FromWorker) => postMessage(m)
const kindOf = (e: unknown): FailKind => (e instanceof IntegrityError ? 'integrity' : 'download')
let pkg: Package | null = null

async function load() {
  const progress = (n: number) => post({ type: 'progress', n })
  const get = (url: string, init?: RequestInit) => fetch(url, init)
  const wasm = await ortWasm(get, progress)
  ort.env.wasm.wasmBinary = wasm
  ort.env.wasm.numThreads = 1
  ort.env.wasm.proxy = false
  pkg = await loadPackage({ baseUrl: new URL(BODYM_BASE, self.location.origin).href, ort, fetch: anchoredFetch(get, progress) })
  post({ type: 'ready', labels: labelsOf(pkg.config) })
}

onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data
  if (m.type === 'load') {
    try {
      await load()
    } catch (err) {
      // A failure after the files passed their checks is the model not opening (often memory).
      post({ type: 'failed', kind: pkg ? 'run' : kindOf(err) })
    }
    return
  }
  if (!pkg) return post({ type: 'error', id: m.id, kind: 'run' })
  try {
    const doc = await createMeasure({ kind: 'device', pkg })(m.front, m.side, m.person)
    post({ type: 'result', id: m.id, doc })
  } catch (err) {
    if (err instanceof Refused) post({ type: 'refused', id: m.id, reasons: err.reasons })
    else post({ type: 'error', id: m.id, kind: 'run' })
  }
}
