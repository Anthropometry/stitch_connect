import { en, type MessageKey, type Messages } from './en'
import { fr } from './fr'

/** Interface languages (AD-07). English is the default. */
export const LANGUAGES = ['en', 'fr'] as const
export type Language = (typeof LANGUAGES)[number]

export const DICTIONARIES: Record<Language, Messages> = { en, fr }

const STORAGE_KEY = 'sc-ui-language'

export const isLanguage = (value: unknown): value is Language =>
  typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value)

/** The saved choice, or English. Storage can be blocked (private mode), so failures fall back. */
export function loadLanguage(storage: Pick<Storage, 'getItem'> | undefined): Language {
  try {
    const saved = storage?.getItem(STORAGE_KEY)
    return isLanguage(saved) ? saved : 'en'
  } catch {
    return 'en'
  }
}

export function saveLanguage(storage: Pick<Storage, 'setItem'> | undefined, lang: Language): void {
  try {
    storage?.setItem(STORAGE_KEY, lang)
  } catch {
    // Not saved: the choice still applies for this visit.
  }
}

export const translate = (lang: Language, key: MessageKey): string => DICTIONARIES[lang][key]
