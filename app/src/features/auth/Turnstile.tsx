import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { ApiError, publicConfig } from '../../lib/api'

/**
 * Cloudflare Turnstile bot check (SEC-10/61). Usually invisible ('interaction-only'); shows a small
 * box only when Cloudflare is unsure. The script is loaded only on screens that need it.
 */
interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string
  reset(id?: string): void
  remove(id: string): void
}
declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let loading: Promise<TurnstileApi> | null = null

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = SCRIPT
    s.async = true
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile')))
    s.onerror = () => {
      loading = null
      reject(new Error('turnstile'))
    }
    document.head.appendChild(s)
  })
  return loading
}

// Cloudflare can take 15 s or more on a slow link before it shows its box (seen 2026-12-10).
const WAIT_MS = 60_000
const SLOW_MS = 15_000
type CheckState = 'loading' | 'ready' | 'off' | 'failed'

/**
 * Returns the widget element, the current token, a reset for after each use (tokens are single-use),
 * and fresh(), which waits for the check to finish before a form is sent. Before (owner, 2026-12-10),
 * a tap on "Sign in" while the invisible check was still running sent no token and was refused with
 * "complete the security check", with no box on screen to tick.
 */
/** Which form a token is for; the Worker refuses a token made for another form (security review, finding 6). */
export type HumanAction = 'login' | 'signup' | 'verify'

export function useTurnstile(action: HumanAction) {
  const { t, lang } = useI18n()
  // The spot for the check is tracked as state, so the check is created whenever that spot
  // appears on screen (e.g. on "Welcome back" after the role step), not only on first render.
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const widget = useRef<string | null>(null)
  const [token, setToken] = useState('')
  const latest = useRef('')
  // 'off': no site key (local tests); 'failed': the script could not load (network, blocker).
  const state = useRef<CheckState>('loading')
  const waiters = useRef<((t: string) => void)[]>([])
  // What the person sees under the form: nothing once done, otherwise what the check is doing.
  const [shown, setShown] = useState<'' | 'checking' | 'tick' | 'failed'>('')
  // Still checking after SLOW_MS: say so and offer to start the check again (owner, 2026-12-12: a
  // minute with no sign of progress, then an error).
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (shown !== 'checking') return
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [shown])

  const settle = (t: string) => {
    for (const w of waiters.current.splice(0)) w(t)
  }
  const got = (tk: string) => {
    latest.current = tk
    setToken(tk)
    if (tk) {
      setShown('')
      settle(tk)
    }
  }

  useEffect(() => {
    if (!box) return
    let live = true
    state.current = 'loading'
    void publicConfig()
      .then(async (cfg) => {
        if (!cfg.turnstileSiteKey) {
          state.current = 'off'
          return settle('')
        }
        if (live && !latest.current) setShown('checking')
        const ts = await loadTurnstile()
        if (!live) return
        state.current = 'ready'
        widget.current = ts.render(box, {
          sitekey: cfg.turnstileSiteKey,
          action,
          appearance: 'interaction-only',
          language: lang,
          'refresh-expired': 'auto',
          retry: 'auto',
          callback: (tk: string) => got(tk),
          'expired-callback': () => got(''),
          // Cloudflare is unsure and shows its box: the person must tick it.
          'before-interactive-callback': () => setShown('tick'),
          // Turnstile tries again by itself (retry: 'auto').
          'error-callback': () => got(''),
        })
      })
      .catch(() => {
        state.current = 'failed'
        setShown('failed')
        settle('')
      })
    return () => {
      live = false
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current)
      widget.current = null
      latest.current = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box, lang, action])

  const reset = () => {
    got('')
    if (widget.current && window.turnstile) {
      setShown('checking')
      window.turnstile.reset(widget.current)
    }
  }

  /** The token, waiting up to 20 s for the check to finish (the box shows if Cloudflare needs a tick). */
  const fresh = async (): Promise<string> => {
    const now = (): CheckState => state.current
    if (latest.current) return latest.current
    if (now() === 'off') return ''
    if (now() === 'failed') throw new ApiError('human_load')
    const tk = await new Promise<string>((resolve) => {
      waiters.current.push(resolve)
      setTimeout(() => resolve(latest.current), WAIT_MS)
    })
    if (tk || now() === 'off') return tk
    throw new ApiError(now() === 'failed' ? 'human_load' : 'human')
  }

  const node = (
    <>
      <div ref={setBox} className="turnstile" />
      {/* A failed load is told by the form's own error line when the person taps. */}
      {shown === 'checking' && (
        <p className="hint human-wait" role="status">
          <span className="spinner small" aria-hidden="true" /> {t(slow ? 'human.slow' : 'human.checking')}
          {slow && (
            <>
              {' '}
              <button type="button" className="link small" onClick={reset}>
                {t('human.retry')}
              </button>
            </>
          )}
        </p>
      )}
      {shown === 'tick' && (
        <p className="hint" role="status">
          {t('human.tick')}
        </p>
      )}
    </>
  )
  /** True while the check runs: forms disable their main button and show this instead of its label. */
  const waiting = shown === 'checking'
  const waitLabel = (
    <>
      <span className="spinner small light" aria-hidden="true" /> {t('human.wait')}
    </>
  )
  return { node, token, reset, fresh, waiting, waitLabel }
}
