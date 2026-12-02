import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { MessageKey } from './en'
import { loadLanguage, saveLanguage, translate, type Language } from './language'

interface I18n {
  lang: Language
  setLang: (lang: Language) => void
  t: (key: MessageKey) => string
}

const I18nContext = createContext<I18n | null>(null)

const browserStorage = (): Storage | undefined => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => loadLanguage(browserStorage()))

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const setLang = useCallback((next: Language) => {
    setLangState(next)
    saveLanguage(browserStorage(), next)
  }, [])

  const value = useMemo<I18n>(() => ({ lang, setLang, t: (key) => translate(lang, key) }), [lang, setLang])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider')
  return ctx
}
