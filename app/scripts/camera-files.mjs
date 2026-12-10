/**
 * M5 camera files (spec §2.2, AD-23, SEC-70). Served from our own address, never a CDN.
 *
 *   node scripts/camera-files.mjs          copy MediaPipe's WebAssembly files next to the models (runs before every build)
 *   node scripts/camera-files.mjs --hash   also write their SHA-256 to src/features/camera/files.json (after changing a file)
 *
 * The two model files (pose_landmarker_lite.task, blaze_face_short_range.tflite) are kept in the repo under
 * public/models/estimate-v0/<version>/; the WebAssembly files come from the pinned npm package.
 * The app checks every file against files.json before use, so a changed byte stops the camera.
 *
 * M8 (spec §3.1): ONNX Runtime Web's WebAssembly is copied the same way, checked against ortFiles.json.
 * The Body M model files are not here: the Worker serves them from R2 sc-models (AD-47).
 */
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const filesJson = join(app, 'src/features/camera/files.json')
const spec = JSON.parse(readFileSync(filesJson, 'utf8'))
const dir = join(app, 'public', spec.base)
const wasmSrc = join(app, 'node_modules/@mediapipe/tasks-vision/wasm')

mkdirSync(dir, { recursive: true })
for (const name of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) copyFileSync(join(wasmSrc, name), join(dir, name))

const ortJson = join(app, 'src/features/camera/ortFiles.json')
const ort = JSON.parse(readFileSync(ortJson, 'utf8'))
const ortDir = join(app, 'public', ort.base)
mkdirSync(ortDir, { recursive: true })
for (const name of Object.keys(ort.files)) copyFileSync(join(app, 'node_modules/onnxruntime-web/dist', name), join(ortDir, name))

if (process.argv.includes('--hash')) {
  for (const name of Object.keys(ort.files)) {
    const p = join(ortDir, name)
    ort.files[name] = { sha256: createHash('sha256').update(readFileSync(p)).digest('hex'), bytes: statSync(p).size }
  }
  writeFileSync(ortJson, JSON.stringify(ort, null, 2) + '\n')
  for (const name of Object.keys(spec.files)) {
    const p = join(dir, name)
    if (!existsSync(p)) throw new Error(`missing camera file: ${name}`)
    spec.files[name] = { sha256: createHash('sha256').update(readFileSync(p)).digest('hex'), bytes: statSync(p).size }
  }
  writeFileSync(filesJson, JSON.stringify(spec, null, 2) + '\n')
  console.log('camera files: hashes written')
} else {
  console.log('camera files: copied')
}
