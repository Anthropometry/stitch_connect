/**
 * M6 Admin (spec §2): open only to accounts in the admins table (is_admin). Every action runs in a
 * database function that checks this again and writes the audit log.
 */
import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import type { MessageKey } from '../../i18n/en'
import { errorText } from '../../lib/api'
import { mediaUrl } from '../../lib/catalogue'
import {
  adminAddType,
  adminCounts,
  adminDigest,
  adminFlagged,
  adminHidePiece,
  adminKeepPiece,
  adminMeasuring,
  adminReportMessages,
  adminRejectAppeal,
  adminReports,
  adminResolve,
  adminSuspend,
  adminSuspended,
  adminTypeRequests,
  adminUnsuspend,
  isAdmin,
  typeId,
  type AdminReport,
  type Counts,
  type FlaggedPiece,
  type Measuring as MeasuringCounts,
  type ReportMessage,
  type SuspendedPerson,
  type TypeRequest,
} from '../../lib/moderation'
import { fmt, Sheet, toast, TopBar } from '../../ui/chrome'
import { Loading } from '../../ui/catalogue'

type Tab = 'reports' | 'listings' | 'people' | 'numbers' | 'measuring' | 'types'
const TABS: Tab[] = ['reports', 'listings', 'people', 'numbers', 'measuring', 'types']
/** A push alert opens /admin?tab=measuring (M10). */
const firstTab = (): Tab => {
  const asked = new URLSearchParams(window.location.search).get('tab')
  return (TABS as string[]).includes(asked ?? '') ? (asked as Tab) : 'reports'
}

export function AdminPage() {
  const { t } = useI18n()
  const [, navigate] = useLocation()
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [tab, setTab] = useState<Tab>(firstTab)
  useEffect(() => {
    let live = true
    void isAdmin().then((a) => live && setAllowed(a))
    return () => {
      live = false
    }
  }, [])
  if (allowed === false)
    return (
      <div className="page fade-in">
        <TopBar onBack={() => navigate('/home')} title={t('admin.title')} />
        <div className="pad form">
          <p className="error" role="alert">
            {t('adminSignin.denied')}
          </p>
          <button className="btn primary" onClick={() => navigate('/home')}>
            {t('adminSignin.home')}
          </button>
        </div>
      </div>
    )
  return (
    <div className="page fade-in">
      <TopBar onBack={() => navigate('/profile')} title={t('admin.title')} />
      {allowed === null ? (
        <Loading />
      ) : (
        <>
          <div className="admin-tabs" role="tablist">
            {TABS.map((x) => (
              <button key={x} role="tab" aria-selected={tab === x} className={'chip' + (tab === x ? ' on' : '')} onClick={() => setTab(x)}>
                {t(`admin.tab.${x}` as MessageKey)}
              </button>
            ))}
          </div>
          <div className="pad">
            {tab === 'reports' && <Reports />}
            {tab === 'listings' && <Listings />}
            {tab === 'people' && <People />}
            {tab === 'numbers' && <Numbers />}
            {tab === 'measuring' && <Measuring />}
            {tab === 'types' && <Types />}
          </div>
        </>
      )}
    </div>
  )
}

/** Loads a list and reloads it after each action. */
function useList<T>(load: () => Promise<T[]>) {
  const { t } = useI18n()
  const [list, setList] = useState<T[] | null>(null)
  const reload = useCallback(
    () =>
      load()
        .then(setList)
        .catch((e) => {
          setList([])
          toast(errorText(e, t))
        }),
    [load, t],
  )
  useEffect(() => {
    void reload()
  }, [reload])
  const act = async (fn: () => Promise<unknown>, done: MessageKey) => {
    try {
      await fn()
      toast(t(done))
      await reload()
    } catch (e) {
      toast(errorText(e, t))
    }
  }
  return { list, act }
}

const when = (iso: string, lang: string) => new Date(iso).toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })

function Reports() {
  const { t, lang } = useI18n()
  const [status, setStatus] = useState<AdminReport['status']>('open')
  const load = useCallback(() => adminReports(status), [status])
  const { list, act } = useList(load)
  const [messages, setMessages] = useState<ReportMessage[] | null>(null)
  const [suspending, setSuspending] = useState<AdminReport | null>(null)

  const showMessages = async (r: AdminReport) => {
    try {
      setMessages(await adminReportMessages(r.id))
    } catch (e) {
      toast(errorText(e, t))
    }
  }

  return (
    <>
      <div className="segment inline">
        {(['open', 'actioned', 'dismissed'] as const).map((s) => (
          <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>
            {t(`admin.status.${s}` as MessageKey)}
          </button>
        ))}
      </div>
      {list === null ? (
        <Loading />
      ) : list.length === 0 ? (
        <p className="muted">{t('admin.noReports')}</p>
      ) : (
        list.map((r) => (
          <div className="admin-card" key={r.id}>
            <p className="kicker">
              {t(`admin.kind.${r.kind}` as MessageKey)} · {t(`report.reason.${r.reason}` as MessageKey)}
              {r.same_target > 1 && ` · ${fmt(t('admin.sameTarget'), { n: r.same_target })}`}
            </p>
            <b>{r.kind === 'piece' ? r.piece_name : r.workshop || r.person_name}</b>
            <small className="muted">
              {r.kind === 'piece' && `${r.workshop || r.person_name} · `}
              {when(r.created_at, lang)}
              {r.piece_status === 'hidden' && ` · ${t('admin.hidden')}`}
              {r.person_suspended && ` · ${t('admin.suspendedTag')}`}
            </small>
            {r.note && <p className="small">“{r.note}”</p>}
            <div className="admin-actions">
              {r.has_message && (
                <button className="link small" onClick={() => void showMessages(r)}>
                  {t('admin.readMessages')}
                </button>
              )}
              {r.kind === 'piece' && r.piece_id && (
                <button className="link small" onClick={() => void act(() => adminHidePiece(r.piece_id!, r.piece_status !== 'hidden'), 'admin.saved')}>
                  {t(r.piece_status === 'hidden' ? 'admin.showPiece' : 'admin.hidePiece')}
                </button>
              )}
              {!r.person_suspended && (
                <button className="link small danger" onClick={() => setSuspending(r)}>
                  {t('admin.suspend')}
                </button>
              )}
              {r.status === 'open' && (
                <>
                  <button className="link small" onClick={() => void act(() => adminResolve(r.id, 'actioned'), 'admin.saved')}>
                    {t('admin.markActioned')}
                  </button>
                  <button className="link small" onClick={() => void act(() => adminResolve(r.id, 'dismissed'), 'admin.saved')}>
                    {t('admin.dismiss')}
                  </button>
                </>
              )}
            </div>
          </div>
        ))
      )}
      {messages && (
        <Sheet onClose={() => setMessages(null)}>
          <div className="sheet-body">
            <h2 className="serif h2">{t('admin.messagesTitle')}</h2>
            <p className="muted small">{t('admin.messagesNote')}</p>
            {messages.map((m) => (
              <div key={m.id} className={'admin-msg' + (m.from_reported ? ' reported' : '')}>
                <small className="muted">
                  {t(m.from_reported ? 'admin.fromReported' : 'admin.fromReporter')} · {when(m.created_at, lang)}
                </small>
                <p>{m.deleted ? t('admin.deletedMsg') : m.kind === 'text' ? m.body : `[${m.kind}]`}</p>
              </div>
            ))}
          </div>
        </Sheet>
      )}
      {suspending && (
        <SuspendSheet
          name={suspending.workshop || suspending.person_name}
          onClose={() => setSuspending(null)}
          onConfirm={(reason) => {
            const r = suspending
            setSuspending(null)
            void act(() => adminSuspend(r.person_id, reason), 'admin.suspended')
          }}
        />
      )}
    </>
  )
}

function SuspendSheet({ name, onClose, onConfirm }: { name: string; onClose: () => void; onConfirm: (reason: string) => void }) {
  const { t } = useI18n()
  const [reason, setReason] = useState('')
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <h2 className="serif h2">{fmt(t('admin.suspendTitle'), { name })}</h2>
        <p className="muted small">{t('admin.suspendNote')}</p>
        <label className="field">
          <span>{t('admin.suspendReason')}</span>
          <textarea value={reason} maxLength={300} rows={3} onChange={(e) => setReason(e.target.value)} />
        </label>
        <button className="btn primary danger top-gap" disabled={!reason.trim()} onClick={() => onConfirm(reason.trim())}>
          {t('admin.suspend')}
        </button>
      </div>
    </Sheet>
  )
}

function Listings() {
  const { t, lang } = useI18n()
  const { list, act } = useList<FlaggedPiece>(adminFlagged)
  if (list === null) return <Loading />
  if (list.length === 0) return <p className="muted">{t('admin.noFlagged')}</p>
  return (
    <>
      <p className="muted small">{t('admin.flaggedNote')}</p>
      {list.map((p) => (
        <div className="admin-card row-card" key={p.id}>
          {p.photo_key && <img className="admin-thumb" src={mediaUrl(p.photo_key)} alt="" />}
          <span className="grow">
            <b>{p.name}</b>
            <small className="muted">
              {p.workshop} · {when(p.flagged_at, lang)}
            </small>
            <small className="muted">{fmt(t('admin.looksLike'), { label: p.flag_label })}</small>
            <span className="admin-actions">
              <button className="link small" onClick={() => void act(() => adminKeepPiece(p.id), 'admin.saved')}>
                {t('admin.keep')}
              </button>
              <button className="link small danger" onClick={() => void act(() => adminHidePiece(p.id, true), 'admin.saved')}>
                {t('admin.hidePiece')}
              </button>
            </span>
          </span>
        </div>
      ))}
    </>
  )
}

function People() {
  const { t, lang } = useI18n()
  const { list, act } = useList<SuspendedPerson>(adminSuspended)
  if (list === null) return <Loading />
  if (list.length === 0) return <p className="muted">{t('admin.noSuspended')}</p>
  return (
    <>
      {list.map((p) => (
        <div className="admin-card" key={p.id}>
          <b>{p.workshop || p.name}</b>
          <small className="muted">
            {p.workshop && `${p.name} · `}
            {when(p.suspended_at, lang)}
          </small>
          {p.reason && <p className="small">“{p.reason}”</p>}
          {p.appeal_text && (
            <div className={'admin-msg' + (p.appeal_status === 'open' ? ' reported' : '')}>
              <small className="muted">
                {t(p.appeal_status === 'open' ? 'admin.appealOpen' : 'admin.appealRejected')} · {when(p.appeal_at!, lang)}
              </small>
              <p>{p.appeal_text}</p>
            </div>
          )}
          <div className="admin-actions">
            <button className="link small" onClick={() => void act(() => adminUnsuspend(p.id), 'admin.unsuspended')}>
              {t('admin.unsuspend')}
            </button>
            {p.appeal_status === 'open' && (
              <button className="link small danger" onClick={() => void act(() => adminRejectAppeal(p.id), 'admin.saved')}>
                {t('admin.keepSuspended')}
              </button>
            )}
          </div>
        </div>
      ))}
    </>
  )
}

const COUNT_ROWS = [
  'clients',
  'tailors',
  'signups_today',
  'signups_7d',
  'signups_30d',
  'active_7d',
  'pieces',
  'sets_7d',
  'orders_7d',
  'messages_7d',
  'open_reports',
  'open_appeals',
  'flagged',
  'suspended',
  'type_requests',
  'samples',
] as const

function Numbers() {
  const { t } = useI18n()
  const [counts, setCounts] = useState<Counts | null>(null)
  const [digest, setDigest] = useState<{ action: string; events: number }[]>([])
  useEffect(() => {
    let live = true
    Promise.all([adminCounts(), adminDigest()])
      .then(([c, d]) => {
        if (!live) return
        setCounts(c)
        setDigest(d)
      })
      .catch((e) => toast(errorText(e, t)))
    return () => {
      live = false
    }
  }, [t])
  if (!counts) return <Loading />

  const lines = [
    ...COUNT_ROWS.map((k) => `${t(`admin.count.${k}` as MessageKey)}: ${counts[k] ?? 0}`),
    '',
    t('admin.digestTitle'),
    ...(digest.length ? digest.map((d) => `${d.action}: ${d.events}`) : [t('admin.digestNone')]),
  ]
  // "Send by email" opens the phone's own email app with the numbers filled in (no personal data).
  const mail = `mailto:?subject=${encodeURIComponent(fmt(t('admin.mailSubject'), { date: new Date().toISOString().slice(0, 10) }))}&body=${encodeURIComponent(lines.join('\n'))}`

  return (
    <>
      <dl className="admin-counts">
        {COUNT_ROWS.map((k) => (
          <div key={k}>
            <dt>{t(`admin.count.${k}` as MessageKey)}</dt>
            <dd>{counts[k] ?? 0}</dd>
          </div>
        ))}
      </dl>
      <p className="muted small">{t('admin.samplesNote')}</p>
      <p className="kicker spaced">{t('admin.digestTitle')}</p>
      {digest.length === 0 ? (
        <p className="muted small">{t('admin.digestNone')}</p>
      ) : (
        <dl className="admin-counts">
          {digest.map((d) => (
            <div key={d.action}>
              <dt>{d.action}</dt>
              <dd>{d.events}</dd>
            </div>
          ))}
        </dl>
      )}
      <a className="btn ghost top-gap" href={mail}>
        {t('admin.sendEmail')}
      </a>
    </>
  )
}

/** Alert line, as in the database rule (record_measure_event). */
const ALERT_PCT = 30

/** Reason codes the app sends (M10): photo checks, Body M refusals (message keys), model failures. */
function reasonLabel(code: string, t: (k: MessageKey) => string): string {
  const key = code.startsWith('pick.') ? `pick.issue.${code.slice(5)}` : code.startsWith('cam.') ? `cam.reject.${code.slice(4)}` : code
  const text = t(key as MessageKey)
  return text && text !== key ? text.replace(/\{[a-z]+\}/gi, '…') : code
}

function Measuring() {
  const { t, lang } = useI18n()
  const [m, setM] = useState<MeasuringCounts | null>(null)
  useEffect(() => {
    let live = true
    adminMeasuring()
      .then((r) => live && setM(r))
      .catch((e) => toast(errorText(e, t)))
    return () => {
      live = false
    }
  }, [t])
  if (!m) return <Loading />
  const over = m.recent_total >= 10 && m.recent_bad * 100 >= m.recent_total * ALERT_PCT
  const rows: [MessageKey, number][] = [
    ['admin.mon.attempts', m.attempts],
    ['admin.mon.measured', m.measured],
    ['admin.mon.retake', m.retake],
    ['admin.mon.refused', m.refused],
    ['admin.mon.failed', m.failed],
  ]
  return (
    <>
      <p className="kicker">{t('admin.mon.week')}</p>
      <dl className="admin-counts">
        {rows.map(([k, n]) => (
          <div key={k}>
            <dt>{t(k)}</dt>
            <dd>{n}</dd>
          </div>
        ))}
        <div className={over ? 'mon-over' : ''}>
          <dt>{fmt(t('admin.mon.recent'), { total: String(m.recent_total) })}</dt>
          <dd>
            {m.recent_bad} / {m.recent_total}
          </dd>
        </div>
      </dl>
      <p className="muted small">{fmt(t('admin.mon.line'), { pct: String(ALERT_PCT) })}</p>
      {over && <p className="mon-warn small">{t('admin.mon.over')}</p>}

      <p className="kicker spaced">{t('admin.mon.reasons')}</p>
      {m.reasons.length === 0 ? (
        <p className="muted small">{t('admin.mon.none')}</p>
      ) : (
        <dl className="admin-list">
          {m.reasons.map((r) => (
            <div key={r.reason}>
              <dt>{reasonLabel(r.reason, t)}</dt>
              <dd>{r.count}</dd>
            </div>
          ))}
        </dl>
      )}

      <p className="kicker spaced">{t('admin.mon.sets')}</p>
      <dl className="admin-counts">
        <div>
          <dt>{t('admin.mon.sets')}</dt>
          <dd>{m.sets}</dd>
        </div>
        <div>
          <dt>{t('admin.mon.setsCorrected')}</dt>
          <dd>{m.sets_corrected}</dd>
        </div>
      </dl>
      {m.corrected.length > 0 && (
        <>
          <p className="kicker spaced">{t('admin.mon.corrected')}</p>
          <dl className="admin-list">
            {m.corrected.map((c) => (
              <div key={c.code}>
                <dt>{t(`m.${c.code}` as MessageKey)}</dt>
                <dd>{c.count}</dd>
              </div>
            ))}
          </dl>
        </>
      )}

      <p className="kicker spaced">{t('admin.mon.alerts')}</p>
      {m.alerts.length === 0 ? (
        <p className="muted small">{t('admin.mon.none')}</p>
      ) : (
        <ul className="admin-alerts small">
          {m.alerts.map((a) => (
            <li key={a.at}>
              {fmt(t('admin.mon.alertRow'), {
                date: new Date(a.at).toLocaleString(lang === 'fr' ? 'fr' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }),
                bad: String(a.bad),
                total: String(a.total),
              })}
            </li>
          ))}
        </ul>
      )}
      <p className="muted small top-gap">{t('admin.mon.privacy')}</p>
    </>
  )
}

function Types() {
  const { t, lang } = useI18n()
  const { list, act } = useList<TypeRequest>(adminTypeRequests)
  const [adding, setAdding] = useState<TypeRequest | null>(null)
  const [en, setEn] = useState('')
  const [fr, setFr] = useState('')
  if (list === null) return <Loading />
  return (
    <>
      {list.length === 0 && <p className="muted">{t('admin.noTypes')}</p>}
      {list.map((r) => (
        <div className="admin-card" key={r.id}>
          <b>“{r.text}”</b>
          <small className="muted">
            {r.workshop} · {when(r.created_at, lang)}
          </small>
          <div className="admin-actions">
            <button
              className="link small"
              onClick={() => {
                setAdding(r)
                setEn(r.text)
                setFr(r.text)
              }}
            >
              {t('admin.addType')}
            </button>
            <button className="link small" onClick={() => void act(() => adminAddType(r.id, null, '', ''), 'admin.saved')}>
              {t('admin.dismiss')}
            </button>
          </div>
        </div>
      ))}
      {adding && (
        <Sheet onClose={() => setAdding(null)}>
          <div className="sheet-body">
            <h2 className="serif h2">{t('admin.addType')}</h2>
            <label className="field">
              <span>{t('admin.typeEn')}</span>
              <input value={en} maxLength={40} onChange={(e) => setEn(e.target.value)} />
            </label>
            <label className="field">
              <span>{t('admin.typeFr')}</span>
              <input value={fr} maxLength={40} onChange={(e) => setFr(e.target.value)} />
            </label>
            <button
              className="btn primary top-gap"
              disabled={!typeId(en) || !fr.trim()}
              onClick={() => {
                const r = adding
                setAdding(null)
                void act(() => adminAddType(r.id, typeId(en), en, fr), 'admin.saved')
              }}
            >
              {t('admin.addType')}
            </button>
          </div>
        </Sheet>
      )}
    </>
  )
}
