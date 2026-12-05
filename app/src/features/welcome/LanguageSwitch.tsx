import { useI18n } from '../../i18n/I18nProvider'
import { LANGUAGES } from '../../i18n/language'

/**
 * English / French choice (AD-07). The one deliberate addition to the prototype's welcome
 * screen (AD-39): a small pill on the photo's top-right corner, opposite the logo, so the
 * welcome body below the photo stays exactly as designed and fits one phone screen.
 */
export function LanguageSwitch() {
  const { lang, setLang, t } = useI18n()
  return (
    <div
      role="group"
      aria-label={t('lang.label')}
      className="absolute right-[22px] top-[22px] z-[2] flex gap-[2px] rounded-full bg-[rgba(30,20,16,.45)] p-[3px]"
    >
      {LANGUAGES.map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={lang === code}
          aria-label={t(code === 'en' ? 'lang.en' : 'lang.fr')}
          onClick={() => setLang(code)}
          // `!` (important): the prototype's `.sf button` reset (font, colour, alignment) would
          // otherwise win over Tailwind utilities.
          className={
            'h-[30px] min-w-[40px] rounded-full text-center! text-[12px]! font-extrabold! tracking-[.08em] ' +
            (lang === code ? 'bg-[#fff]! text-[#2b211d]!' : 'text-[#fff]!')
          }
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
