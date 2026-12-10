import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import type { MessageKey } from '../../i18n/en'
import { errorText } from '../../lib/api'
import {
  currencyOf,
  fetchGarmentTypes,
  formatPrice,
  mediaUrl,
  type GarmentType,
  type Piece,
  type PriceUnit,
  type PublicTailor,
  removePiece,
  savePiece,
  type Shelf,
  SHELVES,
  suggestType,
  symbolOf,
  uploadPhoto,
} from '../../lib/catalogue'
import { recommendTailor, startConversation } from '../../lib/chat'
import { activeRole, useSession } from '../../lib/session'
import { bestFit, CHART_ROWS, formatRange, SIZE_CHART, SIZES, type Size } from '../../lib/sizeChart'
import { fetchMySets } from '../../lib/measurements'
import { regionName, specialtyName } from '../../lib/labels'
import { countryName } from '../../ui/fields'
import { Avatar, fmt, Sheet, toast, warm } from '../../ui/chrome'
import { CoverImg, Gallery, ImageViewer, Swatch } from '../../ui/catalogue'
import { Icon } from '../../ui/Icon'
import { ReportSheet, SampleTag } from '../moderation/Moderation'
import { checkPhoto } from '../moderation/photoCheck'
import { flagPiece } from '../../lib/moderation'

/**
 * Workshop, piece sheet, add/edit form and recommend sheet, ported from the prototype (Workshop,
 * PieceSheet, AddPieceSheet, RecommendSheet, PieceViewer), with the M2 D-list changes:
 * three shelves (D1), Add above the grid (D2), front/back photos (D3), edit and sold sizes (D4),
 * garment type (D5), size tags from the built-in chart (D6).
 */

const first = (name: string) => name.trim().split(/\s+/)[0] ?? name
const SHELF_LABEL: Record<Shelf, MessageKey> = { make: 'shelf.make', ready: 'shelf.ready', material: 'shelf.material' }
const KICKER: Record<Shelf, MessageKey> = { make: 'ws.madeToMeasure', ready: 'shelf.ready', material: 'piece.kicker.material' }
const UNIT_LABEL: Record<PriceUnit, MessageKey> = { yard: 'unit.yard', metre: 'unit.metre', piece: 'unit.piece' }

/**
 * Message / Ask (M3): opens the conversation with the tailor, with the piece attached when asked
 * from a piece. Visitors go to sign-up (owner answer Q4). Someone signed in as a tailor cannot
 * start conversations (audit S-10), so for them it opens their Requests.
 */
export function useOpenChat() {
  const { t } = useI18n()
  const [, navigate] = useLocation()
  const s = useSession()
  return async (tailorId: string, piece?: Piece) => {
    if (s.status !== 'in' || !s.profile) return navigate('/join')
    if (activeRole(s.profile) === 'tailor' || !s.profile.is_client) return navigate('/requests')
    try {
      const id = await startConversation(tailorId)
      navigate(`/chat/${id}` + (piece ? `?about=${piece.id}` : ''))
    } catch (e) {
      toast(errorText(e, t))
    }
  }
}

/** "15 000 FCFA", "3 000 FCFA per yard", or "" for pieces without a price. */
export function usePriceText() {
  const { t } = useI18n()
  return (p: Pick<Piece, 'price' | 'currency' | 'price_unit'>) => {
    const price = formatPrice(p.price, p.currency)
    return price && p.price_unit ? `${price} ${t(UNIT_LABEL[p.price_unit])}` : price
  }
}

export function PieceCard({ piece, onOpen, by }: { piece: Piece; onOpen: () => void; by?: PublicTailor }) {
  const { t } = useI18n()
  const priceText = usePriceText()
  const price = priceText(piece)
  return (
    <button className="piece" onClick={onOpen}>
      <Swatch piece={piece} />
      <span className="piece-name">{piece.name}</span>
      {by && (
        <span className="piece-by">
          <Avatar name={by.name} tone={by.tone} photo={mediaUrl(by.avatar_key)} size={20} /> {by.workshop_name || by.name}
        </span>
      )}
      {piece.shelf === 'make' ? (
        <span className="piece-note">{t('ws.madeToMeasure')}</span>
      ) : price ? (
        <span className="price">{price}</span>
      ) : null}
    </button>
  )
}

export function WorkshopView({
  tailor,
  pieces,
  owner,
  phone,
  onBack,
  onEdit,
  onAdd,
  onOpen,
}: {
  tailor: PublicTailor
  pieces: Piece[]
  owner: boolean
  /** The tailor's number, for signed-in visitors only (owner answer Q2). */
  phone?: string
  onBack?: () => void
  onEdit?: () => void
  onAdd?: (shelf: Shelf) => void
  onOpen: (piece: Piece) => void
}) {
  const { t, lang } = useI18n()
  const openChat = useOpenChat()
  const [shelf, setShelf] = useState<Shelf>('make')
  const [recommend, setRecommend] = useState(false)
  const [reporting, setReporting] = useState(false)
  const signedIn = useSession().status === 'in'
  const where = [tailor.area, tailor.city, regionName(tailor.country, tailor.region, lang), tailor.country && countryName(tailor.country, lang)]
    .filter(Boolean)
    .join(', ')
  const shown = pieces.filter((p) => p.shelf === shelf)
  const count = (s: Shelf) => pieces.filter((p) => p.shelf === s).length
  const title = tailor.workshop_name || tailor.name

  return (
    <div className="page fade-in">
      <div className="cover" style={{ background: warm(tailor.tone) }}>
        {tailor.cover_key && <CoverImg src={mediaUrl(tailor.cover_key)} alt={title + ' cover'} />}
        <div className="cover-bar">
          {onBack ? (
            <button className="icon-btn light" onClick={onBack} aria-label={t('common.back')}>
              <Icon name="back" />
            </button>
          ) : (
            <span />
          )}
          <span className="cover-actions">
            {owner ? (
              <button className="icon-btn light" onClick={onEdit} aria-label={t('ws.edit')}>
                <Icon name="edit" />
              </button>
            ) : (
              <button className="icon-btn light" onClick={() => setRecommend(true)} aria-label={t('ws.recommend')}>
                <Icon name="share" />
              </button>
            )}
          </span>
        </div>
      </div>
      <div className="pad shop-head">
        <Avatar name={tailor.name} tone={tailor.tone} photo={mediaUrl(tailor.avatar_key)} size={76} />
        <h1 className="serif h1">{title}</h1>
        {tailor.is_sample && <SampleTag />}
        <p className="muted">{tailor.name}</p>
        {where && (
          <p className="place">
            <Icon name="pin" size={14} /> {where}
          </p>
        )}
        {tailor.specialties.length > 0 && (
          <div className="spec-chips">
            {tailor.specialties.map((s) => (
              <span key={s}>{specialtyName(s, lang)}</span>
            ))}
          </div>
        )}
        {tailor.bio ? (
          <p className="bio">{tailor.bio}</p>
        ) : owner ? (
          <p className="muted small">{t('ws.hint')}</p>
        ) : null}
        {!owner && (
          <div className="shop-actions">
            <button className="btn primary slim" onClick={() => void openChat(tailor.id)}>
              <Icon name="chat" size={18} /> {t('ws.message')}
            </button>
            {phone && (
              <a className="btn ghost slim" href={'tel:' + phone}>
                <Icon name="phone" size={18} /> {t('ws.call')}
              </a>
            )}
          </div>
        )}
      </div>
      {recommend && <RecommendSheet tailor={tailor} onClose={() => setRecommend(false)} />}
      {reporting && <ReportSheet kind="workshop" target={tailor.id} onClose={() => setReporting(false)} />}
      <div className="segment three" role="tablist">
        {SHELVES.map((s) => (
          <button key={s} className={shelf === s ? 'on' : ''} onClick={() => setShelf(s)} role="tab" aria-selected={shelf === s}>
            {t(SHELF_LABEL[s])} <em>{count(s)}</em>
          </button>
        ))}
      </div>
      {owner && (
        <div className="shelf-bar">
          <button className="chip" onClick={() => onAdd?.(shelf)}>
            <Icon name="plus" size={15} /> {t('ws.add')}
          </button>
        </div>
      )}
      <div className="pad grid">
        {shown.map((p) => (
          <PieceCard key={p.id} piece={p} onOpen={() => onOpen(p)} />
        ))}
        {owner && (
          <button className="piece add" onClick={() => onAdd?.(shelf)}>
            <span className="add-box">
              <Icon name="plus" size={26} />
            </span>
            <span className="piece-name">{t('ws.addPiece')}</span>
          </button>
        )}
        {!owner && shown.length === 0 && <p className="muted empty">{t('ws.empty')}</p>}
      </div>
      {!owner && signedIn && (
        <div className="pad report-line">
          <button className="link small" onClick={() => setReporting(true)}>
            {t('report.workshop')}
          </button>
        </div>
      )}
      <div style={{ height: 32 }} />
    </div>
  )
}

const photosOf = (piece: Piece, t: (k: MessageKey) => string) =>
  [
    piece.front && { src: mediaUrl(piece.front), label: t('piece.front') },
    piece.back && { src: mediaUrl(piece.back), label: t('piece.back') },
  ].filter(Boolean) as { src: string; label: string }[]

/** The size tag (AD-33): the reference body measurements of one size, in the viewer's unit. */
export function SizeTag({ chart, size }: { chart: 'women' | 'men'; size: Size }) {
  const { t, lang } = useI18n()
  const s = useSession()
  // Visitors see cm; signed-in people see their own setting (spec §1.5).
  const unit = s.status === 'in' && s.profile ? s.profile.unit : 'cm'
  return (
    <div className="size-tag" role="status">
      <b>
        {fmt(t('size.title'), { size })} · {t(chart === 'women' ? 'size.women' : 'size.men')}
      </b>
      <dl>
        {CHART_ROWS[chart].map((code) => (
          <div key={code} style={{ display: 'contents' }}>
            <dt>{t(`code.${code}` as MessageKey)}</dt>
            <dd>{formatRange(SIZE_CHART[chart][size][code]!, unit, lang)}</dd>
          </div>
        ))}
      </dl>
      <small>{t('size.note')}</small>
    </div>
  )
}

/**
 * Best fit (F24): for a signed-in client, the offered, unsold size closest to their most recent set
 * of the same chart. A suggestion only (AD-33).
 */
function useBestFit(piece: Piece): Size | null {
  const s = useSession()
  const me = s.status === 'in' ? s.profile : null
  const [fit, setFit] = useState<Size | null>(null)
  const chart = piece.shelf === 'ready' ? piece.size_chart : null
  const offered = piece.sizes.filter((x) => !x.sold).map((x) => x.size).join(',')
  useEffect(() => {
    if (!me?.is_client || !chart || !offered) return
    let live = true
    fetchMySets(me.id)
      .then((sets) => {
        const latest = sets.find((m) => m.set_kind === chart && Object.keys(m.values).length > 0)
        if (live && latest) setFit(bestFit(chart, latest.values, offered.split(',') as Size[]))
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [me?.id, me?.is_client, chart, offered])
  return fit
}

export function PieceSheet({
  piece,
  tailor,
  owner,
  onClose,
  onEdit,
  onRemoved,
}: {
  piece: Piece
  tailor: Pick<PublicTailor, 'name' | 'id'>
  owner: boolean
  onClose: () => void
  onEdit?: () => void
  onRemoved?: () => void
}) {
  const { t } = useI18n()
  const openChat = useOpenChat()
  const priceText = usePriceText()
  const [viewing, setViewing] = useState<number | null>(null)
  const [size, setSize] = useState<Size | null>(null)
  const [busy, setBusy] = useState(false)
  const [reporting, setReporting] = useState(false)
  const signedIn = useSession().status === 'in'
  const photos = photosOf(piece, t)
  const price = priceText(piece)
  const fit = useBestFit(piece)

  const remove = async () => {
    setBusy(true)
    try {
      await removePiece(piece.id)
      toast(t('toast.removed'))
      onRemoved?.()
    } catch (e) {
      toast(errorText(e, t))
      setBusy(false)
    }
  }

  if (viewing !== null)
    return (
      <ImageViewer
        photos={photos}
        start={viewing}
        title={piece.name}
        note={piece.shelf === 'make' ? t('ws.madeToMeasure') : price}
        onClose={() => setViewing(null)}
      />
    )

  return (
    <Sheet onClose={onClose}>
      {photos.length ? (
        <Gallery photos={photos} alt={piece.name} onOpen={setViewing} />
      ) : (
        <Swatch piece={piece} />
      )}
      <div className="sheet-body">
        <p className="kicker">{t(KICKER[piece.shelf])}</p>
        <h2 className="serif h2">{piece.name}</h2>
        {price && <p className="price big">{price}</p>}
        {piece.description && <p className="bio">{piece.description}</p>}
        {piece.shelf === 'ready' && piece.size_chart && piece.sizes.length > 0 && (
          <>
            <p className="kicker spaced">
              {t('piece.sizes')} · {t(piece.size_chart === 'women' ? 'size.women' : 'size.men')}
            </p>
            <div className="size-chips">
              {piece.sizes.map((x) => (
                <button
                  key={x.size}
                  className={(x.sold ? 'sold' : '') + (size === x.size ? ' on' : '') + (fit === x.size ? ' fit' : '')}
                  aria-pressed={size === x.size}
                  aria-label={x.sold ? `${x.size} (${t('piece.sold')})` : x.size}
                  onClick={() => setSize(size === x.size ? null : x.size)}
                >
                  {x.size}
                </button>
              ))}
            </div>
            {fit && (
              <p className="fit-note">
                <Icon name="ruler" size={15} /> {fit} · {t('size.closest')}
              </p>
            )}
            {size && <SizeTag chart={piece.size_chart} size={size} />}
          </>
        )}
        {owner ? (
          <>
            <button className="btn ghost top-gap" onClick={onEdit}>
              <Icon name="edit" size={18} /> {t('piece.edit')}
            </button>
            <button className="btn ghost danger" onClick={() => void remove()} disabled={busy}>
              {t('piece.remove')}
            </button>
          </>
        ) : (
          <>
            <button className="btn primary top-gap" onClick={() => void openChat(tailor.id, piece)}>
              {fmt(t(piece.shelf === 'ready' ? 'piece.askReserve' : 'piece.askAbout'), { name: first(tailor.name) })}
            </button>
            {signedIn && (
              <button className="link small report-line" onClick={() => setReporting(true)}>
                {t('report.piece')}
              </button>
            )}
          </>
        )}
      </div>
      {reporting && <ReportSheet kind="piece" target={piece.id} onClose={() => setReporting(false)} />}
    </Sheet>
  )
}

let typesCache: Promise<GarmentType[]> | null = null
function useGarmentTypes() {
  const [types, setTypes] = useState<GarmentType[]>([])
  useEffect(() => {
    let live = true
    typesCache ??= fetchGarmentTypes().catch((e) => {
      typesCache = null
      throw e
    })
    typesCache.then((list) => live && setTypes(list)).catch(() => {})
    return () => {
      live = false
    }
  }, [])
  return types
}

const revokeLater = (url: string) => () => {
  if (url.startsWith('blob:')) URL.revokeObjectURL(url)
}

/** One photo slot of the form: a new file, the saved photo, or nothing. */
interface PhotoSlot {
  file: File | null
  preview: string
  fileId: string | null
}
const slotOf = (fileId: string | null, key: string | null): PhotoSlot => ({ file: null, preview: mediaUrl(key), fileId })

function PhotoPick({ slot, label, onPick }: { slot: PhotoSlot; label: string; onPick: (f: File) => void }) {
  return (
    <label className="photo-pick">
      {slot.preview ? (
        <img src={slot.preview} alt="" />
      ) : (
        <span>
          <Icon name="camera" size={26} />
          {label}
        </span>
      )}
      <input
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files && e.target.files[0]
          e.target.value = ''
          if (f) onPick(f)
        }}
      />
    </label>
  )
}

/** Add a piece (prototype AddPieceSheet) and edit a piece (P6), on the shelf being viewed (D2). */
export function PieceForm({
  shelf: startShelf,
  piece,
  shopCountry,
  onClose,
  onSaved,
}: {
  shelf: Shelf
  piece?: Piece
  shopCountry: string | null
  onClose: () => void
  onSaved: () => void
}) {
  const { t, lang } = useI18n()
  const s = useSession()
  const types = useGarmentTypes()
  const editing = Boolean(piece)
  const [shelf, setShelf] = useState<Shelf>(piece?.shelf ?? startShelf)
  const [name, setName] = useState(piece?.name ?? '')
  const [about, setAbout] = useState(piece?.description ?? '')
  const [type, setType] = useState(piece?.garment_type ?? '')
  const [price, setPrice] = useState(piece?.price != null ? String(piece.price) : '')
  const [unit, setUnit] = useState<PriceUnit>(piece?.price_unit ?? 'yard')
  const [chart, setChart] = useState<'women' | 'men'>(piece?.size_chart ?? 'women')
  const [sizes, setSizes] = useState<Size[]>(piece?.sizes.map((x) => x.size) ?? [])
  const [sold, setSold] = useState<Size[]>(piece?.sizes.filter((x) => x.sold).map((x) => x.size) ?? [])
  const [front, setFront] = useState<PhotoSlot>(slotOf(piece?.photo_front ?? null, piece?.front ?? null))
  const [back, setBack] = useState<PhotoSlot>(slotOf(piece?.photo_back ?? null, piece?.back ?? null))
  const [suggesting, setSuggesting] = useState(false)
  const [suggestion, setSuggestion] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // M6 clothing check (spec §3): the label the classifier saw on a newly picked photo, if not clothing.
  const [flags, setFlags] = useState<{ front: string | null; back: string | null }>({ front: null, back: null })
  // Free the local previews of picked photos when they are replaced or the form closes.
  useEffect(() => revokeLater(front.preview), [front.preview])
  useEffect(() => revokeLater(back.preview), [back.preview])

  const currency = currencyOf(shopCountry)
  const symbol = symbolOf(shopCountry)
  const clothing = shelf !== 'material'
  const pick = (set: (s: PhotoSlot) => void, slot: PhotoSlot, side: 'front' | 'back') => (f: File) => {
    set({ ...slot, file: f, preview: URL.createObjectURL(f) })
    setFlags((x) => ({ ...x, [side]: null }))
    void checkPhoto(f).then((label) => setFlags((x) => ({ ...x, [side]: label })))
  }
  const flagged = flags.front ?? (clothing ? flags.back : null)
  const toggle = (list: Size[], x: Size) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])

  const save = async () => {
    setError('')
    const amount = price.trim() ? Number(price.replace(/\D/g, '')) : null
    if (clothing && !type) return setError(t('err.pieceType'))
    if (!name.trim()) return setError(t('err.pieceName'))
    if (shelf === 'ready' && amount === null) return setError(t('err.piecePrice'))
    if (shelf === 'ready' && sizes.length === 0) return setError(t('err.pieceSizes'))
    if (shelf === 'material' && !front.preview) return setError(t('err.materialPhoto'))
    setBusy(true)
    try {
      const token = await s.accessToken()
      const upload = async (slot: PhotoSlot) => (slot.file ? (await uploadPhoto(slot.file, 1600, token)).id : slot.fileId)
      const frontId = front.preview ? await upload(front) : null
      const backId = clothing && back.preview ? await upload(back) : null
      const priced = shelf !== 'make' && amount !== null
      const savedId = await savePiece({
        id: piece?.id ?? null,
        shelf,
        garment_type: clothing ? type : null,
        name: name.trim(),
        description: about.trim(),
        price: priced ? amount : null,
        currency: priced ? currency : null,
        price_unit: shelf === 'material' && priced ? unit : null,
        size_chart: shelf === 'ready' ? chart : null,
        photo_front: frontId,
        photo_back: backId,
        sizes: shelf === 'ready' ? sizes : [],
        sold: shelf === 'ready' ? sold.filter((x) => sizes.includes(x)) : [],
      })
      // A photo that did not look like clothing is posted, then sent to the admin to look at.
      if (flagged) await flagPiece(savedId, flagged).catch(() => {})
      toast(t(editing ? 'toast.saved' : 'toast.added'))
      onSaved()
    } catch (e) {
      setError(errorText(e, t))
      setBusy(false)
    }
  }

  const sendSuggestion = async () => {
    if (!suggestion.trim()) return
    try {
      await suggestType(suggestion.trim().slice(0, 60))
      toast(t('toast.suggested'))
      setSuggestion('')
      setSuggesting(false)
    } catch (e) {
      toast(errorText(e, t))
    }
  }

  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body form">
        <h2 className="serif h2">{t(editing ? 'form.editTitle' : 'form.addTitle')}</h2>
        {!editing && (
          <div className="segment inline three">
            {SHELVES.map((x) => (
              <button key={x} className={shelf === x ? 'on' : ''} onClick={() => setShelf(x)}>
                {t(`form.shelf.${x}` as MessageKey)}
              </button>
            ))}
          </div>
        )}
        {clothing ? (
          <div className="photo-pair">
            <PhotoPick slot={front} label={t('form.photo')} onPick={pick(setFront, front, 'front')} />
            <PhotoPick slot={back} label={t('form.backPhoto')} onPick={pick(setBack, back, 'back')} />
          </div>
        ) : (
          <PhotoPick slot={front} label={t('form.photo')} onPick={pick(setFront, front, 'front')} />
        )}
        {flagged && (
          <p className="hint warn" role="status">
            {t('form.notClothing')}
          </p>
        )}
        {clothing && (
          <>
            <label className="field">
              <span>{t('form.type')}</span>
              <span className="select-wrap">
                <select value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="">{t('form.typePick')}</option>
                  {types.map((g) => (
                    <option key={g.id} value={g.id}>
                      {lang === 'fr' ? g.name_fr : g.name_en}
                    </option>
                  ))}
                </select>
                <Icon name="down" size={16} />
              </span>
            </label>
            <button type="button" className="link small field-link" onClick={() => setSuggesting(!suggesting)}>
              {t('form.suggest')}
            </button>
            {suggesting && (
              <div className="panel">
                <b>{t('form.suggestTitle')}</b>
                <small className="hint">{t('form.suggestHint')}</small>
                <input value={suggestion} maxLength={60} onChange={(e) => setSuggestion(e.target.value)} aria-label={t('form.suggestTitle')} />
                <button type="button" className="btn primary slim" onClick={() => void sendSuggestion()}>
                  {t('form.suggestSend')}
                </button>
              </div>
            )}
          </>
        )}
        <label className="field">
          <span>{t('form.name')}</span>
          <input
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            placeholder={t(clothing ? 'form.namePh' : 'form.materialPh')}
          />
        </label>
        <label className="field">
          <span>
            {t('form.desc')} <em className="optional">{t('common.optional')}</em>
          </span>
          <textarea value={about} maxLength={600} onChange={(e) => setAbout(e.target.value)} rows={3} placeholder={t('form.descPh')} />
        </label>
        {shelf !== 'make' && (
          <label className="field">
            <span>
              {t('form.price')} {shelf === 'material' && <em className="optional">{t('common.optional')}</em>}
            </span>
            <span className="money">
              {symbol && <b>{symbol}</b>}
              <input
                value={price}
                onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 10))}
                inputMode="numeric"
                placeholder={t('form.pricePh')}
              />
            </span>
            {!currency && <small className="hint">{t('form.currencyHint')}</small>}
          </label>
        )}
        {shelf === 'material' && price.trim() && (
          <div className="segment inline">
            {(['yard', 'metre', 'piece'] as PriceUnit[]).map((u) => (
              <button key={u} type="button" className={unit === u ? 'on' : ''} onClick={() => setUnit(u)}>
                {t(UNIT_LABEL[u])}
              </button>
            ))}
          </div>
        )}
        {shelf === 'ready' && (
          <div className="field">
            <span>{t('form.sizes')}</span>
            <div className="segment inline">
              {(['women', 'men'] as const).map((c) => (
                <button key={c} type="button" className={chart === c ? 'on' : ''} onClick={() => setChart(c)}>
                  {t(c === 'women' ? 'form.women' : 'form.men')}
                </button>
              ))}
            </div>
            <div className="size-chips" role="group" aria-label={t('form.sizes')}>
              {SIZES.map((x) => (
                <button key={x} type="button" className={sizes.includes(x) ? 'on' : ''} aria-pressed={sizes.includes(x)} onClick={() => setSizes(toggle(sizes, x))}>
                  {x}
                </button>
              ))}
            </div>
            {editing && sizes.length > 0 && (
              <>
                <span>{t('form.soldTitle')}</span>
                <small className="hint">{t('form.soldHint')}</small>
                <div className="size-chips">
                  {SIZES.filter((x) => sizes.includes(x)).map((x) => (
                    <label key={x} className={sold.includes(x) ? 'sold' : ''}>
                      <input type="checkbox" checked={sold.includes(x)} onChange={() => setSold(toggle(sold, x))} />
                      {x}
                    </label>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <button className="btn primary" onClick={() => void save()} disabled={busy}>
          {busy ? t('common.saving') : t(editing ? 'form.saveEdit' : 'form.save')}
        </button>
      </div>
    </Sheet>
  )
}

function WhatsAppMark({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path fill="#25D366" d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2z" />
      <path
        fill="#fff"
        d="M17.2 14.6c-.3-.1-1.7-.8-1.9-.9s-.5-.1-.7.1-.8.9-.9 1.1-.3.2-.6.1a7.6 7.6 0 01-3.8-3.3c-.3-.5.3-.5.8-1.6.1-.2 0-.4 0-.5l-.9-2.1c-.2-.5-.5-.5-.7-.5h-.6a1.1 1.1 0 00-.8.4 3.4 3.4 0 00-1 2.5 5.9 5.9 0 001.2 3.1 13.4 13.4 0 005.2 4.6c1.9.8 2.7.9 3.6.7a3.1 3.1 0 002-1.4 2.5 2.5 0 00.2-1.4c-.1-.1-.3-.2-.6-.3z"
      />
    </svg>
  )
}

export const workshopLink = (id: string) => `${window.location.origin}/t/${encodeURIComponent(id)}`

/**
 * Share a tailor with a friend through the phone's own apps (prototype RecommendSheet). The tailor
 * gets a note in their chat with the person (M3 spec 1.5).
 */
export function RecommendSheet({ tailor, onClose }: { tailor: PublicTailor; onClose: () => void }) {
  const { t, lang } = useI18n()
  const s = useSession()
  const name = tailor.workshop_name || tailor.name
  const where = [tailor.city, tailor.country && countryName(tailor.country, lang)].filter(Boolean).join(', ')
  // The tailor is told once per sheet, when the person actually shares (prototype tell()); the
  // database keeps it to once per 6 hours. Only signed-in clients leave the note (spec 1.5).
  const canTell = s.status === 'in' && Boolean(s.profile?.is_client) && s.profile?.id !== tailor.id
  const told = useRef(false)
  const tell = () => {
    if (!canTell || told.current) return
    told.current = true
    void recommendTailor(tailor.id).catch(() => {})
  }
  const text = fmt(t('rec.text'), { name, where: where ? fmt(t('rec.in'), { where }) : '', link: workshopLink(tailor.id) })
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <h2 className="serif h2">{fmt(t('rec.title'), { first: first(tailor.name) })}</h2>
        <p className="muted">
          {fmt(t('rec.body'), { name })}
          {canTell && ' ' + fmt(t('rec.told'), { first: first(tailor.name) })}
        </p>
        <div className="share-grid">
          <a className="share-btn" href={'https://wa.me/?text=' + encodeURIComponent(text)} target="_blank" rel="noreferrer" onClick={tell}>
            <WhatsAppMark size={26} />
            WhatsApp
          </a>
          <a className="share-btn" href={'sms:?&body=' + encodeURIComponent(text)} onClick={tell}>
            <Icon name="chat" size={24} />
            SMS
          </a>
          <button
            className="share-btn"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text)
                tell()
                toast(t('toast.copied'))
              } catch {
                toast(t('toast.copyFail'))
              }
            }}
          >
            <Icon name="clip" size={24} />
            {t('rec.copy')}
          </button>
          {'share' in navigator && (
            <button
              className="share-btn"
              onClick={async () => {
                try {
                  await navigator.share({ title: name, text })
                  tell()
                } catch {
                  // The person closed the share menu.
                }
              }}
            >
              <Icon name="share" size={24} />
              {t('rec.more')}
            </button>
          )}
        </div>
      </div>
    </Sheet>
  )
}
