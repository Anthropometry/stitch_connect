import { useEffect, useState } from 'react'
import { useLocation, useSearch } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import { api, errorText } from '../../lib/api'
import { afterSignIn, clearAfterSignIn, finishGoogle, rememberedRole } from '../../lib/identity'
import { isAdmin } from '../../lib/moderation'
import { useSession } from '../../lib/session'
import { checkPhone, DEFAULT_COUNTRY } from '../../lib/stitchData'
import { fmt } from '../../ui/chrome'
import { Loading } from '../../ui/catalogue'
import {
  ChatLanguageSelect,
  GenderPicker,
  PhoneField,
  phoneProblem,
  PlaceFields,
  placeProblem,
  SpecialtyPicker,
  type Place,
  type Role,
} from '../../ui/fields'
import { LegalSheet } from './LegalSheet'

/**
 * M9 "Finish your account" (spec M9 §1): after Google or an email code the person is signed in but
 * has no account yet. Same details as phone sign-up, plus a phone number that is saved as a contact
 * number, NOT verified (R3). Signing out here leaves without making an account.
 */
export function FinishAccount() {
  const { t, lang, setLang } = useI18n()
  const [, navigate] = useLocation()
  const s = useSession()
  const [role, setRole] = useState<Role>(rememberedRole())
  const [name, setName] = useState('')
  const [studio, setStudio] = useState('')
  const [place, setPlace] = useState<Place>({ country: DEFAULT_COUNTRY, region: '', city: '', area: '' })
  const [specialties, setSpecialties] = useState<string[]>([])
  const [gender, setGender] = useState('')
  const [chatLanguage, setChatLanguage] = useState(lang)
  const [dialCountry, setDialCountry] = useState(DEFAULT_COUNTRY)
  const [number, setNumber] = useState('')
  const [phoneTried, setPhoneTried] = useState(false)
  const [agreed, setAgreed] = useState(false)
  const [legal, setLegal] = useState<'privacy' | 'terms' | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const checked = checkPhone(dialCountry, number)
  const phoneMsg = !checked.ok && phoneTried && number.trim() ? phoneProblem(dialCountry, number, t, lang) : ''

  const save = async () => {
    setError('')
    setPhoneTried(true)
    if (!name.trim()) return setError(t('err.name'))
    if (role === 'tailor' && !studio.trim()) return setError(t('err.workshop'))
    const problem = placeProblem(place)
    if (problem) return setError(t(problem))
    if (role === 'tailor' && !specialties.length) return setError(t('err.specialties'))
    if (role === 'client' && !gender) return setError(t('err.gender'))
    if (!checked.ok) return setError(phoneProblem(dialCountry, number, t, lang))
    if (!agreed) return setError(t('terms.required'))
    setBusy(true)
    try {
      await api(
        'account/finish',
        {
          phone: checked.phone,
          role,
          name,
          workshop: studio,
          place,
          specialties,
          genderSet: role === 'client' ? gender : null,
          chatLanguage,
          uiLanguage: lang,
          termsVersion: '0.1',
        },
        await s.accessToken(),
      )
      await s.reload()
      navigate('/home', { replace: true })
    } catch (e) {
      setError(errorText(e, t))
      setBusy(false)
    }
  }

  return (
    <div className="page fade-in">
      <form
        className="pad form"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div className="top-space" />
        <p className="kicker">{fmt(t('finish.kicker'), { email: s.email })}</p>
        <h1 className="serif h1">{t('finish.title')}</h1>
        <p className="muted">{t('finish.intro')}</p>
        <div className="segment">
          {(['client', 'tailor'] as const).map((r) => (
            <button type="button" key={r} className={role === r ? 'on' : ''} aria-pressed={role === r} onClick={() => setRole(r)}>
              {t(r === 'client' ? 'role.client' : 'role.tailor')}
            </button>
          ))}
        </div>
        <label className="field">
          <span>{t('field.name')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('field.namePh')} autoComplete="name" />
        </label>
        {role === 'tailor' && (
          <label className="field">
            <span>{t('field.workshop')}</span>
            <input value={studio} onChange={(e) => setStudio(e.target.value)} placeholder={t('field.workshopPh')} />
          </label>
        )}
        <PlaceFields role={role} value={place} onChange={setPlace} />
        {role === 'tailor' ? <SpecialtyPicker value={specialties} onChange={setSpecialties} /> : <GenderPicker value={gender} onChange={setGender} />}
        <PhoneField
          label={t('finish.phone')}
          country={dialCountry}
          onCountry={setDialCountry}
          number={number}
          onNumber={(v) => {
            setNumber(v)
            if (error) setError('')
          }}
          hint={t('finish.phoneHint')}
          problem={phoneMsg}
        />
        <label className="field">
          <span>{t('chatLang.label')}</span>
          {/* The app's own text follows the chat language chosen here (owner, 2026-12-16). */}
            <ChatLanguageSelect value={chatLanguage} onChange={(c) => { setChatLanguage(c); setLang(c) }} />
        </label>
        <label className="check">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>
            {t('terms.prefix')}{' '}
            <button type="button" className="link" onClick={() => setLegal('privacy')}>
              {t('terms.privacy')}
            </button>{' '}
            {t('terms.and')}{' '}
            <button type="button" className="link" onClick={() => setLegal('terms')}>
              {t('terms.terms')}
            </button>
            .
          </span>
        </label>
        {error && error !== phoneMsg && <p className="error">{error}</p>}
        <button className="btn primary" type="submit" disabled={busy || !agreed}>
          {busy ? t('common.saving') : t('finish.button')}
        </button>
        <button type="button" className="btn ghost" onClick={() => void s.signOut().then(() => navigate('/', { replace: true }))}>
          {t('finish.leave')}
        </button>
      </form>
      {legal && <LegalSheet which={legal} onClose={() => setLegal(null)} />}
    </div>
  )
}

/** /auth/callback: Google sends the person back here with a one-time code (PKCE). */
export function AuthCallback() {
  const { t } = useI18n()
  const [, navigate] = useLocation()
  const search = useSearch()
  const s = useSession()
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    const after = afterSignIn()
    finishGoogle('?' + search)
      .then(async () => {
        // M12: from the admin sign-in, only an admin gets in. Anyone else is signed out before the app
        // treats them as signed in, so this screen never leads to "Finish your account".
        if (after === '/admin' && !(await isAdmin())) {
          clearAfterSignIn()
          await s.signOut()
          if (live) navigate('/admin?denied=1', { replace: true })
          return
        }
        await s.reload()
        clearAfterSignIn()
        if (live) navigate(after ?? '/home', { replace: true })
      })
      .catch((e: unknown) => {
        clearAfterSignIn()
        if (live) setError(errorText(e, t))
      })
    return () => {
      live = false
    }
    // Once, for the code in the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!error) return <Loading />
  return (
    <div className="page fade-in">
      <div className="pad form">
        <div className="top-space" />
        <h1 className="serif h1">{t('callback.title')}</h1>
        <p className="error">{error}</p>
        <button className="btn primary" onClick={() => navigate('/sign-in', { replace: true })}>
          {t('callback.again')}
        </button>
      </div>
    </div>
  )
}
