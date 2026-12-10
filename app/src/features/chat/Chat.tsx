import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useSearch } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import type { MessageKey } from '../../i18n/en'
import { errorText } from '../../lib/api'
import { compressImage, fetchPiecesByIds, fold, mediaUrl, type Piece } from '../../lib/catalogue'
import {
  canDelete,
  clock,
  type Conversation,
  deleteMessage,
  fetchMessages,
  fileUrl,
  listConversations,
  markRead,
  type Message,
  onChatChanges,
  otherPhone,
  type Role,
  searchMessages,
  sendMessage,
  setArchived,
  sharePhone,
  sizeOf,
  titleOf,
  translateMessage,
  uploadChatFile,
  VOICE_MAX_S,
  VOICE_MIN_S,
} from '../../lib/chat'
import { enablePush, markPushAsked, pushAsked, pushState, type PushState } from '../../lib/push'
import { activeRole, useSession } from '../../lib/session'
import { Avatar, EmptyState, fmt, Sheet, toast, TopBar } from '../../ui/chrome'
import { ImageViewer, Loading, Swatch } from '../../ui/catalogue'
import { Icon } from '../../ui/Icon'
import { NotFound } from '../not-found/NotFound'
import { iBlocked, setBlock } from '../../lib/moderation'
import { ReportSheet } from '../moderation/Moderation'
import { ChatSetCard, useMySets } from '../measurements/Measurements'
import { onMeasurementChanges, sendSet } from '../../lib/measurements'
import {
  clientOrders,
  fetchOrders,
  firstOrder,
  isOpen,
  nudgeDismissedAt,
  onOrderChanges,
  setReference,
  type ClientOrder,
  type Order,
  type Status,
} from '../../lib/orders'
import { draftFrom, InviteCards, NudgeCard, nudgeFor, OpenOrdersLine, OrderSheet, OrderTracker, statusText, type OrderDraft } from '../orders/Orders'

/**
 * Messages (M3a): inbox and thread ported from the prototype (Inbox, Thread, TextBubble, FileBubble,
 * VoicePlayer, Recorder) with the M3 D-list: live updates (D1), read state on the server (D2),
 * EN↔FR translation on our server (D3), archive, search and deleted users (D4), private files
 * (D6), numbers shared by choice (AD-44) and delete for everyone (owner, M3 Q4).
 */

const first = (name: string) => name.trim().split(/\s+/)[0] ?? name
const inboxPath = (role: Role) => (role === 'tailor' ? '/requests' : '/messages')

function useDates() {
  const { t, lang } = useI18n()
  return useMemo(() => {
    const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
    const dayKey = (d: Date) => d.toDateString()
    const day = (iso: string) => {
      const d = new Date(iso)
      const today = new Date()
      const yesterday = new Date(today.getTime() - 86_400_000)
      if (dayKey(d) === dayKey(today)) return t('chat.today')
      if (dayKey(d) === dayKey(yesterday)) return t('chat.yesterday')
      return d.toLocaleDateString(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        ...(d.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
      })
    }
    const time = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
    /** Inbox: the time today, else the day. */
    const short = (iso: string) => (dayKey(new Date(iso)) === dayKey(new Date()) ? time(iso) : day(iso))
    return { day, time, short, dayKey: (iso: string) => dayKey(new Date(iso)) }
  }, [t, lang])
}

// ---------- unread badge (inventory §5) ----------

/** Conversations with unread messages, for the tab badge; updated live. */
export function useUnreadCount(role: Role | null): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!role) return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = () =>
      listConversations(role)
        .then((list) => live && setN(list.filter((c) => c.unread && !c.archived).length))
        .catch(() => {})
    void load()
    const stop = onChatChanges({
      conversation: () => {
        clearTimeout(timer)
        timer = setTimeout(load, 400)
      },
    })
    return () => {
      live = false
      clearTimeout(timer)
      stop()
    }
  }, [role])
  return n
}

// ---------- inbox ----------

export function Inbox() {
  const { t } = useI18n()
  const [path, navigate] = useLocation()
  const me = useSession().profile!
  const role = activeRole(me)
  const dates = useDates()
  const [list, setList] = useState<Conversation[] | null>(null)
  const [query, setQuery] = useState('')
  const [inText, setInText] = useState<{ q: string; ids: Set<string> } | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [chips, setChips] = useState<Map<string, Status>>(new Map())
  const term = query.trim()

  // The order-status chip on each row (inventory §5): the order shown first for that person.
  useEffect(() => {
    let live = true
    const load = () =>
      (role === 'tailor'
        ? fetchOrders().then((l) => l.filter((o) => o.client_id).map((o) => ({ who: o.client_id!, status: o.status, deadline: o.deadline, created_at: o.created_at })))
        : clientOrders().then((l) => l.map((o) => ({ who: o.tailor_id, status: o.status, deadline: o.deadline, created_at: o.created_at })))
      )
        .then((list) => {
          if (!live) return
          const by = new Map<string, typeof list>()
          for (const o of list) by.set(o.who, [...(by.get(o.who) ?? []), o])
          setChips(new Map([...by].map(([who, l]) => [who, firstOrder(l)!.status])))
        })
        .catch(() => {})
    void load()
    const stop = role === 'tailor' ? onOrderChanges(() => void load()) : onChatChanges({ conversation: () => void load() })
    return () => {
      live = false
      stop()
    }
  }, [role])

  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = () =>
      listConversations(role)
        .then((l) => live && setList(l))
        .catch((e) => {
          if (!live) return
          setList((c) => c ?? [])
          toast(errorText(e, t))
        })
    void load()
    const stop = onChatChanges({
      conversation: () => {
        clearTimeout(timer)
        timer = setTimeout(load, 300)
      },
    })
    return () => {
      live = false
      clearTimeout(timer)
      stop()
    }
  }, [role, t])

  useEffect(() => {
    if (term.length < 2) return
    let live = true
    const timer = setTimeout(() => {
      searchMessages(role, term)
        .then((ids) => live && setInText({ q: term, ids }))
        .catch(() => {})
    }, 300)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [role, term])

  const searching = term.length >= 2
  const needle = fold(term)
  const shown = (list ?? []).filter((c) =>
    searching
      ? fold(titleOf(c)).includes(needle) || fold(c.other_name).includes(needle) || (inText?.q === term && inText.ids.has(c.id))
      : c.archived === showArchived,
  )
  const archivedCount = (list ?? []).filter((c) => c.archived).length

  return (
    <div className="page fade-in">
      <div className="pad">
        {showArchived ? (
          <TopBar onBack={() => setShowArchived(false)} title={t('chat.archivedTitle')} />
        ) : (
          <h1 className="serif h1 top">{t('tab.messages')}</h1>
        )}
        {list && list.length > 0 && !showArchived && (
          <label className="search">
            <Icon name="search" size={18} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('chat.search')} enterKeyHint="search" />
            {query && (
              <button className="clear" onClick={() => setQuery('')} aria-label={t('find.clear')}>
                <Icon name="close" size={16} />
              </button>
            )}
          </label>
        )}
      </div>
      {role === 'client' && !showArchived && (
        <div className="pad">
          <InviteCards />
        </div>
      )}
      {list === null ? (
        <Loading />
      ) : list.length === 0 ? (
        role === 'tailor' ? (
          <EmptyState
            icon="inbox"
            title={t('chat.emptyTitle.tailor')}
            text={t('chat.empty.tailor')}
            action={{ label: t('chat.emptyAction.tailor'), onClick: () => navigate('/workshop') }}
          />
        ) : (
          <EmptyState
            icon="chat"
            title={t('chat.emptyTitle.client')}
            text={t('chat.empty.client')}
            action={{ label: t('chat.emptyAction.client'), icon: 'search', onClick: () => navigate('/tailors') }}
          />
        )
      ) : (
        <div className="list pad">
          {shown.map((c) => (
            <button
              key={c.id}
              className={'row' + (c.unread ? ' unread' : '') + (path === `/chat/${c.id}` ? ' on' : '')}
              aria-current={path === `/chat/${c.id}` ? 'page' : undefined}
              onClick={() => navigate(`/chat/${c.id}`)}
            >
              <Avatar
                name={c.other_deleted ? '?' : c.other_name}
                tone={c.other_tone}
                photo={c.other_deleted ? undefined : mediaUrl(c.other_avatar_key) || undefined}
                size={44}
              />
              <span className="row-text">
                <b>{c.other_deleted ? t('chat.deletedUser') : titleOf(c)}</b>
                <Preview c={c} />
                {c.other_id && chips.has(c.other_id) && (
                  <span className={'order-chip s-' + chips.get(c.other_id)}>{statusText(t, chips.get(c.other_id)!, role)}</span>
                )}
              </span>
              <span className="row-meta">
                <small className="muted">{dates.short(c.last_at)}</small>
                {c.unread && <i className="dot" />}
              </span>
            </button>
          ))}
          {searching && shown.length === 0 && <EmptyState compact icon="search" title={fmt(t('chat.noFound'), { q: term })} />}
          {!searching && !showArchived && archivedCount > 0 && (
            <button className="link center" onClick={() => setShowArchived(true)}>
              {fmt(t('chat.archived'), { n: archivedCount })}
            </button>
          )}
        </div>
      )}
      <div style={{ height: 24 }} />
    </div>
  )
}

function Preview({ c }: { c: Conversation }) {
  const { t } = useI18n()
  if (!c.last_kind) return <small> </small>
  if (c.last_kind === 'system')
    return <small>{c.last_mine ? t('chat.recommendedMine') : fmt(t('chat.recommended'), { name: first(c.other_name || '') })}</small>
  const what = c.last_deleted
    ? t('chat.deleted')
    : c.last_kind === 'voice'
      ? t('chat.voice')
      : c.last_kind === 'photo'
        ? t('chat.photo')
        : c.last_kind === 'pdf'
          ? t('chat.pdf')
          : c.last_kind === 'measurement'
            ? t('chat.measurements')
            : (c.last_body ?? '')
  return (
    <small>
      {c.last_mine ? t('chat.you') : ''}
      {what}
    </small>
  )
}

// ---------- thread ----------

export function ThreadPage({ id }: { id: string }) {
  const { t } = useI18n()
  const [, navigate] = useLocation()
  const search = useSearch()
  const s = useSession()
  const me = s.profile!
  const dates = useDates()
  const [role, setRole] = useState<Role | null>(null)
  const [conv, setConv] = useState<Conversation | null | 'missing'>(null)
  const [messages, setMessages] = useState<Message[] | null>(null)
  const [pieces, setPieces] = useState<Map<string, Piece>>(new Map())
  const [phone, setPhone] = useState('')
  const [text, setText] = useState('')
  const [about, setAbout] = useState<Piece | null>(null)
  const [sending, setSending] = useState(false)
  const [recording, setRecording] = useState(false)
  const [attach, setAttach] = useState(false)
  const [options, setOptions] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [confirmShare, setConfirmShare] = useState(false)
  const [acting, setActing] = useState<Message | null>(null)
  const [viewing, setViewing] = useState<{ src: string; title: string } | null>(null)
  const [pdf, setPdf] = useState<Message | null>(null)
  const [measVersion, setMeasVersion] = useState(0)
  // M4b: the client's orders with this tailor; the tailor's with this client and the nudge.
  const [myOrders, setMyOrders] = useState<ClientOrder[]>([])
  const [tailorOrders, setTailorOrders] = useState<Order[]>([])
  const [dismissed, setDismissed] = useState<string | null>(null)
  const [orderList, setOrderList] = useState(false)
  const [orderVersion, setOrderVersion] = useState(0)
  const [creating, setCreating] = useState<OrderDraft | null>(null)
  const mySets = useMySets(attach && role === 'client')
  const endRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const boxRef = useRef<HTMLTextAreaElement>(null)

  // The box grows with the text (up to the CSS max-height, then scrolls) so a long message can be read back before sending.
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text, recording])

  // Which side the person is on decides the inbox role (a person can be both, P2).
  const findConv = useCallback(async (): Promise<{ r: Role; c: Conversation } | null> => {
    for (const r of [activeRole(me), activeRole(me) === 'client' ? 'tailor' : 'client'] as Role[]) {
      const [c] = await listConversations(r, id)
      if (c) return { r, c }
    }
    return null
  }, [id, me])
  const showConv = (found: { r: Role; c: Conversation } | null) => {
    if (found) {
      setRole(found.r)
      setConv(found.c)
    } else setConv('missing')
    return found?.c ?? null
  }
  const loadConv = useCallback(async () => showConv(await findConv()), [findConv])

  useEffect(() => {
    let live = true
    findConv()
      .then(async (found) => {
        if (!live) return
        const c = showConv(found)
        if (!c) return
        const list = await fetchMessages(id)
        if (!live) return
        setMessages(list)
        void markRead(id).catch(() => {})
      })
      .catch((e) => {
        if (live) toast(errorText(e, t))
      })
    const stop = onChatChanges({
      message: (m) => {
        if (m.conversation_id !== id) return
        setMessages((cur) => {
          if (!cur) return cur
          const i = cur.findIndex((x) => x.id === m.id)
          if (i >= 0) return cur.map((x) => (x.id === m.id ? m : x))
          return [...cur, m].sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
        })
        if (m.sender_id !== me.id) void markRead(id).catch(() => {})
      },
      conversation: () => {
        void loadConv().catch(() => {})
        setMeasVersion((v) => v + 1)
        setOrderVersion((v) => v + 1)
      },
    })
    const stopMeas = onMeasurementChanges(() => setMeasVersion((v) => v + 1))
    const stopOrders = onOrderChanges(() => setOrderVersion((v) => v + 1))
    return () => {
      live = false
      stop()
      stopMeas()
      stopOrders()
    }
  }, [id, me.id, findConv, loadConv, t])

  // Orders between the two (M4b): the client's tracker; the tailor's nudge and "Use for this order".
  const otherId = conv && conv !== 'missing' ? conv.other_id : null

  // M6: whether I blocked the other person (shown in the options sheet).
  useEffect(() => {
    if (!options || !otherId) return
    let live = true
    iBlocked(otherId)
      .then((b) => live && setBlocked(b))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [options, otherId])
  useEffect(() => {
    if (!role || !otherId) return
    let live = true
    if (role === 'client')
      clientOrders()
        .then((l) => live && setMyOrders(l.filter((o) => o.tailor_id === otherId)))
        .catch(() => {})
    else
      Promise.all([fetchOrders(), nudgeDismissedAt(id)])
        .then(([l, d]) => {
          if (!live) return
          setTailorOrders(l.filter((o) => o.client_id === otherId))
          setDismissed(d)
        })
        .catch(() => {})
    return () => {
      live = false
    }
  }, [role, otherId, id, orderVersion])

  // "Ask about this piece": the piece and a ready first message (prototype, plus Materials, D8).
  useEffect(() => {
    const pid = new URLSearchParams(search).get('about')
    if (!pid) return
    let live = true
    fetchPiecesByIds([pid])
      .then(([p]) => {
        if (!live || !p) return
        setAbout(p)
        setText((cur) => cur || t(p.shelf === 'ready' ? 'chat.draft.ready' : p.shelf === 'material' ? 'chat.draft.material' : 'chat.draft.make'))
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [search, t])

  // Pieces referenced by messages.
  const pieceIds = useMemo(() => [...new Set((messages ?? []).map((m) => m.piece_id).filter(Boolean) as string[])], [messages])
  useEffect(() => {
    const missing = pieceIds.filter((p) => !pieces.has(p))
    if (missing.length === 0) return
    let live = true
    fetchPiecesByIds(missing)
      .then((list) => live && setPieces((cur) => new Map([...cur, ...list.map((p) => [p.id, p] as const)])))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [pieceIds, pieces])

  // The other person's number, only when shared (AD-44).
  const canCall = conv && conv !== 'missing' && !conv.other_deleted && (conv.other_shared || conv.other_has_phone)
  useEffect(() => {
    if (!canCall) return
    let live = true
    otherPhone(id)
      .then((p) => live && setPhone(p))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [canCall, id])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages?.length])

  if (conv === 'missing') return <NotFound />
  const back = () => navigate(inboxPath(role ?? activeRole(me)))
  if (!conv || !messages || !role)
    return (
      <div className="page chat">
        <TopBar onBack={back} />
        <Loading />
      </div>
    )

  const otherName = conv.other_deleted ? t('chat.deletedUser') : titleOf(conv)
  const otherFirst = first(conv.other_name || otherName)
  const openOrders = role === 'client' ? myOrders.filter((o) => isOpen(o.status)) : []
  const tracked = role === 'client' ? firstOrder(myOrders) : null
  const latestOrder = tailorOrders.map((o) => o.created_at).sort().at(-1) ?? null
  const since = [latestOrder, dismissed].filter(Boolean).sort().at(-1) ?? null
  const hint = role === 'tailor' && !conv.other_deleted ? nudgeFor(messages, since) : null
  // "Create order" in every tailor chat (owner, 2026-12-08): opens the form, filled from the chat.
  const canOrder = role === 'tailor' && !!otherId && !conv.other_deleted
  const openForm = (extra?: { what: string; deadline?: string }) => {
    const d = draftFrom(messages, since)
    setCreating({ details: { ...d.details, ...(extra ? { what: extra.what } : {}) }, deadline: extra?.deadline ?? d.deadline })
  }
  // Orders a chat photo can be used for (FB-C6): open ones the person can see.
  const usable: { id: string; what: string }[] =
    role === 'tailor'
      ? tailorOrders.filter((o) => isOpen(o.status)).map((o) => ({ id: o.id, what: o.details.what ?? '' }))
      : openOrders.map((o) => ({ id: o.id, what: o.what }))
  const canAct = (m: Message) => canDelete(m, me.id) || (m.kind === 'photo' && !m.deleted_at && usable.length > 0)

  const run = async (fn: () => Promise<unknown>) => {
    setSending(true)
    try {
      await fn()
      return true
    } catch (e) {
      toast(errorText(e, t))
      return false
    } finally {
      setSending(false)
    }
  }

  const sendText = async () => {
    const body = text.trim()
    if (!body || sending) return
    setText('')
    const ok = await run(() => sendMessage(id, { kind: 'text', body, pieceId: about?.id }))
    if (!ok) setText(body)
    else setAbout(null)
  }

  const sendFile = async (file?: File | null) => {
    if (!file) return
    setAttach(false)
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
    await run(async () => {
      const blob = isPdf ? file : await compressImage(file, 1600)
      const fileId = await uploadChatFile(blob, await s.accessToken())
      const name = isPdf ? file.name : file.name.replace(/\.[^.]+$/, '') + '.jpg'
      await sendMessage(id, { kind: isPdf ? 'pdf' : 'photo', fileId, fileName: name, pieceId: about?.id })
      setAbout(null)
    })
    if (fileRef.current) fileRef.current.value = ''
  }

  const sendVoice = async (blob: Blob, seconds: number) => {
    setRecording(false)
    if (seconds < VOICE_MIN_S) return toast(t('chat.tooShort'))
    await run(async () => {
      const fileId = await uploadChatFile(blob, await s.accessToken())
      await sendMessage(id, { kind: 'voice', fileId, fileName: t('chat.voice'), duration: Math.min(seconds, VOICE_MAX_S), pieceId: about?.id })
      setAbout(null)
    })
  }

  return (
    <div className="page chat fade-in">
      <TopBar
        onBack={back}
        title={otherName}
        right={
          <span className="chat-actions">
            {canOrder && (
              <button className="create-order" onClick={() => openForm()}>
                <Icon name="plus" size={16} /> {t('chat.createOrder')}
              </button>
            )}
            {canCall && phone && (
              <a className="icon-btn" href={'tel:' + phone} aria-label={fmt(t('chat.call'), { name: otherFirst })}>
                <Icon name="phone" />
              </a>
            )}
            <button className="icon-btn" onClick={() => setOptions(true)} aria-label={t('chat.options')}>
              <Icon name="more" />
            </button>
          </span>
        }
      />
      {role === 'client' && tracked && (
        <OrderTracker order={tracked} more={openOrders.length - (isOpen(tracked.status) ? 1 : 0)} onMore={() => setOrderList(true)} />
      )}
      {canOrder && <OpenOrdersLine orders={tailorOrders} onOpen={() => navigate(`/clients/app/${otherId}`)} />}
      {canOrder && hint && (
        <div className="pad-x">
          <NudgeCard hint={hint} conversationId={id} onCreate={() => openForm(hint)} onDismissed={() => setOrderVersion((v) => v + 1)} />
        </div>
      )}
      {creating && otherId && (
        <OrderSheet
          start={creating}
          client={{ kind: 'app', id: otherId }}
          onClose={() => setCreating(null)}
          onSaved={() => {
            setCreating(null)
            toast(t('order.createdToast'))
            setOrderVersion((v) => v + 1)
          }}
        />
      )}
      {!conv.other_deleted && conv.other_lang !== me.chat_language && (
        <p className="lang-banner">
          <Icon name="globe" size={14} />{' '}
          {fmt(t('chat.langBanner'), { name: otherFirst, language: t(`chat.lang.${conv.other_lang}` as MessageKey) })}
        </p>
      )}
      <div className="messages">
        {/* Advice for the person who pays: clients only (owner, 2026-12-08). */}
        {role === 'client' && (
          <p className="system-note safety">
            <Icon name="spark" size={14} /> {t('chat.safety')}
          </p>
        )}
        {messages.length === 0 && (
          <p className="muted center small">{role === 'client' ? fmt(t('chat.hello'), { name: otherFirst }) : t('chat.helloTailor')}</p>
        )}
        {messages.map((m, i) => {
          const mine = m.sender_id === me.id
          const showDay = i === 0 || dates.dayKey(messages[i - 1].created_at) !== dates.dayKey(m.created_at)
          const day = showDay && <p className="day">{dates.day(m.created_at)}</p>
          if (m.kind === 'system')
            return (
              <div key={m.id}>
                {day}
                <p className="system-note">
                  <Icon name="share" size={14} />{' '}
                  {mine ? t('chat.recommendedMine') : fmt(t('chat.recommended'), { name: m.sender_id ? otherFirst : t('chat.deletedUser') })}
                </p>
              </div>
            )
          const piece = m.piece_id ? pieces.get(m.piece_id) : undefined
          const deletable = canDelete(m, me.id)
          return (
            <div key={m.id}>
              {day}
              <div
                className={'msg' + (mine ? ' mine' : '')}
                onContextMenu={(e) => {
                  if (!canAct(m)) return
                  e.preventDefault()
                  setActing(m)
                }}
              >
                {piece && (
                  <span className="reply-card">
                    {piece.front ? <img src={mediaUrl(piece.front)} alt="" /> : <Swatch piece={piece} />}
                    <span>
                      <small>{t('chat.aboutPiece')}</small>
                      <b>{piece.name}</b>
                    </span>
                  </span>
                )}
                {m.deleted_at ? (
                  <p className="bubble deleted">{t('chat.deleted')}</p>
                ) : m.kind === 'text' ? (
                  <TextBubble m={m} mine={mine} myLang={me.chat_language} />
                ) : m.kind === 'photo' ? (
                  <PhotoBubble m={m} onOpen={(src) => setViewing({ src, title: m.file_name || t('chat.photo') })} />
                ) : m.kind === 'measurement' ? (
                  m.measurement_id ? (
                    <ChatSetCard
                      setId={m.measurement_id}
                      role={role}
                      tailorId={role === 'tailor' ? me.id : (conv.other_id ?? '')}
                      version={measVersion}
                    />
                  ) : (
                    <p className="bubble deleted">{t('chat.measurementsRemoved')}</p>
                  )
                ) : m.kind === 'pdf' ? (
                  <button className={'file-chip' + (mine ? ' mine' : '')} onClick={() => setPdf(m)}>
                    <Icon name="file" size={22} />
                    <span>
                      <b>{m.file_name || t('chat.pdf')}</b>
                      <small>
                        {sizeOf(m.file_size)} · {t('chat.tapToOpen')}
                      </small>
                    </span>
                  </button>
                ) : (
                  <VoicePlayer m={m} mine={mine} />
                )}
                <small>
                  {dates.time(m.created_at)}
                  {canAct(m) && (
                    <button className="msg-more" onClick={() => setActing(m)} aria-label={deletable ? t('chat.deleteForAll') : t('order.useForOrder')}>
                      <Icon name="more" size={14} />
                    </button>
                  )}
                </small>
              </div>
            </div>
          )
        })}
        {!conv.other_deleted && messages.some((m) => m.sender_id === me.id) && <PushAsk name={otherFirst} />}
        <div ref={endRef} />
      </div>
      {conv.other_deleted ? (
        <p className="chat-gone">{t('chat.gone')}</p>
      ) : (
        <>
          {about && !recording && (
            <div className="attach-bar">
              {about.front ? <img src={mediaUrl(about.front)} alt="" /> : <Swatch piece={about} />}
              <span>
                <small>{t('chat.askingAbout')}</small>
                <b>{about.name}</b>
              </span>
              <button className="icon-btn" onClick={() => setAbout(null)} aria-label={t('chat.removePiece')}>
                <Icon name="close" size={18} />
              </button>
            </div>
          )}
          {recording ? (
            <Recorder onCancel={() => setRecording(false)} onSend={(b, sec) => void sendVoice(b, sec)} />
          ) : (
            <div className="composer">
              <button className="icon-btn" onClick={() => setAttach(true)} aria-label={t('chat.attach')} disabled={sending}>
                <Icon name="clip" />
              </button>
              <textarea
                ref={boxRef}
                rows={1}
                value={text}
                maxLength={4000}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    void sendText()
                  }
                }}
                placeholder={sending ? t('chat.sending') : t('chat.write')}
                enterKeyHint="send"
              />
              {text.trim() ? (
                <button className="send" onClick={() => void sendText()} disabled={sending} aria-label={t('chat.send')}>
                  <Icon name="send" size={18} />
                </button>
              ) : (
                <button className="send" onClick={() => setRecording(true)} disabled={sending} aria-label={t('chat.record')}>
                  <Icon name="mic" size={19} />
                </button>
              )}
            </div>
          )}
        </>
      )}
      <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={(e) => void sendFile(e.target.files?.[0])} />

      {attach && (
        <Sheet onClose={() => setAttach(false)}>
          <div className="sheet-body">
            <h2 className="serif h2">{t('chat.sendSomething')}</h2>
            {role === 'client' && mySets && mySets.length > 0 && (
              <>
                <p className="kicker">{t('chat.yourMeasurements')}</p>
                <div className="list">
                  {mySets.map((ms) => (
                    <button
                      key={ms.id}
                      className="row"
                      onClick={() => {
                        setAttach(false)
                        void run(() => sendSet(id, ms.id))
                      }}
                    >
                      <span className="row-icon">
                        <Icon name="ruler" />
                      </span>
                      <span className="row-text">
                        <b>{ms.label}</b>
                        <small>{t(ms.source === 'upload' ? 'meas.source.upload' : 'meas.source.typed')}</small>
                      </span>
                      <Icon name="send" size={16} />
                    </button>
                  ))}
                </div>
              </>
            )}
            <button className="btn ghost" onClick={() => fileRef.current?.click()}>
              <Icon name="upload" size={18} /> {t('chat.photoOrPdf')}
            </button>
          </div>
        </Sheet>
      )}

      {options && (
        <Sheet onClose={() => setOptions(false)}>
          <div className="sheet-body">
            <h2 className="serif h2">{otherName}</h2>
            {role === 'tailor' && otherId && (
              <button className="btn ghost" onClick={() => navigate(`/clients/app/${otherId}`)}>
                <Icon name="people" size={18} /> {t('clients.openFile')}
              </button>
            )}
            {!conv.other_deleted &&
              (conv.i_shared ? (
                <>
                  <p className="muted small">
                    <Icon name="check" size={14} /> {t('chat.shared')}
                  </p>
                  <button
                    className="btn ghost"
                    onClick={() =>
                      void run(async () => {
                        await sharePhone(id, false)
                        await loadConv()
                        setOptions(false)
                        toast(t('chat.unsharedToast'))
                      })
                    }
                  >
                    {t('chat.stopSharing')}
                  </button>
                </>
              ) : (
                <button
                  className="btn ghost"
                  onClick={() => {
                    setOptions(false)
                    setConfirmShare(true)
                  }}
                >
                  <Icon name="phone" size={18} /> {t('chat.shareNumber')}
                </button>
              ))}
            <button
              className="btn ghost"
              onClick={() =>
                void run(async () => {
                  await setArchived(id, !conv.archived)
                  setOptions(false)
                  toast(t(conv.archived ? 'chat.unarchivedToast' : 'chat.archivedToast'))
                  if (!conv.archived) back()
                  else await loadConv()
                })
              }
            >
              <Icon name="inbox" size={18} /> {t(conv.archived ? 'chat.unarchive' : 'chat.archive')}
            </button>
            {!conv.other_deleted && otherId && (
              <>
                <button
                  className="btn ghost danger"
                  onClick={() =>
                    void run(async () => {
                      await setBlock(otherId, !blocked)
                      setBlocked(!blocked)
                      setOptions(false)
                      toast(t(blocked ? 'block.unblocked' : 'block.done'))
                    })
                  }
                >
                  {t(blocked ? 'block.unblock' : 'block.block')}
                </button>
                <button
                  className="btn ghost danger"
                  onClick={() => {
                    setOptions(false)
                    setReporting(true)
                  }}
                >
                  {t('report.person')}
                </button>
              </>
            )}
          </div>
        </Sheet>
      )}

      {reporting && otherId && (
        <ReportSheet
          kind="person"
          target={otherId}
          message={[...(messages ?? [])].reverse().find((m) => m.sender_id === otherId && !m.deleted_at && m.kind !== 'system')?.id ?? null}
          onClose={() => setReporting(false)}
        />
      )}

      {confirmShare && (
        <Sheet onClose={() => setConfirmShare(false)}>
          <div className="sheet-body">
            <h2 className="serif h2">{t('chat.shareNumber')}</h2>
            <p className="muted">{fmt(t('chat.shareConfirm'), { name: otherFirst })}</p>
            <button
              className="btn primary"
              disabled={sending}
              onClick={() =>
                void run(async () => {
                  await sharePhone(id, true)
                  await loadConv()
                  setConfirmShare(false)
                  toast(t('chat.sharedToast'))
                })
              }
            >
              {t('chat.shareNumber')}
            </button>
            <button className="btn ghost" onClick={() => setConfirmShare(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      )}

      {acting && (
        <Sheet onClose={() => setActing(null)}>
          <div className="sheet-body">
            {acting.kind === 'photo' && !acting.deleted_at && usable.length > 0 && (
              <>
                <h2 className="serif h2">{t('order.useForOrder')}</h2>
                {usable.map((o) => (
                  <button
                    key={o.id}
                    className="btn ghost"
                    disabled={sending}
                    onClick={() =>
                      void run(async () => {
                        await setReference(o.id, { message: acting.id }, true)
                        setActing(null)
                        toast(t('order.pictureToast'))
                      })
                    }
                  >
                    <Icon name="pin" size={18} /> {o.what ? fmt(t('order.useFor'), { what: o.what }) : t('order.useForOrder')}
                  </button>
                ))}
              </>
            )}
            {canDelete(acting, me.id) && (
              <>
            <h2 className="serif h2">{t('chat.deleteForAll')}</h2>
            <p className="muted">{fmt(t('chat.deleteConfirm'), { name: otherFirst })}</p>
            <button
              className="btn ghost danger"
              disabled={sending}
              onClick={() =>
                void run(async () => {
                  await deleteMessage(acting.id)
                  setMessages((cur) => cur && cur.map((x) => (x.id === acting.id ? { ...x, body: '', deleted_at: new Date().toISOString() } : x)))
                  setActing(null)
                  toast(t('chat.deletedToast'))
                })
              }
            >
              <Icon name="trash" size={18} /> {t('chat.deleteForAll')}
            </button>
              </>
            )}
            <button className="btn ghost" onClick={() => setActing(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      )}

      {orderList && (
        <Sheet onClose={() => setOrderList(false)}>
          <div className="sheet-body">
            <h2 className="serif h2">{t('order.yourOrders')}</h2>
            {myOrders.map((o) => (
              <OrderTracker key={o.id} order={o} />
            ))}
            <button className="btn ghost" onClick={() => setOrderList(false)}>
              {t('common.close')}
            </button>
          </div>
        </Sheet>
      )}
      {viewing && <ImageViewer photos={[{ src: viewing.src, label: '' }]} title={viewing.title} onClose={() => setViewing(null)} />}
      {pdf && <PdfSheet m={pdf} onClose={() => setPdf(null)} />}
    </div>
  )
}

/** Text with translation into the reader's language (prototype TextBubble, D3). */
function TextBubble({ m, mine, myLang }: { m: Message; mine: boolean; myLang: 'en' | 'fr' }) {
  const { t } = useI18n()
  const s = useSession()
  const needs = !mine && m.lang !== myLang
  const [tr, setTr] = useState<{ status: 'loading' | 'done' | 'failed'; text?: string }>({ status: needs ? 'loading' : 'done' })
  const [original, setOriginal] = useState(false)
  useEffect(() => {
    if (!needs) return
    let live = true
    s.accessToken()
      .then((token) => translateMessage(m.id, token))
      .then((text) => live && setTr({ status: 'done', text }))
      .catch(() => live && setTr({ status: 'failed' }))
    return () => {
      live = false
    }
    // The token getter changes identity on every session update; the message is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.id, needs])
  const show = needs && !original && tr.status === 'done' && tr.text ? tr.text : m.body
  return (
    <>
      <p className={'bubble' + (needs && tr.status === 'loading' ? ' fading' : '')}>{show}</p>
      {needs && tr.status === 'done' && tr.text && (
        <button className="tr-note" onClick={() => setOriginal(!original)}>
          <Icon name="globe" size={12} />
          {original ? t('chat.showTranslation') : fmt(t('chat.translatedFrom'), { from: t(`chat.from.${m.lang}` as MessageKey) })}
        </button>
      )}
      {needs && tr.status === 'failed' && <span className="tr-note">{t('chat.couldNotTranslate')}</span>}
    </>
  )
}

/** A private photo, downloaded with the person's session (D6). */
/**
 * After the person's first message: "Get a notification when [name] replies" (spec §1.6). The
 * phone's own prompt only comes after a tap. An iPhone that is not on the Home Screen gets the
 * two steps instead. Offered once per device.
 */
function PushAsk({ name }: { name: string }) {
  const s = useSession()
  const { t } = useI18n()
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (pushAsked()) return
    let live = true
    pushState()
      .then((p) => live && setState(p))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  if (state !== 'off' && state !== 'ios-install') return null
  const close = () => {
    markPushAsked()
    setState(null)
  }
  return (
    <div className="push-ask">
      <Icon name="bell" size={18} />
      {state === 'ios-install' ? (
        <div>
          <b>{t('push.iosTitle')}</b>
          <ol>
            <li>{t('push.iosStep1')}</li>
            <li>{t('push.iosStep2')}</li>
          </ol>
          <button className="btn ghost small" onClick={close}>
            {t('push.notNow')}
          </button>
        </div>
      ) : (
        <div>
          <b>{fmt(t('push.ask'), { name })}</b>
          <span className="push-ask-actions">
            <button
              className="btn primary small"
              disabled={busy}
              onClick={() => {
                setBusy(true)
                void s
                  .accessToken()
                  .then(enablePush)
                  .then((p) => {
                    if (p === 'blocked') toast(t('push.blocked'))
                    close()
                  })
                  .catch((e) => toast(errorText(e, t)))
                  .finally(() => setBusy(false))
              }}
            >
              {t('push.turnOn')}
            </button>
            <button className="btn ghost small" onClick={close}>
              {t('push.notNow')}
            </button>
          </span>
        </div>
      )}
    </div>
  )
}

/** A photo that finishes loading at the end of the thread keeps the thread scrolled to the bottom. */
function keepAtBottom(e: React.SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget
  const box = img.closest('.messages')
  if (box && box.scrollHeight - box.scrollTop - box.clientHeight < img.height + 160) box.scrollTop = box.scrollHeight
}

function PhotoBubble({ m, onOpen }: { m: Message; onOpen: (src: string) => void }) {
  const s = useSession()
  const [src, setSrc] = useState('')
  const [gone, setGone] = useState(false)
  const { t } = useI18n()
  useEffect(() => {
    let live = true
    s.accessToken()
      .then((token) => fileUrl(m.id, token))
      .then((u) => live && setSrc(u))
      .catch(() => live && setGone(true))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.id])
  if (gone) return <p className="bubble deleted">{t('chat.fileGone')}</p>
  return (
    <button className="bubble-img" onClick={() => src && onOpen(src)} aria-label={m.file_name || t('chat.photo')}>
      {src ? <img src={src} alt={m.file_name} onLoad={keepAtBottom} /> : <span className="img-wait" />}
    </button>
  )
}

/** A PDF: name and size, then Open or Save, and Close (FB-T1). */
function PdfSheet({ m, onClose }: { m: Message; onClose: () => void }) {
  const { t } = useI18n()
  const s = useSession()
  const [url, setUrl] = useState('')
  useEffect(() => {
    let live = true
    s.accessToken()
      .then((token) => fileUrl(m.id, token))
      .then((u) => live && setUrl(u))
      .catch((e) => {
        toast(errorText(e, t))
        onClose()
      })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.id])
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <p className="kicker">{t('chat.pdf')}</p>
        <h2 className="serif h2 break">{m.file_name || t('chat.pdf')}</h2>
        <p className="muted small">{sizeOf(m.file_size)}</p>
        {!url ? (
          <Loading />
        ) : (
          <>
            <a className="btn primary" href={url} target="_blank" rel="noreferrer">
              <Icon name="file" size={18} /> {t('chat.open')}
            </a>
            <a className="btn ghost" href={url} download={m.file_name || 'document.pdf'}>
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

/** Voice note player (prototype VoicePlayer); the file is downloaded on the first tap. */
function VoicePlayer({ m, mine }: { m: Message; mine: boolean }) {
  const { t } = useI18n()
  const s = useSession()
  const audio = useRef<HTMLAudioElement>(null)
  const [src, setSrc] = useState('')
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [now, setNow] = useState(0)
  const length = m.duration ?? 0

  const toggle = async () => {
    const a = audio.current
    if (!a) return
    if (!a.paused) return a.pause()
    try {
      if (!src) {
        setLoading(true)
        const u = await fileUrl(m.id, await s.accessToken())
        a.src = u
        setSrc(u)
      }
      await a.play()
    } catch {
      toast(t('chat.cannotPlay'))
    } finally {
      setLoading(false)
    }
  }
  return (
    <div className={'voice' + (mine ? ' mine' : '')}>
      <button className="voice-btn" onClick={() => void toggle()} aria-label={playing ? t('chat.pause') : t('chat.play')} disabled={loading}>
        <Icon name={playing ? 'pause' : 'play'} size={18} />
      </button>
      <span className="voice-track">
        <span style={{ width: progress * 100 + '%' }} />
      </span>
      <small>{clock(playing || progress ? now : length)}</small>
      <audio
        ref={audio}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false)
          setProgress(0)
          setNow(0)
        }}
        onTimeUpdate={(e) => {
          const a = e.currentTarget
          const d = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : length
          setNow(a.currentTime)
          setProgress(d ? Math.min(1, a.currentTime / d) : 0)
        }}
      />
    </div>
  )
}

/** Voice recorder (prototype Recorder): delete, red dot, timer, send; stops itself at 5 minutes. */
function Recorder({ onCancel, onSend }: { onCancel: () => void; onSend: (blob: Blob, seconds: number) => void }) {
  const { t } = useI18n()
  const [seconds, setSeconds] = useState(0)
  const rec = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const startedAt = useRef(0)
  const sendOnStop = useRef(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setInterval> | undefined
    let cancelled = false
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      } catch {
        toast(t('chat.mic'))
        onCancel()
        return
      }
      if (cancelled) {
        stream.getTracks().forEach((x) => x.stop())
        return
      }
      const type =
        ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(
          (x) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(x),
        ) || ''
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
      rec.current = r
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data)
      }
      r.onstop = () => {
        stream?.getTracks().forEach((x) => x.stop())
        if (!sendOnStop.current) return
        const mime = (r.mimeType || type || 'audio/webm').split(';')[0]
        onSend(new Blob(chunks.current, { type: mime }), (performance.now() - startedAt.current) / 1000)
      }
      startedAt.current = performance.now()
      r.start(250)
      timer = setInterval(() => {
        const sec = (performance.now() - startedAt.current) / 1000
        setSeconds(sec)
        if (sec >= VOICE_MAX_S) {
          sendOnStop.current = true
          r.stop()
          clearInterval(timer)
        }
      }, 250)
    })()
    return () => {
      cancelled = true
      if (timer) clearInterval(timer)
      if (rec.current && rec.current.state !== 'inactive') rec.current.stop()
      stream?.getTracks().forEach((x) => x.stop())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const finish = (send: boolean) => {
    sendOnStop.current = send
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop()
    if (!send) onCancel()
  }

  return (
    <div className="recorder">
      <button className="icon-btn" onClick={() => finish(false)} aria-label={t('chat.deleteRecording')}>
        <Icon name="trash" />
      </button>
      <span className="rec-dot" />
      <span className="rec-time">
        {clock(seconds)} / {clock(VOICE_MAX_S)}
      </span>
      <span className="rec-hint">{t('chat.recording')}</span>
      <button className="send" onClick={() => finish(true)} aria-label={t('chat.sendVoice')}>
        <Icon name="send" size={18} />
      </button>
    </div>
  )
}
