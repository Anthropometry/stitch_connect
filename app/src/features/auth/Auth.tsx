import { useCallback, useState, type ReactNode } from 'react'
import { useLocation } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import { api, ApiError, errorText, type ServerSession } from '../../lib/api'
import { useSession } from '../../lib/session'
import { usePhoneCheck } from '../../lib/usePhoneCheck'
import { checkPhone, DEFAULT_COUNTRY } from '../../lib/stitchData'
import { fmt, toast, TopBar } from '../../ui/chrome'
import {
  ChatLanguageSelect,
  GenderPicker,
  PhoneField,
  phoneProblem,
  PinInput,
  PlaceFields,
  placeProblem,
  SpecialtyPicker,
  type Place,
  type Role,
} from '../../ui/fields'
import { Icon } from '../../ui/Icon'
import { LegalSheet } from './LegalSheet'
import { useTurnstile } from './Turnstile'
import { isEmail, rememberRole, sendEmailCode, signInWithGoogle, verifyEmailCode } from '../../lib/identity'
import { VerifyStep, type CheckStart } from './VerifyStep'

/**
 * Sign-up, sign-in and forgotten PIN, ported from the prototype's Auth component (AD-39):
 * same steps, markup, classes and wording. Deliberate differences (spec M1 §1.6): D2 Verify on
 * WhatsApp, D3 terms checkbox + Exit, D4 Cameroon default, D5 no bags, D6 generic error, D7 EN/FR.
 */
type Step = 'role' | 'how' | 'email' | 'code' | 'details' | 'phone' | 'verify' | 'pin' | 'signin' | 'forgot' | 'forgotVerify' | 'forgotPin'

function SewingMachine() {
  return (
    <svg viewBox="0 0 64 64" width="50" height="50" aria-hidden="true">
      <rect x="6" y="48" width="52" height="6" rx="2" fill="currentColor" />
      <path d="M18 14H48a6 6 0 016 6V48H40V30H26v8H12V20a6 6 0 016-6z" fill="currentColor" />
      <path d="M19 38v7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="13" y="44" width="12" height="2.5" rx="1" fill="currentColor" />
      <circle cx="47" cy="22" r="4" fill="none" stroke="#39251f" strokeWidth="2.2" />
      <rect x="28" y="6" width="9" height="5" rx="1.5" fill="currentColor" />
      <path d="M32.5 11v3" stroke="currentColor" strokeWidth="2.4" />
    </svg>
  )
}

/** Google's "G", as Google asks sign-in buttons to show it (M9). */
export function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-16.6z" />
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  )
}

function ClientFigure() {
  return (
    <svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
      <circle cx="32" cy="23" r="11" fill="currentColor" />
      <path d="M12 54c2-11 10-17 20-17s18 6 20 17z" fill="currentColor" />
    </svg>
  )
}

/** Prototype PinStep: PIN + confirm, 4–6 digits. */
function PinStep({
  kicker,
  title,
  intro,
  button,
  onBack,
  onSave,
  extra,
}: {
  kicker?: string
  title: string
  intro: string
  button: string
  onBack?: () => void
  onSave: (pin: string) => Promise<void>
  /** Shown above the button (the bot check at sign-up while the WhatsApp check is paused). */
  extra?: ReactNode
}) {
  const { t } = useI18n()
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setError('')
    if (!/^\d{4,6}$/.test(pin)) return setError(t('err.pinLength'))
    if (pin !== pin2) return setError(t('err.pinMatch'))
    setBusy(true)
    try {
      await onSave(pin)
    } catch (e) {
      setError(errorText(e, t))
      setBusy(false)
    }
  }
  return (
    <div className="page fade-in">
      {onBack ? <TopBar onBack={onBack} /> : <div className="top-space" />}
      <form
        className="pad form"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {kicker && <p className="kicker">{kicker}</p>}
        <h1 className="serif h1">{title}</h1>
        <p className="muted">{intro}</p>
        <PinInput label={t('pin.label')} value={pin} onChange={setPin} autoFocus />
        <PinInput label={t('pin.confirm')} value={pin2} onChange={setPin2} />
        {error && <p className="error">{error}</p>}
        {extra}
        <button className="btn primary" disabled={busy} type="submit">
          {busy ? t('common.saving') : button}
        </button>
      </form>
    </div>
  )
}

export function Auth({ mode: initialMode }: { mode: 'signup' | 'signin' }) {
  const { t, lang, setLang } = useI18n()
  const [, navigate] = useLocation()
  const session = useSession()
  const phoneCheck = usePhoneCheck()
  const [mode, setMode] = useState(initialMode)
  const [step, setStep] = useState<Step>('role')
  // The bot check names its form: sign-in, open sign-up (PIN step while the WhatsApp check is off), or a code.
  const human = useTurnstile(step === 'signin' ? 'login' : step === 'pin' ? 'signup' : 'verify')
  const [role, setRole] = useState<Role>('client')
  const [name, setName] = useState('')
  const [studio, setStudio] = useState('')
  const [place, setPlace] = useState<Place>({ country: DEFAULT_COUNTRY, region: '', city: '', area: '' })
  const [specialties, setSpecialties] = useState<string[]>([])
  const [gender, setGender] = useState('')
  const [chatLanguage, setChatLanguage] = useState(lang)
  const [agreed, setAgreed] = useState(false)
  const [legal, setLegal] = useState<'privacy' | 'terms' | null>(null)
  const [dialCountry, setDialCountry] = useState(DEFAULT_COUNTRY)
  const [number, setNumber] = useState('')
  const [pin, setPin] = useState('')
  const [phoneTried, setPhoneTried] = useState(false)
  const [check, setCheck] = useState<CheckStart | null>(null)
  const [challengeId, setChallengeId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // M6: suspended by the admin; the reason is shown with a way to appeal (owner, 2026-12-10).
  const [suspended, setSuspended] = useState<{ reason: string; appeal: string } | null>(null)
  const [appealText, setAppealText] = useState('')
  // M9: sign in with an email code.
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')

  const phone = checkPhone(dialCountry, number).phone
  const phoneOk = checkPhone(dialCountry, number).ok
  const phoneMsg = !phoneOk && phoneTried && number.trim() ? phoneProblem(dialCountry, number, t, lang) : ''
  const kicker = (n: number) => t(role === 'tailor' ? 'kicker.tailor' : 'kicker.client') + ' · ' + fmt(t('kicker.step'), { n })

  const go = (next: Step) => {
    setError('')
    setStep(next)
  }

  const run = async (fn: () => Promise<void>) => {
    setError('')
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(false)
      human.reset()
    }
  }

  const startCheck = async (purpose: 'signup' | 'reset') => {
    setPhoneTried(true)
    if (!phoneOk) throw new Error(phoneProblem(dialCountry, number, t, lang))
    setCheck(await api<CheckStart>('verify/start', { phone, purpose, turnstileToken: await human.fresh() }))
  }

  const signedIn = async (s: ServerSession, roleMissing = false) => {
    await session.adopt(s)
    if (roleMissing) session.setNotice(t(role === 'tailor' ? 'signin.roleMissingClient' : 'signin.roleMissingTailor'))
    navigate('/home', { replace: true })
  }

  const onConfirmed = useCallback((id: string) => {
    setChallengeId(id)
    setError('')
    setStep((s) => (s === 'forgotVerify' ? 'forgotPin' : 'pin'))
  }, [])

  const legalSheet = legal && <LegalSheet which={legal} onClose={() => setLegal(null)} />

  if (step === 'role') {
    return (
      <div className="page fade-in">
        <TopBar onBack={() => navigate('/')} />
        <div className="pad">
          <h1 className="serif h1">{t(mode === 'signup' ? 'role.titleSignup' : 'role.titleSignin')}</h1>
          <div className="roles">
            {(
              [
                { id: 'client', title: t('role.client'), note: t('role.clientNote') },
                { id: 'tailor', title: t('role.tailor'), note: t('role.tailorNote') },
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                className={'role-card' + (role === r.id ? ' on' : '')}
                onClick={() => setRole(r.id)}
                aria-pressed={role === r.id}
              >
                <span className="role-icon">{r.id === 'tailor' ? <SewingMachine /> : <ClientFigure />}</span>
                <span className="role-text">
                  <b>{r.title}</b>
                  <small>{r.note}</small>
                </span>
                <span className="role-tick">{role === r.id && <Icon name="check" size={16} />}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="foot">
          <button
            className="btn primary"
            onClick={() => {
              rememberRole(role)
              go('how')
            }}
          >
            {t('common.continue')}
          </button>
        </div>
      </div>
    )
  }

  // M9: how to sign in. Google and an email code prove who the person is; phone + PIN stays for
  // existing accounts, and for new ones only while the WhatsApp check is on (D2).
  if (step === 'how') {
    const phoneSignup = mode === 'signin' || phoneCheck !== 'off'
    return (
      <div className="page fade-in">
        <TopBar onBack={() => go('role')} />
        <div className="pad form">
          <p className="kicker">{t(role === 'tailor' ? 'kicker.tailor' : 'kicker.client')}</p>
          <h1 className="serif h1">{t(mode === 'signup' ? 'how.titleSignup' : 'how.titleSignin')}</h1>
          <p className="muted">{t('how.intro')}</p>
          <button className="btn auth-choice" disabled={busy} onClick={() => void run(signInWithGoogle)}>
            <GoogleMark /> {t('how.google')}
          </button>
          <button className="btn auth-choice" onClick={() => go('email')}>
            <Icon name="mail" size={20} /> {t('how.email')}
          </button>
          {phoneSignup && (
            <button className="btn auth-choice" onClick={() => go(mode === 'signup' ? 'details' : 'signin')}>
              <Icon name="phone" size={20} /> {t('how.phone')}
            </button>
          )}
          {error && <p className="error">{error}</p>}
          <p className="switch">
            {t(mode === 'signup' ? 'how.haveAccount' : 'signin.new')}{' '}
            <button type="button" className="link" onClick={() => setMode(mode === 'signup' ? 'signin' : 'signup')}>
              {t(mode === 'signup' ? 'how.signinInstead' : 'signin.create')}
            </button>
          </p>
        </div>
      </div>
    )
  }

  if (step === 'email') {
    return (
      <div className="page fade-in">
        <TopBar onBack={() => go('how')} />
        <form
          noValidate
          className="pad form"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              // Checked before the bot check, so a typo never spends a check or a code.
              if (!isEmail(email)) throw new ApiError('email')
              await sendEmailCode(email, await human.fresh())
              setCode('')
              go('code')
            })
          }}
        >
          <h1 className="serif h1">{t('email.title')}</h1>
          <p className="muted">{t('email.intro')}</p>
          <label className="field">
            <span>{t('email.label')}</span>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('email.placeholder')}
              autoFocus
            />
          </label>
          {error && <p className="error">{error}</p>}
          {human.node}
          <button className="btn primary" disabled={busy || !email.trim() || human.waiting} type="submit">
            {human.waiting ? human.waitLabel : busy ? t('common.saving') : t('email.send')}
          </button>
        </form>
      </div>
    )
  }

  if (step === 'code') {
    return (
      <div className="page fade-in">
        <TopBar onBack={() => go('email')} />
        <form
          className="pad form"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              await verifyEmailCode(email, code)
              await session.reload()
              navigate('/home', { replace: true })
            })
          }}
        >
          <h1 className="serif h1">{t('code.title')}</h1>
          <p className="muted">{fmt(t('code.intro'), { email: email.trim().toLowerCase() })}</p>
          <label className="field">
            <span>{t('code.label')}</span>
            <input
              className="code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              autoFocus
            />
          </label>
          <small className="hint">{t('code.hint')}</small>
          {error && <p className="error">{error}</p>}
          <button className="btn primary" disabled={busy || code.length !== 6} type="submit">
            {busy ? t('common.saving') : t('code.button')}
          </button>
          <button type="button" className="link small center" onClick={() => go('email')}>
            {t('code.again')}
          </button>
        </form>
      </div>
    )
  }

  if (step === 'details') {
    const next = () => {
      setError('')
      if (!name.trim()) return setError(t('err.name'))
      if (role === 'tailor' && !studio.trim()) return setError(t('err.workshop'))
      const problem = placeProblem(place)
      if (problem) return setError(t(problem))
      if (role === 'tailor' && !specialties.length) return setError(t('err.specialties'))
      if (role === 'client' && !gender) return setError(t('err.gender'))
      if (!agreed) return setError(t('terms.required'))
      if (!number) setDialCountry(place.country)
      go('phone')
    }
    return (
      <div className="page fade-in">
        <TopBar onBack={() => go('how')} />
        <form
          className="pad form"
          onSubmit={(e) => {
            e.preventDefault()
            next()
          }}
        >
          <p className="kicker">{kicker(1)}</p>
          <h1 className="serif h1">{t('details.title')}</h1>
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
          {role === 'tailor' ? (
            <SpecialtyPicker value={specialties} onChange={setSpecialties} />
          ) : (
            <GenderPicker value={gender} onChange={setGender} />
          )}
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
          {error && <p className="error">{error}</p>}
          <button className="btn primary" type="submit" disabled={!agreed}>
            {t('common.continue')}
          </button>
          <button type="button" className="btn ghost" onClick={() => navigate('/')}>
            {t('terms.exit')}
          </button>
        </form>
        {legalSheet}
      </div>
    )
  }

  if (step === 'phone' || step === 'forgot') {
    const forgot = step === 'forgot'
    return (
      <div className="page fade-in">
        <TopBar onBack={() => go(forgot ? 'signin' : 'details')} />
        <form
          className="pad form"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              if (!forgot && phoneCheck === 'off') {
                // WhatsApp check on hold (AD-41): straight to the PIN; the number is saved as not verified.
                setPhoneTried(true)
                if (!phoneOk) throw new Error(phoneProblem(dialCountry, number, t, lang))
                return go('pin')
              }
              await startCheck(forgot ? 'reset' : 'signup')
              go(forgot ? 'forgotVerify' : 'verify')
            })
          }}
        >
          {!forgot && <p className="kicker">{kicker(2)}</p>}
          <h1 className="serif h1">{t(forgot ? 'forgot.title' : 'phone.title')}</h1>
          <p className="muted">{t(forgot ? 'forgot.intro' : phoneCheck === 'off' ? 'phone.introNoCheck' : 'phone.intro')}</p>
          <PhoneField
            label={t('phone.label')}
            country={dialCountry}
            onCountry={setDialCountry}
            number={number}
            onNumber={(v) => {
              setNumber(v)
              if (error) setError('')
            }}
            problem={phoneMsg}
          />
          {error && error !== phoneMsg && <p className="error">{error}</p>}
          {human.node}
          <button className="btn primary" disabled={busy || human.waiting} type="submit">
            {human.waiting ? human.waitLabel : busy ? t('common.saving') : t('common.continue')}
          </button>
        </form>
      </div>
    )
  }

  if ((step === 'verify' || step === 'forgotVerify') && check) {
    const forgot = step === 'forgotVerify'
    return (
      <VerifyStep
        phone={phone}
        purpose={forgot ? 'reset' : 'signup'}
        start={check}
        onBack={() => go(forgot ? 'forgot' : 'phone')}
        onConfirmed={onConfirmed}
      />
    )
  }

  if (step === 'pin') {
    return (
      <PinStep
        kicker={kicker(3)}
        title={t('pin.title')}
        intro={t('pin.intro')}
        button={t('pin.create')}
        // With the WhatsApp check on hold (AD-41) the bot check is on this step, so its token is fresh
        // when the account is created (a token from the number step could expire or already be spent).
        extra={phoneCheck === 'off' ? human.node : undefined}
        onSave={async (newPin) => {
          const proof = phoneCheck === 'off' ? { phone, turnstileToken: await human.fresh() } : { challengeId }
          const r = await api<{ session: ServerSession }>('signup', {
            ...proof,
            role,
            name,
            workshop: studio,
            place,
            specialties,
            genderSet: role === 'client' ? gender : null,
            chatLanguage,
            uiLanguage: lang,
            pin: newPin,
            termsVersion: '0.1',
          }).finally(() => human.reset())
          await signedIn(r.session)
        }}
      />
    )
  }

  if (step === 'forgotPin') {
    return (
      <PinStep
        title={t('pin.resetTitle')}
        intro={t('pin.intro')}
        button={t('pin.resetButton')}
        onSave={async (newPin) => {
          const r = await api<{ session: ServerSession }>('pin/reset', { challengeId, pin: newPin })
          toast(t('toast.pinChanged'))
          await signedIn(r.session)
        }}
      />
    )
  }

  if (suspended) {
    const waiting = suspended.appeal === 'open'
    return (
      <div className="page fade-in">
        <TopBar onBack={() => setSuspended(null)} />
        <div className="pad form">
          <h1 className="serif h1">{t('suspended.title')}</h1>
          <p className="muted">{t('suspended.body')}</p>
          {suspended.reason && (
            <div className="panel">
              <p className="kicker">{t('suspended.reason')}</p>
              <p>{suspended.reason}</p>
            </div>
          )}
          {waiting ? (
            <p className="hint">{t('suspended.appealWaiting')}</p>
          ) : (
            <>
              {suspended.appeal === 'rejected' && <p className="hint">{t('suspended.appealRejected')}</p>}
              <label className="field">
                <span>{t('suspended.appealLabel')}</span>
                <textarea value={appealText} maxLength={1000} rows={4} onChange={(e) => setAppealText(e.target.value)} />
              </label>
              {error && <p className="error">{error}</p>}
              <button
                className="btn primary"
                disabled={busy || appealText.trim().length < 3}
                onClick={() =>
                  void run(async () => {
                    await api('appeal', { phone, pin, text: appealText.trim() })
                    setAppealText('')
                    setSuspended({ ...suspended, appeal: 'open' })
                  })
                }
              >
                {t('suspended.appealSend')}
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  // Sign in: phone number and PIN.
  return (
    <div className="page fade-in">
      <TopBar onBack={() => go('how')} />
      <form
        className="pad form"
        onSubmit={(e) => {
          e.preventDefault()
          void run(async () => {
            if (!phoneOk) throw new Error(phoneProblem(dialCountry, number, t, lang))
            if (!/^\d{4,6}$/.test(pin)) throw new Error(t('err.pinEnter'))
            let r: { session: ServerSession; roleMissing: boolean }
            try {
              r = await api<{ session: ServerSession; roleMissing: boolean }>('login', { role, phone, pin, turnstileToken: await human.fresh() })
            } catch (e) {
              if (e instanceof ApiError && e.code === 'suspended') {
                setSuspended({ reason: String(e.extra.reason ?? ''), appeal: String(e.extra.appeal ?? '') })
                return
              }
              throw e
            }
            await signedIn(r.session, r.roleMissing)
          })
        }}
      >
        <p className="kicker">{t(role === 'tailor' ? 'kicker.tailor' : 'kicker.client')}</p>
        <h1 className="serif h1">{t('signin.title')}</h1>
        <PhoneField label={t('signin.phone')} country={dialCountry} onCountry={setDialCountry} number={number} onNumber={setNumber} />
        <PinInput label={t('pin.label')} value={pin} onChange={setPin} />
        {error && <p className="error">{error}</p>}
        {human.node}
        <button className="btn primary" disabled={busy || human.waiting} type="submit">
          {human.waiting ? human.waitLabel : busy ? t('signin.busy') : t('signin.button')}
        </button>
        <button
          type="button"
          className="link small center"
          onClick={() => (phoneCheck === 'off' ? setError(t('forgot.paused')) : go('forgot'))}
        >
          {t('signin.forgot')}
        </button>
        <p className="switch">
          {t('signin.new')}{' '}
          <button
            type="button"
            className="link"
            onClick={() => {
              setMode('signup')
              go('how')
            }}
          >
            {t('signin.create')}
          </button>
        </p>
      </form>
    </div>
  )
}
