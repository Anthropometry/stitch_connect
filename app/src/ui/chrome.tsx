import { useEffect, useState, type ReactNode } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { Icon, type IconName } from './Icon'

/** Small building blocks ported verbatim from the prototype (TopBar, Sheet, toast, Avatar), AD-39. */

export function TopBar({ title, onBack, right }: { title?: string; onBack?: () => void; right?: ReactNode }) {
  const { t } = useI18n()
  return (
    <header className="topbar">
      {onBack ? (
        <button className="icon-btn" onClick={onBack} aria-label={t('common.back')}>
          <Icon name="back" />
        </button>
      ) : (
        <span style={{ width: 40 }} />
      )}
      <span className="topbar-title">{title}</span>
      <span className="topbar-right">{right || <span style={{ width: 40 }} />}</span>
    </header>
  )
}

/**
 * An empty list (owner design request, M4b): icon, title, one line and the main action, centred in the
 * space between the page title and the tab bar. When the list has entries the action moves back to the
 * top of the page. `compact` is for an empty filter or search inside a list that has entries.
 */
export function EmptyState({
  icon,
  title,
  text,
  action,
  compact = false,
}: {
  icon: IconName
  title: string
  text?: string
  action?: { label: string; icon?: IconName; onClick: () => void }
  compact?: boolean
}) {
  return (
    <div className={'empty-state' + (compact ? ' compact' : '')}>
      <span className="empty-badge" aria-hidden="true">
        <Icon name={icon} size={compact ? 22 : 30} />
      </span>
      <h2 className={compact ? 'empty-title small' : 'serif empty-title'}>{title}</h2>
      {text && <p>{text}</p>}
      {action && (
        <button className="btn primary" onClick={action.onClick}>
          {action.icon && <Icon name={action.icon} size={18} />} {action.label}
        </button>
      )}
    </div>
  )
}

export function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <span className="sheet-grip" />
        {children}
      </div>
    </div>
  )
}

/** Shows a short message at the bottom for 2.8 s (prototype behaviour). */
export function toast(text: string) {
  window.dispatchEvent(new CustomEvent('stitch-toast', { detail: text }))
}

export function ToastHost() {
  const [note, setNote] = useState('')
  useEffect(() => {
    const onToast = (e: Event) => setNote((e as CustomEvent<string>).detail)
    window.addEventListener('stitch-toast', onToast)
    return () => window.removeEventListener('stitch-toast', onToast)
  }, [])
  useEffect(() => {
    if (!note) return
    const timer = setTimeout(() => setNote(''), 2800)
    return () => clearTimeout(timer)
  }, [note])
  return note ? (
    <div className="toast" role="status">
      {note}
    </div>
  ) : null
}

const WARM: Record<string, string> = {
  '#245b50': '#5a3e33',
  '#2f4a5c': '#6e4b36',
  '#6b3550': '#7a4a3a',
  '#3f5a3a': '#8a6a48',
  '#5a3f6b': '#4b3329',
  '#4d4a57': '#866b4f',
  '#153f3a': '#39251f',
}
export const warm = (c?: string) => WARM[(c || '').toLowerCase()] || c || '#5a3e33'

export const initials = (name: string) =>
  name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

export function Avatar({ name, tone, photo, size = 48 }: { name: string; tone?: string; photo?: string; size?: number }) {
  if (photo) return <img className="avatar photo" src={photo} alt={name} style={{ width: size, height: size }} />
  return (
    <span className="avatar" style={{ width: size, height: size, background: warm(tone), fontSize: size * 0.36 }}>
      {initials(name)}
    </span>
  )
}

/** Replaces {name} placeholders in a translated sentence. */
export const fmt = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''))
