import { Link } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import { WelcomeCarousel } from './WelcomeCarousel'

/**
 * First screen a visitor sees, ported from the prototype's Auth 'welcome' step (AD-39).
 * The body below the photo is identical to the prototype. The one deliberate addition, the
 * English/French choice (AD-07), sits on the photo (see LanguageSwitch).
 */
export function Welcome() {
  const { t } = useI18n()
  return (
    <div className="welcome fade-in">
      <WelcomeCarousel />
      <div className="welcome-body">
        <h1 className="serif display">
          {t('welcome.titleStart')}
          <br />
          <i>{t('welcome.titleEnd')}</i>
        </h1>
        <Link href="/join" className="btn primary">
          {t('welcome.create')}
        </Link>
        <Link href="/sign-in" className="btn ghost">
          {t('welcome.signIn')}
        </Link>
        {/* Owner answer Q1: browse before signing up (P1). */}
        <Link href="/tailors" className="link look-around">
          {t('welcome.lookAround')}
        </Link>
      </div>
    </div>
  )
}
