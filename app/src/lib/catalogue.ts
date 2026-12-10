/**
 * M2 catalogue: tailors, pieces, sizes, photos and search. Reads and writes go straight to
 * Supabase under RLS (spec §2.2); only photo uploads go through the Worker (/api/upload).
 */
import { ApiError } from './api'
import { continentOf } from './continents'
import { storedNamesFor } from './labels'
import { countryByCode, COUNTRIES } from './stitchData'
import { supabase } from './supabase'
import type { Size } from './sizeChart'

export type Shelf = 'make' | 'ready' | 'material'
export const SHELVES: Shelf[] = ['make', 'ready', 'material']
export type PriceUnit = 'yard' | 'metre' | 'piece'

export interface PublicTailor {
  id: string
  name: string
  workshop_name: string
  bio: string
  specialties: string[]
  country: string
  region: string
  city: string
  area: string
  tone: string
  avatar_key: string | null
  cover_key: string | null
  joined_at: string
  /** M6: sample account, tagged on its workshop (owner, 2026-12-10). */
  is_sample?: boolean
}

export interface Piece {
  id: string
  tailor_id: string
  shelf: Shelf
  garment_type: string | null
  name: string
  description: string
  price: number | null
  currency: string | null
  price_unit: PriceUnit | null
  size_chart: 'women' | 'men' | null
  tone: string
  created_at: string
  photo_front: string | null
  photo_back: string | null
  front: string | null
  back: string | null
  sizes: { size: Size; sold: boolean }[]
}

export interface GarmentType {
  id: string
  name_en: string
  name_fr: string
}

export const mediaUrl = (key: string | null | undefined) => (key ? `/media/${key}` : '')

const fail = (error: unknown) => {
  if (error) throw new ApiError('server_error')
}

const PIECE_COLUMNS =
  'id, tailor_id, shelf, garment_type, name, description, price, currency, price_unit, size_chart, tone, created_at, ' +
  'photo_front, photo_back, front:files!photo_front(key), back:files!photo_back(key), piece_sizes(size, sold)'

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL']

interface PieceRow extends Omit<Piece, 'front' | 'back' | 'sizes'> {
  front: { key: string } | null
  back: { key: string } | null
  piece_sizes: { size: Size; sold: boolean }[] | null
}
const toPiece = (r: PieceRow): Piece => ({
  ...r,
  front: r.front?.key ?? null,
  back: r.back?.key ?? null,
  sizes: [...(r.piece_sizes ?? [])].sort((a, b) => SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size)),
})

export async function fetchTailors(): Promise<PublicTailor[]> {
  const { data, error } = await supabase.from('public_tailors').select('*').order('joined_at', { ascending: false }).limit(1000)
  fail(error)
  return (data ?? []) as PublicTailor[]
}

export async function fetchTailor(id: string): Promise<PublicTailor | null> {
  const { data, error } = await supabase.from('public_tailors').select('*').eq('id', id).maybeSingle()
  fail(error)
  return (data as PublicTailor) ?? null
}

/** Active pieces of one tailor, newest first. */
export async function fetchPieces(tailorId: string): Promise<Piece[]> {
  const { data, error } = await supabase
    .from('pieces')
    .select(PIECE_COLUMNS)
    .eq('tailor_id', tailorId)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
  fail(error)
  return ((data ?? []) as unknown as PieceRow[]).map(toPiece)
}

/** Up to four newest pieces per tailor, for the tailor cards. */
export async function fetchPreviews(): Promise<Map<string, Piece[]>> {
  const { data, error } = await supabase
    .from('pieces')
    .select(PIECE_COLUMNS)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1000)
  fail(error)
  const out = new Map<string, Piece[]>()
  for (const p of ((data ?? []) as unknown as PieceRow[]).map(toPiece)) {
    const list = out.get(p.tailor_id) ?? []
    if (list.length < 4) out.set(p.tailor_id, [...list, p])
  }
  return out
}

export async function fetchPiecesByIds(ids: string[]): Promise<Piece[]> {
  if (ids.length === 0) return []
  const { data, error } = await supabase.from('pieces').select(PIECE_COLUMNS).in('id', ids).eq('status', 'active')
  fail(error)
  return ((data ?? []) as unknown as PieceRow[]).map(toPiece)
}

export async function fetchGarmentTypes(): Promise<GarmentType[]> {
  const { data, error } = await supabase.from('garment_types').select('id, name_en, name_fr').order('sort')
  fail(error)
  return (data ?? []) as GarmentType[]
}

export interface PieceInput {
  id: string | null
  shelf: Shelf
  garment_type: string | null
  name: string
  description: string
  price: number | null
  currency: string | null
  price_unit: PriceUnit | null
  size_chart: 'women' | 'men' | null
  photo_front: string | null
  photo_back: string | null
  sizes: Size[]
  sold: Size[]
}

export async function savePiece(p: PieceInput): Promise<string> {
  const { data, error } = await supabase.rpc('save_piece', {
    p_id: p.id,
    p_shelf: p.shelf,
    p_garment_type: p.garment_type,
    p_name: p.name,
    p_description: p.description,
    p_price: p.price,
    p_currency: p.currency,
    p_price_unit: p.price_unit,
    p_size_chart: p.size_chart,
    p_photo_front: p.photo_front,
    p_photo_back: p.photo_back,
    p_sizes: p.sizes,
    p_sold: p.sold,
  })
  fail(error)
  return data as string
}

export async function removePiece(id: string): Promise<void> {
  const { error } = await supabase.from('pieces').update({ status: 'removed' }).eq('id', id)
  fail(error)
}

export async function suggestType(text: string): Promise<void> {
  const { error } = await supabase.from('type_suggestions').insert({ text })
  fail(error)
}

/** A tailor's number, for signed-in people only (owner answer Q2). */
export async function tailorPhone(id: string): Promise<string> {
  const { data, error } = await supabase.rpc('tailor_phone', { p_tailor: id })
  fail(error)
  return (data as string | null) ?? ''
}

/** Search (owner answer Q8): also matches country names, in English and French, and translated region and specialty names. */
export async function searchCatalogue(q: string): Promise<{ pieceIds: string[]; tailorIds: string[] }> {
  const needle = fold(q.trim())
  const countries = needle.length >= 2 ? COUNTRIES.filter((c) => countryNames(c).some((n) => fold(n).includes(needle))).map((c) => c.code) : []
  // Translated region and specialty names ("North-West", "Mariage") also search the stored ones.
  const terms = [q, ...storedNamesFor(needle, fold)]
  const results = await Promise.all(
    terms.map((term, i) => supabase.rpc('search_catalogue', { q: term, p_countries: i === 0 ? countries : [] })),
  )
  const seen = new Set<string>()
  const rows: { kind: 'piece' | 'tailor'; id: string }[] = []
  for (const { data, error } of results) {
    fail(error)
    for (const r of (data ?? []) as { kind: 'piece' | 'tailor'; id: string }[]) {
      if (seen.has(r.kind + r.id)) continue
      seen.add(r.kind + r.id)
      rows.push(r)
    }
  }
  return {
    pieceIds: rows.filter((r) => r.kind === 'piece').map((r) => r.id),
    tailorIds: rows.filter((r) => r.kind === 'tailor').map((r) => r.id),
  }
}

let frenchNames: Intl.DisplayNames | null | undefined
/** A country's English name and, where the browser knows it, its French one (Cameroon / Cameroun). */
function countryNames(c: { code: string; name: string }): string[] {
  if (frenchNames === undefined) {
    try {
      frenchNames = new Intl.DisplayNames(['fr'], { type: 'region' })
    } catch {
      frenchNames = null
    }
  }
  const fr = frenchNames?.of(c.code)
  return fr && fr !== c.code ? [c.name, fr] : [c.name]
}

/** Lower case without accents (é → e), as the database search does. */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/** "15 000 FCFA": whole number, spaced thousands, the shop currency's symbol. */
export function formatPrice(price: number | null, currency: string | null, country?: string | null): string {
  if (price === null) return ''
  const grouped = String(price).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  const symbol = COUNTRIES.find((c) => c.currency === currency && (!country || c.code === country))?.symbol
    ?? COUNTRIES.find((c) => c.currency === currency)?.symbol
    ?? currency
    ?? ''
  return `${grouped} ${symbol}`.trim()
}

export const currencyOf = (country: string | null | undefined) => countryByCode(country)?.currency ?? null
export const symbolOf = (country: string | null | undefined) => countryByCode(country)?.symbol ?? ''

/**
 * Closeness of a tailor to the viewer (FB-C1): 0 same city, 1 same country, 2 same continent,
 * 3 elsewhere.
 */
export function closeness(me: { country: string | null; city: string }, t: { country: string; city: string }): 0 | 1 | 2 | 3 {
  if (me.country && t.country === me.country) return me.city && fold(t.city) === fold(me.city) ? 0 : 1
  const a = continentOf(me.country)
  return a && a === continentOf(t.country) ? 2 : 3
}

/** "Akwa, Douala": the short place line of a tailor card (prototype: area, city). */
export const shortPlace = (t: { area: string; city: string }) => [t.area, t.city].filter(Boolean).join(', ')

/** Visitors see tailors in a random order, new each visit (owner answer Q8). */
export function shuffle<T>(list: T[], random = Math.random): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// ---------- photos ----------

/** Resizes to at most `max` px and re-encodes as JPEG 0.85 (prototype compressImage); drops location data. */
export async function compressImage(file: Blob, max = 1600): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new ApiError('not_an_image'))), 'image/jpeg', 0.85),
  )
}

/** Uploads one photo through the Worker. Returns the file id and key. */
export async function uploadImage(blob: Blob, accessToken: string): Promise<{ id: string; key: string }> {
  let res: Response
  try {
    res = await fetch('/api/upload', {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': blob.type || 'image/jpeg' },
      body: blob,
    })
  } catch {
    throw new ApiError('network')
  }
  const data = (await res.json().catch(() => null)) as { id?: string; key?: string; error?: string } | null
  if (!res.ok || !data?.id || !data.key) throw new ApiError(data?.error || 'server_error')
  return { id: data.id, key: data.key }
}

/** Resize, then upload. */
export async function uploadPhoto(file: File, max: number, accessToken: string) {
  let blob: Blob
  try {
    blob = await compressImage(file, max)
  } catch {
    throw new ApiError('not_an_image')
  }
  return uploadImage(blob, accessToken)
}
