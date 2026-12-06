/** F18: the measurement catalogue (AD-28) and unit handling (D9). */
import { describe, expect, it } from 'vitest'
import { changedCodes, CODES, codesFor, HEIGHT, inRange, parseValue, showValue } from './measureCatalogue'

describe('catalogue', () => {
  it('women get 24 values and men 18, height included (model document)', () => {
    expect(codesFor('women').length + 1).toBe(24)
    expect(codesFor('men').length + 1).toBe(18)
    expect(codesFor('women').some((c) => c.code === 'chest_girth')).toBe(false)
    expect(codesFor('men').map((c) => c.code)).not.toContain('bust_girth')
  })

  it('codes are unique, lower-case and every range is sensible', () => {
    expect(new Set(CODES.map((c) => c.code)).size).toBe(CODES.length)
    for (const c of CODES) {
      expect(c.code).toMatch(/^[a-z_]+$/)
      expect(c.min).toBeGreaterThan(0)
      expect(c.max).toBeGreaterThan(c.min)
    }
    expect(HEIGHT.max).toBeGreaterThan(HEIGHT.min)
  })

  it('inRange refuses typing mistakes and unknown codes', () => {
    expect(inRange('waist_girth', 76)).toBe(true)
    expect(inRange('waist_girth', 760)).toBe(false)
    expect(inRange('height', 165)).toBe(true)
    expect(inRange('height', 16.5)).toBe(false)
    expect(inRange('belly_girth', 80)).toBe(false)
  })
})

describe('units', () => {
  it('parses cm and inches into cm, with a comma or a point', () => {
    expect(parseValue('76', 'cm')).toBe(76)
    expect(parseValue('76,5', 'cm')).toBe(76.5)
    expect(parseValue('30', 'in')).toBe(76.2)
    expect(parseValue(' ', 'cm')).toBeNull()
    expect(parseValue('7a', 'cm')).toBeNull()
    expect(parseValue('-3', 'cm')).toBeNull()
  })

  it('shows cm or inches, one decimal, French comma', () => {
    expect(showValue(76, 'cm')).toBe('76')
    expect(showValue(76.2, 'in')).toBe('30')
    expect(showValue(76.5, 'cm', 'fr')).toBe('76,5')
  })

  it('inches typed and shown again stay the same', () => {
    for (const s of ['30', '30.5', '41.2']) expect(showValue(parseValue(s, 'in')!, 'in')).toBe(s)
  })
})

describe('edited marks (owner, M4 Q6)', () => {
  it('lists the codes that changed since the tailor last opened the set', () => {
    const seen = { values: { waist_girth: 76, hip_girth: 100 }, height: 165 }
    expect(changedCodes(seen, { values: { waist_girth: 80, hip_girth: 100 }, height: 165 })).toEqual(['waist_girth'])
    expect(changedCodes(seen, { values: { hip_girth: 100, inseam: 78 }, height: 166 })).toEqual(['height', 'waist_girth', 'inseam'])
    expect(changedCodes(seen, { values: { waist_girth: 76, hip_girth: 100 }, height: 165 })).toEqual([])
    expect(changedCodes(null, { values: {}, height: null })).toEqual([])
  })
})
