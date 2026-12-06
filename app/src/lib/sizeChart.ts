/**
 * Built-in US size chart for ready-to-buy pieces (AD-33, owner: "Let us use the US style chart").
 * The tailor only ticks sizes; a size tag shows these reference BODY measurements.
 *
 * Source: Gap's official size charts, regular fit, read 2026-12-05.
 * - Women, tops, outerwear & dresses (bust, waist) and jeans & bottoms (waist, hip):
 *   https://www.gap.com/Asset_Archive/AllBrands/sizeChart/v3/division-chart.html?division=women
 * - Men, tops & outerwear (chest, neck) and bottoms (waist):
 *   https://www.gap.com/Asset_Archive/AllBrands/sizeChart/v3/division-chart.html?division=men
 * Values are copied exactly as published, in inches (each alpha size spans a range).
 * Gap's "sleeve" is left out: it is measured differently from the catalogue's arm length.
 * Codes are the measurement catalogue codes (anthro-output/1, AD-28).
 */
export const SIZES = ['XS', 'S', 'M', 'L', 'XL'] as const
export type Size = (typeof SIZES)[number]
export type ChartKind = 'women' | 'men'
export type ChartCode = 'bust_girth' | 'chest_girth' | 'waist_girth' | 'hip_girth' | 'neck_girth'

/** [from, to] in inches, as published. */
type Range = readonly [number, number]

export const SIZE_CHART_SOURCE = {
  name: 'Gap size charts (regular)',
  read: '2026-12-05',
  women: 'https://www.gap.com/Asset_Archive/AllBrands/sizeChart/v3/division-chart.html?division=women',
  men: 'https://www.gap.com/Asset_Archive/AllBrands/sizeChart/v3/division-chart.html?division=men',
} as const

export const SIZE_CHART: Record<ChartKind, Record<Size, Partial<Record<ChartCode, Range>>>> = {
  women: {
    XS: { bust_girth: [32.25, 33.25], waist_girth: [25.5, 26.5], hip_girth: [35.25, 36.25] },
    S: { bust_girth: [34.25, 35.25], waist_girth: [27.5, 28.5], hip_girth: [37.25, 38.25] },
    M: { bust_girth: [36.25, 37.25], waist_girth: [29.5, 30.5], hip_girth: [39.25, 40.25] },
    L: { bust_girth: [38.75, 40.25], waist_girth: [32, 33.5], hip_girth: [41.75, 43.25] },
    XL: { bust_girth: [42, 43.75], waist_girth: [35.5, 37.5], hip_girth: [45.25, 47.25] },
  },
  men: {
    XS: { chest_girth: [35, 36], waist_girth: [28, 29], neck_girth: [13.5, 14] },
    S: { chest_girth: [37, 38], waist_girth: [30, 31], neck_girth: [14, 14.5] },
    M: { chest_girth: [39, 41], waist_girth: [32, 34], neck_girth: [15, 15.5] },
    L: { chest_girth: [42, 44], waist_girth: [35, 37], neck_girth: [16, 16.5] },
    XL: { chest_girth: [45, 48], waist_girth: [38, 41], neck_girth: [17, 17.5] },
  },
}

/** Display order of the rows in a size tag. */
export const CHART_ROWS: Record<ChartKind, ChartCode[]> = {
  women: ['bust_girth', 'waist_girth', 'hip_girth'],
  men: ['chest_girth', 'waist_girth', 'neck_girth'],
}

const INCH = 2.54

/** "32 ¼–33 ¼ in" or "82–84.5 cm" (French: "82–84,5 cm") for one chart range; cm to the nearest 0.5. */
export function formatRange([from, to]: Range, unit: 'cm' | 'in', lang: 'en' | 'fr' = 'en'): string {
  if (unit === 'in') return `${inches(from)}–${inches(to)} in`
  const cm = (v: number) => {
    const s = String(Math.round(v * INCH * 2) / 2)
    return lang === 'fr' ? s.replace('.', ',') : s
  }
  return `${cm(from)}–${cm(to)} cm`
}

/**
 * Best fit (F24, T-F-12): of the sizes offered, the one closest to a person's body measurements
 * (cm). For each size, the distance from each value to that size's range (zero inside it) is added
 * up over the chart's rows; the smallest total wins, the smaller size on a tie. Null when fewer than
 * two of the rows are known, or nothing is offered. A suggestion only (AD-33).
 */
export function bestFit(chart: ChartKind, values: Partial<Record<string, number>>, offered: readonly Size[] = SIZES): Size | null {
  const rows = CHART_ROWS[chart].filter((code) => typeof values[code] === 'number')
  if (rows.length < 2) return null
  let best: Size | null = null
  let bestScore = Infinity
  for (const size of SIZES) {
    if (!offered.includes(size)) continue
    let score = 0
    for (const code of rows) {
      const [from, to] = SIZE_CHART[chart][size][code]!
      const v = values[code]! / INCH
      score += v < from ? from - v : v > to ? v - to : 0
    }
    if (score < bestScore - 1e-9) {
      best = size
      bestScore = score
    }
  }
  return best
}

const FRACTIONS: Record<number, string> = { 0: '', 0.25: ' ¼', 0.5: ' ½', 0.75: ' ¾' }
function inches(v: number): string {
  const whole = Math.floor(v)
  return whole + (FRACTIONS[v - whole] ?? String(v - whole).slice(1))
}
