import { describe, expect, it } from 'vitest'
import { en } from './en'
import { fr } from './fr'
import { DICTIONARIES, isLanguage, loadLanguage, saveLanguage, translate } from './language'

describe('dictionaries (T-F-06)', () => {
  it('French has exactly the same keys as English', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort())
  })

  it('no text is empty in either language', () => {
    for (const dict of Object.values(DICTIONARIES)) {
      for (const [key, text] of Object.entries(dict)) expect(text.trim(), key).not.toBe('')
    }
  })

  it('translates by language', () => {
    expect(translate('en', 'notFound.title')).toBe('Page not found')
    expect(translate('fr', 'notFound.title')).toBe('Page introuvable')
  })
})

describe('saved language choice', () => {
  const memory = () => {
    const store = new Map<string, string>()
    return {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    }
  }

  it('defaults to English when nothing is saved', () => {
    expect(loadLanguage(memory())).toBe('en')
    expect(loadLanguage(undefined)).toBe('en')
  })

  it('remembers French', () => {
    const storage = memory()
    saveLanguage(storage, 'fr')
    expect(loadLanguage(storage)).toBe('fr')
  })

  it('ignores an unknown saved value', () => {
    const storage = memory()
    storage.setItem('sc-ui-language', 'de')
    expect(loadLanguage(storage)).toBe('en')
  })

  it('falls back to English when storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(loadLanguage(blocked)).toBe('en')
    expect(() => saveLanguage(blocked, 'fr')).not.toThrow()
  })

  it('recognises only en and fr', () => {
    expect(isLanguage('en')).toBe(true)
    expect(isLanguage('fr')).toBe(true)
    expect(isLanguage('EN')).toBe(false)
    expect(isLanguage(1)).toBe(false)
  })
})
