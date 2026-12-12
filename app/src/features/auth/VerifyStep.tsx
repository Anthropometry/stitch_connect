import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { api, errorText } from '../../lib/api'
import { countryByCode, COUNTRIES } from '../../lib/stitchData'
import { fmt, TopBar } from '../../ui/chrome'
import { useTurnstile } from './Turnstile'

/**
 * "Verify on WhatsApp" (AD-16, spec D2). Replaces the prototype's "Enter verification code" screen
 * and uses its pieces: TopBar, serif h1, muted text, the otp-box row (read-only here), btn primary.
 * The person sends `STITCH <code>` to the business number; the screen moves on by itself.
 */
export interface CheckStart {
  id: string
  code: string
  number: string
  expiresIn: number
}

/** +237 6 90 00 00 01 style, as the prototype's prettyPhone. */
export function prettyPhone(digits: string) {
  const d = digits.replace(/\D/g, '')
  const c = COUNTRIES.filter((x) => x.dial && d.startsWith(x.dial)).sort((a, b) => b.dial.length - a.dial.length)[0]
  if (!c || !countryByCode(c.code)) return '+' + d
  const rest = d.slice(c.dial.length)
  const groups =
    rest.length > 7
      ? [rest.slice(0, rest.length - 7), rest.slice(-7, -4), rest.slice(-4)]
      : rest.length > 4
        ? [rest.slice(0, -4), rest.slice(-4)]
        : [rest]
  return '+' + c.dial + ' ' + groups.join(' ')
}

export const RESEND_AFTER = 30
const POLL_MS = 2000

export function VerifyStep({
  phone,
  purpose,
  start,
  accessToken,
  onBack,
  onConfirmed,
}: {
  phone: string
  purpose: 'signup' | 'reset' | 'change'
  start: CheckStart
  accessToken?: string
  onBack: () => void
  onConfirmed: (challengeId: string) => void
}) {
  const { t } = useI18n()
  const human = useTurnstile('verify')
  const [check, setCheck] = useState(start)
  const [status, setStatus] = useState<'pending' | 'expired'>('pending')
  const [help, setHelp] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sentAt, setSentAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async () => {
      try {
        const r = await api<{ status: 'pending' | 'confirmed' | 'expired' }>(`verify/status?id=${check.id}`)
        if (!live) return
        if (r.status === 'confirmed') return onConfirmed(check.id)
        if (r.status === 'expired') return setStatus('expired')
      } catch {
        // Keep waiting through short network drops.
      }
      if (live) timer = setTimeout(poll, POLL_MS)
    }
    timer = setTimeout(poll, POLL_MS)
    return () => {
      live = false
      if (timer) clearTimeout(timer)
    }
  }, [check.id, onConfirmed])

  const message = `STITCH ${check.code}`
  const link = `https://wa.me/${check.number}?text=${encodeURIComponent(message)}`
  const wait = Math.max(0, RESEND_AFTER - Math.floor((now - sentAt) / 1000))

  const newCode = async () => {
    setError('')
    setBusy(true)
    try {
      const next = await api<CheckStart>(
        'verify/start',
        { phone, purpose, turnstileToken: human.token },
        purpose === 'change' ? accessToken : undefined,
      )
      setCheck(next)
      setStatus('pending')
      setSentAt(Date.now())
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      human.reset()
      setBusy(false)
    }
  }

  return (
    <div className="page fade-in">
      <TopBar onBack={onBack} />
      <div className="pad form">
        <h1 className="serif h1">{t('verify.title')}</h1>
        <p className="muted">
          {t('verify.intro').split('{phone}')[0]}
          <b className="nowrap">{prettyPhone(phone)}</b>
          {t('verify.intro').split('{phone}')[1]}
        </p>
        <div className="otp-boxes" aria-label={t('verify.codeLabel')} role="group">
          {check.code.split('').map((digit, i) => (
            <span key={i} className="otp-box filled" aria-hidden="true">
              {digit}
            </span>
          ))}
          <span className="sr-only">{check.code}</span>
        </div>
        {status === 'expired' ? (
          <p className="error">{t('verify.expired')}</p>
        ) : (
          <>
            <a className="btn primary" href={link} target="_blank" rel="noopener noreferrer">
              {t('verify.open')}
            </a>
            <p className="muted small center" role="status">
              {t('verify.waiting')}
            </p>
          </>
        )}
        {error && <p className="error">{error}</p>}
        {purpose !== 'change' && human.node}
        <p className="muted small center">
          <button type="button" className="link" onClick={() => setHelp(!help)}>
            {t('verify.help')}
          </button>
        </p>
        {help && (
          <div className="panel">
            <p className="muted small">{fmt(t('verify.manual'), { number: prettyPhone(check.number) })}</p>
            <p className="serif h2 center">{message}</p>
          </div>
        )}
        <p className="muted small center">
          <button type="button" className="link" disabled={(wait > 0 && status !== 'expired') || busy} onClick={() => void newCode()}>
            {wait > 0 && status !== 'expired' ? fmt(t('verify.newIn'), { s: wait }) : t('verify.newCode')}
          </button>
        </p>
      </div>
    </div>
  )
}
