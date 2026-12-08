// @vitest-environment node
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import FILES from '../src/features/camera/files.json'

/**
 * T-BM-06 / T-SEC-70: every camera file has a recorded SHA-256 and size, and the files in public/
 * match them (the Worker serves them as static files; this test lives here for Node access).
 * A file the build has not copied yet (the WebAssembly, copied by `prebuild`) is
 * checked when present.
 */
describe('camera files (files.json)', () => {
  const dir = join(import.meta.dirname, '..', 'public', FILES.base)
  const entries = Object.entries(FILES.files)

  it('lists the WebAssembly and both model files under a versioned folder', () => {
    expect(FILES.base).toMatch(/^models\/estimate-v0\/\d+\.\d+\.\d+\/$/)
    expect(Object.keys(FILES.files).sort()).toEqual(
      ['blaze_face_short_range.tflite', 'pose_landmarker_lite.task', 'vision_wasm_internal.js', 'vision_wasm_internal.wasm'].sort(),
    )
  })

  it.each(entries)('%s has a recorded hash and size', (_, f) => {
    expect(f.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(f.bytes).toBeGreaterThan(0)
  })

  it.each(entries)('%s in public/ matches its hash', (name, f) => {
    const p = join(dir, name)
    const models = name.endsWith('.task') || name.endsWith('.tflite')
    if (!models && !existsSync(p)) return
    const bytes = readFileSync(p)
    expect(bytes.byteLength).toBe(f.bytes)
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(f.sha256)
  })
})
