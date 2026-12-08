/** Face hiding (T-BM-07c, SEC-107) and file checks (T-BM-06, T-SEC-70). */
import { describe, expect, it } from 'vitest'
import { shot } from './bodyFixture'
import { cover, coverBoxes, enlarge, headZone, type Box } from './faceHide'
import { checkBytes, IntegrityError } from './vision'
import type { Pt } from './estimate'

const inside = (b: Box, x: number, y: number) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h

/** The fixture person's head outline (pixels), from the mask rows above the neck. */
function headPixels(s: ReturnType<typeof shot>): [number, number][] {
  const out: [number, number][] = []
  const m = s.mask!
  const P = s.pts
  for (let y = 0; y < m.h; y++) {
    if (y / m.h > P[11].y - 0.03) break
    for (let x = 0; x < m.w; x++) if (m.data[y * m.w + x] > 0.5) out.push([x, y])
  }
  return out
}

/** The same person, smaller and lower in the picture (anthro-collect F6's failure case). */
function smallLow(P: Pt[]): Pt[] {
  return P.map((p) => ({ ...p, x: 0.3 + (p.x - 0.5) * 0.5, y: 0.45 + (p.y - 0.09) * 0.5 }))
}

describe('face hiding (T-BM-07c)', () => {
  it('covers the whole head in every view', () => {
    for (const v of ['front', 'back', 'side'] as const) {
      const s = shot(v)
      const zone = headZone(s.pts, s.w, s.h)!
      expect(zone, v).not.toBeNull()
      const head = headPixels(s)
      expect(head.length).toBeGreaterThan(50)
      expect(head.every(([x, y]) => inside(zone, x, y)), v).toBe(true)
    }
  })

  it('follows a person who stands small and low in the picture, not a fixed guide position', () => {
    const s = shot('front')
    const P = smallLow(s.pts)
    const zone = headZone(P, s.w, s.h)!
    const nose = [P[0].x * s.w, P[0].y * s.h]
    expect(inside(zone, nose[0], nose[1])).toBe(true)
    // The head of the small person is about half the size; the zone still reaches above the head top.
    expect(zone.y).toBeLessThan(P[0].y * s.h - 0.06 * s.h)
  })

  it('covers every detected face, bystanders too, enlarged', () => {
    const s = shot('front')
    const bystander = { x: 20, y: 30, w: 30, h: 30 }
    const boxes = coverBoxes(s.pts, [bystander], s.w, s.h)!
    expect(boxes).toHaveLength(2)
    expect(boxes[1].w).toBeGreaterThan(bystander.w)
    expect([...Array(30).keys()].every((i) => inside(boxes[1], bystander.x + i, bystander.y + i))).toBe(true)
    expect(enlarge({ x: -100, y: -100, w: 10, h: 10 }, 100, 100)).toBeNull()
  })

  it('no head zone → the photo is not kept (SEC-107)', () => {
    expect(coverBoxes(null, [{ x: 0, y: 0, w: 10, h: 10 }], 100, 100)).toBeNull()
    const P = shot('front').pts.map((p, i) => (i <= 10 ? { ...p, v: 0 } : p))
    expect(headZone(P, 360, 640)).toBeNull()
  })

  it('covers with one flat colour, the average of the covered pixels', () => {
    const w = 4
    const rgba = new Uint8ClampedArray(w * 2 * 4)
    for (let i = 0; i < rgba.length; i += 4) rgba.set(i < 16 ? [0, 0, 0, 255] : [200, 100, 50, 255], i)
    cover(rgba, w, [{ x: 0, y: 0, w: 4, h: 2 }])
    for (let i = 0; i < rgba.length; i += 4) expect([...rgba.slice(i, i + 4)]).toEqual([100, 50, 25, 255])
    cover(rgba, w, [{ x: 0, y: 0, w: 0, h: 0 }])
  })
})

describe('camera files are checked before use (T-BM-06)', () => {
  const bytes = new TextEncoder().encode('model bytes')
  const sha = async (b: Uint8Array) =>
    [...new Uint8Array(await crypto.subtle.digest('SHA-256', b as Uint8Array<ArrayBuffer>))].map((x) => x.toString(16).padStart(2, '0')).join('')

  it('accepts the exact file and refuses one changed byte, a wrong size or a missing hash', async () => {
    const good = { sha256: await sha(bytes), bytes: bytes.byteLength }
    await expect(checkBytes('m', bytes, good)).resolves.toBe(bytes)
    const bad = bytes.slice()
    bad[3] ^= 1
    await expect(checkBytes('m', bad, good)).rejects.toBeInstanceOf(IntegrityError)
    await expect(checkBytes('m', bytes.slice(1), good)).rejects.toBeInstanceOf(IntegrityError)
    await expect(checkBytes('m', bytes, { sha256: '', bytes: bytes.byteLength })).rejects.toBeInstanceOf(IntegrityError)
  })
})
