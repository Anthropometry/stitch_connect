/**
 * Loading the camera's MediaPipe files (spec §2.2, AD-23, SEC-70): from our own address, each checked
 * against the SHA-256 in files.json before use. One changed byte and the camera refuses to start.
 * The files are cached by the service worker after the first download, so the camera then works offline.
 */
import FILES from './files.json'

export type FileName = keyof typeof FILES.files
export class IntegrityError extends Error {
  constructor(public file: string) {
    super('integrity')
  }
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

/** Throws IntegrityError unless the bytes are exactly the expected file. */
export async function checkBytes(name: string, bytes: Uint8Array, expected: { sha256: string; bytes: number }): Promise<Uint8Array> {
  if (!expected.sha256 || bytes.byteLength !== expected.bytes) throw new IntegrityError(name)
  const digest = hex(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>))
  if (digest !== expected.sha256) throw new IntegrityError(name)
  return bytes
}

/** Total size of the camera files, for the first-use note. */
export const totalBytes = Object.values(FILES.files).reduce((a, f) => a + f.bytes, 0)

/** Downloads one file from our own address and checks it (also used by the M6 photo check). */
export async function fetchCheckedFrom(
  base: string,
  name: string,
  expected: { sha256: string; bytes: number },
  onBytes: (n: number) => void = () => {},
): Promise<Uint8Array> {
  const res = await fetch('/' + base + name)
  if (!res.ok || !res.body) throw new Error('download')
  const reader = res.body.getReader()
  const parts: Uint8Array[] = []
  let got = 0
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
  return checkBytes(name, all, expected)
}

const fetchChecked = (name: FileName, onBytes: (n: number) => void) => fetchCheckedFrom(FILES.base, name, FILES.files[name], onBytes)

/** MediaPipe's checked WebAssembly, ready for any MediaPipe vision task (camera, photo check). */
export async function loadFileset(onBytes: (n: number) => void = () => {}) {
  const [, wasm] = await Promise.all([fetchChecked('vision_wasm_internal.js', onBytes), fetchChecked('vision_wasm_internal.wasm', onBytes)])
  // The checked WebAssembly is handed over from memory, so what runs is what was checked.
  const wasmUrl = URL.createObjectURL(new Blob([wasm as Uint8Array<ArrayBuffer>], { type: 'application/wasm' }))
  return { wasmLoaderPath: '/' + FILES.base + 'vision_wasm_internal.js', wasmBinaryPath: wasmUrl }
}

type Vision = typeof import('@mediapipe/tasks-vision')
export interface Tools {
  vision: Vision
  pose: import('@mediapipe/tasks-vision').PoseLandmarker
  face: import('@mediapipe/tasks-vision').FaceDetector
}

let loading: Promise<Tools> | null = null
let share = 0
const listeners = new Set<(share: number) => void>()

/**
 * Downloads (first time), checks and starts the pose and face tools. `onProgress` gets 0..1; a later
 * call joins a download already under way and hears its progress too (the photo download bar, §11).
 */
export function loadTools(onProgress: (share: number) => void = () => {}): Promise<Tools> {
  listeners.add(onProgress)
  onProgress(share)
  if (!loading) {
    share = 0
    loading = (async () => {
      let done = 0
      const tick = (n: number) => {
        done += n
        share = totalBytes ? Math.min(1, done / totalBytes) : 1
        for (const l of listeners) l(share)
      }
      const [fileset, poseModel, faceModel, vision] = await Promise.all([
        // The loader script is checked there; MediaPipe then loads it from the same (now cached) address.
        loadFileset(tick),
        fetchChecked('pose_landmarker_lite.task', tick),
        fetchChecked('blaze_face_short_range.tflite', tick),
        import('@mediapipe/tasks-vision'),
      ])
      const makePose = (delegate: 'GPU' | 'CPU') =>
        vision.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetBuffer: poseModel, delegate },
          runningMode: 'VIDEO',
          // Two, so a second person in the picture can be noticed ("only one person", spec §1.4).
          numPoses: 2,
          // No outline: Body M makes its own. (The pose tool's outline also came back empty on the GPU path.)
          outputSegmentationMasks: false,
        })
      const pose = await makePose('GPU').catch(() => makePose('CPU'))
      const face = await vision.FaceDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: faceModel },
        runningMode: 'IMAGE',
        minDetectionConfidence: 0.3,
      })
      share = 1
      return { vision, pose, face }
    })().catch((e) => {
      loading = null
      share = 0
      throw e
    })
  }
  return loading.finally(() => listeners.delete(onProgress))
}
