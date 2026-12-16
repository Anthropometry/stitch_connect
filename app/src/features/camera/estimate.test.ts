/** estimate-v0 (M5 spec §1.4–1.5): parity with the prototype (T-BM-10), photo checks, contract checks (T-BM-01/03/05). The engine itself left the camera with M8 (A1). */
import { describe, expect, it } from 'vitest'
import { FIXTURE_HEIGHT as H, shot } from './bodyFixture'
import { checkShot, CODE_OF, DARK_LUMA, analyse, ellipse, judge, meanLuma, namesFor, rowRun } from './estimate'
import { checkInput, oneQuality, readOutput, stateOf, valuesOf, type AnthroOutput } from './contract'
import { analyse as legacy } from './legacyAnalyse.fixture'
import { CODES } from '../../lib/measureCatalogue'

const three = (o = {}) => [shot('front', o), shot('back', o), shot('side', o)]

describe('estimate-v0 parity with the prototype (T-BM-10)', () => {
  it('gives the prototype numbers wherever the prototype did not substitute a typical value', () => {
    const shots = three()
    const old = legacy(shots, H) as { values: Record<string, number>; estimated: string[] }
    for (const set of ['women', 'men'] as const) {
      const now = analyse(shots, H, set)
      expect(now.problems).toEqual([])
      for (const name of namesFor(set)) {
        if (old.estimated.includes(name)) continue
        expect(now.values[CODE_OF[name](set)], name).toBe(old.values[name])
      }
    }
    // The fixture is a real-looking body: the prototype measured (did not guess) nearly everything.
    expect(old.estimated.length).toBeLessThanOrEqual(2)
  })

  it('returns only catalogue codes of the set, inside their ranges', () => {
    for (const set of ['women', 'men'] as const) {
      const v = analyse(three(), H, set).values
      expect(Object.keys(v).length).toBeGreaterThan(15)
      for (const [code, cm] of Object.entries(v)) {
        const c = CODES.find((x) => x.code === code)!
        expect(c[set], code).toBe(true)
        expect(cm).toBeGreaterThanOrEqual(c.min)
        expect(cm).toBeLessThanOrEqual(c.max)
      }
    }
    expect(analyse(three(), H, 'men').values.chest_girth).toBeGreaterThan(0)
    expect(analyse(three(), H, 'men').values.bust_girth).toBeUndefined()
  })

  it('keeps the prototype helpers', () => {
    expect(ellipse(30, 30)).toBeCloseTo(Math.PI * 30, 5)
    expect(rowRun(null, 0.5, 0.5)).toBeNull()
  })
})

describe('photo checks: rejected with the reason (owner Q2)', () => {
  it('passes good photos', () => {
    for (const v of ['front', 'back', 'side'] as const) expect(checkShot(shot(v), H, 'women'), v).toBeNull()
  })
  it('rejects a dark photo', () => {
    expect(checkShot(shot('front'), H, 'women', DARK_LUMA - 1)).toBe('dark')
    expect(meanLuma(new Uint8ClampedArray(64 * 4).fill(10))).toBeLessThan(DARK_LUMA)
  })
  it('rejects a photo with no outline, or a broken one', () => {
    expect(checkShot(shot('front', { noMask: true }), H, 'women')).toBe('outline')
    expect(checkShot(shot('side', { noMask: true }), H, 'women')).toBe('outline')
    expect(checkShot(shot('front', { brokenWaist: true }), H, 'women')).toBe('outline')
  })
  it('rejects arms held against the body', () => {
    expect(checkShot(shot('front', { armsIn: true }), H, 'women')).toBe('arms')
  })
  it('rejects legs that touch', () => {
    expect(checkShot(shot('front', { legsTogether: true }), H, 'women')).toBe('feet')
  })
  it('rejects impossible sizes (the wrong height for the person)', () => {
    expect(checkShot(shot('back'), 60, 'women')).toBe('impossible')
  })
  it('never makes up a value: a bad photo gives no set, only the photo to retake', () => {
    const r = analyse([shot('front'), shot('back'), shot('side', { noMask: true })], H, 'women')
    expect(r.values).toEqual({})
    expect(r.problems).toEqual([{ view: 'side', problem: 'outline' }])
    expect(analyse([shot('front')], H, 'women').problems.map((p) => p.view)).toEqual(['back', 'side'])
  })
})

describe('live check (prototype judge, plus one person)', () => {
  it('accepts the BodyM pose and asks for the right fix', () => {
    expect(judge('front', shot('front').pts)).toBeNull()
    expect(judge('back', shot('back').pts)).toBeNull()
    expect(judge('side', shot('side').pts)).toBeNull()
    expect(judge('front', shot('back').pts)).toBe('face')
    expect(judge('back', shot('front').pts)).toBe('back')
    expect(judge('side', shot('front').pts)).toBe('side')
    expect(judge('front', null)).toBe('enter')
    expect(judge('front', shot('front').pts, 2)).toBe('one')
  })
})

describe('pose check fixes (owner test photos, 2026-12-11)', () => {
  type P = { x: number; y: number; v: number }
  const move = (pts: P[], f: (p: P) => P) => pts.map(f)
  const front = () => shot('front').pts as P[]
  // Puts the top of the head (as judge works it out) at `top` of the picture.
  const headAt = (pts: P[], top: number) => {
    const foot = Math.max(pts[27].y, pts[28].y, pts[29].y, pts[30].y)
    const head = pts[0].y - (foot - pts[0].y) * 0.075
    return move(pts, (p) => ({ ...p, y: p.y - head + top }))
  }

  it('a head fully in the picture near the top is accepted; only one at the edge is refused', () => {
    expect(judge('front', headAt(front(), 0.02))).toBeNull()
    expect(judge('front', headAt(front(), -0.01))).toBe('head')
  })

  it('feet half-hidden by a long dress (low ankle score) still count as in view', () => {
    const pts = move(front(), (p) => p)
    pts[27] = { ...pts[27], v: 0.4 }
    pts[28] = { ...pts[28], v: 0.35 }
    expect(judge('front', pts)).toBeNull()
    pts[27] = { ...pts[27], v: 0.1 }
    pts[28] = { ...pts[28], v: 0.1 }
    expect(judge('front', pts)).toBe('feet')
  })

  it('gallery: a mirrored front photo is accepted (the live camera still checks the direction)', () => {
    const mirrored = move(front(), (p) => ({ ...p, x: 1 - p.x }))
    expect(judge('front', mirrored, 1, true)).toBeNull()
    expect(judge('front', mirrored)).toBe('face')
  })

  it('gallery: arms close to the body and an off-centre person are accepted; side-on is still refused', () => {
    const pts = front()
    const armsIn = move(pts, (p) => p)
    for (const [w, h] of [
      [15, 23],
      [16, 24],
    ])
      armsIn[w] = { ...armsIn[w], x: armsIn[h].x }
    expect(judge('front', armsIn)).toBe('arms')
    expect(judge('front', armsIn, 1, true)).toBeNull()
    const left = move(pts, (p) => ({ ...p, x: p.x - 0.25 }))
    expect(judge('front', left)).toBe('center')
    expect(judge('front', left, 1, true)).toBeNull()
    expect(judge('front', shot('side').pts, 1, true)).toBe('face')
  })
})

describe('anthro-output/1 (T-BM-01, T-BM-03, T-BM-05)', () => {
  // A valid result (once made by estimate-v0, now fixed here).
  const run = (): AnthroOutput => ({
    schema: 'anthro-output/1',
    catalogue: 'stitch-connect/m4a',
    model_version: 'test',
    person: { sex: 'female', height_cm: H, height_kind: 'measured', weight_kg: null, weight_kind: null },
    retake: { flag: false, reasons: [] },
    warnings: [],
    measurements: Object.fromEntries(Object.entries(analyse(three(), H, 'women').values).map(([c, v]) => [c, { value_cm: v, quality: 'rough', source: 'geometry', definition_match: 'presumed', expected_error_cm: null, error_basis: null, flags: [] }])),
  })

  it('refuses anything that is not anthro-output/1', () => {
    expect(readOutput({ ...run(), schema: 'anthro-output/2' })).toEqual({ ok: false, error: 'schema' })
    expect(readOutput(null)).toEqual({ ok: false, error: 'schema' })
    expect(readOutput({ ...run(), warnings: [1] })).toEqual({ ok: false, error: 'shape' })
    expect(readOutput({ ...run(), retake: { flag: 'no', reasons: [] } })).toEqual({ ok: false, error: 'shape' })
    expect(readOutput({ ...run(), measurements: { waist_girth: { value_cm: '70', quality: 'rough', source: 'x' } } })).toEqual({
      ok: false,
      error: 'shape',
    })
  })

  it('accepts a measurement the model cannot give: no value and no source (women\'s bust point rows)', () => {
    const base = run()
    const out = { ...base, measurements: { ...base.measurements, bust_point_distance: { value_cm: null, source: null, quality: 'not_available', definition_match: null, expected_error_cm: null, error_basis: null, flags: [] } } }
    expect(readOutput(out).ok).toBe(true)
    expect(readOutput({ ...base, measurements: { waist_girth: { value_cm: 70, quality: 'rough', source: null } } })).toEqual({ ok: false, error: 'shape' })
  })

  it('names the four states from fixture JSON', () => {
    const base = run()
    const m = (v: number | null) => ({ value_cm: v, quality: 'good', source: 'model', definition_match: 'same', expected_error_cm: 2.4, error_basis: 'test', flags: [] })
    const fx = (measurements: AnthroOutput['measurements'], flag = false): AnthroOutput => ({ ...base, retake: { flag, reasons: flag ? ['tilt'] : [] }, measurements })
    expect(stateOf(fx({ a: m(1), b: m(2) }))).toBe('success')
    expect(stateOf(fx({ a: m(1), b: m(2) }, true))).toBe('retake')
    expect(stateOf(fx({ a: m(1), b: m(null) }))).toBe('partial')
    expect(stateOf(fx({ a: m(null) }))).toBe('refused')
    expect(stateOf(fx({}))).toBe('refused')
    expect(valuesOf(fx({ a: m(1), b: m(null) }))).toEqual({ a: 1 })
    expect(oneQuality(fx({ a: m(1), b: { ...m(2), quality: 'rough' } }))).toBeNull()
  })

  it('refuses heights and weights outside the limits before measuring', () => {
    expect(checkInput(99, null)).toBe('height')
    expect(checkInput(231, null)).toBe('height')
    expect(checkInput(170, 19)).toBe('weight')
    expect(checkInput(170, 251)).toBe('weight')
    expect(checkInput(100, 20)).toBeNull()
    expect(checkInput(230, 250)).toBeNull()
    expect(checkInput(Number.NaN, null)).toBe('height')
  })
})
