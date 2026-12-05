import { Link } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'

export function NotFound() {
  const { t } = useI18n()
  return (
    <div className="page fade-in">
      <div className="pad" style={{ paddingTop: 60 }}>
        <h1 className="serif h1">{t('notFound.title')}</h1>
        <p className="muted">{t('notFound.body')}</p>
      </div>
      <div className="foot">
        <Link href="/" className="btn ghost">
          {t('notFound.back')}
        </Link>
      </div>
    </div>
  )
}
