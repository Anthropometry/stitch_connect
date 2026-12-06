/** Region and specialty names follow the interface language (owner request 2026-12-06). */
import { describe, expect, it } from 'vitest'
import { regionName, specialtyName, storedNamesFor } from './labels'
import { SPECIALTIES } from './stitchData'
import { countryByCode } from './stitchData'

describe('regionName', () => {
  it('shows Cameroon regions in English for English users', () => {
    expect(regionName('CM', 'Nord-Ouest', 'en')).toBe('North-West')
    expect(regionName('CM', 'Extrême-Nord', 'en')).toBe('Far North')
    expect(regionName('CM', 'Adamaoua', 'en')).toBe('Adamawa')
  })
  it('keeps the official French names for French users', () => {
    expect(regionName('CM', 'Nord-Ouest', 'fr')).toBe('Nord-Ouest')
  })
  it('has an English name for every Cameroon region in the list', () => {
    const missing = countryByCode('CM')!.regions.filter((r) => regionName('CM', r, 'en') === r && !['Centre', 'Littoral'].includes(r))
    expect(missing).toEqual([])
  })
  it('leaves other countries and empty values unchanged', () => {
    expect(regionName('HT', 'Nord-Ouest', 'en')).toBe('Nord-Ouest')
    expect(regionName('CM', '', 'en')).toBe('')
    expect(regionName(null, 'Nord', 'en')).toBe('Nord')
  })
})

describe('specialtyName', () => {
  it('has a French name for every specialty', () => {
    expect(SPECIALTIES.filter((s) => specialtyName(s, 'fr') === s && s !== 'Kente')).toEqual([])
  })
  it('keeps English as stored', () => {
    expect(specialtyName('Bridal', 'en')).toBe('Bridal')
    expect(specialtyName('Bridal', 'fr')).toBe('Mariage')
  })
})

describe('storedNamesFor (search)', () => {
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  it('finds the stored name for a translated region or specialty', () => {
    expect(storedNamesFor('north-west', fold)).toEqual(['Nord-Ouest'])
    expect(storedNamesFor('far north', fold)).toEqual(['Extrême-Nord'])
    expect(storedNamesFor('mariage', fold)).toEqual(['Bridal'])
    expect(storedNamesFor('tenues de soiree', fold)).toEqual(['Evening and party wear'])
  })
  it('adds nothing when the stored name already matches or the text is short', () => {
    expect(storedNamesFor('littoral', fold)).toEqual([])
    expect(storedNamesFor('kente', fold)).toEqual([])
    expect(storedNamesFor('no', fold)).toEqual([])
  })
  it('never returns more than three names', () => {
    expect(storedNamesFor('tenues', fold).length).toBeLessThanOrEqual(3)
  })
})
