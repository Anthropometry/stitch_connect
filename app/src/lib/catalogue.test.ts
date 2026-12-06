/** T-F-09 ranking, prices, search folding and continent data (M2). */
import { describe, expect, it } from 'vitest'
import { closeness, fold, formatPrice, shortPlace, shuffle } from './catalogue'
import { continentOf } from './continents'
import { COUNTRIES } from './stitchData'

describe('continents', () => {
  it('every country in the country list has a continent', () => {
    const missing = COUNTRIES.filter((c) => !continentOf(c.code)).map((c) => c.code)
    expect(missing).toEqual([])
  })
  it('places Cameroon in Africa and France in Europe', () => {
    expect(continentOf('CM')).toBe('AF')
    expect(continentOf('FR')).toBe('EU')
  })
})

describe('closeness (T-F-09): city → country → continent → elsewhere', () => {
  const me = { country: 'CM', city: 'Douala' }
  it('ranks in the owner order', () => {
    expect(closeness(me, { country: 'CM', city: 'douala' })).toBe(0)
    expect(closeness(me, { country: 'CM', city: 'Yaoundé' })).toBe(1)
    expect(closeness(me, { country: 'NG', city: 'Lagos' })).toBe(2)
    expect(closeness(me, { country: 'FR', city: 'Paris' })).toBe(3)
  })
  it('ignores accents when comparing cities', () => {
    expect(closeness({ country: 'CM', city: 'Yaounde' }, { country: 'CM', city: 'Yaoundé' })).toBe(0)
  })
  it('a person with no country sees everyone as elsewhere', () => {
    expect(closeness({ country: null, city: '' }, { country: 'CM', city: 'Douala' })).toBe(3)
  })
})

describe('prices', () => {
  it('whole numbers with spaced thousands and the currency symbol', () => {
    expect(formatPrice(15000, 'XAF')).toBe('15 000 FCFA')
    expect(formatPrice(650, 'GHS')).toBe('650 GH₵')
    expect(formatPrice(1250000, 'XAF')).toBe('1 250 000 FCFA')
    expect(formatPrice(null, null)).toBe('')
  })
})

describe('helpers', () => {
  it('fold removes accents and capitals', () => {
    expect(fold('Kaba ÉCLAT')).toBe('kaba eclat')
  })
  it('shortPlace joins area and city', () => {
    expect(shortPlace({ area: 'Akwa', city: 'Douala' })).toBe('Akwa, Douala')
    expect(shortPlace({ area: '', city: 'Douala' })).toBe('Douala')
  })
  it('shuffle keeps every item and changes the order with the random source', () => {
    const list = [1, 2, 3, 4, 5]
    const out = shuffle(list, () => 0)
    expect([...out].sort()).toEqual(list)
    expect(out).not.toEqual(list)
    expect(list).toEqual([1, 2, 3, 4, 5])
  })
})
