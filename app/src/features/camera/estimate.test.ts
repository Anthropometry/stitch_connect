/** estimate-v0 (M5 spec §1.4–1.5): parity with the prototype (T-BM-10), photo checks, contract (T-BM-01/03/05). */
import { describe, expect, it } from 'vitest'
import { FIXTURE_HEIGHT as H, shot } from './bodyFixture'
import { checkShot, CODE_OF, DARK_LUMA, analyse, ellipse, judge, meanLuma, namesFor, rowRun } from './estimate'
import { checkInput, oneQuality, readOutput, stateOf, valuesOf, type AnthroOutput } from './contract'
import { estimateV0 } from './engine'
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

describe('anthro-output/1 (T-BM-01, T-BM-03, T-BM-05)', () => {
  const run = (shots = three()) =>
    estimateV0.run({ set: 'women', heightCm: H, heightKind: 'measured', weightKg: null, weightKind: null, shots })

  it('estimate-v0 returns the contract, every value rough / geometry, all three views', () => {
    const out = run()
    expect(readOutput(JSON.parse(JSON.stringify(out))).ok).toBe(true)
    expect(estimateV0.needs.views).toEqual(['front', 'side', 'back'])
    expect(Object.values(out.measurements).every((m) => m.quality === 'rough' && m.source === 'geometry')).toBe(true)
    expect(oneQuality(out)).toBe('rough')
    expect(stateOf(out)).toBe('success')
    expect(valuesOf(out)).toEqual(analyse(three(), H, 'women').values)
    expect(out.person).toMatchObject({ sex: 'female', height_cm: H, height_kind: 'measured', weight_kg: null })
  })

  it('a bad photo gives a refused result with the reasons', () => {
    const out = run([shot('front'), shot('back'), shot('side', { noMask: true })])
    expect(stateOf(out)).toBe('refused')
    expect(out.retake.reasons).toEqual(['side:outline'])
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
