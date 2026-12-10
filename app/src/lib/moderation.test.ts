import { describe, expect, it } from 'vitest'
import { typeId } from './moderation'

describe('garment type id from its English name', () => {
  it('is lower case words joined by underscores', () => {
    expect(typeId('Capes and shawls')).toBe('capes_and_shawls')
    expect(typeId('  Kaba & Slit ')).toBe('kaba_slit')
    expect(typeId('Boubou brodé')).toBe('boubou_brode')
    expect(typeId('!!!')).toBe('')
  })
})
