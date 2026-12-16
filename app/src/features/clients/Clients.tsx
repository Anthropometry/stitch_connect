import { useCallback, useEffect, useRef, useState } from 'react'
import { Redirect, useLocation } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import { errorText, publicConfig } from '../../lib/api'
import { compressImage, fetchPiecesByIds, fold, mediaUrl, type Piece } from '../../lib/catalogue'
import { fetchMessages, onChatChanges, otherPhone, uploadChatFile, type Message } from '../../lib/chat'
import { deleteSet, fetchClientSets, fetchShares, markSeen, type MeasurementSet, type Share } from '../../lib/measurements'
import {
  byDeadline,
  fetchClients,
  fetchFittings,
  fetchNote,
  fetchOrders,
  fetchRefs,
  firstOrder,
  inviteWalkIn,
  isOpen,
  nudgeDismissedAt,
  onOrderChanges,
  saveClientSet,
  saveNote,
  summariseOrder,
  addWalkIn,
  type ClientRow,
  type Fitting,
  type Order,
  type Reference,
} from '../../lib/orders'
import { useSession } from '../../lib/session'
import { checkPhone, DEFAULT_COUNTRY } from '../../lib/stitchData'
import { Avatar, EmptyState, fmt, Sheet, toast, TopBar } from '../../ui/chrome'
import { ImageViewer, Loading, Swatch } from '../../ui/catalogue'
import { GenderPicker, PhoneField, phoneProblem } from '../../ui/fields'
import { Icon } from '../../ui/Icon'
import { LegalSheet } from '../auth/LegalSheet'
import { CameraPage } from '../camera/Camera'
import { LIVE_CAMERA } from '../camera/mode'
import { withdrawKeptPhotos } from '../../lib/camera'
import { SetCard, SetFormPage, type MeasureTarget } from '../measurements/Measurements'
import { DeadlineChip, draftFrom, NudgeCard, nudgeFor, OrderCard, OrderSheet, type OrderDraft } from '../orders/Orders'

/**
 * M4b Clients (spec §1.4–1.6), ported from the prototype (ClientsList, ClientFile, WalkInForm,
 * MeasureChoice) with the D-list: invites instead of silent linking (D5), no "anonymous use" tick
 * (D6), search always visible (D7), several orders per client (D4), under-18 walk-ins with a parent.
 */

type Kind = 'app' | 'walk'
const LABEL_MAX = 60
const first = (name: string) => name.trim().split(/\s+/)[0] ?? name
const pretty = (phone: string) => phone.replace(/^\+(\d{3})(\d{3})(\d{3})(\d+)$/, '+$1 $2 $3 $4')
const filePath = (c: { kind: Kind; id: string }) => `/clients/${c.kind}/${c.id}`
const ordersOf = (orders: Order[], c: ClientRow) =>
  orders.filter((o) => (c.kind === 'app' && o.client_id === c.id) || (o.walk_in_id !== null && c.walk_ins.includes(o.walk_in_id)))

function OriginTag({ kind }: { kind: Kind }) {
  const { t } = useI18n()
  return <span className={'origin ' + (kind === 'walk' ? 'walk' : 'virt')}>{t(kind === 'walk' ? 'clients.walkIn' : 'clients.inApp')}</span>
}

// ---------- the list (prototype ClientsList) ----------

async function loadList() {
  const [clients, orders] = await Promise.all([fetchClients(), fetchOrders()])
  const pieces = await fetchPiecesByIds([...new Set(clients.map((c) => c.piece_id).filter(Boolean) as string[])]).catch(() => [] as Piece[])
  return { clients, orders, pieces: new Map(pieces.map((p) => [p.id, p])) }
}

export function ClientsPage() {
  const { t } = useI18n()
  const [, navigate] = useLocation()
  const [data, setData] = useState<Awaited<ReturnType<typeof loadList>> | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'open' | 'all'>('open')
  const [viewing, setViewing] = useState<Piece | null>(null)

  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = () =>
      loadList()
        .then((d) => live && setData(d))
        .catch((e) => {
          if (!live) return
          setData((cur) => cur ?? { clients: [], orders: [], pieces: new Map() })
          toast(errorText(e, t))
        })
    void load()
    const again = () => {
      clearTimeout(timer)
      timer = setTimeout(load, 400)
    }
    const stopOrders = onOrderChanges(again)
    const stopChat = onChatChanges({ conversation: again })
    return () => {
      live = false
      clearTimeout(timer)
      stopOrders()
      stopChat()
    }
  }, [t])

  const rows = (data?.clients ?? []).map((c) => {
    const mine = ordersOf(data!.orders, c)
    return { c, orders: mine, top: firstOrder(mine), open: mine.filter((o) => isOpen(o.status)) }
  })
  // Nearest deadline first, then other open orders, then no orders, delivered last (§1.4).
  const group = (r: (typeof rows)[number]) => (r.open.some((o) => o.deadline) ? 0 : r.open.length ? 1 : r.orders.length === 0 ? 2 : 3)
  rows.sort((a, b) => group(a) - group(b) || (group(a) === 0 ? byDeadline(a.top!, b.top!) : a.c.last_at < b.c.last_at ? 1 : -1))
  const open = rows.filter((r) => r.open.length > 0)
  const needle = fold(query.trim())
  const shown = (filter === 'open' ? open : rows).filter(
    (r) =>
      !needle ||
      fold(r.c.name).includes(needle) ||
      (r.c.kind === 'walk' && r.c.phone && r.c.phone.replace(/\D/g, '').includes(needle.replace(/\D/g, '') || '§')) ||
      r.orders.some((o) => fold(Object.values(o.details).flat().join(' ')).includes(needle)),
  )

  return (
    <div className="page wide fade-in">
      <div className="pad">
        <h1 className="serif h1 top">{t('tab.clients')}</h1>
        {data && data.clients.length > 0 && (
          <>
            <button className="btn primary add-client" onClick={() => navigate('/clients/new')}>
              <Icon name="plus" size={18} /> {t('clients.add')}
            </button>
            <div className="segment inline top-gap" role="tablist">
              <button className={filter === 'open' ? 'on' : ''} onClick={() => setFilter('open')} role="tab" aria-selected={filter === 'open'}>
                {t('clients.open')} <em>{open.length}</em>
              </button>
              <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')} role="tab" aria-selected={filter === 'all'}>
                {t('clients.all')} <em>{rows.length}</em>
              </button>
            </div>
            <label className="search top-gap">
              <Icon name="search" size={18} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('clients.search')} enterKeyHint="search" />
              {query && (
                <button className="clear" onClick={() => setQuery('')} aria-label={t('find.clear')}>
                  <Icon name="close" size={16} />
                </button>
              )}
            </label>
          </>
        )}
      </div>
      {data === null ? (
        <Loading />
      ) : data.clients.length === 0 ? (
        <EmptyState
          icon="people"
          title={t('clients.emptyTitle')}
          text={t('clients.empty')}
          action={{ label: t('clients.add'), icon: 'plus', onClick: () => navigate('/clients/new') }}
        />
      ) : (
        <div className="list pad top-gap">
          {shown.map(({ c, top }) => {
            const piece = c.piece_id ? data.pieces.get(c.piece_id) : undefined
            return (
              <div
                key={c.kind + c.id}
                className="brief-card"
                role="button"
                tabIndex={0}
                onClick={() => navigate(filePath(c))}
                onKeyDown={(e) => e.key === 'Enter' && navigate(filePath(c))}
              >
                <span className="brief-top">
                  <Avatar name={c.name} tone={c.tone} photo={mediaUrl(c.avatar_key) || undefined} size={42} />
                  <span className="row-text">
                    <b>
                      {c.name} <OriginTag kind={c.kind} />
                    </b>
                    {top?.details.what ? <small>{top.details.what}</small> : null}
                  </span>
                  {piece ? (
                    <button
                      className="pin-thumb"
                      onClick={(e) => {
                        e.stopPropagation()
                        setViewing(piece)
                      }}
                      aria-label={fmt(t('clients.seePiece'), { name: piece.name })}
                    >
                      {piece.front ? <img src={mediaUrl(piece.front)} alt="" /> : <Swatch piece={piece} />}
                    </button>
                  ) : null}
                </span>
                {(top?.deadline || c.sets > 0) && (
                  <span className="brief-meta">
                    {top?.deadline ? <DeadlineChip date={top.deadline} done={!isOpen(top.status)} /> : null}
                    {c.sets > 0 && (
                      <span className="tag">
                        <Icon name="ruler" size={13} /> {c.sets}
                      </span>
                    )}
                  </span>
                )}
              </div>
            )
          })}
          {shown.length === 0 &&
            (needle ? (
              <EmptyState compact icon="search" title={t('clients.noMatch')} />
            ) : (
              <EmptyState compact icon="clock" title={t('clients.noOpen')} text={t('clients.noOpenText')} />
            ))}
        </div>
      )}
      {viewing && (
        <ImageViewer photos={viewing.front ? [{ src: mediaUrl(viewing.front), label: '' }] : []} title={viewing.name} onClose={() => setViewing(null)} />
      )}
      <div style={{ height: 24 }} />
    </div>
  )
}

// ---------- the client file (prototype ClientFile) ----------

interface FileData {
  c: ClientRow
  orders: Order[]
  fittings: Fitting[]
  refs: Reference[]
  note: string
  sets: MeasurementSet[]
  shares: Share[]
  messages: Message[] | null
  since: string | null
  piece: Piece | null
}

async function loadFile(kind: Kind, id: string): Promise<FileData | 'missing'> {
  const c = (await fetchClients()).find((x) => x.kind === kind && x.id === id)
  if (!c) return 'missing'
  const [all, note, sets, messages, dismissed, pieces] = await Promise.all([
    fetchOrders(),
    fetchNote({ kind, id }),
    fetchClientSets(kind === 'app' ? id : null, c.walk_ins),
    c.conversation_id ? fetchMessages(c.conversation_id) : Promise.resolve(null),
    c.conversation_id ? nudgeDismissedAt(c.conversation_id) : Promise.resolve(null),
    c.piece_id ? fetchPiecesByIds([c.piece_id]) : Promise.resolve([] as Piece[]),
  ])
  const orders = ordersOf(all, c).sort((a, b) => Number(isOpen(b.status)) - Number(isOpen(a.status)) || (a.created_at < b.created_at ? 1 : -1))
  const ids = orders.map((o) => o.id)
  const [fittings, refs, shares] = await Promise.all([fetchFittings(ids), fetchRefs(ids), fetchShares(sets.map((m) => m.id))])
  const latest = orders.map((o) => o.created_at).sort().at(-1) ?? null
  const since = [latest, dismissed].filter(Boolean).sort().at(-1) ?? null
  return { c, orders, fittings, refs, note, sets, shares, messages, since, piece: pieces[0] ?? null }
}

export function ClientFilePage({ kind, id }: { kind: Kind; id: string }) {
  const { t, lang } = useI18n()
  const [, navigate] = useLocation()
  const s = useSession()
  const me = s.profile!
  const [data, setData] = useState<FileData | 'missing' | null>(null)
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<MeasurementSet | null>(null)
  const [withdrawing, setWithdrawing] = useState(false)
  const [creating, setCreating] = useState<OrderDraft | null>(null)
  const [viewing, setViewing] = useState<Piece | null>(null)
  const summarised = useRef(false)

  const reload = useCallback(
    () =>
      loadFile(kind, id)
        .then(setData)
        .catch((e) => toast(errorText(e, t))),
    [kind, id, t],
  )

  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = () =>
      loadFile(kind, id)
        .then((d) => live && setData(d))
        .catch((e) => {
          if (!live) return
          setData((cur) => cur ?? 'missing')
          toast(errorText(e, t))
        })
    void load()
    const again = () => {
      clearTimeout(timer)
      timer = setTimeout(load, 400)
    }
    const stopOrders = onOrderChanges(again)
    const stopChat = onChatChanges({ conversation: again })
    return () => {
      live = false
      clearTimeout(timer)
      stopOrders()
      stopChat()
    }
  }, [kind, id, t])

  // The client's number: a walk-in's as typed; an in-app client's only when shared (AD-44).
  const conv = data && data !== 'missing' ? data.c.conversation_id : null
  const typed = data && data !== 'missing' ? data.c.phone : null
  useEffect(() => {
    let live = true
    if (conv)
      otherPhone(conv)
        .then((p) => live && setPhone(p || typed || ''))
        .catch(() => {})
    return () => {
      live = false
    }
  }, [conv, typed])

  // The summary runs when the tailor opens the file and the client wrote something new (owner, Q2).
  useEffect(() => {
    if (!data || data === 'missing' || summarised.current || !data.c.conversation_id) return
    const target = data.orders.find((o) => isOpen(o.status))
    summarised.current = true
    if (!target) return
    s.accessToken()
      .then((token) => summariseOrder(target.id, token))
      .then((updated) => {
        if (updated) void reload()
      })
      .catch(() => {})
  }, [data, s, reload])

  if (data === 'missing') return <Redirect to="/clients" replace />
  const back = () => navigate('/clients')
  if (!data)
    return (
      <div className="page">
        <TopBar onBack={back} />
        <Loading />
      </div>
    )
  const { c, orders } = data
  const callNumber = c.kind === 'walk' ? c.phone : phone
  const hint = c.conversation_id ? nudgeFor(data.messages, data.since) : null
  const target = { kind: c.kind, id: c.id }

  // "Create order" opens the form, filled from the chat (owner, 2026-12-08); nothing is saved before "Save order".
  const openForm = (extra?: { what: string; deadline?: string }) => {
    const d = draftFrom(c.conversation_id ? data.messages : null, data.since)
    setCreating({ details: { ...d.details, ...(extra ? { what: extra.what } : {}) }, deadline: extra?.deadline ?? d.deadline })
  }
  const created = async (oid: string) => {
    setCreating(null)
    setBusy(true)
    try {
      toast(t('order.createdToast'))
      await reload()
      // The model can take several seconds: the order shows at once and fills in when it answers.
      if (c.conversation_id)
        void s
          .accessToken()
          .then((token) => summariseOrder(oid, token))
          .then((updated) => {
            if (updated) void reload()
          })
          .catch(() => {})
    } catch (e) {
      toast(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  const sourceOf = (m: MeasurementSet) =>
    m.taken_by === me.id ? t('clients.takenByYou') : fmt(t('clients.sharedBy'), { name: first(c.name) })

  return (
    <div className="page fade-in">
      <TopBar onBack={back} title={t('clients.client')} />
      <div className="pad client-head">
        <Avatar name={c.name} tone={c.tone} photo={mediaUrl(c.avatar_key) || undefined} size={68} />
        <h1 className="serif h1 break">{c.name}</h1>
        <p className="muted">
          <OriginTag kind={c.kind} />
          {callNumber ? ' ' + pretty(callNumber) : ''}
          {' · '}
          {t(c.gender_set === 'male' ? 'clients.sizes.men' : 'clients.sizes.women')}
          {c.chat_language && c.chat_language !== me.chat_language
            ? ' · ' + fmt(t('clients.writesIn'), { language: t(`chat.lang.${c.chat_language}`) })
            : ''}
        </p>
        {c.minor && c.parent_name && (
          <p className="parent">
            {fmt(t('clients.parent'), { name: c.parent_name })}
            {c.parent_phone && (
              <a className="btn ghost slim" href={'tel:' + c.parent_phone}>
                <Icon name="phone" size={16} /> {t('clients.call')}
              </a>
            )}
          </p>
        )}
        {(c.conversation_id || callNumber) && (
          <div className="shop-actions">
            {c.conversation_id && (
              <button className="btn primary slim" onClick={() => navigate(`/chat/${c.conversation_id}`)}>
                <Icon name="chat" size={18} /> {t('clients.message')}
              </button>
            )}
            {callNumber && (
              <a className="btn ghost slim" href={'tel:' + callNumber}>
                <Icon name="phone" size={18} /> {t('clients.call')}
              </a>
            )}
          </div>
        )}
        {c.kind === 'walk' && c.phone && !c.minor && (
          <p className="muted small invite-line">
            {c.invited_at && fmt(t('clients.invited'), { date: new Date(c.invited_at).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB') }) + ' · '}
            <button
              className="link small"
              onClick={() =>
                void inviteWalkIn(c.id)
                  .then(() => {
                    toast(t('clients.inviteToast'))
                    return reload()
                  })
                  .catch((e) => toast(errorText(e, t)))
              }
            >
              {t('clients.invite')}
            </button>
          </p>
        )}
      </div>

      {data.piece && (
        <div className="pad">
          <button className="asked-piece" onClick={() => setViewing(data.piece)}>
            {data.piece.front ? <img src={mediaUrl(data.piece.front)} alt="" /> : <Swatch piece={data.piece} />}
            <span>
              <small>{t('clients.askedAbout')}</small>
              <b>{data.piece.name}</b>
            </span>
            <Icon name="expand" size={18} />
          </button>
        </div>
      )}

      {hint && c.conversation_id && (
        <div className="pad">
          <NudgeCard
            hint={hint}
            conversationId={c.conversation_id}
            onCreate={() => openForm(hint)}
            onDismissed={() => void reload()}
          />
        </div>
      )}

      <div className="pad">
        <div className="section-head">
          <p className="kicker">{t('clients.notes')}</p>
        </div>
        <textarea
          className="notes-box"
          rows={3}
          maxLength={4000}
          value={note ?? data.note}
          placeholder={t('clients.notesHint')}
          onChange={(e) => setNote(e.target.value)}
        />
        <p className="muted small">{t('clients.notesPrivate')}</p>
        {note !== null && note !== data.note && (
          <button
            className="btn primary slim"
            onClick={() =>
              void saveNote(target, note)
                .then(() => {
                  toast(t('clients.notesSaved'))
                  setNote(null)
                  return reload()
                })
                .catch((e) => toast(errorText(e, t)))
            }
          >
            {t('clients.saveNotes')}
          </button>
        )}
      </div>

      <div className="pad">
        <div className="section-head">
          <p className="kicker">{t('clients.orders')}</p>
          {orders.length > 0 && (
            <button className="link small" onClick={() => openForm()} disabled={busy}>
              <Icon name="plus" size={14} /> {t('order.create')}
            </button>
          )}
        </div>
        {orders.length === 0 ? (
          <EmptyState compact icon="needle" title={t('clients.noOrders')} action={{ label: t('order.create'), icon: 'plus', onClick: () => openForm() }} />
        ) : (
          <div className="list">
            {orders.map((o) => (
              <OrderCard
                key={o.id + o.updated_at}
                order={o}
                fittings={data.fittings.filter((f) => f.order_id === o.id)}
                refs={data.refs.filter((r) => r.order_id === o.id)}
                conversationId={c.conversation_id}
                onChanged={() => void reload()}
              />
            ))}
          </div>
        )}
      </div>

      <div className="pad">
        <div className="section-head">
          <p className="kicker">{t('chat.measurements')}</p>
          <button className="link small" onClick={() => navigate(filePath(c) + '/measure')}>
            {t('clients.addSet')}
          </button>
        </div>
        {data.sets.length === 0 ? (
          <div className="empty-card">
            <Icon name="ruler" size={26} />
            <p>{t('clients.noSets')}</p>
            <button className="btn primary slim" onClick={() => navigate(filePath(c) + '/measure')}>
              {t('clients.take')}
            </button>
          </div>
        ) : (
          <div className="list">
            {data.sets.map((m, i) => {
              const sh = data.shares.find((x) => x.measurement_id === m.id && x.tailor_id === me.id)
              const mine = m.taken_by === me.id
              return (
                <SetCard
                  key={m.id}
                  m={m}
                  compact={i > 0}
                  latest={data.sets.length > 1 && i === 0}
                  source={sourceOf(m)}
                  seen={!mine && sh ? { values: sh.seen_values, height: sh.seen_height } : undefined}
                  onOpen={!mine && sh ? () => void markSeen(m.id).catch(() => {}) : undefined}
                  actions={
                    mine ? (
                      <>
                        {m.source === 'tape' && (
                          <button className="chip ghost" onClick={() => navigate(`${filePath(c)}/sets/${m.id}/edit`)} aria-label={t('meas.edit')}>
                            <Icon name="edit" size={15} />
                          </button>
                        )}
                        <button className="chip ghost" onClick={() => setDeleting(m)} aria-label={t('meas.delete')}>
                          <Icon name="trash" size={15} />
                        </button>
                      </>
                    ) : undefined
                  }
                />
              )
            })}
          </div>
        )}
        {c.kind === 'walk' && (
          <button className="link small top-gap" onClick={() => setWithdrawing(true)}>
            {t('photos.deleteWalkIn')}
          </button>
        )}
      </div>

      {withdrawing && (
        <Sheet onClose={() => setWithdrawing(false)}>
          <div className="sheet-body">
            <h2 className="serif h2">{t('photos.deleteTitle')}</h2>
            <p className="muted break">{fmt(t('photos.deleteWalkInAbout'), { name: c.name })}</p>
            <button
              className="btn ghost danger"
              onClick={() => {
                setWithdrawing(false)
                void withdrawKeptPhotos([c.id])
                  .then((n) => toast(fmt(t('photos.deleted'), { n: String(n) })))
                  .catch((e) => toast(errorText(e, t)))
              }}
            >
              <Icon name="trash" size={18} /> {t('photos.delete')}
            </button>
            <button className="btn ghost" onClick={() => setWithdrawing(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      )}
      {creating && (
        <OrderSheet start={creating} client={target} onClose={() => setCreating(null)} onSaved={(oid) => void created(oid)} />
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
                void deleteSet(m.id)
                  .then(() => {
                    toast(t('meas.deletedToast'))
                    return reload()
                  })
                  .catch((e) => toast(errorText(e, t)))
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
      {viewing && (
        <ImageViewer photos={viewing.front ? [{ src: mediaUrl(viewing.front), label: '' }] : []} title={viewing.name} onClose={() => setViewing(null)} />
      )}
      <div style={{ height: 32 }} />
    </div>
  )
}

// ---------- walk-in form (prototype WalkInForm, D6) ----------

export function WalkInPage() {
  const { t, lang } = useI18n()
  const [, navigate] = useLocation()
  const s = useSession()
  const me = s.profile!
  const workshop = s.tailor?.workshop_name || me.name
  const [name, setName] = useState('')
  const [dial, setDial] = useState(me.country || DEFAULT_COUNTRY)
  const [number, setNumber] = useState('')
  const [gender, setGender] = useState<'female' | 'male' | ''>('')
  const [minor, setMinor] = useState(false)
  const [parentName, setParentName] = useState('')
  const [parentDial, setParentDial] = useState(me.country || DEFAULT_COUNTRY)
  const [parentNumber, setParentNumber] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [legal, setLegal] = useState<'privacy' | 'terms' | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setError('')
    if (!name.trim()) return setError(t('walkIn.needName'))
    if (!gender) return setError(t('walkIn.needSet'))
    if (number.trim() && !checkPhone(dial, number).ok) return setError(phoneProblem(dial, number, t, lang))
    if (minor && !parentName.trim()) return setError(t('walkIn.needParent'))
    if (minor && !checkPhone(parentDial, parentNumber).ok) return setError(phoneProblem(parentDial, parentNumber, t, lang))
    if (!agreed) return setError(t(minor ? 'walkIn.needParentAgree' : 'walkIn.needAgree'))
    setBusy(true)
    try {
      const version = await publicConfig()
        .then((c) => c.termsVersion)
        .catch(() => '0.1')
      const id = await addWalkIn({
        name: name.trim(),
        phone: number.trim() ? '+' + checkPhone(dial, number).phone : null,
        gender,
        minor,
        parentName: minor ? parentName.trim() : null,
        parentPhone: minor ? '+' + checkPhone(parentDial, parentNumber).phone : null,
        consentVersion: version,
      })
      navigate(`/clients/walk/${id}/measure`, { replace: true })
    } catch (e) {
      setError(errorText(e, t))
      setBusy(false)
    }
  }

  return (
    <div className="page fade-in">
      <TopBar onBack={() => navigate('/clients')} title={t('walkIn.title')} />
      <div className="pad form">
        <div className="consent-box">
          <p className="kicker">{t('walkIn.showKicker')}</p>
          <p>
            {fmt(t(minor ? 'walkIn.noticeMinor' : 'walkIn.notice'), { workshop })}{' '}
            <button type="button" className="link" onClick={() => setLegal('privacy')}>
              {t('terms.privacy')}
            </button>{' '}
            {t('terms.and')}{' '}
            <button type="button" className="link" onClick={() => setLegal('terms')}>
              {t('terms.terms')}
            </button>
            .
          </p>
        </div>
        <label className="field">
          <span>{t('walkIn.name')}</span>
          <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={t('walkIn.namePh')} />
        </label>
        <PhoneField label={t('walkIn.phone')} country={dial} onCountry={setDial} number={number} onNumber={setNumber} hint={t('walkIn.phoneHint')} />
        <GenderPicker value={gender} onChange={setGender} />
        <label className="check">
          <input type="checkbox" checked={minor} onChange={(e) => setMinor(e.target.checked)} />
          <span>{t('walkIn.minor')}</span>
        </label>
        {minor && (
          <>
            <label className="field">
              <span>{t('walkIn.parentName')}</span>
              <input value={parentName} maxLength={80} onChange={(e) => setParentName(e.target.value)} />
            </label>
            <PhoneField label={t('walkIn.parentPhone')} country={parentDial} onCountry={setParentDial} number={parentNumber} onNumber={setParentNumber} />
            <p className="muted small">{t('walkIn.minorNote')}</p>
          </>
        )}
        <label className="check">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>
            {t(minor ? 'walkIn.parentAgrees' : 'walkIn.agrees')} <small>({t('walkIn.required')})</small>
          </span>
        </label>
        {error && <p className="error">{error}</p>}
      </div>
      <div className="foot">
        <button className="btn primary" onClick={() => void submit()} disabled={busy || !agreed}>
          {busy ? t('common.saving') : t('walkIn.submit')}
        </button>
        <button type="button" className="btn ghost" onClick={() => navigate('/clients')}>
          {t('terms.exit')}
        </button>
      </div>
      {legal && <LegalSheet which={legal} onClose={() => setLegal(null)} />}
    </div>
  )
}

// ---------- measuring a client (prototype MeasureChoice) ----------

function useClient(kind: Kind, id: string): ClientRow | null | 'missing' {
  const { t } = useI18n()
  const [c, setC] = useState<ClientRow | null | 'missing'>(null)
  useEffect(() => {
    let live = true
    fetchClients()
      .then((l) => live && setC(l.find((x) => x.kind === kind && x.id === id) ?? 'missing'))
      .catch((e) => {
        if (!live) return
        setC('missing')
        toast(errorText(e, t))
      })
    return () => {
      live = false
    }
  }, [kind, id, t])
  return c
}

const targetOf = (c: ClientRow): MeasureTarget => ({ kind: c.kind, id: c.id, set: c.gender_set === 'male' ? 'men' : 'women', name: first(c.name) })

export function MeasureChoicePage({ kind, id }: { kind: Kind; id: string }) {
  const { t } = useI18n()
  const [, navigate] = useLocation()
  const s = useSession()
  const c = useClient(kind, id)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const back = () => navigate(filePath({ kind, id }))
  if (c === 'missing') return <Redirect to="/clients" replace />
  if (!c)
    return (
      <div className="page">
        <TopBar onBack={back} />
        <Loading />
      </div>
    )
  const upload = async (file?: File | null) => {
    if (!file) return
    setBusy(true)
    try {
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
      const blob = isPdf ? file : await compressImage(file, 2000)
      const fileId = await uploadChatFile(blob, await s.accessToken())
      const label = file.name.replace(/\.[^.]+$/, '').trim().slice(0, LABEL_MAX) || t('clients.defaultLabel')
      await saveClientSet({ client: { kind, id }, label, height: null, values: {}, notes: '', fileId })
      toast(fmt(t('clients.savedTo'), { name: first(c.name) }))
      back()
    } catch (e) {
      toast(errorText(e, t))
      setBusy(false)
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }
  return (
    <div className="page fade-in">
      <TopBar onBack={back} title={fmt(t('clients.measureTitle'), { name: first(c.name) })} />
      <div className="pad">
        <p className="muted">
          {t(c.gender_set === 'male' ? 'clients.set.men' : 'clients.set.women')} · {t('clients.chooseHow')}
        </p>
        {c.minor ? (
          <p className="cam-note">{t('cam.minorTailor')}</p>
        ) : (
          <button className="hero-tile" onClick={() => navigate(filePath(c) + '/camera')}>
            <span className="hero-icon">
              <Icon name={LIVE_CAMERA ? 'camera' : 'image'} size={26} />
            </span>
            <span>
              <b>{t(LIVE_CAMERA ? 'clients.camera' : 'up.tile')}</b>
              <small>{t(LIVE_CAMERA ? 'clients.cameraNote' : 'up.tileNoteTailor')}</small>
            </span>
          </button>
        )}
        <div className="two">
          <button className="tile" onClick={() => navigate(filePath(c) + '/sets/new')}>
            <Icon name="pen" size={22} />
            <b>{t('meas.type')}</b>
            <small>{t('clients.fromTape')}</small>
          </button>
          <button className="tile" onClick={() => fileRef.current?.click()} disabled={busy}>
            <Icon name="upload" size={22} />
            <b>{busy ? t('meas.uploading') : t('meas.upload')}</b>
            <small>{t('meas.uploadNote')}</small>
          </button>
        </div>
        <input ref={fileRef} type="file" accept="application/pdf,image/*" hidden onChange={(e) => void upload(e.target.files?.[0])} />
      </div>
    </div>
  )
}

/** The camera for a client standing in front of the tailor (M5). Not for walk-ins marked Under 18. */
export function ClientCameraPage({ kind, id }: { kind: Kind; id: string }) {
  const c = useClient(kind, id)
  if (c === 'missing') return <Redirect to="/clients" replace />
  if (!c)
    return (
      <div className="page">
        <TopBar />
        <Loading />
      </div>
    )
  if (c.minor) return <Redirect to={filePath(c) + '/measure'} replace />
  return <CameraPage client={targetOf(c)} />
}

/** The type-in form for a client's set (new, or one the tailor took). */
export function ClientSetPage({ kind, id, setId }: { kind: Kind; id: string; setId?: string }) {
  const c = useClient(kind, id)
  if (c === 'missing') return <Redirect to="/clients" replace />
  if (!c)
    return (
      <div className="page">
        <TopBar />
        <Loading />
      </div>
    )
  return <SetFormPage id={setId} client={targetOf(c)} />
}
