/**
 * M12 Admin sign-in: what /admin shows when signed out. Google only, no client or tailor choice and
 * no sign-up. Google brings the admin back to /auth/callback, which checks is_admin() and returns to
 * /admin, or signs a non-admin out and comes back here with ?denied=1 (spec §2). The protection is
 * still the server check on every admin action (M6); this screen only changes the way in.
 */
import { useState } from 'react'
import { useSearch } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import { errorText } from '../../lib/api'
import { clearAfterSignIn, setAfterSignIn, signInWithGoogle } from '../../lib/identity'
import { GoogleMark } from '../auth/Auth'

export function AdminSignIn() {
  const { t } = useI18n()
  const denied = new URLSearchParams(useSearch()).has('denied')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const google = async () => {
    setBusy(true)
    setError('')
    try {
      setAfterSignIn('/admin')
      await signInWithGoogle()
    } catch (e) {
      clearAfterSignIn()
      setError(errorText(e, t))
      setBusy(false)
    }
  }
  return (
    <div className="page fade-in">
      <div className="pad form">
        <div className="top-space" />
        <h1 className="serif h1">{t('adminSignin.title')}</h1>
        <p className="muted">{t('adminSignin.lead')}</p>
        {denied && (
          <p className="error" role="alert">
            {t('adminSignin.denied')}
          </p>
        )}
        <button className="btn auth-choice" disabled={busy} onClick={() => void google()}>
          <GoogleMark /> {t(denied ? 'adminSignin.other' : 'how.google')}
        </button>
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  )
}
