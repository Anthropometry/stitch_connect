import { Link } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'

/** M0 only: where "Create an account" and "Sign in" lead until M1 builds those steps. */
export function ComingSoon() {
  const { t } = useI18n()
  return (
    <div className="page fade-in">
      <div className="pad" style={{ paddingTop: 60 }}>
        <h1 className="serif h1">{t('soon.title')}</h1>
        <p className="muted">{t('soon.body')}</p>
      </div>
      <div className="foot">
        <Link href="/" className="btn ghost">
          {t('soon.back')}
        </Link>
      </div>
    </div>
  )
}
