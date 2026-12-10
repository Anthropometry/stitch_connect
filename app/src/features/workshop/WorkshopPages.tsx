import { useCallback, useEffect, useState } from 'react'
import { Redirect, useLocation } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import { errorText } from '../../lib/api'
import { fetchPieces, fetchTailor, tailorPhone, type Piece, type PublicTailor, type Shelf } from '../../lib/catalogue'
import { useSession } from '../../lib/session'
import { TopBar, toast } from '../../ui/chrome'
import { Loading } from '../../ui/catalogue'
import { NotFound } from '../not-found/NotFound'
import { PieceForm, PieceSheet, WorkshopView } from './Workshop'

/** The tailor's own workshop (Workshop tab). Data loads when the screen opens (D11). */
export function OwnWorkshop() {
  const { t } = useI18n()
  const [, navigate] = useLocation()
  const s = useSession()
  const me = s.profile!
  const shop = s.tailor
  const [pieces, setPieces] = useState<Piece[] | null>(null)
  const [open, setOpen] = useState<Piece | null>(null)
  const [form, setForm] = useState<{ shelf: Shelf; piece?: Piece } | null>(null)

  const load = useCallback(
    () =>
      fetchPieces(me.id)
        .then(setPieces)
        .catch((e) => {
          setPieces([])
          toast(errorText(e, t))
        }),
    [me.id, t],
  )
  useEffect(() => {
    void load()
  }, [load])

  // Only tailors have a workshop; anyone else goes to Find a tailor.
  if (!shop) return <Redirect to="/tailors" replace />
  if (pieces === null)
    return (
      <div className="page">
        <Loading />
      </div>
    )

  // The tailor's own page shows what the public sees (owner, 2026-12-10): no personal name, no area.
  const tailor: PublicTailor = {
    id: me.id,
    name: shop.workshop_name || me.name,
    workshop_name: shop.workshop_name,
    bio: shop.bio,
    specialties: shop.specialties,
    country: shop.country,
    region: shop.region,
    city: shop.city,
    area: '',
    tone: me.tone,
    avatar_key: me.avatar_key,
    cover_key: shop.cover_key,
    joined_at: shop.created_at,
  }

  return (
    <>
      <WorkshopView
        tailor={tailor}
        pieces={pieces}
        owner
        onEdit={() => navigate('/profile')}
        onAdd={(shelf) => setForm({ shelf })}
        onOpen={setOpen}
      />
      {open && (
        <PieceSheet
          piece={open}
          tailor={tailor}
          owner
          onClose={() => setOpen(null)}
          onEdit={() => {
            setForm({ shelf: open.shelf, piece: open })
            setOpen(null)
          }}
          onRemoved={() => {
            setOpen(null)
            void load()
          }}
        />
      )}
      {form && (
        <PieceForm
          shelf={form.shelf}
          piece={form.piece}
          shopCountry={shop.country}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null)
            void load()
          }}
        />
      )}
    </>
  )
}

/** Another tailor's workshop at /t/<id>, for anyone, signed in or not (D9). */
export function TailorWorkshopPage({ id }: { id: string }) {
  const [, navigate] = useLocation()
  const s = useSession()
  const [data, setData] = useState<{ tailor: PublicTailor; pieces: Piece[] } | null | 'missing'>(null)
  const [phone, setPhone] = useState('')
  const [open, setOpen] = useState<Piece | null>(null)
  const signedIn = s.status === 'in'
  const mine = signedIn && s.profile?.id === id

  useEffect(() => {
    let live = true
    Promise.all([fetchTailor(id), fetchPieces(id)])
      .then(([tailor, pieces]) => live && setData(tailor ? { tailor, pieces } : 'missing'))
      .catch(() => live && setData('missing'))
    return () => {
      live = false
    }
  }, [id])

  useEffect(() => {
    if (!signedIn || mine) return
    let live = true
    tailorPhone(id)
      .then((p) => live && setPhone(p))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [id, signedIn, mine])

  const back = () => (window.history.length > 1 ? window.history.back() : navigate('/tailors'))

  if (data === 'missing') return <NotFound />
  if (!data)
    return (
      <div className="page">
        <TopBar onBack={back} />
        <Loading />
      </div>
    )
  return (
    <>
      <WorkshopView tailor={data.tailor} pieces={data.pieces} owner={false} phone={phone} onBack={back} onOpen={setOpen} />
      {open && <PieceSheet piece={open} tailor={data.tailor} owner={false} onClose={() => setOpen(null)} />}
    </>
  )
}
