import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { mediaUrl, type Piece } from '../lib/catalogue'
import { Icon, type IconName } from './Icon'
import { warm } from './chrome'

/** Catalogue building blocks ported from the prototype (CoverImg, Swatch, PhotoButton, Loading, TabBar, ImageViewer), AD-39. */

/** A wide photo fills the cover; a logo or square picture sits whole in the middle. */
export function CoverImg({ src, alt }: { src: string; alt: string }) {
  const [fit, setFit] = useState<'cover' | 'contain'>('cover')
  return (
    <img
      className={'cover-img ' + fit}
      src={src}
      alt={alt}
      onLoad={(e) => {
        const i = e.currentTarget
        setFit(i.naturalWidth / Math.max(1, i.naturalHeight) < 1.6 ? 'contain' : 'cover')
      }}
    />
  )
}

export function Swatch({ piece }: { piece: Pick<Piece, 'name' | 'tone' | 'front'> }) {
  if (piece.front) return <img className="swatch" src={mediaUrl(piece.front)} alt={piece.name} />
  return (
    <div className="swatch woven" style={{ backgroundColor: warm(piece.tone) }} role="img" aria-label={piece.name}>
      <span className="serif">{piece.name[0]}</span>
    </div>
  )
}

export function PhotoButton({ label, onPick, busy }: { label: string; onPick: (file: File) => void; busy: boolean }) {
  const { t } = useI18n()
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className="chip" onClick={() => input.current?.click()} disabled={busy}>
        <Icon name="camera" size={15} /> {busy ? t('photo.uploading') : label}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) onPick(f)
        }}
      />
    </>
  )
}

export function Loading({ text }: { text?: string }) {
  const { t } = useI18n()
  return (
    <div className="loading">
      <span className="spinner" />
      <span>{text ?? t('common.loading')}</span>
    </div>
  )
}

export interface TabItem<T extends string> {
  id: T
  label: string
  icon: IconName
  badge?: number
  avatar?: string
}

export function TabBar<T extends string>({ items, active, onPick }: { items: TabItem<T>[]; active: T; onPick: (id: T) => void }) {
  return (
    <nav className="tabbar">
      {items.map((item) => (
        <button key={item.id} className={'tab' + (item.id === active ? ' on' : '')} onClick={() => onPick(item.id)}>
          <span className="tab-icon">
            {item.avatar ? <img className="tab-avatar" src={item.avatar} alt="" /> : <Icon name={item.icon} size={22} />}
            {item.badge ? <em className="badge">{item.badge}</em> : null}
          </span>
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  )
}

/**
 * Photos side by side that swipe (front and back, FB-T6), using CSS scroll-snap. With one photo it
 * is a plain picture. Dots show which one is in view.
 */
export function Gallery({
  photos,
  alt,
  className,
  onOpen,
}: {
  photos: { src: string; label: string }[]
  alt: string
  className?: string
  onOpen?: (index: number) => void
}) {
  const [index, setIndex] = useState(0)
  const track = useRef<HTMLDivElement>(null)
  return (
    <div className={'gallery ' + (className ?? '')}>
      <div
        className="gallery-track"
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget
          setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)))
        }}
      >
        {photos.map((p, i) => (
          <img
            key={p.src}
            src={p.src}
            alt={`${alt} · ${p.label}`}
            onClick={onOpen ? (e) => (e.stopPropagation(), onOpen(i)) : undefined}
          />
        ))}
      </div>
      {photos.length > 1 && (
        <div className="gallery-dots">
          {photos.map((p, i) => (
            <button
              key={p.src}
              className={i === index ? 'on' : ''}
              aria-label={p.label}
              onClick={(e) => {
                e.stopPropagation()
                track.current?.scrollTo({ left: i * track.current.clientWidth, behavior: 'smooth' })
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** Full-screen photos, like opening a WhatsApp status. Escape or the close button closes it. */
export function ImageViewer({
  photos,
  start = 0,
  title,
  note,
  onClose,
}: {
  photos: { src: string; label: string }[]
  start?: number
  title: string
  note?: string
  onClose: () => void
}) {
  const { t } = useI18n()
  const ordered = [...photos.slice(start), ...photos.slice(0, start)]
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="viewer fade-in" role="dialog" aria-label={title} onClick={onClose}>
      <div className="viewer-bar">
        <span>
          <b>{title}</b>
          {note && <small>{note}</small>}
        </span>
        <button className="icon-btn light" onClick={onClose} aria-label={t('common.close')}>
          <Icon name="close" />
        </button>
      </div>
      {ordered.length === 1 ? (
        <img src={ordered[0].src} alt={title} onClick={(e) => e.stopPropagation()} />
      ) : (
        <Gallery photos={ordered} alt={title} className="in-viewer" onOpen={() => {}} />
      )}
    </div>
  )
}
