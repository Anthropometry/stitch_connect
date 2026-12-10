import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import type { MessageKey } from '../../i18n/en'
import { errorText } from '../../lib/api'
import {
  closeness,
  fetchPiecesByIds,
  fetchPreviews,
  fetchTailors,
  type Piece,
  type PublicTailor,
  searchCatalogue,
  shortPlace,
  shuffle,
} from '../../lib/catalogue'
import { continentOf } from '../../lib/continents'
import { useSession } from '../../lib/session'
import { SPECIALTIES } from '../../lib/stitchData'
import { countryName } from '../../ui/fields'
import { specialtyName } from '../../lib/labels'
import { Avatar, fmt, toast } from '../../ui/chrome'
import { Loading, Swatch } from '../../ui/catalogue'
import { Icon } from '../../ui/Icon'
import { mediaUrl } from '../../lib/catalogue'
import { PieceCard, PieceSheet } from '../workshop/Workshop'
import { SampleTag } from '../moderation/Moderation'

/**
 * Find a tailor (prototype Tailors) with the M2 changes: ranking city → country → continent →
 * elsewhere with labels (D7), visitors in random order (owner answer Q8), search that also matches
 * places, and browsing without an account (D8).
 */
type Near = 'any' | 'city' | 'country' | 'continent'
const LIMIT: Record<Near, number> = { any: 3, continent: 2, country: 1, city: 0 }
const WEEK = 7 * 24 * 3600 * 1000
/** A card shows at most two specialties, the chosen style first, then "+N" (owner, 2026-12-10: cards looked crowded). */
const CARD_TAGS = 2
const cardTags = (list: string[], style: string) => {
  const sorted = style && list.includes(style) ? [style, ...list.filter((x) => x !== style)] : list
  return { tags: sorted.slice(0, CARD_TAGS), more: Math.max(0, sorted.length - CARD_TAGS) }
}

export function Tailors() {
  const { t, lang } = useI18n()
  const [, navigate] = useLocation()
  const s = useSession()
  const me = s.status === 'in' ? s.profile : null
  const [tailors, setTailors] = useState<PublicTailor[] | null>(null)
  const [previews, setPreviews] = useState<Map<string, Piece[]>>(new Map())
  const [near, setNear] = useState<Near>('any')
  const [style, setStyle] = useState('')
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ q: string; pieces: Piece[]; tailors: PublicTailor[] } | null>(null)
  const [now] = useState(() => Date.now())
  const [open, setOpen] = useState<Piece | null>(null)
  const term = query.trim()

  useEffect(() => {
    let live = true
    Promise.all([fetchTailors(), fetchPreviews()])
      .then(([list, strips]) => {
        if (!live) return
        // Visitors get a new random order each visit; signed-in people are ranked below.
        setTailors(me ? list : shuffle(list))
        setPreviews(strips)
      })
      .catch((e) => {
        if (!live) return
        setTailors([])
        toast(errorText(e, t))
      })
    return () => {
      live = false
    }
    // Loaded once per visit to the screen (D11).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (term.length < 2) return
    let live = true
    const timer = setTimeout(() => {
      searchCatalogue(term)
        .then(async (r) => {
          const pieces = await fetchPiecesByIds(r.pieceIds)
          const byId = new Map((tailors ?? []).map((x) => [x.id, x]))
          if (live)
            setFound({
              q: term,
              pieces: r.pieceIds.map((id) => pieces.find((p) => p.id === id)).filter((p): p is Piece => Boolean(p)),
              tailors: r.tailorIds.map((id) => byId.get(id)).filter((x): x is PublicTailor => Boolean(x)),
            })
        })
        .catch((e) => live && toast(errorText(e, t)))
    }, 300)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [term, tailors, t])

  const byId = useMemo(() => new Map((tailors ?? []).map((x) => [x.id, x])), [tailors])
  const rank = (x: PublicTailor) => (me ? closeness(me, x) : 3)
  const shown = (tailors ?? [])
    .filter((x) => x.id !== me?.id)
    .filter((x) => rank(x) <= LIMIT[near])
    .filter((x) => !style || x.specialties.includes(style))
  if (me) shown.sort((a, b) => rank(a) - rank(b))

  const myCountry = me?.country ? countryName(me.country, lang) : ''
  const continent = continentOf(me?.country)
  const sectionLabel = (r: number) =>
    r === 0
      ? fmt(t('find.in'), { place: me!.city })
      : r === 1
        ? fmt(t('find.in'), { place: myCountry })
        : r === 2 && continent
          ? fmt(t('find.in'), { place: t(`continent.${continent}` as MessageKey) })
          : t('find.elsewhere')
  const tagLine = (list: string[]) => {
    const { tags, more } = cardTags(list, style)
    return tags.map((s) => specialtyName(s, lang)).join(', ') + (more ? ` +${more}` : '')
  }
  const isNew = (x: PublicTailor) => now - new Date(x.joined_at).getTime() < WEEK

  return (
    <div className="page wide fade-in">
      <div className="pad home-head">
        <div>
          {me && <p className="muted small">{fmt(t('find.hi'), { name: me.name.trim().split(/\s+/)[0] })}</p>}
          <h1 className="serif h1 top">{t('find.title')}</h1>
        </div>
        {!me && (
          <Link href="/sign-in" className="link">
            {t('welcome.signIn')}
          </Link>
        )}
      </div>
      <div className="pad">
        <label className="search">
          <Icon name="search" size={18} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('find.search')} enterKeyHint="search" />
          {query && (
            <button className="clear" onClick={() => setQuery('')} aria-label={t('find.clear')}>
              <Icon name="close" size={16} />
            </button>
          )}
        </label>
        {term.length < 2 && (
          <div className="filters">
            {me && (
              <span className="select-wrap small">
                <Icon name="pin" size={15} />
                <select value={near} onChange={(e) => setNear(e.target.value as Near)} aria-label={t('find.where')}>
                  <option value="any">{t('find.anywhere')}</option>
                  {me.city && <option value="city">{fmt(t('find.in'), { place: me.city })}</option>}
                  {myCountry && <option value="country">{fmt(t('find.in'), { place: myCountry })}</option>}
                  {continent && (
                    <option value="continent">{fmt(t('find.in'), { place: t(`continent.${continent}` as MessageKey) })}</option>
                  )}
                </select>
                <Icon name="down" size={14} />
              </span>
            )}
            <span className="select-wrap small">
              <Icon name="filter" size={15} />
              <select value={style} onChange={(e) => setStyle(e.target.value)} aria-label={t('find.style')}>
                <option value="">{t('find.allStyles')}</option>
                {SPECIALTIES.map((x) => (
                  <option key={x} value={x}>
                    {specialtyName(x, lang)}
                  </option>
                ))}
              </select>
              <Icon name="down" size={14} />
            </span>
          </div>
        )}
      </div>
      {term.length >= 2 ? (
        <div className="pad results">
          {!found || found.q !== term ? (
            <Loading text={t('find.searching')} />
          ) : (
            <>
              <p className="kicker spaced">
                {found.pieces.length === 1
                  ? fmt(t('find.piece'), { q: found.q })
                  : found.pieces.length
                    ? fmt(t('find.pieces'), { n: found.pieces.length, q: found.q })
                    : fmt(t('find.noPieces'), { q: found.q })}
              </p>
              {found.pieces.length > 0 && (
                <div className="grid">
                  {found.pieces.map((p) => (
                    <PieceCard key={p.id} piece={p} by={byId.get(p.tailor_id)} onOpen={() => setOpen(p)} />
                  ))}
                </div>
              )}
              {found.tailors.length > 0 && (
                <>
                  <p className="kicker spaced">{t('find.tailors')}</p>
                  <div className="list">
                    {found.tailors.map((x) => (
                      <button key={x.id} className="row" onClick={() => navigate(`/t/${x.id}`)}>
                        <Avatar name={x.name} tone={x.tone} photo={mediaUrl(x.avatar_key)} size={44} />
                        <span className="row-text">
                          <b>{x.workshop_name || x.name}</b>
                          <small>{[tagLine(x.specialties), shortPlace(x)].filter(Boolean).join(' · ') || x.name}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {!found.pieces.length && !found.tailors.length && <p className="muted">{t('find.noResults')}</p>}
            </>
          )}
        </div>
      ) : (
        <div className="pad tailor-list">
          {tailors === null && <Loading text={t('find.finding')} />}
          {shown.map((x, i) => (
            <div key={x.id} style={{ display: 'contents' }}>
              {me && (i === 0 || rank(shown[i - 1]) !== rank(x)) && <p className="kicker spaced section">{sectionLabel(rank(x))}</p>}
              <button className="tailor-card" onClick={() => navigate(`/t/${x.id}`)}>
                <span className="tailor-top">
                  <Avatar name={x.name} tone={x.tone} photo={mediaUrl(x.avatar_key)} size={52} />
                  <span className="card-id">
                    <b className="serif card-name">
                      <span>{x.workshop_name || x.name}</span>
                      {isNew(x) && <em className="new-tag">{t('find.new')}</em>}
                      {x.is_sample && <SampleTag />}
                    </b>
                    {shortPlace(x) && (
                      <span className="card-place">
                        <Icon name="pin" size={13} />
                        <span>{shortPlace(x)}</span>
                        {me && rank(x) === 0 && <em className="near">{t('find.nearYou')}</em>}
                      </span>
                    )}
                  </span>
                </span>
                {x.specialties.length > 0 && <CardTags list={x.specialties} style={style} />}
                {(previews.get(x.id) ?? []).length > 0 ? (
                  <span className="strip">
                    {previews.get(x.id)!.map((p) => (
                      <Swatch key={p.id} piece={p} />
                    ))}
                  </span>
                ) : (
                  <span className="card-empty">
                    <Icon name="chat" size={16} />
                    {t('find.settingUp')}
                  </span>
                )}
              </button>
            </div>
          ))}
          {tailors && shown.length === 0 && <p className="muted">{near !== 'any' || style ? t('find.noMatch') : t('find.none')}</p>}
        </div>
      )}
      {open && byId.get(open.tailor_id) && (
        <PieceSheet piece={open} tailor={byId.get(open.tailor_id)!} owner={false} onClose={() => setOpen(null)} />
      )}
    </div>
  )
}

function CardTags({ list, style }: { list: string[]; style: string }) {
  const { lang } = useI18n()
  const { tags, more } = cardTags(list, style)
  return (
    <span className="card-tags">
      {tags.map((s) => (
        <span key={s}>{specialtyName(s, lang)}</span>
      ))}
      {more > 0 && <span className="more">+{more}</span>}
    </span>
  )
}
