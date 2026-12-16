import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Redirect, useLocation } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import type { MessageKey } from '../../i18n/en'
import { ApiError, errorText } from '../../lib/api'
import { clearDraft, draftOwner, readDraft } from '../../lib/cameraDraft'
import { LIVE_CAMERA } from '../camera/mode'
import { compressImage, fetchTailor, mediaUrl } from '../../lib/catalogue'
import { listConversations, titleOf, uploadChatFile, type Conversation } from '../../lib/chat'
import {
  changedCodes,
  codesFor,
  GROUPS,
  inRange,
  parseValue,
  showValue,
  type Group,
  type SetKind,
  type Values,
} from '../../lib/measureCatalogue'
import {
  deleteSet,
  fetchMySets,
  fetchSets,
  fetchShares,
  markSeen,
  onMeasurementChanges,
  saveSet,
  sendSet,
  setFileUrl,
  stopSharing,
  type MeasurementSet,
  type Share,
} from '../../lib/measurements'
import { saveClientSet } from '../../lib/orders'
import { useSession } from '../../lib/session'
import { supabase } from '../../lib/supabase'
import { Avatar, fmt, Sheet, toast, TopBar } from '../../ui/chrome'
import { ImageViewer, Loading } from '../../ui/catalogue'
import { Icon } from '../../ui/Icon'

/**
 * M4a Measurements (spec §1.1–1.3): the client's tab, the type-in form and the set card, ported
 * from the prototype (ClientMeasurements, ManualMeasure, ValuesEditor, MeasureCard, send sheet) with
 * the M4 D-list: catalogue codes (D1), cm or inches (D2), un-share (D3). The camera comes in M5.
 */

const LABEL_MAX = 60

export function useUnit() {
  const { lang } = useI18n()
  const s = useSession()
  const unit = s.profile?.unit ?? 'cm'
  return { unit, lang, show: (cm: number) => showValue(cm, unit, lang) }
}

type Unit = 'cm' | 'in'

/**
 * cm | in switch (owner, 2026-12-08): it saves the person's unit, the same setting as Profile (D9),
 * so their sets, size tags and best fit all follow. onSwitch lets a form convert what is typed.
 */
export function UnitToggle({ onSwitch }: { onSwitch?: (from: Unit, to: Unit) => void }) {
  const { t } = useI18n()
  const s = useSession()
  const { unit } = useUnit()
  const [busy, setBusy] = useState(false)
  const pick = async (to: Unit) => {
    if (to === unit || busy) return
    setBusy(true)
    try {
      const { error } = await supabase.from('profiles').update({ unit: to }).eq('id', s.profile!.id)
      if (error) throw new ApiError('server_error')
      onSwitch?.(unit, to)
      await s.reload()
    } catch (e) {
      toast(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="unit-toggle" role="radiogroup" aria-label={t('profile.units')}>
      {(['cm', 'in'] as const).map((u) => (
        <button key={u} role="radio" aria-checked={unit === u} className={unit === u ? 'on' : ''} disabled={busy} onClick={() => void pick(u)}>
          {t(`meas.unit.${u}` as MessageKey)}
        </button>
      ))}
    </div>
  )
}

const dateOf = (iso: string, lang: 'en' | 'fr') =>
  new Date(iso).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export const groupKey = (g: Group, set: SetKind): MessageKey =>
  g === 'torso' ? (`meas.group.torso.${set}` as MessageKey) : (`meas.group.${g}` as MessageKey)

/**
 * The name a new set starts with (owner, 2026-12-16): how it was taken and today's date, so two sets are
 * told apart without renaming. The person can still change it before saving.
 */
export function defaultSetName(kind: 'camera' | 'typed' | 'tape', t: (k: MessageKey) => string, lang: 'en' | 'fr'): string {
  return fmt(t(`meas.name.${kind}` as MessageKey), { date: dateOf(new Date().toISOString(), lang) })
}

export function sourceText(m: MeasurementSet, t: (k: MessageKey) => string, takenBy?: string): string {
  if (m.taken_by) return fmt(t('meas.source.takenBy'), { name: takenBy ?? '' })
  return t(m.source === 'upload' ? 'meas.source.upload' : m.source === 'camera' ? 'meas.source.camera' : 'meas.source.typed')
}

// ---------- the card (prototype MeasureCard) ----------

/**
 * One set: head with icon, name, date and source; values in the person's unit; notes; Open file;
 * then any actions. `changed` marks values edited since a tailor last opened it (owner, M4 Q6),
 * with the old value next to the new.
 */
export function SetCard({
  m,
  actions,
  compact,
  takenBy,
  seen,
  onOpen,
  source,
  latest,
}: {
  m: MeasurementSet
  actions?: ReactNode
  compact?: boolean
  takenBy?: string
  seen?: { values: Values; height: number | null }
  onOpen?: () => void
  /** Replaces the source line ("Taken by you", "Shared by Amina" in a client's file). */
  source?: string
  /** The newest of several sets (owner, 2026-12-16). */
  latest?: boolean
}) {
  const { t, lang } = useI18n()
  const { unit, show } = useUnit()
  const [open, setOpen] = useState(!compact)
  const [file, setFile] = useState(false)
  const changed = useMemo(() => new Set(changedCodes(seen ?? null, { values: m.values, height: m.height_cm })), [seen, m])
  const entries = codesFor(m.set_kind).filter((c) => typeof m.values[c.code] === 'number')
  const has = entries.length > 0 || m.height_cm !== null
  const u = t(`meas.unit.${unit}` as MessageKey)
  const was = (v: number | null | undefined) => (
    <em className="flag">{fmt(t('meas.was'), { value: v === null || v === undefined ? '–' : `${show(v)} ${u}` })}</em>
  )
  return (
    <div className="mcard">
      <button
        className="mcard-head"
        onClick={() => {
          if (!open) onOpen?.()
          setOpen(!open)
        }}
      >
        <span className="row-icon">
          <Icon name={m.source === 'upload' ? 'file' : m.source === 'camera' ? 'camera' : 'ruler'} />
        </span>
        <span className="row-text">
          <b className="break">
            {m.label}
            {latest && <span className="latest-tag">{t('meas.latest')}</span>}
          </b>
          <small>
            {dateOf(m.created_at, lang)} · {source ?? sourceText(m, t, takenBy)}
          </small>
          {changed.size > 0 && (
            <small>
              <em className="flag">{fmt(t('meas.edited'), { date: dateOf(m.updated_at, lang) })}</em>
            </small>
          )}
        </span>
        {has && <span className="chev">{open ? '−' : '+'}</span>}
      </button>
      {open && has && (
        <div className="mgrid">
          {m.height_cm !== null && (
            <span>
              <small>{t('meas.height')}</small>
              <b>
                {show(m.height_cm)} {u}
              </b>
              {changed.has('height') && was(seen?.height)}
            </span>
          )}
          {entries.map((c) => (
            <span key={c.code}>
              <small>{t(`m.${c.code}` as MessageKey)}</small>
              <b>
                {show(m.values[c.code])} {u}
              </b>
              {changed.has(c.code) && was(seen?.values[c.code])}
            </span>
          ))}
        </div>
      )}
      {open && m.notes && <p className="mnotes">{m.notes}</p>}
      {(m.file_id || actions) && (
        <div className="mcard-foot">
          {m.file_id && (
            <button className="chip ghost" onClick={() => setFile(true)}>
              <Icon name="file" size={15} /> {t('meas.openFile')}
            </button>
          )}
          {actions}
        </div>
      )}
      {file && <SetFile m={m} onClose={() => setFile(false)} />}
    </div>
  )
}

/** A set's file: a photo in the full-screen viewer, a PDF with Open / Save and Close (FB-T1). */
function SetFile({ m, onClose }: { m: MeasurementSet; onClose: () => void }) {
  const { t } = useI18n()
  const s = useSession()
  const [got, setGot] = useState<{ url: string; image: boolean } | null>(null)
  useEffect(() => {
    let live = true
    s.accessToken()
      .then((token) => setFileUrl(m.id, token))
      .then(({ url, type }) => {
        if (live) setGot({ url, image: type.startsWith('image/') })
      })
      .catch((e) => {
        toast(errorText(e, t))
        onClose()
      })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.id])
  if (got?.image) return <ImageViewer photos={[{ src: got.url, label: '' }]} title={m.label} onClose={onClose} />
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <p className="kicker">{t('chat.measurements')}</p>
        <h2 className="serif h2 break">{m.label}</h2>
        {!got ? (
          <Loading />
        ) : (
          <>
            <a className="btn primary" href={got.url} target="_blank" rel="noreferrer">
              <Icon name="file" size={18} /> {t('chat.open')}
            </a>
            <a className="btn ghost" href={got.url} download={`${m.label}.pdf`}>
              <Icon name="upload" size={18} /> {t('chat.save')}
            </a>
          </>
        )}
        <button className="btn ghost" onClick={onClose}>
          {t('common.close')}
        </button>
      </div>
    </Sheet>
  )
}

// ---------- the client's tab (prototype ClientMeasurements) ----------

async function fetchTab(me: string) {
  const [sets, convs] = await Promise.all([fetchMySets(me), listConversations('client').catch(() => [] as Conversation[])])
  const shares = await fetchShares(sets.map((m) => m.id))
  // Workshops that took a set for the client (P22), also when there is no conversation with them.
  const takers = [...new Set(sets.map((m) => m.taken_by).filter((x): x is string => !!x && !convs.some((c) => c.other_id === x)))]
  const found = await Promise.all(takers.map((id) => fetchTailor(id).catch(() => null)))
  const names = Object.fromEntries(found.filter(Boolean).map((tl) => [tl!.id, tl!.workshop_name || tl!.name]))
  return { sets, shares, convs, names }
}

export function MeasurementsPage() {
  const { t } = useI18n()
  const [, navigate] = useLocation()
  const s = useSession()
  const me = s.profile!
  const [sets, setSets] = useState<MeasurementSet[] | null>(null)
  const [shares, setShares] = useState<Share[]>([])
  const [convs, setConvs] = useState<Conversation[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState<MeasurementSet | null>(null)
  const [deleting, setDeleting] = useState<MeasurementSet | null>(null)
  const [stopping, setStopping] = useState<{ m: MeasurementSet; tailor: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    const d = await fetchTab(me.id)
    setSets(d.sets)
    setShares(d.shares)
    setConvs(d.convs)
    setNames(d.names)
  }, [me.id])

  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () =>
      fetchTab(me.id)
        .then((d) => {
          if (!live) return
          setSets(d.sets)
          setShares(d.shares)
          setConvs(d.convs)
          setNames(d.names)
        })
        .catch((e) => {
          if (!live) return
          setSets((cur) => cur ?? [])
          toast(errorText(e, t))
        })
    void refresh()
    const stop = onMeasurementChanges(() => {
      clearTimeout(timer)
      timer = setTimeout(refresh, 300)
    })
    return () => {
      live = false
      clearTimeout(timer)
      stop()
    }
  }, [me.id, t])

  const nameOf = (tailor: string) => {
    const c = convs.find((x) => x.other_id === tailor)
    return c ? titleOf(c) : (names[tailor] ?? '')
  }

  const upload = async (file?: File | null) => {
    if (!file) return
    setBusy(true)
    try {
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
      const blob = isPdf ? file : await compressImage(file, 2000)
      const fileId = await uploadChatFile(blob, await s.accessToken())
      const label = file.name.replace(/\.[^.]+$/, '').trim().slice(0, LABEL_MAX) || t('meas.defaultLabel')
      await saveSet({ label, height: null, values: {}, notes: '', fileId })
      await load()
      toast(t('meas.savedToast'))
    } catch (e) {
      toast(errorText(e, t))
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn()
      toast(done)
      await load()
    } catch (e) {
      toast(errorText(e, t))
    }
  }

  return (
    <div className="page roomy fade-in">
      <div className="pad">
        <div className="title-row">
          <h1 className="serif h1 top">{t('tab.measurements')}</h1>
          <UnitToggle />
        </div>
        <p className="muted">{t('meas.intro')}</p>
        <div className="meas-start">
        <button className="hero-tile" onClick={() => navigate('/measurements/camera')}>
          <span className="hero-icon">
            <Icon name={LIVE_CAMERA ? 'camera' : 'image'} size={26} />
          </span>
          <span>
            <b>{t(LIVE_CAMERA ? 'meas.live' : 'up.tile')}</b>
            <small>{t(LIVE_CAMERA ? 'meas.liveNote' : 'up.tileNote')}</small>
          </span>
        </button>
        <div className="two">
          <button className="tile" onClick={() => fileRef.current?.click()} disabled={busy}>
            <Icon name="upload" size={22} />
            <b>{busy ? t('meas.uploading') : t('meas.upload')}</b>
            <small>{t('meas.uploadNote')}</small>
          </button>
          <button className="tile" onClick={() => navigate('/measurements/new')}>
            <Icon name="pen" size={22} />
            <b>{t('meas.type')}</b>
            <small>{t('meas.typeNote')}</small>
          </button>
        </div>
        </div>
        <input ref={fileRef} type="file" accept="application/pdf,image/*" hidden onChange={(e) => void upload(e.target.files?.[0])} />
        {sets === null && <Loading />}
        {sets && sets.length > 0 && <p className="kicker spaced">{t('meas.saved')}</p>}
        <div className="list">
          {sets?.map((m, i) => {
            const active = shares.filter((x) => x.measurement_id === m.id && !x.revoked_at && nameOf(x.tailor_id))
            return (
              <SetCard
                key={m.id}
                m={m}
                compact
                latest={sets.length > 1 && i === 0}
                takenBy={m.taken_by ? nameOf(m.taken_by) : undefined}
                actions={
                  <>
                    <button className="chip" onClick={() => setSending(m)}>
                      {t('meas.send')}
                    </button>
                    {!m.taken_by && m.source !== 'camera' && (
                      <button className="chip ghost" onClick={() => navigate(`/measurements/${m.id}/edit`)} aria-label={t('meas.edit')}>
                        <Icon name="edit" size={15} />
                      </button>
                    )}
                    {!m.taken_by && (
                      <button className="chip ghost" onClick={() => setDeleting(m)} aria-label={t('meas.delete')}>
                        <Icon name="trash" size={15} />
                      </button>
                    )}
                    {active.length > 0 && (
                      <span className="shared-with">
                        <small className="muted">{t('meas.sharedWith')}</small>
                        {active.map((x) => (
                          <button key={x.tailor_id} className="chip ghost" onClick={() => setStopping({ m, tailor: x.tailor_id })}>
                            {nameOf(x.tailor_id)} <Icon name="close" size={13} />
                          </button>
                        ))}
                      </span>
                    )}
                  </>
                }
              />
            )
          })}
        </div>
      </div>
      <div style={{ height: 24 }} />

      {sending && (
        <SendSheet
          convs={convs}
          onClose={() => setSending(null)}
          onPick={async (c) => {
            setSending(null)
            try {
              await sendSet(c.id, sending.id)
              toast(fmt(t('meas.sentToast'), { name: titleOf(c) }))
              navigate(`/chat/${c.id}`)
            } catch (e) {
              toast(errorText(e, t))
            }
          }}
        />
      )}

      {deleting && (
        <Sheet onClose={() => setDeleting(null)}>
          <div className="sheet-body">
            <h2 className="serif h2">{t('meas.deleteTitle')}</h2>
            <p className="muted break">{fmt(t('meas.deleteConfirm'), { label: deleting.label })}</p>
            <button
              className="btn ghost danger"
              onClick={() => {
                const m = deleting
                setDeleting(null)
                void act(() => deleteSet(m.id), t('meas.deletedToast'))
              }}
            >
              <Icon name="trash" size={18} /> {t('meas.delete')}
            </button>
            <button className="btn ghost" onClick={() => setDeleting(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      )}

      {stopping && (
        <Sheet onClose={() => setStopping(null)}>
          <div className="sheet-body">
            <h2 className="serif h2">{t('meas.stopSharing')}</h2>
            <p className="muted">{fmt(t('meas.stopConfirm'), { name: nameOf(stopping.tailor) })}</p>
            <button
              className="btn primary"
              onClick={() => {
                const x = stopping
                setStopping(null)
                void act(() => stopSharing(x.m.id, x.tailor), t('meas.stoppedToast'))
              }}
            >
              {t('meas.stopSharing')}
            </button>
            <button className="btn ghost" onClick={() => setStopping(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

/** "Send to which tailor?": tailors the client has written to, most recent first. */
export function SendSheet({ convs, onClose, onPick }: { convs: Conversation[]; onClose: () => void; onPick: (c: Conversation) => void }) {
  const { t } = useI18n()
  const list = convs.filter((c) => !c.other_deleted)
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <h2 className="serif h2">{t('meas.sendTitle')}</h2>
        {list.length === 0 && <p className="muted">{t('meas.noTailors')}</p>}
        <div className="list">
          {list.map((c) => (
            <button key={c.id} className="row" onClick={() => onPick(c)}>
              <Avatar name={c.other_name} tone={c.other_tone} photo={mediaUrl(c.other_avatar_key) || undefined} size={40} />
              <span className="row-text">
                <b>{titleOf(c)}</b>
                <small>{c.other_name}</small>
              </span>
              <Icon name="send" size={16} />
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  )
}

// ---------- type in / edit (prototype ManualMeasure + ValuesEditor) ----------

/** Who a tailor is measuring (M4b): an in-app client or a walk-in, with their set. */
export interface MeasureTarget {
  kind: 'app' | 'walk'
  id: string
  set: SetKind
  name: string
}

export function SetFormPage({ id, client }: { id?: string; client?: MeasureTarget }) {
  const { t } = useI18n()
  const [, navigate] = useLocation()
  const me = useSession().profile!
  const { unit, lang, show } = useUnit()
  const [cur, setCur] = useState<MeasurementSet | null | 'missing'>(id ? null : 'missing')
  const [label, setLabel] = useState(() => defaultSetName(client ? 'tape' : 'typed', t, lang))
  // The exact cm behind a value shown after a unit switch or loaded from a saved set: while its text
  // is unchanged, saving keeps that cm instead of reading back the rounded text (170 cm stays 170).
  const exact = useRef<Record<string, { text: string; cm: number }>>({})
  // A new set starts with the height given on the camera screen, if any (owner, 2026-12-11); it can be changed.
  const owner = draftOwner(me.id, client)
  const [height, setHeight] = useState(() => {
    const cm = id ? null : (readDraft(owner)?.heightCm ?? null)
    if (cm === null) return ''
    const text = show(cm)
    exact.current.height = { text, cm }
    return text
  })
  const [texts, setTexts] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const cmOf = (key: string, text: string, from: Unit) => (exact.current[key]?.text === text ? exact.current[key].cm : parseValue(text, from))
  const set: SetKind = cur && cur !== 'missing' ? cur.set_kind : client ? client.set : me.gender_set === 'male' ? 'men' : 'women'
  const u = t(`meas.unit.${unit}` as MessageKey)
  const home = client ? `/clients/${client.kind}/${client.id}` : '/measurements'

  useEffect(() => {
    if (!id) return
    let live = true
    ;(client ? fetchSets([id]) : fetchMySets(me.id))
      .then((list) => {
        if (!live) return
        const m = list.find((x) => x.id === id && (client ? x.taken_by === me.id : !x.taken_by))
        setCur(m ?? 'missing')
        if (!m) return
        setLabel(m.label)
        const keep = (key: string, cm: number) => {
          const text = show(cm)
          exact.current[key] = { text, cm }
          return text
        }
        setHeight(m.height_cm === null ? '' : keep('height', m.height_cm))
        setTexts(Object.fromEntries(Object.entries(m.values).map(([k, v]) => [k, keep(k, v)])))
        setNotes(m.notes)
      })
      .catch((e) => toast(errorText(e, t)))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, me.id])

  const back = () => navigate(home)
  if (id && cur === null)
    return (
      <div className="page">
        <TopBar onBack={back} />
        <Loading />
      </div>
    )
  if (id && cur === 'missing') return <Redirect to={home} replace />

  const save = async () => {
    const name = label.trim()
    if (!name) return toast(t('meas.needLabel'))
    const values: Values = {}
    for (const [code, text] of Object.entries(texts)) {
      if (!text.trim()) continue
      const cm = cmOf(code, text, unit)
      if (cm === null || !inRange(code, cm))
        return toast(fmt(t('meas.check'), { name: t(`m.${code}` as MessageKey), value: text.trim(), unit: u }))
      values[code] = cm
    }
    let h: number | null = null
    if (height.trim()) {
      h = cmOf('height', height, unit)
      if (h === null || !inRange('height', h)) return toast(fmt(t('meas.check'), { name: t('meas.height'), value: height.trim(), unit: u }))
    }
    const typed = !id || (cur !== 'missing' && (cur?.source === 'typed' || cur?.source === 'tape'))
    if (typed && Object.keys(values).length === 0 && h === null) return toast(t('meas.needOne'))
    setBusy(true)
    try {
      if (client) {
        await saveClientSet({ id: id ?? null, client: id ? undefined : client, label: name, height: h, values, notes: notes.trim() })
        toast(fmt(t('clients.savedTo'), { name: client.name }))
      } else {
        await saveSet({ id: id ?? null, label: name, height: h, values, notes: notes.trim() })
        toast(t('meas.savedToast'))
      }
      if (!id) clearDraft(owner)
      back()
    } catch (e) {
      toast(errorText(e, t))
      setBusy(false)
    }
  }

  // Switching unit keeps what is typed: each value is read in the old unit and shown in the new one.
  const convert = (key: string, text: string, from: Unit, to: Unit) => {
    const cm = cmOf(key, text, from)
    if (cm === null) return text
    const shown = showValue(cm, to, lang)
    exact.current[key] = { text: shown, cm }
    return shown
  }
  const switchUnit = (from: Unit, to: Unit) => {
    setHeight(convert('height', height, from, to))
    setTexts(Object.fromEntries(Object.entries(texts).map(([k, v]) => [k, convert(k, v, from, to)])))
  }

  const input = (value: string, onChange: (v: string) => void) => (
    <input value={value} inputMode="decimal" placeholder="–" onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))} />
  )

  return (
    <div className="page fade-in">
      <TopBar
        onBack={back}
        title={id ? t('meas.editTitle') : client ? fmt(t('clients.measureTitle'), { name: client.name }) : t('meas.formTitle')}
      />
      <div className="pad form">
        <p className="muted">{client && `${t(set === 'men' ? 'clients.set.men' : 'clients.set.women')} · `}{t('meas.formIntro')}</p>
        <label className="field">
          <span>{t('meas.label')}</span>
          <input value={label} maxLength={LABEL_MAX} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <div className="field unit-field">
          <span>{t('profile.units')}</span>
          <UnitToggle onSwitch={switchUnit} />
        </div>
        <label className="field">
          <span>{t('meas.heightOptional')}</span>
          <span className="inline-unit">
            {input(height, setHeight)}
            <em>{u}</em>
          </span>
        </label>
        {GROUPS.map((g) => {
          const codes = codesFor(set).filter((c) => c.group === g)
          if (codes.length === 0) return null
          return (
            <div key={g} className="value-group">
              <p className="kicker">{t(groupKey(g, set))}</p>
              <div className="values">
                {codes.map((c) => (
                  <label key={c.code} className="value-row">
                    <span>{t(`m.${c.code}` as MessageKey)}</span>
                    {input(texts[c.code] ?? '', (v) => setTexts((x) => ({ ...x, [c.code]: v })))}
                    <em>{u}</em>
                  </label>
                ))}
              </div>
            </div>
          )
        })}
        <label className="field">
          <span>{t('meas.notes')}</span>
          <textarea value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder={t('meas.notesHint')} />
        </label>
      </div>
      <div className="foot">
        <button className="btn primary" onClick={() => void save()} disabled={busy}>
          {busy ? t('common.saving') : t('meas.save')}
        </button>
      </div>
    </div>
  )
}


// ---------- in chat (inventory §5) ----------

/**
 * A set sent in a conversation. Both sides see "Measurements (removed)" once it is un-shared or
 * deleted. The tailor sees values edited since they last opened it, old → new; opening it marks it
 * seen for next time (the marks stay while it is open).
 */
export function ChatSetCard({ setId, role, tailorId, version }: { setId: string; role: 'client' | 'tailor'; tailorId: string; version: number }) {
  const { t } = useI18n()
  const [got, setGot] = useState<{ m: MeasurementSet; seen?: { values: Values; height: number | null } } | 'gone' | null>(null)
  const opened = useRef(false)
  useEffect(() => {
    let live = true
    Promise.all([fetchSets([setId]), fetchShares([setId])])
      .then(([sets, shares]) => {
        if (!live) return
        const m = sets[0]
        const sh = shares.find((x) => x.tailor_id === tailorId)
        if (!m || !sh || sh.revoked_at) return setGot('gone')
        setGot((cur) => {
          const keep = opened.current && cur && cur !== 'gone' ? cur.seen : undefined
          return { m, seen: role === 'tailor' ? (keep ?? { values: sh.seen_values, height: sh.seen_height }) : undefined }
        })
      })
      .catch(() => live && setGot('gone'))
    return () => {
      live = false
    }
  }, [setId, tailorId, role, version])
  if (got === null) return <span className="img-wait" />
  if (got === 'gone') return <p className="bubble deleted">{t('chat.measurementsRemoved')}</p>
  return (
    <div className="msg-measure">
      <SetCard
        m={got.m}
        compact
        seen={got.seen}
        onOpen={
          role === 'tailor'
            ? () => {
                opened.current = true
                void markSeen(got.m.id).catch(() => {})
              }
            : undefined
        }
      />
    </div>
  )
}

/** The client's sets, for the chat's "Send something" sheet. */
export function useMySets(enabled: boolean): MeasurementSet[] | null {
  const me = useSession().profile
  const [sets, setSets] = useState<MeasurementSet[] | null>(null)
  useEffect(() => {
    if (!enabled || !me) return
    let live = true
    fetchMySets(me.id)
      .then((l) => live && setSets(l))
      .catch(() => live && setSets([]))
    return () => {
      live = false
    }
  }, [enabled, me])
  return sets
}
