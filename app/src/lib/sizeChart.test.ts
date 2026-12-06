/** T-F-12: size chart integrity and display (AD-33). */
import { describe, expect, it } from 'vitest'
import { bestFit, CHART_ROWS, formatRange, SIZE_CHART, SIZES } from './sizeChart'

describe('size chart', () => {
  for (const kind of ['women', 'men'] as const) {
    it(`${kind}: every size has every row, ranges are ordered and grow with the size`, () => {
      for (const code of CHART_ROWS[kind]) {
        let prev = 0
        for (const size of SIZES) {
          const r = SIZE_CHART[kind][size][code]
          expect(r, `${kind} ${size} ${code}`).toBeDefined()
          const [from, to] = r!
          expect(from).toBeLessThanOrEqual(to)
          expect(from).toBeGreaterThanOrEqual(prev) // published ranges may touch (men's neck)
          prev = to
        }
      }
    })
  }

  it('matches the published values (spot checks)', () => {
    expect(SIZE_CHART.women.M.bust_girth).toEqual([36.25, 37.25])
    expect(SIZE_CHART.men.L.neck_girth).toEqual([16, 16.5])
  })
})

describe('formatRange', () => {
  it('inches with fractions', () => {
    expect(formatRange([32.25, 33.75], 'in')).toBe('32 ¼–33 ¾ in')
    expect(formatRange([30, 30.5], 'in')).toBe('30–30 ½ in')
  })
  it('centimetres to the nearest half, with a French comma', () => {
    expect(formatRange([32.25, 33.25], 'cm')).toBe('82–84.5 cm')
    expect(formatRange([32.25, 33.25], 'cm', 'fr')).toBe('82–84,5 cm')
  })
})

describe('best fit (F24, fixed vectors)', () => {
  it('a body inside every M range gets M', () => {
    expect(bestFit('women', { bust_girth: 93, waist_girth: 76, hip_girth: 101 })).toBe('M')
    expect(bestFit('men', { chest_girth: 100, waist_girth: 84, neck_girth: 38.5 })).toBe('M')
  })

  it('two known rows are enough; one is not', () => {
    expect(bestFit('women', { bust_girth: 93, waist_girth: 76 })).toBe('M')
    expect(bestFit('women', { bust_girth: 93 })).toBeNull()
    expect(bestFit('women', {})).toBeNull()
  })

  it('only offered sizes count; the nearest wins', () => {
    expect(bestFit('women', { bust_girth: 93, waist_girth: 76, hip_girth: 101 }, ['S', 'L'])).toBe('S')
    expect(bestFit('women', { bust_girth: 93, waist_girth: 76, hip_girth: 101 }, [])).toBeNull()
  })

  it('a body beyond the chart gets the end size', () => {
    expect(bestFit('women', { bust_girth: 130, waist_girth: 110, hip_girth: 135 })).toBe('XL')
    expect(bestFit('women', { bust_girth: 70, waist_girth: 55, hip_girth: 80 })).toBe('XS')
  })

  it('values the chart does not use are ignored', () => {
    expect(bestFit('men', { chest_girth: 100, waist_girth: 84, inseam: 300 })).toBe('M')
  })
})
