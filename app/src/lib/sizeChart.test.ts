/** T-F-12: size chart integrity and display (AD-33). */
import { describe, expect, it } from 'vitest'
import { CHART_ROWS, formatRange, SIZE_CHART, SIZES } from './sizeChart'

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
