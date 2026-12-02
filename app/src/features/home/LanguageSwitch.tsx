import { useI18n } from '../../i18n/I18nProvider'
import { LANGUAGES } from '../../i18n/language'

export function LanguageSwitch() {
  const { lang, setLang, t } = useI18n()
  return (
    <div role="group" aria-label={t('lang.label')} className="inline-flex rounded-full border border-line bg-card p-1">
      {LANGUAGES.map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={lang === code}
          onClick={() => setLang(code)}
          className={
            'min-h-11 min-w-11 rounded-full px-4 text-sm font-semibold transition-colors ' +
            (lang === code ? 'bg-espresso text-ivory' : 'text-muted hover:text-ink')
          }
        >
          {t(code === 'en' ? 'lang.en' : 'lang.fr')}
        </button>
      ))}
    </div>
  )
}
