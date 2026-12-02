import { useI18n } from '../../i18n/I18nProvider'
import { LanguageSwitch } from './LanguageSwitch'

/** M0 placeholder home screen in the Stitch Connect design. Real screens arrive from M1. */
export function Home() {
  const { t } = useI18n()
  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col px-6 pb-10 pt-12">
      <div className="flex items-center justify-between">
        <img src="/brand/stitch-logo.png" alt={t('app.name')} width={56} height={56} />
        <LanguageSwitch />
      </div>
      <h1 className="mt-16 font-serif text-[44px] leading-[1.02] text-espresso">
        {t('home.titleStart')}
        <br />
        <i className="text-cocoa">{t('home.titleEnd')}</i>
      </h1>
      <p className="mt-5 max-w-[340px] text-[15px] leading-relaxed text-muted">{t('home.lead')}</p>
      <p className="mt-auto rounded-2xl border border-line bg-card px-4 py-3 text-sm text-ink">{t('home.status')}</p>
    </main>
  )
}
