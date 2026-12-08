import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import type { MessageKey } from '../../i18n/en'
import { errorText } from '../../lib/api'
import { fetchPieces, fetchPiecesByIds, formatPrice, mediaUrl, type Piece } from '../../lib/catalogue'
import { fetchMessages, fileUrl, type Message } from '../../lib/chat'
import { looksLikeOrder, summariseByRules } from '../../lib/orderRules'
import {
  addFitting,
  answerInvite,
  balanceOf,
  byDeadline,
  createOrder,
  daysUntil,
  deadlineTone,
  deleteFitting,
  deleteOrder,
  DETAIL_KEYS,
  dismissNudge,
  isOpen,
  myInvites,
  setOrderStatus,
  setReference,
  STATUSES,
  STEPS,
  updateOrder,
  type ClientOrder,
  type Details,
  type Fitting,
  type Invite,
  type Order,
  type Reference,
  type Status,
} from '../../lib/orders'
import { useSession } from '../../lib/session'
import { Avatar, fmt, Sheet, toast } from '../../ui/chrome'
import { ImageViewer, Swatch } from '../../ui/catalogue'
import { Icon } from '../../ui/Icon'

/**
 * M4b orders (spec §1.7–1.8), ported from the prototype (STATUS, OrderTracker, DeadlineChip, BriefCard,
 * BriefEditor) with the D-list: several orders per client, price agreed, deposit and balance,
 * fittings, up to 3 reference pictures, Cancelled (D4); the order nudge (owner, round 2).
 */

export const MAX_REFS = 3

export const statusText = (t: (k: MessageKey) => string, s: Status, side: 'tailor' | 'client') =>
  t(`order.${side === 'tailor' ? 'status' : 'client'}.${s}` as MessageKey)

export const money = (n: number | null, currency: string) => (n === null ? '' : formatPrice(n, currency))

export const shortDate = (iso: string, lang: 'en' | 'fr') => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

/** "Due Sun 20 Dec · in 5 days": amber at 3 days or less, red when late (§1.4). */
export function DeadlineChip({ date, done }: { date: string; done?: boolean }) {
  const { t, lang } = useI18n()
  const n = daysUntil(date)
  const when =
    n < 0
      ? n === -1
        ? t('due.yesterday')
        : fmt(t('due.daysAgo'), { n: -n })
      : n === 0
        ? t('due.today')
        : n === 1
          ? t('due.tomorrow')
          : fmt(t('due.inDays'), { n })
  const tone = deadlineTone(date, done)
  return (
    <span className={'due' + (tone ? ' ' + tone : '')}>
      <Icon name="clock" size={13} /> {fmt(t(done ? 'due.was' : 'due.due'), { date: shortDate(date, lang) })} · {when}
    </span>
  )
}

// ---------- reference pictures ----------

/** One reference picture: a piece of the tailor's, or a photo from the chat. */
export function RefThumb({ r, onOpen, onRemove }: { r: Reference; onOpen?: (src: string, title: string) => void; onRemove?: () => void }) {
  const { t } = useI18n()
  const s = useSession()
  const [got, setGot] = useState<{ src: string; title: string; piece?: Piece } | 'gone' | null>(null)
  useEffect(() => {
    let live = true
    const load = r.piece_id
      ? fetchPiecesByIds([r.piece_id]).then(([p]) => (p ? { src: mediaUrl(p.front), title: p.name, piece: p } : 'gone' as const))
      : s.accessToken().then((token) => fileUrl(r.message_id!, token)).then((src) => ({ src, title: t('chat.photo') }))
    load.then((g) => live && setGot(g)).catch(() => live && setGot('gone'))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.piece_id, r.message_id])
  if (got === 'gone') return null
  return (
    <span className="ref-thumb">
      <button className="pin-thumb" onClick={() => got && got.src && onOpen?.(got.src, got.title)} aria-label={got ? got.title : t('order.picture')}>
        {got?.src ? <img src={got.src} alt="" /> : got?.piece ? <Swatch piece={got.piece} /> : null}
      </button>
      {onRemove && (
        <button className="ref-x" onClick={onRemove} aria-label={t('order.removePicture')}>
          <Icon name="close" size={12} />
        </button>
      )}
    </span>
  )
}

/** Choose a reference picture: photos from the chat, pieces the client asked about, the workshop. */
function RefPicker({
  conversationId,
  taken,
  onPick,
  onClose,
}: {
  conversationId: string | null
  taken: Reference[]
  onPick: (ref: { piece?: string; message?: string }) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const s = useSession()
  const me = s.profile!
  const [photos, setPhotos] = useState<{ m: Message; src: string }[] | null>(null)
  const [pieces, setPieces] = useState<Piece[]>([])
  useEffect(() => {
    let live = true
    const chat = conversationId ? fetchMessages(conversationId) : Promise.resolve([] as Message[])
    chat
      .then(async (msgs) => {
        const token = await s.accessToken()
        const ph = msgs.filter((m) => m.kind === 'photo' && !m.deleted_at && !taken.some((x) => x.message_id === m.id)).slice(-12)
        const loaded = await Promise.all(ph.map((m) => fileUrl(m.id, token).then((src) => ({ m, src })).catch(() => null)))
        const asked = [...new Set(msgs.map((m) => m.piece_id).filter(Boolean) as string[])]
        const own = await fetchPieces(me.id).catch(() => [] as Piece[])
        const order = new Map(asked.map((id, i) => [id, i]))
        const list = own
          .filter((p) => p.shelf !== 'material' && !taken.some((x) => x.piece_id === p.id))
          .sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999))
        if (!live) return
        setPhotos(loaded.filter(Boolean) as { m: Message; src: string }[])
        setPieces(list)
      })
      .catch(() => live && setPhotos([]))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId])
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <h2 className="serif h2">{t('order.addPicture')}</h2>
        {photos === null ? (
          <span className="img-wait" />
        ) : (
          <>
            {photos.length > 0 && <p className="kicker">{t('order.fromChat')}</p>}
            <div className="ref-grid">
              {photos.map(({ m, src }) => (
                <button key={m.id} className="pin-thumb" onClick={() => onPick({ message: m.id })} aria-label={t('chat.photo')}>
                  <img src={src} alt="" />
                </button>
              ))}
            </div>
            {pieces.length > 0 && <p className="kicker spaced">{t('order.fromWorkshop')}</p>}
            <div className="ref-grid">
              {pieces.map((p) => (
                <button key={p.id} className="pin-thumb" onClick={() => onPick({ piece: p.id })} aria-label={p.name}>
                  {p.front ? <img src={mediaUrl(p.front)} alt="" /> : <Swatch piece={p} />}
                </button>
              ))}
            </div>
            {photos.length === 0 && pieces.length === 0 && <p className="muted">{t('order.noPictures')}</p>}
          </>
        )}
        <button className="btn ghost" onClick={onClose}>
          {t('common.close')}
        </button>
      </div>
    </Sheet>
  )
}

// ---------- the tailor's order card (prototype BriefCard) ----------

export function OrderCard({
  order,
  fittings,
  refs,
  conversationId,
  onChanged,
}: {
  order: Order
  fittings: Fitting[]
  refs: Reference[]
  conversationId: string | null
  onChanged: () => void
}) {
  const { t, lang } = useI18n()
  const [editing, setEditing] = useState(false)
  const [menu, setMenu] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [picking, setPicking] = useState(false)
  const [fitting, setFitting] = useState(false)
  const [status, setStatus] = useState<Status>(order.status)
  const [viewing, setViewing] = useState<{ src: string; title: string } | null>(null)
  const d = order.details
  const filled = DETAIL_KEYS.filter((k) => d[k])
  const balance = balanceOf(order)
  const closed = !isOpen(order.status)

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn()
      if (done) toast(done)
      onChanged()
    } catch (e) {
      toast(errorText(e, t))
    }
  }
  const pickStatus = (s: Status) => {
    const before = status
    setStatus(s)
    void setOrderStatus(order.id, s)
      .then(() => {
        toast(t('order.progressToast'))
        onChanged()
      })
      .catch((e) => {
        setStatus(before)
        toast(errorText(e, t))
      })
  }

  return (
    <div className={'brief order' + (closed ? ' closed' : '')}>
      <div className="section-head">
        <p className="kicker">
          {t('order.kicker')} · {new Date(order.created_at).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short' })}
        </p>
        <button className="icon-btn small" onClick={() => setMenu(true)} aria-label={t('order.menu')}>
          <Icon name="more" size={18} />
        </button>
      </div>
      <p className="label-sm">{t('order.progress')}</p>
      <div className="status-row five" role="radiogroup" aria-label={t('order.progress')}>
        {STATUSES.map((s) => (
          <button key={s} className={status === s ? 'on' : ''} onClick={() => pickStatus(s)} role="radio" aria-checked={status === s}>
            {statusText(t, s, 'tailor')}
          </button>
        ))}
      </div>
      {!order.shown_to_client && order.client_id && <p className="muted small">{t('order.notShown')}</p>}
      <dl className="brief-grid">
        <div className="wide">
          <dt>{t('order.f.deadline')}</dt>
          <dd>{order.deadline ? <DeadlineChip date={order.deadline} done={closed} /> : <span className="muted">{t('order.noDeadline')}</span>}</dd>
        </div>
        {filled.map((k) => (
          <div key={k} className={k === 'what' || k === 'style' ? 'wide' : ''}>
            <dt>{t(`order.f.${k}` as MessageKey)}</dt>
            <dd>{d[k]}</dd>
          </div>
        ))}
        {order.price_agreed !== null && (
          <>
            <div>
              <dt>{t('order.f.price')}</dt>
              <dd>{money(order.price_agreed, order.currency)}</dd>
            </div>
            <div>
              <dt>{t('order.f.deposit')}</dt>
              <dd>{money(order.deposit_paid ?? 0, order.currency)}</dd>
            </div>
            <div className="wide">
              <dt>{t('order.f.balance')}</dt>
              <dd>{money(balance, order.currency)}</dd>
            </div>
          </>
        )}
        {d.notes && (
          <div className="wide">
            <dt>{t('order.f.notes')}</dt>
            <dd className="break">{d.notes}</dd>
          </div>
        )}
      </dl>
      {order.engine && <p className="muted small auto-note">{t('order.auto')}</p>}
      {d.asked && d.asked.length > 0 && (
        <>
          <p className="kicker spaced">{t('order.asked')}</p>
          <ul className="asks">
            {d.asked.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </>
      )}
      <p className="kicker spaced">{t('order.pictures')}</p>
      <div className="ref-row">
        {refs.map((r) => (
          <RefThumb
            key={r.piece_id ?? r.message_id}
            r={r}
            onOpen={(src, title) => setViewing({ src, title })}
            onRemove={() => void run(() => setReference(order.id, { piece: r.piece_id ?? undefined, message: r.message_id ?? undefined }, false))}
          />
        ))}
        {refs.length < MAX_REFS && (
          <button className="pin-thumb add" onClick={() => setPicking(true)} aria-label={t('order.addPicture')}>
            <Icon name="plus" size={18} />
          </button>
        )}
      </div>
      <div className="section-head spaced">
        <p className="kicker">{t('order.fittings')}</p>
        <button className="link small" onClick={() => setFitting(true)}>
          {t('order.addFitting')}
        </button>
      </div>
      {fittings.length === 0 ? (
        <p className="muted small">{t('order.noFittings')}</p>
      ) : (
        <ul className="fittings">
          {fittings.map((f) => (
            <li key={f.id}>
              <b>{shortDate(f.on_date, lang)}</b> <span className="break">{f.body}</span>
              <button className="icon-btn small" onClick={() => void run(() => deleteFitting(f.id))} aria-label={t('order.deleteFitting')}>
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {menu && (
        <Sheet onClose={() => setMenu(false)}>
          <div className="sheet-body">
            <h2 className="serif h2">{d.what || t('order.kicker')}</h2>
            <button
              className="btn ghost"
              onClick={() => {
                setMenu(false)
                setEditing(true)
              }}
            >
              <Icon name="edit" size={18} /> {t('order.editDetails')}
            </button>
            {order.status !== 'cancelled' && (
              <button
                className="btn ghost"
                onClick={() => {
                  setMenu(false)
                  pickStatus('cancelled')
                }}
              >
                <Icon name="close" size={18} /> {t('order.cancelOrder')}
              </button>
            )}
            {/* Delete only at the first step (owner, 2026-12-08); after that, Cancel keeps the client's history true. */}
            {order.status === 'new' ? (
              <button
                className="btn ghost danger"
                onClick={() => {
                  setMenu(false)
                  setConfirmDelete(true)
                }}
              >
                <Icon name="trash" size={18} /> {t('order.deleteOrder')}
              </button>
            ) : (
              <p className="muted small center">{t('order.deleteAfterStart')}</p>
            )}
          </div>
        </Sheet>
      )}
      {confirmDelete && (
        <Sheet onClose={() => setConfirmDelete(false)}>
          <div className="sheet-body">
            <h2 className="serif h2">{t('order.deleteTitle')}</h2>
            <p className="muted break">{t('order.deleteConfirm')}</p>
            <button
              className="btn ghost danger"
              onClick={() => {
                setConfirmDelete(false)
                void run(() => deleteOrder(order.id), t('order.deletedToast'))
              }}
            >
              <Icon name="trash" size={18} /> {t('order.deleteOrder')}
            </button>
            <button className="btn ghost" onClick={() => setConfirmDelete(false)}>
              {t('order.keep')}
            </button>
          </div>
        </Sheet>
      )}
      {editing && (
        <OrderSheet
          order={order}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            toast(t('order.savedToast'))
            onChanged()
          }}
        />
      )}
      {picking && (
        <RefPicker
          conversationId={conversationId}
          taken={refs}
          onClose={() => setPicking(false)}
          onPick={(ref) => {
            setPicking(false)
            void run(() => setReference(order.id, ref, true), t('order.pictureToast'))
          }}
        />
      )}
      {fitting && <FittingSheet orderId={order.id} onClose={() => setFitting(false)} onSaved={() => { setFitting(false); onChanged() }} />}
      {viewing && <ImageViewer photos={[{ src: viewing.src, label: '' }]} title={viewing.title} onClose={() => setViewing(null)} />}
    </div>
  )
}

const digits = (s: string) => s.replace(/\D/g, '').slice(0, 10)
const amountOf = (s: string) => (s.trim() ? Number(s) : null)

export interface OrderDraft {
  details: Details
  deadline: string | null
}

/**
 * The order form (prototype BriefEditor). For an existing order it edits it: fields the tailor
 * changes stay as edited (§1.8). For a new one (owner, 2026-12-08) it starts from what the chat
 * already says, and nothing is saved until "Save order", so closing it leaves no empty order.
 */
export function OrderSheet({
  order,
  start,
  client,
  onClose,
  onSaved,
}: {
  order?: Order
  start?: OrderDraft
  client?: { kind: 'app' | 'walk'; id: string }
  onClose: () => void
  onSaved: (id: string) => void
}) {
  const { t } = useI18n()
  const from = order ?? { details: start?.details ?? {}, deadline: start?.deadline ?? null, price_agreed: null, deposit_paid: null, currency: 'XAF' }
  const prefilled = !order && !!start && (DETAIL_KEYS.some((k) => start.details[k]) || !!start.deadline)
  const [draft, setDraft] = useState<Record<string, string>>(() => {
    const x: Record<string, string> = {
      deadline: from.deadline ?? '',
      notes: from.details.notes ?? '',
      price: from.price_agreed === null ? '' : String(from.price_agreed),
      deposit: from.deposit_paid === null ? '' : String(from.deposit_paid),
    }
    for (const k of DETAIL_KEYS) x[k] = from.details[k] ?? ''
    return x
  })
  const [busy, setBusy] = useState(false)
  const set = (k: string, v: string) => setDraft((x) => ({ ...x, [k]: v }))
  const save = async () => {
    const price = amountOf(draft.price)
    const deposit = amountOf(draft.deposit)
    if (price !== null && deposit !== null && deposit > price) return toast(t('err.badAmount'))
    const details: Details = { ...(from.details.asked ? { asked: from.details.asked } : {}) }
    for (const k of DETAIL_KEYS) if (draft[k].trim()) details[k] = draft[k].trim()
    if (draft.notes.trim()) details.notes = draft.notes.trim()
    setBusy(true)
    try {
      const deadline = draft.deadline || null
      if (order) {
        await updateOrder(order.id, { details, deadline, price, deposit })
        onSaved(order.id)
      } else if (client) {
        onSaved(await createOrder(client, { details, deadline, price, deposit }))
      }
    } catch (e) {
      toast(errorText(e, t))
      setBusy(false)
    }
  }
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body form">
        <h2 className="serif h2">{t(order ? 'order.detailsTitle' : 'order.newTitle')}</h2>
        {(order || prefilled) && (
          <p className="muted small">
            {!order && <Icon name="spark" size={14} />} {t(order ? 'order.fixNote' : 'order.prefilled')}
          </p>
        )}
        {DETAIL_KEYS.map((k) => (
          <label key={k} className="field">
            <span>{t(`order.f.${k}` as MessageKey)}</span>
            <input value={draft[k]} maxLength={200} placeholder={t(`order.ph.${k}` as MessageKey)} onChange={(e) => set(k, e.target.value)} />
          </label>
        ))}
        <label className="field">
          <span>{t('order.f.deadline')}</span>
          <input type="date" value={draft.deadline} onChange={(e) => set('deadline', e.target.value)} />
        </label>
        <div className="two-fields">
          <label className="field">
            <span>{t('order.f.price')}</span>
            <input inputMode="numeric" value={draft.price} placeholder="25000" onChange={(e) => set('price', digits(e.target.value))} />
          </label>
          <label className="field">
            <span>{t('order.f.deposit')}</span>
            <input inputMode="numeric" value={draft.deposit} placeholder="10000" onChange={(e) => set('deposit', digits(e.target.value))} />
          </label>
        </div>
        <p className="muted small">{fmt(t('order.currencyNote'), { currency: money(0, from.currency).replace(/^0\s*/, '') })}</p>
        <label className="field">
          <span>{t('order.f.notes')}</span>
          <textarea rows={3} maxLength={1000} value={draft.notes} placeholder={t('order.ph.notes')} onChange={(e) => set('notes', e.target.value)} />
        </label>
        <button className="btn primary" onClick={() => void save()} disabled={busy}>
          {busy ? t('common.saving') : t(order ? 'order.save' : 'order.saveNew')}
        </button>
      </div>
    </Sheet>
  )
}

function FittingSheet({ orderId, onClose, onSaved }: { orderId: string; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n()
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!date || !body.trim()) return toast(t('order.fittingNeed'))
    setBusy(true)
    try {
      await addFitting(orderId, date, body.trim())
      toast(t('order.fittingToast'))
      onSaved()
    } catch (e) {
      toast(errorText(e, t))
      setBusy(false)
    }
  }
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body form">
        <h2 className="serif h2">{t('order.addFitting')}</h2>
        <label className="field">
          <span>{t('order.fittingDate')}</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          <span>{t('order.fittingNote')}</span>
          <input value={body} maxLength={300} placeholder={t('order.ph.fitting')} onChange={(e) => setBody(e.target.value)} />
        </label>
        <button className="btn primary" onClick={() => void save()} disabled={busy}>
          {busy ? t('common.saving') : t('order.addFitting')}
        </button>
      </div>
    </Sheet>
  )
}

// ---------- the client's tracker (prototype OrderTracker) ----------

export function OrderTracker({ order, more, onMore }: { order: ClientOrder; more?: number; onMore?: () => void }) {
  const { t } = useI18n()
  const at = Math.max(0, STEPS.indexOf(order.status))
  const done = order.status === 'delivered'
  const cancelled = order.status === 'cancelled'
  const balance = balanceOf(order)
  return (
    <div className={'tracker' + (done ? ' done' : '') + (cancelled ? ' cancelled' : '')} aria-label={fmt(t('order.trackerLabel'), { status: statusText(t, order.status, 'client') })}>
      <div className="tracker-head">
        <span>
          <small>{order.what ? fmt(t('order.yoursWhat'), { what: order.what }) : t('order.yours')}</small>
          <b>{statusText(t, order.status, 'client')}</b>
        </span>
        {order.deadline && !done && !cancelled ? <DeadlineChip date={order.deadline} /> : null}
      </div>
      {!cancelled && (
        <ol className="tracker-steps">
          {STEPS.map((st, i) => (
            <li key={st} className={i < at ? 'past' : i === at ? 'now' : ''}>
              <i />
              <span>{t(`order.step.${st}` as MessageKey)}</span>
            </li>
          ))}
        </ol>
      )}
      {order.price_agreed !== null && (
        <p className="tracker-money">
          {t('order.f.price')} <b>{money(order.price_agreed, order.currency)}</b> · {t('order.f.deposit')}{' '}
          <b>{money(order.deposit_paid ?? 0, order.currency)}</b> · {t('order.f.balance')} <b>{money(balance, order.currency)}</b>
        </p>
      )}
      {more !== undefined && more > 0 && (
        <button className="link small" onClick={onMore}>
          {fmt(t(more === 1 ? 'order.moreOne' : 'order.more'), { n: more })}
        </button>
      )}
    </div>
  )
}

// ---------- the order nudge (owner, round 2) ----------

/**
 * "This looks like an order: Kaba, due 20 Dec. Create order · Not an order". Reads the messages
 * since the latest order with this client or the last "Not an order"; nothing is created without the
 * tailor's tap.
 */
/** The chat's recent text since the last order (or "Not an order"), for the suggestion and the form. */
const chatLines = (messages: Message[], since: string | null) =>
  messages
    .filter((m) => m.kind === 'text' && !m.deleted_at && (!since || m.created_at > since))
    .slice(-30)
    .map((m) => ({ body: m.body, at: new Date(m.created_at) }))

export function nudgeFor(messages: Message[] | null, since: string | null) {
  if (!messages) return null
  return looksLikeOrder(chatLines(messages, since))
}

/** What the new-order form starts with: what the chat already says, read by the rules (instant, no model call). */
export function draftFrom(messages: Message[] | null, since: string | null): OrderDraft {
  const { deadline, ...rest } = summariseByRules(chatLines(messages ?? [], since))
  const details: Details = {}
  for (const k of DETAIL_KEYS) if (rest[k]) details[k] = rest[k]
  return { details, deadline: deadline ?? null }
}

/**
 * Under a tailor's chat top bar (owner, 2026-12-08): the open orders with this client. None → nothing;
 * one → "Kaba · Sewing · due 20 Dec"; more → "2 open orders · next due 20 Dec". Opens the client file.
 */
export function OpenOrdersLine({ orders, onOpen }: { orders: Order[]; onOpen: () => void }) {
  const { t, lang } = useI18n()
  const open = orders.filter((o) => isOpen(o.status)).sort(byDeadline)
  if (open.length === 0) return null
  const next = open[0]
  const due = next.deadline ? fmt(t(open.length === 1 ? 'order.dueOn' : 'order.nextDue'), { date: shortDate(next.deadline, lang) }) : ''
  return (
    <button className="open-orders" onClick={onOpen}>
      {open.length === 1 ? (
        <>
          <b>{next.details.what || t('order.kicker')}</b>
          <span className={'order-chip s-' + next.status}>{statusText(t, next.status, 'tailor')}</span>
        </>
      ) : (
        <b>{fmt(t('order.openCount'), { n: String(open.length) })}</b>
      )}
      <span className="muted">{due}</span>
      <Icon name="back" size={16} />
    </button>
  )
}

export function NudgeCard({
  hint,
  conversationId,
  onCreate,
  onDismissed,
}: {
  hint: { what: string; deadline?: string }
  conversationId: string
  onCreate: () => void
  onDismissed: () => void
}) {
  const { t, lang } = useI18n()
  // One "Create order" per screen (owner, 2026-12-08): the reminder itself opens the same form.
  return (
    <div className="nudge">
      <button className="nudge-line" onClick={onCreate}>
        <Icon name="spark" size={15} />
        <span>
          {hint.deadline
            ? fmt(t('order.nudgeDue'), { what: hint.what, date: shortDate(hint.deadline, lang) })
            : fmt(t('order.nudge'), { what: hint.what })}
        </span>
        <Icon name="back" size={16} />
      </button>
      <button
        className="link small nudge-dismiss"
        onClick={() =>
          void dismissNudge(conversationId)
            .then(onDismissed)
            .catch((e) => toast(errorText(e, t)))
        }
      >
        {t('order.notOrder')}
      </button>
    </div>
  )
}

// ---------- invites (§1.6) ----------

/** "[Workshop] wants to add you to their clients. Accept / Decline" (client side). */
export function InviteCards() {
  const { t } = useI18n()
  const [list, setList] = useState<Invite[]>([])
  useEffect(() => {
    let live = true
    myInvites()
      .then((l) => live && setList(l))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  const answer = async (i: Invite, accept: boolean) => {
    try {
      await answerInvite(i.id, accept)
      setList((l) => l.filter((x) => x.id !== i.id))
      toast(fmt(t(accept ? 'invite.acceptedToast' : 'invite.declinedToast'), { name: i.workshop }))
    } catch (e) {
      toast(errorText(e, t))
    }
  }
  if (list.length === 0) return null
  return (
    <div className="list">
      {list.map((i) => (
        <div key={i.id} className="invite">
          <span className="brief-top">
            <Avatar name={i.workshop} tone={i.tone} photo={mediaUrl(i.avatar_key) || undefined} size={40} />
            <span className="row-text">
              <b>{fmt(t('invite.title'), { name: i.workshop })}</b>
              <small>{t('invite.body')}</small>
            </span>
          </span>
          <span className="nudge-actions">
            <button className="btn primary slim" onClick={() => void answer(i, true)}>
              {t('invite.accept')}
            </button>
            <button className="btn ghost slim" onClick={() => void answer(i, false)}>
              {t('invite.decline')}
            </button>
          </span>
        </div>
      ))}
    </div>
  )
}
