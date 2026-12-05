import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { publicConfig } from '../../lib/api'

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

/** Returns the widget element, the current token, and a reset for after each use (tokens are single-use). */
export function useTurnstile() {
  const { lang } = useI18n()
  // The spot for the check is tracked as state, so the check is created whenever that spot
  // appears on screen (e.g. on "Welcome back" after the role step), not only on first render.
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const widget = useRef<string | null>(null)
  const [token, setToken] = useState('')

  useEffect(() => {
    if (!box) return
    let live = true
    void publicConfig()
      .then(async (cfg) => {
        if (!cfg.turnstileSiteKey) return
        const ts = await loadTurnstile()
        if (!live) return
        widget.current = ts.render(box, {
          sitekey: cfg.turnstileSiteKey,
          appearance: 'interaction-only',
          language: lang,
          callback: (t: string) => setToken(t),
          'expired-callback': () => setToken(''),
          'error-callback': () => setToken(''),
        })
      })
      .catch(() => {})
    return () => {
      live = false
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current)
      widget.current = null
    }
  }, [box, lang])

  const reset = () => {
    setToken('')
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current)
  }
  return { node: <div ref={setBox} className="turnstile" />, token, reset }
}
