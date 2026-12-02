import { Link } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'

export function NotFound() {
  const { t } = useI18n()
  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col items-start justify-center px-6">
      <h1 className="font-serif text-3xl text-espresso">{t('notFound.title')}</h1>
      <p className="mt-3 text-muted">{t('notFound.body')}</p>
      <Link href="/" className="mt-6 font-semibold text-cocoa underline underline-offset-4">
        {t('notFound.back')}
      </Link>
    </main>
  )
}
