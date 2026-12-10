/**
 * M8 Body M, the page side (spec §3): engine choice, inputs, and the Web Worker that runs the model.
 */
import { publicConfig } from '../../lib/api'
import { isAdmin } from '../../lib/moderation'
import type { SetKind } from '../../lib/measureCatalogue'
import type { AnthroPerson } from '../../lib/anthro/predict.js'
import type { FailKind, FromWorker, ToWorker } from './bodymFiles'

export { bodymBytes, canRunHere, MANIFEST_SHA256, READY_KEY } from './bodymFiles'
export type { FailKind } from './bodymFiles'

/** Which engine this camera session uses. Admins may try Body M before the switch-on (stage D speed test). */
export async function engineFor(): Promise<'estimate-v0' | 'bodym-r4'> {
  const c = await publicConfig().catch(() => null)
  if (!c?.bodymAllowed) return 'estimate-v0'
  if (c.cameraEngine === 'bodym-r4') return 'bodym-r4'
  return (await isAdmin()) ? 'bodym-r4' : 'estimate-v0'
}

export const personFor = (
  set: SetKind,
  a: { heightCm: number; heightKind: 'measured' | 'stated'; weightKg: number | null; weightKind: 'scale' | 'stated' | null },
): AnthroPerson => ({
  sex: set === 'men' ? 'male' : 'female',
  heightCm: a.heightCm,
  heightKind: a.heightKind,
  weightKg: a.weightKg,
  weightKind: a.weightKind,
  // No age question (M5 owner decision); tilt is never sent (O2).
  ageRange: null,
})

export class BodymFailed extends Error {
  constructor(public kind: FailKind) {
    super(kind)
  }
}
export type Measured = { ok: true; doc: unknown } | { ok: false; reasons: string[] }

export interface Bodym {
  /** Resolves with the label map once the files are checked and the model is open. */
  ready: Promise<Record<string, string>>
  measure(front: Blob, side: Blob, person: AnthroPerson): Promise<Measured>
  onProgress: (bytes: number) => void
  stop(): void
}

let current: Bodym | null = null

/** Starts (or returns) the one Body M worker for this camera session. */
export function startBodym(make: () => Worker = () => new Worker(new URL('./bodym.worker.ts', import.meta.url), { type: 'module' })): Bodym {
  if (current) return current
  const w = make()
  const waiting = new Map<number, { ok: (m: Measured) => void; no: (e: Error) => void }>()
  let next = 1
  let readyOk: (l: Record<string, string>) => void = () => {}
  let readyNo: (e: Error) => void = () => {}
  const ready = new Promise<Record<string, string>>((ok, no) => {
    readyOk = ok
    readyNo = no
  })
  ready.catch(() => {})
  const fail = (kind: FailKind) => {
    const e = new BodymFailed(kind)
    readyNo(e)
    for (const p of waiting.values()) p.no(e)
    waiting.clear()
  }
  const self: Bodym = {
    ready,
    onProgress: () => {},
    measure(front, side, person) {
      const id = next++
      return new Promise<Measured>((ok, no) => {
        waiting.set(id, { ok, no })
        w.postMessage({ type: 'measure', id, front, side, person } satisfies ToWorker)
      })
    },
    stop() {
      w.terminate()
      fail('run')
      if (current === self) current = null
    },
  }
  w.onmessage = (e: MessageEvent<FromWorker>) => {
    const m = e.data
    if (m.type === 'progress') self.onProgress(m.n)
    else if (m.type === 'ready') readyOk(m.labels)
    else if (m.type === 'failed') fail(m.kind)
    else {
      const p = waiting.get(m.id)
      waiting.delete(m.id)
      if (!p) return
      if (m.type === 'result') p.ok({ ok: true, doc: m.doc })
      else if (m.type === 'refused') p.ok({ ok: false, reasons: m.reasons })
      else p.no(new BodymFailed(m.kind))
    }
  }
  // A crash (often out of memory) ends the session: the camera offers entry by hand (O4).
  w.onerror = () => fail('run')
  w.postMessage({ type: 'load' } satisfies ToWorker)
  current = self
  return self
}

export function stopBodym() {
  current?.stop()
}
