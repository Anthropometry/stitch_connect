/**
 * T-BM-02 with the real r4 files (spec §5): the golden drawn people through the copied photo code, the
 * 25 features and the real bodym_r4.fp16.onnx in ONNX Runtime Web must give the model project's ONNX values
 * within 0.1 cm. Runs only where the owner's local `Model/` folder exists (never in Git, O5/O6).
 */
import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import * as ort from 'onnxruntime-web'
import { silhouette } from '../photo.js'
import { makePerson, modelInputs } from '../predict.js'
import { MANIFEST_SHA256 } from '../../../features/camera/bodymFiles.ts'

const MODEL = new URL('../../../../../Model/', import.meta.url)
const have = existsSync(new URL('MANIFEST.json', MODEL))
const golden = new URL('./golden/', import.meta.url)

describe.skipIf(!have)('Body M r4, real files', () => {
  it('the built-in manifest hash matches the local MANIFEST.json', () => {
    expect(createHash('sha256').update(readFileSync(new URL('MANIFEST.json', MODEL))).digest('hex')).toBe(MANIFEST_SHA256)
  })

  it('gives the model project ONNX values within 0.1 cm (model_cases.json)', async () => {
    const config = JSON.parse(readFileSync(new URL('model_config.json', MODEL), 'utf8'))
    const photos = Object.fromEntries(JSON.parse(readFileSync(new URL('cases.json', golden), 'utf8')).map((c) => [c.name, c]))
    const { cases } = JSON.parse(readFileSync(new URL('model_cases.json', golden), 'utf8'))
    const canvas = (name) => {
      const c = photos[name]
      const b = gunzipSync(readFileSync(new URL(c.prob, golden)))
      return silhouette(new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4), c.h, c.w, c.view, c.bodym_side, null).mask
    }
    ort.env.wasm.numThreads = 1
    const session = await ort.InferenceSession.create(new Uint8Array(readFileSync(new URL('bodym_r4.fp16.onnx', MODEL))))
    for (const c of cases) {
      const { person } = makePerson(config, { sex: c.person.sex, heightCm: c.person.height_cm, weightKg: c.person.weight_kg })
      const { x, xDims, g } = modelInputs(config, canvas(c.front), canvas(c.side), person)
      const out = await session.run({ x: new ort.Tensor('float32', x, xDims), g: new ort.Tensor('float32', g, [1, g.length]) })
      const z = out.z.data
      const cm = [...z].map((v, i) => v * config.y_scaler.std[i] + config.y_scaler.mean[i])
      cm.forEach((v, i) => expect(Math.abs(v - c.cm_onnx[i])).toBeLessThanOrEqual(0.1))
    }
  }, 120_000)
})
