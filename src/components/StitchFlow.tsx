'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { checkPhone, COUNTRIES as WORLD, countryByCode, SPECIALTIES } from '@/lib/stitchData'

/* =====================================================================
   Types
   ===================================================================== */

type Role = 'client' | 'tailor'
type Shelf = 'make' | 'ready'
type Account = {
  id: string
  role: Role
  name: string
  phone: string
  studio: string
  location: string
  craft: string
  bio: string
  tone: string
  language: string
  avatar: string
  cover: string
  phoneVerified: boolean
  hasPin: boolean
  country: string
  countryName: string
  region: string
  city: string
  area: string
  currency: string
  specialties: string[]
  gender: string
  walkIn: boolean
  createdAt?: string
}
type FileInfo = { id?: string; url: string; name: string; mimeType: string; size: number }
type Piece = {
  id: string
  tailorId: string
  shelf: Shelf
  name: string
  about: string
  price: string
  tone: string
  image: string | null
}
type TailorCard = Account & { pieces: Piece[]; pieceCount: number }
type Values = Record<string, number>
type Measurement = {
  id: string
  ownerId: string
  label: string
  source: 'camera' | 'upload' | 'manual' | 'tailor'
  height: number | null
  values: Values | null
  notes: string
  file: FileInfo | null
  addedBy: { id: string; name: string } | null
  method?: string
  createdAt: string
}
type MsgKind = 'text' | 'file' | 'voice' | 'measurement'
type Msg = {
  id: string
  clientId: string
  tailorId: string
  from: string
  kind: MsgKind
  text: string
  lang: string
  duration: number
  file: FileInfo | null
  measurement: Measurement | null
  piece: Piece | null
  system: string
  createdAt: string
}
type Thread = {
  other: Account
  last: { from: string; kind: MsgKind; text: string; createdAt: string }
  order?: string
}
type Order = { status: string; garments: string; deadline: string; updatedAt: string }
type Brief = {
  summary: string
  garments: string
  deadline: string
  deadlineText: string
  occasion: string
  fabric: string
  colours: string
  style: string
  size: string
  budget: string
  notes: string
  asks: string[]
  dates: { date: string; text: string }[]
  measurements: string[]
  files: string
  status: string
  origin: 'walk-in' | 'virtual'
  pieceId: string
  engine: 'ai' | 'rules'
  edited: string[]
  updatedAt: string | null
}
type ClientRow = {
  client: Account
  measurements: number
  lastAt: string
  brief: Brief
  piece: Piece | null
}
type FoundPiece = Piece & { tailor: Account }

/* =====================================================================
   Server calls
   ===================================================================== */

const TOKEN_KEY = 'stitch-token'
let authToken = ''

function loadToken() {
  try {
    authToken = localStorage.getItem(TOKEN_KEY) || ''
  } catch {
    authToken = ''
  }
  return authToken
}

function saveToken(token: string) {
  authToken = token
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {}
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function api<T = any>(op: string, body: Record<string, unknown> = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api/stitch', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-stitch-token': authToken },
      body: JSON.stringify({ op, ...body }),
      cache: 'no-store',
    })
  } catch {
    throw new Error('No connection. Check your internet and try again.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok || !data || data.error) {
    const error = new Error((data && data.error) || 'Something went wrong. Try again.')
    if (res.status === 401) window.dispatchEvent(new Event('stitch-signed-out'))
    throw error
  }
  return data as T
}

async function uploadBlob(blob: Blob, name: string): Promise<FileInfo> {
  const form = new FormData()
  form.append('file', blob, name)
  form.append('name', name)
  let res: Response
  try {
    res = await fetch('/api/stitch', {
      method: 'POST',
      headers: { 'x-stitch-token': authToken },
      body: form,
    })
  } catch {
    throw new Error('Upload failed. Check your connection.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok || !data || !data.file)
    throw new Error((data && data.error) || 'Upload failed. Try again.')
  return data.file as FileInfo
}

function toast(text: string) {
  window.dispatchEvent(new CustomEvent('stitch-toast', { detail: text }))
}

function usePoll(fn: () => Promise<void> | void, ms: number, deps: unknown[]) {
  const ref = useRef(fn)
  useEffect(() => {
    ref.current = fn
  })
  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const run = async () => {
      try {
        await ref.current()
      } catch {}
      if (live) timer = setTimeout(run, ms)
    }
    void run()
    return () => {
      live = false
      if (timer) clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

/* =====================================================================
   Read receipts (per device)
   ===================================================================== */

const SEEN_KEY = 'stitch-seen'

function seenMap(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}')
  } catch {
    return {}
  }
}

function markSeen(otherId: string, at: string) {
  try {
    const map = seenMap()
    if (!map[otherId] || map[otherId] < at) {
      map[otherId] = at
      localStorage.setItem(SEEN_KEY, JSON.stringify(map))
    }
  } catch {}
}

function unread(t: Thread, me: Account) {
  return t.last.from !== me.id && t.last.createdAt > (seenMap()[t.other.id] || '')
}

/* =====================================================================
   Languages and translation (runs in the user's browser)
   ===================================================================== */

const LANGS = [
  { code: 'en', label: 'English', name: 'English', voice: 'en-GB' },
  { code: 'fr', label: 'Français', name: 'French', voice: 'fr-FR' },
  { code: 'ar', label: 'العربية', name: 'Arabic', voice: 'ar-SA' },
  { code: 'sw', label: 'Kiswahili', name: 'Swahili', voice: 'sw-KE' },
  { code: 'pt', label: 'Português', name: 'Portuguese', voice: 'pt-PT' },
  { code: 'es', label: 'Español', name: 'Spanish', voice: 'es-ES' },
  { code: 'ha', label: 'Hausa', name: 'Hausa', voice: 'ha-NG' },
  { code: 'yo', label: 'Yorùbá', name: 'Yoruba', voice: 'yo-NG' },
  { code: 'ig', label: 'Igbo', name: 'Igbo', voice: 'ig-NG' },
  { code: 'am', label: 'አማርኛ', name: 'Amharic', voice: 'am-ET' },
  { code: 'zh', label: '中文', name: 'Chinese', voice: 'zh-CN' },
  { code: 'de', label: 'Deutsch', name: 'German', voice: 'de-DE' },
]

const langInfo = (code: string) => LANGS.find((l) => l.code === code) || LANGS[0]

function guessLang() {
  const code = (typeof navigator !== 'undefined' ? navigator.language : 'en')
    .slice(0, 2)
    .toLowerCase()
  return LANGS.some((l) => l.code === code) ? code : 'en'
}

const TR_KEY = 'stitch-translations'
const trCache = new Map<string, string>()
let trLoaded = false

function cacheGet(key: string) {
  if (!trLoaded) {
    trLoaded = true
    try {
      const saved = JSON.parse(localStorage.getItem(TR_KEY) || '[]') as [string, string][]
      saved.forEach(([k, v]) => trCache.set(k, v))
    } catch {}
  }
  return trCache.get(key)
}

function cacheSet(key: string, value: string) {
  trCache.set(key, value)
  try {
    localStorage.setItem(TR_KEY, JSON.stringify([...trCache.entries()].slice(-400)))
  } catch {}
}

function decodeEntities(text: string) {
  const el = document.createElement('textarea')
  el.innerHTML = text
  return el.value
}

function chunks(text: string, size: number) {
  if (text.length <= size) return [text]
  const parts = text.match(/[^.!?\n]+[.!?\n]*/g) || [text]
  const out: string[] = []
  let current = ''
  for (const part of parts) {
    if ((current + part).length > size && current) {
      out.push(current)
      current = ''
    }
    current += part
  }
  if (current) out.push(current)
  return out.map((p) => p.slice(0, size))
}

async function translateText(text: string, from: string, to: string): Promise<string> {
  if (!text.trim() || from === to) return text
  const key = from + '|' + to + '|' + text
  const cached = cacheGet(key)
  if (cached) return cached

  let out = ''
  // 1. On-device translation where the browser has it (recent Chrome).
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const T = (globalThis as any).Translator
    if (T && T.availability) {
      const status = await T.availability({ sourceLanguage: from, targetLanguage: to })
      if (status === 'available') {
        const translator = await T.create({ sourceLanguage: from, targetLanguage: to })
        out = await translator.translate(text)
        if (translator.destroy) translator.destroy()
      }
    }
  } catch {
    out = ''
  }
  // 2. Free MyMemory translation service.
  if (!out) {
    const done: string[] = []
    for (const part of chunks(text, 450)) {
      const url =
        'https://api.mymemory.translated.net/get?q=' +
        encodeURIComponent(part) +
        '&langpair=' +
        from +
        '|' +
        to
      const res = await fetch(url)
      const data = await res.json()
      const result = data && data.responseData && data.responseData.translatedText
      const okStatus = String(data && data.responseStatus) === '200'
      if (!result || !okStatus || /MYMEMORY WARNING|INVALID LANGUAGE|QUERY LENGTH/i.test(result))
        throw new Error('translate failed')
      done.push(decodeEntities(result))
    }
    out = done.join(' ')
  }
  cacheSet(key, out)
  return out
}

function useTranslated(text: string, from: string, to: string, on: boolean) {
  const [state, setState] = useState<{
    text: string
    status: 'idle' | 'loading' | 'done' | 'failed'
  }>({ text, status: 'idle' })
  useEffect(() => {
    if (!on || !text.trim() || from === to) {
      setState({ text, status: 'idle' })
      return
    }
    const cached = cacheGet(from + '|' + to + '|' + text)
    if (cached) {
      setState({ text: cached, status: 'done' })
      return
    }
    let live = true
    setState({ text, status: 'loading' })
    translateText(text, from, to)
      .then((t) => live && setState({ text: t, status: 'done' }))
      .catch(() => live && setState({ text, status: 'failed' }))
    return () => {
      live = false
    }
  }, [text, from, to, on])
  return state
}

/* =====================================================================
   Helpers
   ===================================================================== */

const inFrame = () => {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

function deviceProblem(error: unknown, device: 'camera' | 'microphone') {
  const name = (error as { name?: string } | null)?.name || ''
  if ((name === 'NotAllowedError' || name === 'SecurityError') && inFrame()) {
    return (
      'The ' +
      device +
      ' is blocked inside the Figma preview. Open the app in its own tab to use it.'
    )
  }
  if (name === 'NotAllowedError')
    return 'Allow ' + device + ' access for this site in your browser, then try again.'
  if (name === 'NotFoundError') return 'No ' + device + ' was found on this device.'
  if (typeof navigator === 'undefined' || !navigator.mediaDevices)
    return 'This browser cannot use the ' + device + '. Try Chrome or Safari.'
  return 'Could not start the ' + device + '. Try again.'
}

function openOwnTab() {
  window.open(window.location.href, '_blank', 'noopener')
}

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function timeOf(iso: string) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

function sizeOf(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB'
  return (bytes / 1024 / 1024).toFixed(1) + ' MB'
}

function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

function initials(name: string) {
  return name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

const first = (name: string) => name.split(' ')[0]
const WARM: Record<string, string> = {
  '#245b50': '#5a3e33',
  '#2f4a5c': '#6e4b36',
  '#6b3550': '#7a4a3a',
  '#3f5a3a': '#8a6a48',
  '#5a3f6b': '#4b3329',
  '#4d4a57': '#866b4f',
  '#153f3a': '#39251f',
}
const warm = (c?: string) => WARM[(c || '').toLowerCase()] || c || '#5a3e33'
const titleOf = (a: Account) => (a.role === 'tailor' ? a.studio || a.name : a.name)

async function compressImage(file: File, max = 1600): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85))
    return blob || file
  } catch {
    return file
  }
}

/* ---------- measurement fields and PDF ---------- */

// Height is kept on its own; these are the other 23 measurements, in the order tailors take them.
// ratio = a typical adult value as a share of height, used only when the camera cannot see a part clearly.
type FieldGroup = 'Neck and shoulders' | 'Bust and torso' | 'Waist and hips' | 'Arms' | 'Legs'
const FIELDS: {
  key: string
  label: string
  ratio: number
  group: FieldGroup
  womenOnly?: boolean
}[] = [
  { key: 'neck', label: 'Neck girth', ratio: 0.215, group: 'Neck and shoulders' },
  { key: 'shoulderWidth', label: 'Shoulder width', ratio: 0.255, group: 'Neck and shoulders' },
  { key: 'shoulderLength', label: 'Shoulder length', ratio: 0.085, group: 'Neck and shoulders' },
  { key: 'bust', label: 'Bust girth', ratio: 0.545, group: 'Bust and torso' },
  {
    key: 'underBust',
    label: 'Under-bust girth',
    ratio: 0.47,
    group: 'Bust and torso',
    womenOnly: true,
  },
  {
    key: 'bustSpan',
    label: 'Bust point to bust point',
    ratio: 0.11,
    group: 'Bust and torso',
    womenOnly: true,
  },
  {
    key: 'shoulderToBust',
    label: 'Shoulder to bust point',
    ratio: 0.155,
    group: 'Bust and torso',
    womenOnly: true,
  },
  { key: 'frontLength', label: 'Front length', ratio: 0.265, group: 'Bust and torso' },
  { key: 'backLength', label: 'Back length', ratio: 0.245, group: 'Bust and torso' },
  { key: 'waist', label: 'Waist girth', ratio: 0.455, group: 'Waist and hips' },
  { key: 'highHip', label: 'High hip girth', ratio: 0.51, group: 'Waist and hips' },
  { key: 'hip', label: 'Hip girth', ratio: 0.565, group: 'Waist and hips' },
  { key: 'waistToHip', label: 'Waist to hip', ratio: 0.12, group: 'Waist and hips' },
  { key: 'armLength', label: 'Arm length', ratio: 0.355, group: 'Arms' },
  { key: 'upperArm', label: 'Upper arm girth', ratio: 0.175, group: 'Arms' },
  { key: 'wrist', label: 'Wrist girth', ratio: 0.095, group: 'Arms' },
  { key: 'inseam', label: 'Inseam', ratio: 0.45, group: 'Legs' },
  { key: 'outseam', label: 'Outseam', ratio: 0.6, group: 'Legs' },
  { key: 'thigh', label: 'Thigh girth', ratio: 0.32, group: 'Legs' },
  { key: 'knee', label: 'Knee girth', ratio: 0.215, group: 'Legs' },
  { key: 'calf', label: 'Calf girth', ratio: 0.21, group: 'Legs' },
  { key: 'waistToKnee', label: 'Waist to knee', ratio: 0.345, group: 'Legs' },
  { key: 'shoulderToKnee', label: 'Shoulder to knee', ratio: 0.53, group: 'Legs' },
]
const GROUPS: FieldGroup[] = [
  'Neck and shoulders',
  'Bust and torso',
  'Waist and hips',
  'Arms',
  'Legs',
]

// Women get all 24 measurements; men skip the three bust-point ones and "bust" reads "chest".
const fieldsFor = (gender?: string) => FIELDS.filter((f) => !(gender === 'male' && f.womenOnly))
const fieldLabel = (f: (typeof FIELDS)[number], gender?: string) =>
  f.key === 'bust'
    ? gender === 'male'
      ? 'Chest girth'
      : gender === 'female'
        ? 'Bust girth'
        : 'Bust / chest girth'
    : f.label
const groupLabel = (g: FieldGroup, gender?: string) =>
  g === 'Bust and torso' && gender === 'male' ? 'Chest and torso' : g

// Measurements saved before the full list used a few older names.
const LEGACY_KEYS: Record<string, string> = {
  shoulder: 'shoulderWidth',
  chest: 'bust',
  hips: 'hip',
  sleeve: 'armLength',
  back: 'backLength',
}
function normValues(v: Values | null | undefined): Values {
  const out: Values = {}
  if (!v) return out
  for (const [k, n] of Object.entries(v)) out[LEGACY_KEYS[k] || k] = n
  return out
}

function pdfText(s: string) {
  return s
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
}

function makePdf(lines: { text: string; size?: number; gap?: number }[]): Blob {
  let y = 790
  const body = lines
    .map((line) => {
      const out =
        'BT /F1 ' + (line.size || 11) + ' Tf 56 ' + y + ' Td (' + pdfText(line.text) + ') Tj ET'
      y -= line.gap || 20
      return out
    })
    .join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + body.length + ' >>\nstream\n' + body + '\nendstream',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((obj, i) => {
    offsets.push(pdf.length)
    pdf += i + 1 + ' 0 obj\n' + obj + '\nendobj\n'
  })
  const xref = pdf.length
  pdf += 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n'
  pdf += offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')
  pdf +=
    'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF'
  return new Blob([pdf], { type: 'application/pdf' })
}

function measurementPdf(opts: {
  name: string
  label: string
  height?: number | null
  values: Values
  method: string
  notes?: string
  gender?: string
}) {
  const lines: { text: string; size?: number; gap?: number }[] = [
    { text: 'Stitch Connect - ' + opts.label, size: 18, gap: 30 },
    { text: 'Client: ' + opts.name },
    { text: 'Date: ' + new Date().toLocaleDateString('en-GB') },
  ]
  if (opts.height) lines.push({ text: 'Height: ' + opts.height + ' cm' })
  lines.push({ text: '', gap: 8 })
  const values = normValues(opts.values)
  fieldsFor(opts.gender).forEach((f) => {
    if (values[f.key])
      lines.push({ text: fieldLabel(f, opts.gender) + ':  ' + values[f.key] + ' cm', gap: 19 })
  })
  if (opts.notes) {
    lines.push({ text: '', gap: 12 })
    lines.push({ text: 'Notes: ' + opts.notes.slice(0, 110) })
  }
  lines.push({ text: '', gap: 14 })
  lines.push({ text: opts.method, size: 9 })
  return makePdf(lines)
}

const fileSlug = (s: string) =>
  (s
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-') || 'measurements') + '.pdf'

/* =====================================================================
   Icons and small building blocks
   ===================================================================== */

type IconName =
  | 'back'
  | 'chat'
  | 'phone'
  | 'ruler'
  | 'needle'
  | 'plus'
  | 'clip'
  | 'send'
  | 'user'
  | 'search'
  | 'camera'
  | 'upload'
  | 'file'
  | 'check'
  | 'close'
  | 'inbox'
  | 'edit'
  | 'mic'
  | 'play'
  | 'pause'
  | 'trash'
  | 'globe'
  | 'people'
  | 'sound'
  | 'mute'
  | 'pen'
  | 'clock'
  | 'spark'
  | 'down'
  | 'share'
  | 'pin'
  | 'filter'
  | 'expand'

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    back: <path d="M15 5l-7 7 7 7" />,
    chat: <path d="M4 5h16v11H9l-5 4z" />,
    phone: (
      <path d="M6 3h3l2 5-2 1a11 11 0 006 6l1-2 5 2v3a2 2 0 01-2 2A17 17 0 014 5a2 2 0 012-2z" />
    ),
    ruler: (
      <>
        <rect x="3" y="8" width="18" height="8" rx="1.5" />
        <path d="M7 8v3M11 8v4M15 8v3M19 8v2" />
      </>
    ),
    needle: (
      <>
        <path d="M5 19L18 6" />
        <circle cx="19" cy="5" r="1.6" />
        <path d="M4 14c3 0 5 1 6 5" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    clip: <path d="M20 11l-8 8a5 5 0 01-7-7l8-8a3.5 3.5 0 015 5l-8 8a2 2 0 01-3-3l7-7" />,
    send: <path d="M4 12l16-8-6 16-3-6z" />,
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16l4.5 4.5" />
      </>
    ),
    camera: (
      <>
        <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
        <circle cx="12" cy="13" r="3.5" />
      </>
    ),
    upload: <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />,
    file: <path d="M6 3h8l4 4v14H6zM14 3v4h4" />,
    check: <path d="M5 12.5l4.5 4.5L19 7" />,
    down: <path d="M6 9l6 6 6-6" />,
    share: (
      <>
        <circle cx="18" cy="5.5" r="2.5" />
        <circle cx="6" cy="12" r="2.5" />
        <circle cx="18" cy="18.5" r="2.5" />
        <path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1" />
      </>
    ),
    pin: (
      <>
        <path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0113 0C18.5 14.8 12 21 12 21z" />
        <circle cx="12" cy="9.8" r="2.3" />
      </>
    ),
    filter: <path d="M4 6h16M7 12h10M10 18h4" />,
    expand: <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />,
    close: <path d="M6 6l12 12M18 6L6 18" />,
    inbox: <path d="M4 13l3-8h10l3 8v6H4zM4 13h5l1 2h4l1-2h5" />,
    edit: <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />,
    mic: (
      <>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0014 0M12 18v3" />
      </>
    ),
    play: <path d="M8 5l11 7-11 7z" />,
    pause: <path d="M8 5v14M16 5v14" />,
    trash: <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />,
    globe: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z" />
      </>
    ),
    people: (
      <>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M3 20c1-3.5 3.5-5.5 6-5.5s5 2 6 5.5" />
        <path d="M16 4.5a3.5 3.5 0 010 7M18 14.5c1.5.8 2.5 2.6 3 5.5" />
      </>
    ),
    sound: <path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11" />,
    mute: <path d="M4 9h4l5-4v14l-5-4H4zM17 9l4 6M21 9l-4 6" />,
    pen: <path d="M4 20l4-1 11-11-3-3L5 16zM14 6l3 3" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </>
    ),
    spark: (
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    ),
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

// Light version of the logo for use on top of photos (teal parts turned ivory).
const LOGO_LIGHT =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHAAAABwCAMAAADxPgR5AAAAkFBMVEXv4tjg0arztK6ysrHkz4rd0Jz//wCxsWr0t3l/f3+36bL/f3/f0JUA//+0amq0///U1H8A/wD/AP//vz/z7+sAAAD7+fT+/vzPu3nax4b7+vb8+fX59fD59O77+PT6+PPXw33y6ebYx4vaypH//7Dr59LXyZXYyIzZ2LbXypj//3/y2tPZyqfQvYDNy5nZypjgCmplAAAAMHRSTlMPGQUD+1kBAwQCBwKVAQMDBgEBBEIA/AT8+NGuTy+Qb/0V05ADDWuwDU8CDS37DDOvFIywAAAGlElEQVR42u2bZ3PbOBCGQVKSW9qV9ZJgk1gkqlj6///udlFI2ncXg00fMtFM4pEy5qMFtr0LRMCdX+I38H9eiHcFMm4kchSQUGmqftwHiIDx62u8G0UcBWQeEcWdgAEkr+qVjPntEb+Cf2QaGI/xGzFiB2upga9jdnEMMDW815SWd3lgAH/z/vE+5ngHC4mR82rW9FeGOBgphmcYIJ+R54BDUX+GSwEVLlXAGIFjMc4ShGEpRwzCpZkkT9G2mdh4zVIxJK+KIfkz1q5JPzJQO2niMRmQyoWzebvMxsJHICHdU7lw5SVd8P0bSBEiHIlOwBN42etHIPtqHndGOhKFk3279sFZWnVOE8MpzW2ek6kTUbjwRNzibBwKhVWB0iKdiJ8D8dlGANkALRAlW4i83tZ+JxsdgNY9Mi4O3t5T71MNrOgttg4kd59Hh3AuDjlU8LyOoot6fMKfZtBEq7KhfzA+nMFkYLuBGZzBK6Iw0hbGsQYW26hYQ901ATgVaB4V+wJu0TYM325dSObgvYXhNtqDZ1cV8Wki8EkbiBu4FMQLo3UfeCEgfXYkGzOzEMEkIIIwjxY1rSc9u/D6QHFYhW9vb/QtGpROsSHcXHTnw54eHUVfGuhaDNoxJDeizwtPr738tAn4FKhbUDh59OAwKgH8PrA6wTqiZV2VEGAsk6lxSDVCLRQ9aM+8A/z1FJhV1sDND/Uv7Lyo+4GJQG2NgOAQKed45C/R79qwwsM23K7WFI0uVVG4BIWsOeDIYXCzaa22bWIFx1V0ONIm4vTkbYEe+Aw8kIEsZeT7vjQo13P1NB3wyknmAA/vgKYEbuiPv5kVaLIaLem7Vh+pVPDr28NcFvomyM/GaS7IO+XbclTPri1soqFCWOowJC/FZkEg6v3KgTK3TpoeGj1KQJxfPaHOyRJ95DXdUjU8mexD+afBBYCJzZqeMjFai6oF+ksA0TSBgpJm+EZ5ujzbHicOFpBrZk1pFxuqF1QQt0XTAmEByU0uYoP8TGmasmbRVvdFgG1FpB6whnURRcWlbeOWAVZB3HWd9X4VLQzsDREoGr9Ds257jByXmdP4bRMTp/1sQF/g0x5tnJjpiEpctJ6rWn8qwPMPFXrqkOQu/Qq2b3ZDpwrCdRjUKUFJIqP7AmqsML/Gr6DOenIXNj39K/N6AFEMnSnYctVX3DJ5Apx9itFHsrv0+Mp/cfbBkB3UmPLRe2O78PknUewfSdzFpOgxST/+Of9wT1mxy23Jond1K/GzuYYKH0YoHOjSNG3qVeetjbjMCBp160091O3L7StcIW03tloECEIDfWryt4cbPcO0VXI3XeP/N1EDAY4R9VXldzid47mGCj8VjbBnEb764p02jvp3MnDFEn918O3gJFsWiNeSdTERqRRnbicL44BZa82lMB15lbqFxjQg+kqpkq46d2YvAcxbC69KyIU0G8LESW9MAOrVe+DYCLcHK/3TT4J/MhBfvILb42ejUxNqgWY6Rqhe3rc4xj98LR1Jlccu4z1noN/NYAzQPNrfKODFnGTMBgSxLoN3rXHywcL5gFwEPZYVN3joAVM7w+DBUHQFMdOSMq5SSYxcsQ/UQxMfb8pLSV3JWYABH3Cd4KpmpXvlgkalagt/6BXd2yHjxPElPzyXUrzoPM3DtpOdtnHaPD2qMAyjm4mVqYGPmEg9ib3qefCRQr2ywOqRS+JWzVOuug3IYOq81LQvz3CJ1LS59LiNkqalaUozJr5204dJwK7ONTxUCHlyQk0F+wfNw266OvEwRegKLL3JGl/nD3VJYM2rp6a/PgMbKFf6KxzbqX4+wzFCauVEA0e9jyV4fPDkQanekui35xbyjJMrfgBZR/R4DQn4jYGPHBBb3tTG/ZzEJfDt2ZrqOr2yWBXmLA8Oq4J9CAecBDkNFezIOVPTQ2+//8pAOrPc7xVO2NO3XYCznB+2YwyZBCqbogbq+vuYyCEnlsJNcMtW1KOtwBpoxdScJ6TviKTwE307gocmSafWXC8QCccLH+eexJcGmPb0aObNecqtin0iexI/UcCeyIe5JTffHOidLiccJa0v5Tj7TQVtpEUmGmiyS75zNm/4UKFO+a6AMo6BMs5THxxk6Mi+VK8bJioyU0j16d1y92l613VSbmmG394Z13m/oOoxxAja2LuJJwbW97ubqM+77gqkVmfUOdAk4MgLpuMutAYQ3xdIt2liwHte2YXs7sDszsD83kDEuwLhl79Y/vs/B/zk9Q/HrSOm3qvy0AAAAABJRU5ErkJggg=='

function Logo({ size = 44 }: { size?: number }) {
  return (
    <img
      className="logo-img"
      src="/brand/stitch-logo.png"
      alt="Stitch Connect"
      width={size}
      height={size}
    />
  )
}

function Avatar({
  account,
  size = 48,
}: {
  account: Pick<Account, 'name' | 'tone'> & { avatar?: string }
  size?: number
}) {
  if (account.avatar)
    return (
      <img
        className="avatar photo"
        src={account.avatar}
        alt={account.name}
        style={{ width: size, height: size }}
      />
    )
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, background: warm(account.tone), fontSize: size * 0.36 }}
    >
      {initials(account.name)}
    </span>
  )
}

// A wide photo fills the cover; a logo or square picture sits whole in the middle.
function CoverImg({ src, alt }: { src: string; alt: string }) {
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

function Swatch({ piece }: { piece: Piece }) {
  if (piece.image) return <img className="swatch" src={piece.image} alt={piece.name} />
  return (
    <div
      className="swatch woven"
      style={{ backgroundColor: warm(piece.tone) }}
      role="img"
      aria-label={piece.name}
    >
      <span className="serif">{piece.name[0]}</span>
    </div>
  )
}

function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <span className="sheet-grip" />
        {children}
      </div>
    </div>
  )
}

function TopBar({
  title,
  onBack,
  right,
  onTitle,
}: {
  title?: string
  onBack?: () => void
  right?: ReactNode
  onTitle?: () => void
}) {
  return (
    <header className="topbar">
      {onBack ? (
        <button className="icon-btn" onClick={onBack} aria-label="Back">
          <Icon name="back" />
        </button>
      ) : (
        <span style={{ width: 40 }} />
      )}
      {onTitle ? (
        <button className="topbar-title link-title" onClick={onTitle}>
          {title}
        </button>
      ) : (
        <span className="topbar-title">{title}</span>
      )}
      <span className="topbar-right">{right || <span style={{ width: 40 }} />}</span>
    </header>
  )
}

function TabBar<T extends string>({
  items,
  active,
  onPick,
}: {
  items: { id: T; label: string; icon: IconName; badge?: number; avatar?: Account }[]
  active: T
  onPick: (id: T) => void
}) {
  return (
    <nav className="tabbar">
      {items.map((item) => (
        <button
          key={item.id}
          className={'tab' + (item.id === active ? ' on' : '')}
          onClick={() => onPick(item.id)}
        >
          <span className="tab-icon">
            {item.avatar && item.avatar.avatar ? (
              <img className="tab-avatar" src={item.avatar.avatar} alt="" />
            ) : (
              <Icon name={item.icon} size={22} />
            )}
            {item.badge ? <em className="badge">{item.badge}</em> : null}
          </span>
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  )
}

function Loading({ text = 'Loading…' }: { text?: string }) {
  return (
    <div className="loading">
      <span className="spinner" />
      <span>{text}</span>
    </div>
  )
}

function LanguageSelect({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  return (
    <span className="lang-select">
      <Icon name="globe" size={18} />
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Language">
        {LANGS.map((l) => (
          <option key={l.code} value={l.code}>
            {l.label}
          </option>
        ))}
      </select>
    </span>
  )
}

/* =====================================================================
   Splash and sign up / sign in
   ===================================================================== */

function Splash() {
  return (
    <div className="splash">
      <div className="splash-mark">
        <Logo size={132} />
      </div>
    </div>
  )
}

/* ---------- welcome carousel and role symbols ---------- */

const SLIDES = [
  {
    src: '/carousel/carousel-1.jpg',
    tag: 'For tailors',
    line: 'Show the work your hands are proud of',
    alt: 'A tailor with a tape measure around her neck pinning a linen dress on a dress form',
  },
  {
    src: '/carousel/carousel-2.jpg',
    tag: 'Together',
    line: 'Measured with care, fitted in person',
    alt: 'A tailor with a tape measure around his neck measuring a smiling client at the shoulders',
  },
  {
    src: '/carousel/carousel-3.jpg',
    tag: 'For clients',
    line: 'Clothes that fit the way you live',
    alt: 'A client trying on a tailored tan blazer and brown trousers in front of a mirror',
  },
  {
    src: '/carousel/carousel-4.jpg',
    tag: 'Together',
    line: 'Choose the fabric side by side',
    alt: 'A tailor and a client laughing together while choosing kente and ankara fabric',
  },
  {
    src: '/carousel/carousel-5.jpg',
    tag: 'For clients',
    line: 'Find your tailor from anywhere',
    alt: 'A client on a sofa browsing tailors on his phone',
  },
]

function WelcomeCarousel() {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    SLIDES.forEach((s) => {
      const img = new Image()
      img.src = s.src
    })
  }, [])
  useEffect(() => {
    if (paused) return
    const t = setTimeout(() => setIndex((i) => (i + 1) % SLIDES.length), 4500)
    return () => clearTimeout(t)
  }, [index, paused])
  useEffect(() => {
    const onVis = () => setPaused(document.visibilityState !== 'visible')
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  const slide = SLIDES[index]
  return (
    <div
      className="welcome-photo"
      aria-roledescription="carousel"
      aria-label="Tailors and clients on Stitch Connect"
    >
      {SLIDES.map((s, i) => (
        <img
          key={s.src}
          src={s.src}
          alt={i === index ? s.alt : ''}
          aria-hidden={i !== index}
          className={'slide' + (i === index ? ' on' : '')}
        />
      ))}
      <div className="welcome-brand">
        <img className="logo-img" src={LOGO_LIGHT} alt="Stitch Connect" width={46} height={46} />
      </div>
      <div className="slide-caption" key={index} aria-live="polite">
        <span className="slide-tag">{slide.tag}</span>
        <span className="slide-line">{slide.line}</span>
      </div>
      <div className="slide-dots">
        {SLIDES.map((s, i) => (
          <button
            key={s.src}
            className={i === index ? 'on' : ''}
            onClick={() => setIndex(i)}
            aria-label={'Show photo ' + (i + 1)}
          />
        ))}
      </div>
    </div>
  )
}

function SewingMachine() {
  return (
    <svg viewBox="0 0 64 64" width="50" height="50" aria-hidden="true">
      <rect x="6" y="48" width="52" height="6" rx="2" fill="currentColor" />
      <path d="M18 14H48a6 6 0 016 6V48H40V30H26v8H12V20a6 6 0 016-6z" fill="currentColor" />
      <path d="M19 38v7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="13" y="44" width="12" height="2.5" rx="1" fill="currentColor" />
      <circle cx="47" cy="22" r="4" fill="none" stroke="#39251f" strokeWidth="2.2" />
      <rect x="28" y="6" width="9" height="5" rx="1.5" fill="currentColor" />
      <path d="M32.5 11v3" stroke="currentColor" strokeWidth="2.4" />
    </svg>
  )
}

function ClientFigure() {
  return (
    <svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
      <circle cx="32" cy="23" r="11" fill="currentColor" />
      <path d="M12 54c2-11 10-17 20-17s18 6 20 17z" fill="currentColor" />
    </svg>
  )
}

/* ---------- shared form pieces: phone, place, specialties, codes ---------- */

const SORTED_COUNTRIES = [...WORLD]
  .filter((c) => c.dial)
  .sort((a, b) => a.name.localeCompare(b.name))

function defaultCountry() {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region
    if (region && countryByCode(region)) return region
  } catch {}
  return 'GH'
}

// Phone number with a country picker for the dialling code. `country` is the ISO code, e.g. GH.
function PhoneField({
  label,
  country,
  onCountry,
  number,
  onNumber,
  hint,
  problem,
}: {
  label: string
  country: string
  onCountry: (code: string) => void
  number: string
  onNumber: (v: string) => void
  hint?: string
  problem?: string
}) {
  const c = countryByCode(country)
  const lengths = checkPhone(country, '').lengths
  const max = lengths.length ? Math.max(...lengths) : 12
  return (
    <label className={'field' + (problem ? ' invalid' : '')}>
      <span>{label}</span>
      <span className="phone-row">
        <span className="dial">
          <select
            value={country}
            onChange={(e) => onCountry(e.target.value)}
            aria-label="Country code"
          >
            {SORTED_COUNTRIES.map((x) => (
              <option key={x.code} value={x.code}>
                {x.name} (+{x.dial})
              </option>
            ))}
          </select>
          <b>+{c ? c.dial : ''}</b>
          <Icon name="down" size={14} />
        </span>
        <input
          value={number}
          onChange={(e) => {
            const v = e.target.value.replace(/[^\d\s()+-]/g, '')
            // Room for a leading 0 or a pasted country code, never longer than an international number.
            if (v.replace(/\D/g, '').length <= Math.min(15, max + (c ? c.dial.length : 0) + 2))
              onNumber(v)
          }}
          inputMode="tel"
          type="tel"
          placeholder="Phone number"
          autoComplete="tel-national"
          aria-invalid={Boolean(problem)}
        />
      </span>
      {problem ? (
        <small className="field-error">{problem}</small>
      ) : (
        hint && <small className="hint">{hint}</small>
      )}
    </label>
  )
}

const fullPhone = (country: string, number: string) => checkPhone(country, number).phone

type Place = { country: string; region: string; city: string; area: string }

function PlaceFields({
  role,
  value,
  onChange,
}: {
  role: Role
  value: Place
  onChange: (p: Place) => void
}) {
  const c = countryByCode(value.country)
  const tailor = role === 'tailor'
  return (
    <>
      <label className="field">
        <span>{tailor ? 'Country of your shop' : 'Country'}</span>
        <span className="select-wrap">
          <select
            value={value.country}
            onChange={(e) => onChange({ ...value, country: e.target.value, region: '' })}
          >
            <option value="">Choose a country</option>
            {SORTED_COUNTRIES.map((x) => (
              <option key={x.code} value={x.code}>
                {x.name}
              </option>
            ))}
          </select>
          <Icon name="down" size={16} />
        </span>
      </label>
      {c && c.regions.length > 0 && (
        <label className="field">
          <span>Region</span>
          <span className="select-wrap">
            <select
              value={value.region}
              onChange={(e) => onChange({ ...value, region: e.target.value })}
            >
              <option value="">Choose a region</option>
              {c.regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <Icon name="down" size={16} />
          </span>
        </label>
      )}
      <label className="field">
        <span>City or town</span>
        <input
          value={value.city}
          onChange={(e) => onChange({ ...value, city: e.target.value })}
          placeholder={tailor ? 'Where your shop is' : 'Accra'}
          autoComplete="address-level2"
        />
      </label>
      {tailor && (
        <label className="field">
          <span>
            Area <em className="optional">optional</em>
          </span>
          <input
            value={value.area}
            onChange={(e) => onChange({ ...value, area: e.target.value })}
            placeholder="Osu, Madina, Adum…"
          />
        </label>
      )}
    </>
  )
}

const placeProblem = (p: Place) => {
  const c = countryByCode(p.country)
  if (!c) return 'Choose your country.'
  if (c.regions.length && !p.region) return 'Choose your region.'
  if (!p.city.trim()) return 'Type your city or town.'
  return ''
}

// Dropdown with ticks. Tailors can pick up to five.
function SpecialtyPicker({
  value,
  onChange,
}: {
  value: string[]
  onChange: (v: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const toggle = (s: string) => {
    if (value.includes(s)) onChange(value.filter((x) => x !== s))
    else if (value.length < 5) onChange([...value, s])
    else toast('You can pick up to five.')
  }
  return (
    <div className="field">
      <span>What you specialise in</span>
      <button
        type="button"
        className={'dropdown' + (open ? ' open' : '')}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span className={value.length ? '' : 'placeholder'}>
          {value.length ? value.join(', ') : 'Choose up to five'}
        </span>
        <Icon name="down" size={16} />
      </button>
      {open && (
        <div className="dropdown-list" role="listbox" aria-multiselectable="true">
          {SPECIALTIES.map((s) => (
            <button
              type="button"
              key={s}
              role="option"
              aria-selected={value.includes(s)}
              className={value.includes(s) ? 'on' : ''}
              onClick={() => toggle(s)}
            >
              <span className="tick">{value.includes(s) && <Icon name="check" size={14} />}</span>
              {s}
            </button>
          ))}
          <button type="button" className="done" onClick={() => setOpen(false)}>
            Done
          </button>
        </div>
      )}
    </div>
  )
}

function GenderPicker({
  value,
  onChange,
  label = 'Measurements for',
}: {
  value: string
  onChange: (v: 'female' | 'male') => void
  label?: string
}) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="segment inline" role="radiogroup">
        <button
          type="button"
          role="radio"
          aria-checked={value === 'female'}
          className={value === 'female' ? 'on' : ''}
          onClick={() => onChange('female')}
        >
          Woman
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={value === 'male'}
          className={value === 'male' ? 'on' : ''}
          onClick={() => onChange('male')}
        >
          Man
        </button>
      </div>
      <small className="hint">Women and men have different sets of measurements.</small>
    </div>
  )
}

type CodeStart = { sent: 'whatsapp' | 'sms'; expiresIn?: number }

// Shows a number like +233 24 412 3456.
function prettyPhone(digits: string) {
  const d = digits.replace(/\D/g, '')
  const c = WORLD.filter((x) => x.dial && d.startsWith(x.dial)).sort(
    (a, b) => b.dial.length - a.dial.length,
  )[0]
  if (!c) return '+' + d
  const rest = d.slice(c.dial.length)
  const groups =
    rest.length > 7
      ? [rest.slice(0, rest.length - 7), rest.slice(-7, -4), rest.slice(-4)]
      : rest.length > 4
        ? [rest.slice(0, -4), rest.slice(-4)]
        : [rest]
  return '+' + c.dial + ' ' + groups.join(' ')
}

const RESEND_AFTER = 30

// Six boxes for the code sent on WhatsApp. Used for sign up, forgot PIN and a new number.
function CodeStep({
  phone,
  purpose,
  start,
  onBack,
  onResend,
  onProof,
}: {
  phone: string
  purpose: 'signup' | 'reset' | 'change'
  start: CodeStart
  onBack: () => void
  onResend: () => Promise<void>
  onProof: (proof: string) => Promise<void>
}) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sentAt, setSentAt] = useState(Date.now())
  const [now, setNow] = useState(Date.now())
  const inputRef = useRef<HTMLInputElement>(null)
  const tried = useRef('')
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    setSentAt(Date.now())
  }, [start])

  const check = async (value: string) => {
    if (value.length !== 6 || busy) return
    tried.current = value
    setError('')
    setBusy(true)
    try {
      const r = await api<{ proof: string }>('verifyCode', { phone, purpose, code: value })
      await onProof(r.proof)
    } catch (e) {
      setError((e as Error).message)
      setCode('')
      setTimeout(() => inputRef.current?.focus(), 0)
    } finally {
      setBusy(false)
    }
  }

  const wait = Math.max(0, RESEND_AFTER - Math.floor((now - sentAt) / 1000))
  const resend = async () => {
    setError('')
    setBusy(true)
    try {
      await onResend()
      setSentAt(Date.now())
      setCode('')
      tried.current = ''
      toast('A new code has been sent')
      setTimeout(() => inputRef.current?.focus(), 0)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page fade-in">
      <TopBar onBack={onBack} />
      <form
        className="pad form"
        onSubmit={(e) => {
          e.preventDefault()
          void check(code)
        }}
      >
        <h1 className="serif h1">Enter verification code</h1>
        <p className="muted">
          Enter the 6-digit code sent to your WhatsApp at{' '}
          <b className="nowrap">{prettyPhone(phone)}</b>.
        </p>
        <label className="otp-boxes">
          <input
            ref={inputRef}
            className="otp-hidden"
            value={code}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 6)
              setCode(v)
              if (error) setError('')
              if (v.length === 6 && v !== tried.current) void check(v)
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            aria-label="6-digit code"
            autoFocus
            readOnly={busy}
          />
          {Array.from({ length: 6 }, (_, i) => (
            <span
              key={i}
              className={
                'otp-box' +
                (i === code.length && !busy ? ' current' : '') +
                (code[i] ? ' filled' : '') +
                (error ? ' bad' : '')
              }
              aria-hidden="true"
            >
              {code[i] || ''}
            </span>
          ))}
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy || code.length !== 6} type="submit">
          {busy ? 'Verifying…' : 'Verify'}
        </button>
        <p className="muted small center">
          Didn’t get the code?{' '}
          <button
            type="button"
            className="link"
            disabled={wait > 0 || busy}
            onClick={() => void resend()}
          >
            {wait > 0 ? 'Resend in ' + wait + 's' : 'Resend code'}
          </button>
        </p>
      </form>
    </div>
  )
}

function PinInput({
  value,
  onChange,
  label,
  autoFocus,
}: {
  value: string
  onChange: (v: string) => void
  label: string
  autoFocus?: boolean
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        inputMode="numeric"
        type="password"
        placeholder="••••••"
        className="pin"
        autoFocus={autoFocus}
        autoComplete="off"
      />
    </label>
  )
}

function PinStep({
  kicker,
  title,
  intro,
  button,
  onBack,
  onSave,
}: {
  kicker?: string
  title: string
  intro: string
  button: string
  onBack?: () => void
  onSave: (pin: string) => Promise<void>
}) {
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setError('')
    if (!/^\d{4,6}$/.test(pin)) return setError('Your PIN must be 4 to 6 digits.')
    if (pin !== pin2) return setError('PINs do not match.')
    setBusy(true)
    try {
      await onSave(pin)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="page fade-in">
      {onBack ? <TopBar onBack={onBack} /> : <div className="top-space" />}
      <form
        className="pad form"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {kicker && <p className="kicker">{kicker}</p>}
        <h1 className="serif h1">{title}</h1>
        <p className="muted">{intro}</p>
        <PinInput label="PIN" value={pin} onChange={setPin} autoFocus />
        <PinInput label="Confirm PIN" value={pin2} onChange={setPin2} />
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy} type="submit">
          {busy ? 'Saving…' : button}
        </button>
      </form>
    </div>
  )
}

/* ---------- sign up and sign in ---------- */

type AuthStep =
  | 'welcome'
  | 'role'
  | 'details'
  | 'phone'
  | 'code'
  | 'pin'
  | 'signin'
  | 'forgot'
  | 'forgotCode'
  | 'forgotPin'

function Auth({ onSignedIn }: { onSignedIn: (token: string, me: Account) => void }) {
  const [step, setStep] = useState<AuthStep>('welcome')
  const [mode, setMode] = useState<'signup' | 'signin'>('signup')
  const [role, setRole] = useState<Role>('client')
  const [name, setName] = useState('')
  const [studio, setStudio] = useState('')
  const [place, setPlace] = useState<Place>(() => ({ country: '', region: '', city: '', area: '' }))
  const [specialties, setSpecialties] = useState<string[]>([])
  const [gender, setGender] = useState('')
  const [language, setLanguage] = useState(guessLang)
  const [dialCountry, setDialCountry] = useState(defaultCountry)
  const [number, setNumber] = useState('')
  const [start, setStart] = useState<CodeStart | null>(null)
  const [pin, setPin] = useState('')
  const [phoneTried, setPhoneTried] = useState(false)
  const [proof, setProof] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const phoneCheck = checkPhone(dialCountry, number)
  const phone = phoneCheck.phone
  const phoneProblem = !phoneCheck.ok && phoneTried && number.trim() ? phoneCheck.message : ''

  const go = (next: AuthStep) => {
    setError('')
    setStep(next)
  }

  const run = async (fn: () => Promise<void>) => {
    setError('')
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const send = async (purpose: 'signup' | 'reset') => {
    setPhoneTried(true)
    if (!phoneCheck.ok)
      throw new Error(number.trim() ? phoneCheck.message : 'Enter your WhatsApp number.')
    setStart(await api<CodeStart>('sendCode', { phone, purpose, role }))
  }

  if (step === 'welcome') {
    return (
      <div className="welcome fade-in">
        <WelcomeCarousel />
        <div className="welcome-body">
          <h1 className="serif display">
            Tailors and clients,
            <br />
            <i>together.</i>
          </h1>
          <button
            className="btn primary"
            onClick={() => {
              setMode('signup')
              go('role')
            }}
          >
            Create an account
          </button>
          <button
            className="btn ghost"
            onClick={() => {
              setMode('signin')
              go('role')
            }}
          >
            Sign in
          </button>
        </div>
      </div>
    )
  }

  if (step === 'role') {
    return (
      <div className="page fade-in">
        <TopBar onBack={() => go('welcome')} />
        <div className="pad">
          <h1 className="serif h1">
            {mode === 'signup' ? 'How will you use Stitch Connect?' : 'Sign in as'}
          </h1>
          <div className="roles">
            {(
              [
                {
                  id: 'client',
                  title: 'I need a tailor',
                  note: 'Find a tailor, share your measurements and order clothes',
                },
                {
                  id: 'tailor',
                  title: 'I am a tailor',
                  note: 'Show your work, keep client measurements and take orders',
                },
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                className={'role-card' + (role === r.id ? ' on' : '')}
                onClick={() => setRole(r.id)}
                aria-pressed={role === r.id}
              >
                <span className="role-icon">
                  {r.id === 'tailor' ? <SewingMachine /> : <ClientFigure />}
                </span>
                <span className="role-text">
                  <b>{r.title}</b>
                  <small>{r.note}</small>
                </span>
                <span className="role-tick">
                  {role === r.id && <Icon name="check" size={16} />}
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="foot">
          <button
            className="btn primary"
            onClick={() => go(mode === 'signup' ? 'details' : 'signin')}
          >
            Continue
          </button>
        </div>
      </div>
    )
  }

  if (step === 'details') {
    const next = () => {
      setError('')
      if (!name.trim()) return setError('Tell us your name.')
      if (role === 'tailor' && !studio.trim()) return setError('What is your workshop called?')
      const problem = placeProblem(place)
      if (problem) return setError(problem)
      if (role === 'tailor' && !specialties.length)
        return setError('Pick at least one thing you specialise in.')
      if (role === 'client' && !gender) return setError('Choose which measurements apply to you.')
      if (!number) setDialCountry(place.country)
      go('phone')
    }
    return (
      <div className="page fade-in">
        <TopBar onBack={() => go('role')} />
        <form
          className="pad form"
          onSubmit={(e) => {
            e.preventDefault()
            next()
          }}
        >
          <p className="kicker">{role === 'tailor' ? 'Tailor' : 'Client'} · Step 1 of 3</p>
          <h1 className="serif h1">About you</h1>
          <label className="field">
            <span>Your name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
              autoComplete="name"
            />
          </label>
          {role === 'tailor' && (
            <label className="field">
              <span>Workshop name</span>
              <input
                value={studio}
                onChange={(e) => setStudio(e.target.value)}
                placeholder="The name clients know you by"
              />
            </label>
          )}
          <PlaceFields role={role} value={place} onChange={setPlace} />
          {role === 'tailor' ? (
            <SpecialtyPicker value={specialties} onChange={setSpecialties} />
          ) : (
            <GenderPicker value={gender} onChange={setGender} />
          )}
          <label className="field">
            <span>Language you chat in</span>
            <LanguageSelect value={language} onChange={setLanguage} />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="btn primary" type="submit">
            Continue
          </button>
        </form>
      </div>
    )
  }

  if (step === 'phone' || step === 'forgot') {
    const forgot = step === 'forgot'
    return (
      <div className="page fade-in">
        <TopBar onBack={() => go(forgot ? 'signin' : 'details')} />
        <form
          className="pad form"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              await send(forgot ? 'reset' : 'signup')
              go(forgot ? 'forgotCode' : 'code')
            })
          }}
        >
          {!forgot && (
            <p className="kicker">{role === 'tailor' ? 'Tailor' : 'Client'} · Step 2 of 3</p>
          )}
          <h1 className="serif h1">{forgot ? 'Reset your PIN' : 'Your WhatsApp number'}</h1>
          <p className="muted">
            {forgot
              ? 'Enter the WhatsApp number linked to your account to receive a verification code.'
              : 'Enter your WhatsApp number to receive a verification code.'}
          </p>
          <PhoneField
            label="WhatsApp number"
            country={dialCountry}
            onCountry={setDialCountry}
            number={number}
            onNumber={(v) => {
              setNumber(v)
              if (error) setError('')
            }}
            problem={phoneProblem}
          />
          {error && error !== phoneProblem && <p className="error">{error}</p>}
          <button className="btn primary" disabled={busy} type="submit">
            {busy ? 'Sending code…' : 'Send code'}
          </button>
        </form>
      </div>
    )
  }

  if (step === 'code' || step === 'forgotCode') {
    const forgot = step === 'forgotCode'
    return (
      start && (
        <CodeStep
          phone={phone}
          purpose={forgot ? 'reset' : 'signup'}
          start={start}
          onBack={() => go(forgot ? 'forgot' : 'phone')}
          onResend={() => send(forgot ? 'reset' : 'signup')}
          onProof={async (p) => {
            setProof(p)
            go(forgot ? 'forgotPin' : 'pin')
          }}
        />
      )
    )
  }

  if (step === 'pin') {
    return (
      <PinStep
        kicker={(role === 'tailor' ? 'Tailor' : 'Client') + ' · Step 3 of 3'}
        title="Set your PIN"
        intro="Create a 4-to-6 digit PIN to protect your account."
        button="Create account"
        onSave={async (newPin) => {
          const r = await api<{ token: string; me: Account }>('signup', {
            role,
            name,
            studio,
            ...place,
            specialties,
            gender,
            language,
            phone,
            proof,
            pin: newPin,
          })
          onSignedIn(r.token, r.me)
        }}
      />
    )
  }

  if (step === 'forgotPin') {
    return (
      <PinStep
        title="Set a new PIN"
        intro="Create a 4-to-6 digit PIN to protect your account."
        button="Save and sign in"
        onSave={async (newPin) => {
          const r = await api<{ token: string; me: Account }>('resetPin', {
            phone,
            proof,
            pin: newPin,
            role,
          })
          toast('PIN changed')
          onSignedIn(r.token, r.me)
        }}
      />
    )
  }

  // Sign in: phone number and PIN.
  return (
    <div className="page fade-in">
      <TopBar onBack={() => go('role')} />
      <form
        className="pad form"
        onSubmit={(e) => {
          e.preventDefault()
          void run(async () => {
            if (!phoneCheck.ok)
              throw new Error(number.trim() ? phoneCheck.message : 'Enter your phone number.')
            if (!/^\d{4,6}$/.test(pin)) throw new Error('Enter your PIN.')
            const r = await api<{ token: string; me: Account }>('signin', { role, phone, pin })
            onSignedIn(r.token, r.me)
          })
        }}
      >
        <p className="kicker">{role === 'tailor' ? 'Tailor' : 'Client'}</p>
        <h1 className="serif h1">Welcome back</h1>
        <PhoneField
          label="Phone number"
          country={dialCountry}
          onCountry={setDialCountry}
          number={number}
          onNumber={setNumber}
        />
        <PinInput label="PIN" value={pin} onChange={setPin} />
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy} type="submit">
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <button type="button" className="link small center" onClick={() => go('forgot')}>
          Forgot PIN?
        </button>
        <p className="switch">
          New here?{' '}
          <button
            type="button"
            className="link"
            onClick={() => {
              setMode('signup')
              go('details')
            }}
          >
            Create an account
          </button>
        </p>
      </form>
    </div>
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

function PhotoButton({
  label,
  onPick,
  busy,
}: {
  label: string
  onPick: (file: File) => void
  busy: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className="chip" onClick={() => input.current?.click()} disabled={busy}>
        <Icon name="camera" size={15} /> {busy ? 'Uploading…' : label}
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

function ProfilePage({
  me,
  onSignOut,
  onUpdated,
}: {
  me: Account
  onSignOut: () => void
  onUpdated: (a: Account) => void
}) {
  const tailor = me.role === 'tailor'
  const startDraft = () => ({
    name: me.name,
    studio: me.studio,
    bio: me.bio,
    place: { country: me.country, region: me.region, city: me.city, area: me.area } as Place,
    specialties: me.specialties,
    gender: me.gender,
  })
  const [draft, setDraft] = useState(startDraft)
  const [busy, setBusy] = useState('')
  const [panel, setPanel] = useState<'' | 'phone' | 'pin'>('')
  const [dialCountry, setDialCountry] = useState(me.country || defaultCountry())
  const [newNumber, setNewNumber] = useState('')
  const [codeFor, setCodeFor] = useState('')
  const [start, setStart] = useState<CodeStart | null>(null)
  const [pins, setPins] = useState({ current: '', next: '', again: '' })
  const [error, setError] = useState('')

  useEffect(() => {
    setDraft(startDraft())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.id])

  const changed = JSON.stringify(draft) !== JSON.stringify(startDraft())

  const work = async (what: string, fn: () => Promise<void>) => {
    setBusy(what)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const photo = (kind: 'avatar' | 'cover', file: File) =>
    work(kind, async () => {
      const blob = await compressImage(file, kind === 'cover' ? 1600 : 800)
      const up = await uploadBlob(blob, kind + '.jpg')
      const r = await api<{ me: Account }>('updateMe', { [kind + 'Id']: up.id })
      onUpdated(r.me)
      toast(kind === 'cover' ? 'Cover picture updated' : 'Profile picture updated')
    })

  const removePhoto = (kind: 'avatar' | 'cover') =>
    work(kind, async () => {
      const r = await api<{ me: Account }>('updateMe', { [kind + 'Id']: null })
      onUpdated(r.me)
    })

  const save = () =>
    work('save', async () => {
      const problem = placeProblem(draft.place)
      if (problem) throw new Error(problem)
      const body: Record<string, unknown> = { name: draft.name, ...draft.place }
      if (tailor)
        Object.assign(body, {
          studio: draft.studio,
          bio: draft.bio,
          specialties: draft.specialties,
        })
      else body.gender = draft.gender
      const r = await api<{ me: Account }>('updateMe', body)
      onUpdated(r.me)
      toast('Profile saved')
    })

  const language = (code: string) =>
    work('lang', async () => {
      const r = await api<{ me: Account }>('updateMe', { language: code })
      onUpdated(r.me)
      toast('Messages will now appear in ' + langInfo(code).name)
    })

  const newCheck = checkPhone(dialCountry, newNumber)
  const newPhone = newCheck.phone
  const savePin = () =>
    work('pin', async () => {
      if (!/^\d{4,6}$/.test(pins.next)) throw new Error('Your PIN must be 4 to 6 digits.')
      if (pins.next !== pins.again) throw new Error('PINs do not match.')
      const r = await api<{ me: Account }>('setPin', { pin: pins.next, currentPin: pins.current })
      onUpdated(r.me)
      setPins({ current: '', next: '', again: '' })
      setPanel('')
      toast('PIN changed')
    })

  if (codeFor && start) {
    return (
      <CodeStep
        phone={codeFor}
        purpose="change"
        start={start}
        onBack={() => setCodeFor('')}
        onResend={async () => {
          setStart(await api<CodeStart>('sendCode', { phone: codeFor, purpose: 'change' }))
        }}
        onProof={async (proof) => {
          const r = await api<{ me: Account }>('changePhone', { phone: codeFor, proof })
          onUpdated(r.me)
          setCodeFor('')
          setPanel('')
          setNewNumber('')
          toast('Phone number changed')
        }}
      />
    )
  }

  return (
    <div className="page fade-in">
      {tailor ? (
        <div className="cover" style={{ background: warm(me.tone) }}>
          {me.cover && <CoverImg src={me.cover} alt="" />}
          <div className="cover-bar">
            <span />
            <span className="cover-actions">
              <PhotoButton
                label={me.cover ? 'Change cover' : 'Add cover or logo'}
                busy={busy === 'cover'}
                onPick={(f) => void photo('cover', f)}
              />
            </span>
          </div>
        </div>
      ) : (
        <div className="pad">
          <h1 className="serif h1 top">Profile</h1>
        </div>
      )}
      <div className={'pad profile-head' + (tailor ? ' lifted' : '')}>
        <Avatar account={me} size={84} />
        <div className="photo-actions">
          <PhotoButton
            label={me.avatar ? 'Change photo' : 'Add a photo'}
            busy={busy === 'avatar'}
            onPick={(f) => void photo('avatar', f)}
          />
          {me.avatar && (
            <button type="button" className="link small" onClick={() => void removePhoto('avatar')}>
              Remove
            </button>
          )}
          {tailor && me.cover && (
            <button type="button" className="link small" onClick={() => void removePhoto('cover')}>
              Remove cover
            </button>
          )}
        </div>
      </div>

      <div className="pad form">
        <p className="kicker spaced">{tailor ? 'You and your workshop' : 'About you'}</p>
        <label className="field">
          <span>Your name</span>
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            autoComplete="name"
          />
        </label>
        {tailor && (
          <label className="field">
            <span>Workshop name</span>
            <input
              value={draft.studio}
              onChange={(e) => setDraft({ ...draft, studio: e.target.value })}
            />
          </label>
        )}
        <PlaceFields
          role={me.role}
          value={draft.place}
          onChange={(place) => setDraft({ ...draft, place })}
        />
        {tailor ? (
          <>
            <SpecialtyPicker
              value={draft.specialties}
              onChange={(specialties) => setDraft({ ...draft, specialties })}
            />
            <label className="field">
              <span>
                About your work <em className="optional">optional</em>
              </span>
              <textarea
                value={draft.bio}
                onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
                rows={3}
              />
            </label>
          </>
        ) : (
          <GenderPicker
            value={draft.gender}
            onChange={(gender) => setDraft({ ...draft, gender })}
          />
        )}
        {changed && (
          <button className="btn primary" onClick={() => void save()} disabled={busy === 'save'}>
            {busy === 'save' ? 'Saving…' : 'Save changes'}
          </button>
        )}

        <p className="kicker spaced">Chat</p>
        <label className="field">
          <span>Language you chat in</span>
          <LanguageSelect value={me.language} onChange={(c) => void language(c)} />
        </label>

        <p className="kicker spaced">Sign-in</p>
        <div className="setting">
          <span className="row-text">
            <b>Phone number</b>
            <small>+{me.phone}</small>
          </span>
          <button
            className="link small"
            onClick={() => {
              setPanel(panel === 'phone' ? '' : 'phone')
              setError('')
            }}
          >
            {panel === 'phone' ? 'Cancel' : 'Change'}
          </button>
        </div>
        {panel === 'phone' && (
          <div className="panel">
            <PhoneField
              label="New WhatsApp number"
              country={dialCountry}
              onCountry={setDialCountry}
              number={newNumber}
              onNumber={setNewNumber}
              hint="We’ll send a verification code to this number on WhatsApp."
            />
            <button
              className="btn primary slim"
              disabled={busy === 'phone' || !newNumber.trim()}
              onClick={() =>
                void work('phone', async () => {
                  if (!newCheck.ok) throw new Error(newCheck.message)
                  setStart(await api<CodeStart>('sendCode', { phone: newPhone, purpose: 'change' }))
                  setCodeFor(newPhone)
                })
              }
            >
              {busy === 'phone' ? 'Sending code…' : 'Send code'}
            </button>
          </div>
        )}
        <div className="setting">
          <span className="row-text">
            <b>PIN</b>
            <small>Used to sign in</small>
          </span>
          <button
            className="link small"
            onClick={() => {
              setPanel(panel === 'pin' ? '' : 'pin')
              setError('')
            }}
          >
            {panel === 'pin' ? 'Cancel' : 'Change'}
          </button>
        </div>
        {panel === 'pin' && (
          <div className="panel">
            <PinInput
              label="Current PIN"
              value={pins.current}
              onChange={(v) => setPins({ ...pins, current: v })}
            />
            <PinInput
              label="New PIN"
              value={pins.next}
              onChange={(v) => setPins({ ...pins, next: v })}
            />
            <PinInput
              label="Confirm new PIN"
              value={pins.again}
              onChange={(v) => setPins({ ...pins, again: v })}
            />
            <small className="hint">Your PIN must be 4 to 6 digits.</small>
            <button
              className="btn primary slim"
              onClick={() => void savePin()}
              disabled={busy === 'pin'}
            >
              {busy === 'pin' ? 'Saving…' : 'Save PIN'}
            </button>
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <button className="btn ghost top-gap" onClick={onSignOut}>
          Sign out
        </button>
      </div>
      <div style={{ height: 40 }} />
    </div>
  )
}

/* =====================================================================
   Workshop (client view and tailor's own view)
   ===================================================================== */

// Full-screen picture, like opening a WhatsApp status.
function ImageViewer({
  src,
  title,
  note,
  onClose,
}: {
  src: string
  title: string
  note?: string
  onClose: () => void
}) {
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
        <button className="icon-btn light" onClick={onClose} aria-label="Close">
          <Icon name="close" />
        </button>
      </div>
      <img src={src} alt={title} onClick={(e) => e.stopPropagation()} />
    </div>
  )
}

function PieceViewer({ piece, onClose }: { piece: Piece; onClose: () => void }) {
  if (piece.image)
    return (
      <ImageViewer
        src={piece.image}
        title={piece.name}
        note={piece.shelf === 'ready' ? piece.price : 'Made to measure'}
        onClose={onClose}
      />
    )
  return (
    <Sheet onClose={onClose}>
      <Swatch piece={piece} />
      <div className="sheet-body">
        <h2 className="serif h2">{piece.name}</h2>
        {piece.about && <p className="bio">{piece.about}</p>}
      </div>
    </Sheet>
  )
}

const appLink = (tailorId: string) =>
  typeof window === 'undefined'
    ? ''
    : window.location.origin + '/?t=' + encodeURIComponent(tailorId)

// Share a tailor with a friend through the phone's own apps. The tailor is told they were recommended.
function RecommendSheet({ tailor, onClose }: { tailor: Account; onClose: () => void }) {
  const name = tailor.studio || tailor.name
  const where = [tailor.city, tailor.countryName].filter(Boolean).join(', ')
  const text =
    'I recommend ' +
    name +
    (where ? ' in ' + where : '') +
    ' for tailoring. Have a look on Stitch Connect: ' +
    appLink(tailor.id)
  const told = useRef(false)
  const tell = () => {
    if (told.current) return
    told.current = true
    void api('recommend', { tailorId: tailor.id }).catch(() => {})
  }
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <h2 className="serif h2">Recommend {first(tailor.name)}</h2>
        <p className="muted">
          Send {name} to a friend or family member. {first(tailor.name)} will be told someone
          recommended them.
        </p>
        <div className="share-grid">
          <a
            className="share-btn"
            href={'https://wa.me/?text=' + encodeURIComponent(text)}
            target="_blank"
            rel="noreferrer"
            onClick={tell}
          >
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
                toast('Link copied')
              } catch {
                toast('Could not copy. Try WhatsApp or SMS.')
              }
            }}
          >
            <Icon name="clip" size={24} />
            Copy link
          </button>
          {typeof navigator !== 'undefined' && 'share' in navigator && (
            <button
              className="share-btn"
              onClick={async () => {
                try {
                  await navigator.share({ title: name, text })
                  tell()
                } catch {}
              }}
            >
              <Icon name="share" size={24} />
              More
            </button>
          )}
        </div>
      </div>
    </Sheet>
  )
}

function Workshop({
  tailor,
  pieces,
  owner,
  onBack,
  onChat,
  onOpen,
  onAdd,
  onEdit,
}: {
  tailor: Account
  pieces: Piece[]
  owner: boolean
  onBack?: () => void
  onChat?: () => void
  onOpen: (piece: Piece) => void
  onAdd?: () => void
  onEdit?: () => void
}) {
  const [shelf, setShelf] = useState<Shelf>('make')
  const [recommend, setRecommend] = useState(false)
  const where = [tailor.location, tailor.region, tailor.countryName].filter(Boolean).join(', ')
  const shown = pieces.filter((p) => p.shelf === shelf)
  const counts = {
    make: pieces.filter((p) => p.shelf === 'make').length,
    ready: pieces.filter((p) => p.shelf === 'ready').length,
  }

  return (
    <div className="page fade-in">
      <div className="cover" style={{ background: warm(tailor.tone) }}>
        {tailor.cover && (
          <CoverImg src={tailor.cover} alt={(tailor.studio || tailor.name) + ' cover'} />
        )}
        <div className="cover-bar">
          {onBack ? (
            <button className="icon-btn light" onClick={onBack} aria-label="Back">
              <Icon name="back" />
            </button>
          ) : (
            <span />
          )}
          {owner ? (
            <span className="cover-actions">
              <button className="icon-btn light" onClick={onEdit} aria-label="Edit workshop">
                <Icon name="edit" />
              </button>
            </span>
          ) : (
            <span className="cover-actions">
              <button
                className="icon-btn light"
                onClick={() => setRecommend(true)}
                aria-label="Recommend to a friend"
              >
                <Icon name="share" />
              </button>
            </span>
          )}
        </div>
      </div>
      <div className="pad shop-head">
        <Avatar account={tailor} size={76} />
        <h1 className="serif h1">{tailor.studio || tailor.name}</h1>
        <p className="muted">{tailor.name}</p>
        {where && (
          <p className="place">
            <Icon name="pin" size={14} /> {where}
          </p>
        )}
        {tailor.specialties.length > 0 && (
          <div className="spec-chips">
            {tailor.specialties.map((s) => (
              <span key={s}>{s}</span>
            ))}
          </div>
        )}
        {tailor.bio ? (
          <p className="bio">{tailor.bio}</p>
        ) : owner ? (
          <p className="muted small">
            Add a photo and a cover so clients recognise you. Tap the pencil.
          </p>
        ) : null}
        {!owner && (
          <div className="shop-actions">
            <button className="btn primary slim" onClick={onChat}>
              <Icon name="chat" size={18} /> Message
            </button>
            <a className="btn ghost slim" href={'tel:+' + tailor.phone}>
              <Icon name="phone" size={18} /> Call
            </a>
          </div>
        )}
      </div>
      {recommend && <RecommendSheet tailor={tailor} onClose={() => setRecommend(false)} />}
      <div className="segment" role="tablist">
        <button
          className={shelf === 'make' ? 'on' : ''}
          onClick={() => setShelf('make')}
          role="tab"
        >
          What I make <em>{counts.make}</em>
        </button>
        <button
          className={shelf === 'ready' ? 'on' : ''}
          onClick={() => setShelf('ready')}
          role="tab"
        >
          Ready to buy <em>{counts.ready}</em>
        </button>
      </div>
      <div className="pad grid">
        {shown.map((p) => (
          <button key={p.id} className="piece" onClick={() => onOpen(p)}>
            <Swatch piece={p} />
            <span className="piece-name">{p.name}</span>
            {p.shelf === 'ready' ? (
              <span className="price">{p.price}</span>
            ) : (
              <span className="piece-note">Made to measure</span>
            )}
          </button>
        ))}
        {owner && (
          <button className="piece add" onClick={onAdd}>
            <span className="add-box">
              <Icon name="plus" size={26} />
            </span>
            <span className="piece-name">Add a piece</span>
          </button>
        )}
        {!owner && shown.length === 0 && <p className="muted empty">Nothing here yet.</p>}
      </div>
      <div style={{ height: 32 }} />
    </div>
  )
}

function PieceSheet({
  piece,
  tailor,
  owner,
  onClose,
  onAsk,
  onRemove,
}: {
  piece: Piece
  tailor: Account
  owner: boolean
  onClose: () => void
  onAsk: () => void
  onRemove: () => void
}) {
  return (
    <Sheet onClose={onClose}>
      <Swatch piece={piece} />
      <div className="sheet-body">
        <p className="kicker">{piece.shelf === 'ready' ? 'Ready to buy' : 'Made to measure'}</p>
        <h2 className="serif h2">{piece.name}</h2>
        {piece.price && <p className="price big">{piece.price}</p>}
        {piece.about && <p className="bio">{piece.about}</p>}
        {owner ? (
          <button className="btn ghost danger" onClick={onRemove}>
            Remove from workshop
          </button>
        ) : (
          <button className="btn primary top-gap" onClick={onAsk}>
            {piece.shelf === 'ready'
              ? 'Ask ' + first(tailor.name) + ' to reserve it'
              : 'Ask ' + first(tailor.name) + ' about this'}
          </button>
        )}
      </div>
    </Sheet>
  )
}

function AddPieceSheet({
  currency,
  onClose,
  onSaved,
}: {
  currency: string
  onClose: () => void
  onSaved: (p: Piece) => void
}) {
  const [shelf, setShelf] = useState<Shelf>('make')
  const [name, setName] = useState('')
  const [about, setAbout] = useState('')
  const [price, setPrice] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setError('')
    if (!name.trim()) return setError('Give the piece a name.')
    if (shelf === 'ready' && !price.trim())
      return setError('Add a price for pieces that are ready to buy.')
    setBusy(true)
    try {
      let imageId: string | undefined
      if (photo) imageId = (await uploadBlob(await compressImage(photo), name.trim() + '.jpg')).id
      const r = await api<{ piece: Piece }>('addPiece', { shelf, name, about, price, imageId })
      onSaved(r.piece)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body form">
        <h2 className="serif h2">Add a piece</h2>
        <div className="segment inline">
          <button className={shelf === 'make' ? 'on' : ''} onClick={() => setShelf('make')}>
            I can make this
          </button>
          <button className={shelf === 'ready' ? 'on' : ''} onClick={() => setShelf('ready')}>
            Ready to buy
          </button>
        </div>
        <label className="photo-pick">
          {preview ? (
            <img src={preview} alt="" />
          ) : (
            <span>
              <Icon name="camera" size={26} />
              Add a photo
            </span>
          )}
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files && e.target.files[0]
              if (f) {
                setPhoto(f)
                setPreview(URL.createObjectURL(f))
              }
            }}
          />
        </label>
        <label className="field">
          <span>Name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Kaba and slit"
          />
        </label>
        <label className="field">
          <span>Description</span>
          <textarea
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            rows={3}
            placeholder="Fabric, fit, how long it takes"
          />
        </label>
        {shelf === 'ready' && (
          <label className="field">
            <span>Price</span>
            <span className="money">
              {currency && <b>{currency}</b>}
              <input
                value={price}
                onChange={(e) => setPrice(e.target.value.replace(/[^\d.,]/g, ''))}
                inputMode="decimal"
                placeholder="450"
              />
            </span>
            {!currency && (
              <small className="hint">
                Add your country in your profile and prices show your currency.
              </small>
            )}
          </label>
        )}
        {error && <p className="error">{error}</p>}
        <button className="btn primary" onClick={() => void save()} disabled={busy}>
          {busy ? 'Saving…' : 'Put it in the workshop'}
        </button>
      </div>
    </Sheet>
  )
}

/* =====================================================================
   Measurements: cards, editor
   ===================================================================== */

function sourceLabel(m: Measurement) {
  if (m.source === 'tailor') {
    const how = m.method === 'camera' ? 'Camera, ' : m.method === 'upload' ? 'File from ' : ''
    return how + (m.addedBy ? (how ? '' : 'Taken by ') + m.addedBy.name : 'your tailor')
  }
  if (m.source === 'camera') return 'Camera measurement'
  if (m.source === 'upload') return 'Uploaded file'
  return 'Entered by hand'
}

function MeasureCard({
  m,
  actions,
  compact,
}: {
  m: Measurement
  actions?: ReactNode
  compact?: boolean
}) {
  const [open, setOpen] = useState(!compact)
  const vals = normValues(m.values)
  const entries = FIELDS.filter((f) => vals[f.key])
  return (
    <div className="mcard">
      <button className="mcard-head" onClick={() => setOpen(!open)}>
        <span className="row-icon">
          <Icon
            name={m.source === 'upload' ? 'file' : m.source === 'camera' ? 'camera' : 'ruler'}
          />
        </span>
        <span className="row-text">
          <b>{m.label}</b>
          <small>
            {shortDate(m.createdAt)} · {sourceLabel(m)}
          </small>
        </span>
        {entries.length > 0 && <span className="chev">{open ? '−' : '+'}</span>}
      </button>
      {open && entries.length > 0 && (
        <div className="mgrid">
          {m.height ? (
            <span>
              <small>Height</small>
              <b>{m.height} cm</b>
            </span>
          ) : null}
          {entries.map((f) => (
            <span key={f.key}>
              <small>{fieldLabel(f)}</small>
              <b>{vals[f.key]} cm</b>
            </span>
          ))}
        </div>
      )}
      {open && m.notes && <p className="mnotes">{m.notes}</p>}
      {(m.file || actions) && (
        <div className="mcard-foot">
          {m.file && (
            <a className="chip ghost" href={m.file.url} target="_blank" rel="noreferrer">
              <Icon name="file" size={15} /> Open{' '}
              {m.file.mimeType === 'application/pdf' ? 'PDF' : 'file'}
            </a>
          )}
          {actions}
        </div>
      )}
    </div>
  )
}

function ValuesEditor({
  values,
  onChange,
  flagged = [],
  gender,
}: {
  values: Values
  onChange: (v: Values) => void
  flagged?: string[]
  gender?: string
}) {
  return (
    <>
      {GROUPS.map((g) => (
        <div key={g} className="value-group">
          <p className="kicker">{groupLabel(g, gender)}</p>
          <div className="values">
            {fieldsFor(gender)
              .filter((f) => f.group === g)
              .map((f) => (
                <label key={f.key} className="value-row">
                  <span>
                    {fieldLabel(f, gender)}
                    {flagged.includes(f.key) && <em className="flag">estimated</em>}
                  </span>
                  <input
                    value={values[f.key] ?? ''}
                    inputMode="decimal"
                    placeholder="–"
                    onChange={(e) => {
                      const n = Number(e.target.value.replace(/[^\d.]/g, ''))
                      const next = { ...values }
                      if (e.target.value === '' || !Number.isFinite(n)) delete next[f.key]
                      else next[f.key] = n
                      onChange(next)
                    }}
                  />
                  <em>cm</em>
                </label>
              ))}
          </div>
        </div>
      ))}
    </>
  )
}

function ManualMeasure({
  title,
  intro,
  defaultLabel,
  personName,
  method,
  gender,
  onCancel,
  onSave,
}: {
  title: string
  intro: string
  defaultLabel: string
  personName: string
  method: string
  gender?: string
  onCancel: () => void
  onSave: (data: {
    label: string
    values: Values
    notes: string
    height: number | null
    fileId?: string
  }) => Promise<void>
}) {
  const [values, setValues] = useState<Values>({})
  const [label, setLabel] = useState(defaultLabel)
  const [notes, setNotes] = useState('')
  const [height, setHeight] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (!Object.keys(values).length) return toast('Fill in at least one measurement.')
    setBusy(true)
    try {
      const h = Number(height) || null
      const pdf = measurementPdf({
        name: personName,
        label,
        height: h,
        values,
        notes,
        method,
        gender,
      })
      const file = await uploadBlob(pdf, fileSlug(label))
      await onSave({ label, values, notes, height: h, fileId: file.id })
    } catch (e) {
      toast((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="page fade-in">
      <TopBar onBack={onCancel} title={title} />
      <div className="pad form">
        <p className="muted">{intro}</p>
        <label className="field">
          <span>Name for this set</span>
          <input value={label} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <label className="field">
          <span>Height (optional)</span>
          <span className="inline-unit">
            <input
              value={height}
              onChange={(e) => setHeight(e.target.value.replace(/[^\d.]/g, ''))}
              inputMode="decimal"
              placeholder="165"
            />
            <em>cm</em>
          </span>
        </label>
        <ValuesEditor values={values} onChange={setValues} gender={gender} />
        <label className="field">
          <span>Notes (optional)</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="Prefers a loose fit at the waist"
          />
        </label>
      </div>
      <div className="foot">
        <button className="btn primary" onClick={() => void save()} disabled={busy}>
          {busy ? 'Saving…' : 'Save measurements'}
        </button>
      </div>
    </div>
  )
}

/* =====================================================================
   Live camera measurement
   ===================================================================== */

type ViewId = 'front' | 'back' | 'side'
type Pt = { x: number; y: number; v: number }
type Shot = {
  view: ViewId
  pts: Pt[]
  mask: { w: number; h: number; data: Float32Array } | null
  w: number
  h: number
  photo: string
}

const VIEWS: { id: ViewId; title: string; intro: string }[] = [
  {
    id: 'front',
    title: 'Front',
    intro:
      'Face the phone. Stand with your feet a little apart and hold your arms slightly away from your body.',
  },
  {
    id: 'back',
    title: 'Back',
    intro:
      'Now turn around so your back faces the phone. Keep your arms slightly away from your body.',
  },
  {
    id: 'side',
    title: 'Side',
    intro: 'Now turn to your left so your side faces the phone. Let your arms hang down.',
  },
]

const SAY: Record<string, string> = {
  start: 'Lean your phone against something at waist height, then step back about two metres.',
  enter: 'Step into the picture so I can see you.',
  feet: 'Step back so your feet are in the picture.',
  head: 'Step back a little. Your head is cut off.',
  closer: 'Come a little closer to the phone.',
  center: 'Move toward the middle of the picture.',
  face: 'Turn to face the phone.',
  back: 'Turn around so your back faces the phone.',
  side: 'Turn to your side so your shoulder faces the phone.',
  arms: 'Hold your arms a little away from your body.',
  still: 'Hold still.',
  got: 'Got it.',
  done: 'All done. Working out your measurements.',
}

const MP_VERSION = '0.10.14'
const MP_BUNDLE =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + MP_VERSION + '/vision_bundle.mjs'
const MP_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + MP_VERSION + '/wasm'
const MP_MODEL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let poseLoader: Promise<any> | null = null

function loadPose() {
  if (!poseLoader) {
    poseLoader = (async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const vision: any = await import(
        /* webpackIgnore: true */ /* turbopackIgnore: true */ MP_BUNDLE
      )
      const fileset = await vision.FilesetResolver.forVisionTasks(MP_WASM)
      const make = (delegate: 'GPU' | 'CPU') =>
        vision.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MP_MODEL, delegate },
          runningMode: 'VIDEO',
          numPoses: 1,
          outputSegmentationMasks: true,
        })
      try {
        return await make('GPU')
      } catch {
        return await make('CPU')
      }
    })().catch((error) => {
      poseLoader = null
      throw error
    })
  }
  return poseLoader
}

function judge(view: ViewId, P: Pt[] | null): string | null {
  if (!P || P.length < 33) return 'enter'
  const feetVisible = Math.max(P[27].v, P[28].v) > 0.5
  const footY = Math.max(P[27].y, P[28].y, P[29].y, P[30].y)
  if (!feetVisible || footY > 0.985) return 'feet'
  if (P[0].y < 0.08) return 'head'
  const bodyH = footY - P[0].y
  if (bodyH < 0.5) return 'closer'
  const cx = (P[11].x + P[12].x + P[23].x + P[24].x) / 4
  if (cx < 0.3 || cx > 0.7) return 'center'
  const span = Math.abs(P[11].x - P[12].x) / bodyH
  // In the raw (un-mirrored) camera image, a person facing the camera has their left shoulder on the right.
  const facing = P[11].x > P[12].x
  if (view === 'side') return span < 0.1 ? null : 'side'
  if (span < 0.14) return view === 'front' ? 'face' : 'back'
  if (view === 'front' && !facing) return 'face'
  if (view === 'back' && facing) return 'back'
  const gap = Math.min(Math.abs(P[15].x - P[23].x), Math.abs(P[16].x - P[24].x)) / bodyH
  if (gap < 0.05) return 'arms'
  return null
}

function rowRun(mask: Shot['mask'], yN: number, xN: number): number | null {
  if (!mask) return null
  const { w, h, data } = mask
  const y = Math.round(yN * h)
  if (y < 0 || y >= h) return null
  const on = (x: number) => x >= 0 && x < w && data[y * w + x] > 0.5
  let x = Math.round(xN * w)
  if (!on(x)) {
    let found = -1
    for (let d = 1; d < w * 0.08; d++) {
      if (on(x + d)) {
        found = x + d
        break
      }
      if (on(x - d)) {
        found = x - d
        break
      }
    }
    if (found < 0) return null
    x = found
  }
  let l = x
  let r = x
  while (on(l - 1)) l--
  while (on(r + 1)) r++
  return r - l + 1
}

function headTop(mask: NonNullable<Shot['mask']>, xN: number) {
  const { w, h, data } = mask
  const x0 = Math.max(0, Math.round((xN - 0.12) * w))
  const x1 = Math.min(w - 1, Math.round((xN + 0.12) * w))
  for (let y = 0; y < h; y++) {
    let count = 0
    for (let x = x0; x <= x1; x++) if (data[y * w + x] > 0.5) count++
    if (count >= 3) return y / h
  }
  return null
}

function ellipse(width: number, depth: number) {
  const a = width / 2
  const b = depth / 2
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
}

function analyse(shots: Shot[], heightCm: number) {
  const est: Values = {}
  FIELDS.forEach((f) => (est[f.key] = Math.round(heightCm * f.ratio * 2) / 2))

  const geo = (s: Shot) => {
    const P = s.pts
    const footN = Math.max(P[29].y, P[30].y, P[31].y, P[32].y, P[27].y, P[28].y)
    const top = (s.mask && headTop(s.mask, P[0].x)) ?? P[0].y - (footN - P[0].y) * 0.075
    const cmPerPx = heightCm / ((footN - top) * s.h)
    const sY = (P[11].y + P[12].y) / 2
    const hY = (P[23].y + P[24].y) / 2
    const kY = (P[25].y + P[26].y) / 2
    const aY = (P[27].y + P[28].y) / 2
    const T = hY - sY
    const dist = (a: number, b: number) =>
      Math.hypot((P[a].x - P[b].x) * s.w, (P[a].y - P[b].y) * s.h)
    const midS = (P[11].x + P[12].x) / 2
    const midH = (P[23].x + P[24].x) / 2
    // Vertical distance in cm between two heights given as 0..1 of the picture.
    const down = (y0: number, y1: number) => Math.abs(y1 - y0) * s.h * cmPerPx
    return { P, cmPerPx, sY, hY, kY, aY, T, dist, midS, midH, footN, down }
  }
  // Body landmarks sit a little inside the real outline; these move them to where a tailor measures.
  const rows = (g: ReturnType<typeof geo>) => ({
    neck: g.sY - 0.2 * (g.sY - g.P[0].y),
    neckBase: g.sY - 0.08 * g.T,
    bust: g.sY + 0.22 * g.T,
    underBust: g.sY + 0.34 * g.T,
    waist: g.sY + 0.62 * g.T,
    highHip: g.sY + 0.84 * g.T,
    hip: g.hY + 0.08 * g.T,
    crotch: g.hY + 0.15 * (g.kY - g.hY),
    thigh: g.hY + 0.22 * (g.kY - g.hY),
    calf: g.kY + 0.33 * (g.aY - g.kY),
  })

  const front = shots.find((s) => s.view === 'front')
  const back = shots.find((s) => s.view === 'back')
  const side = shots.find((s) => s.view === 'side')
  const out: Values = {}
  const widths: Record<string, number | null> = {}
  const depths: Record<string, number | null> = {}
  let shoulderCm: number | null = null

  if (front) {
    const g = geo(front)
    const k = g.cmPerPx
    const y = rows(g)
    const shoulderPx = g.dist(11, 12)
    const cap = (v: number | null, max: number) => (v === null ? null : Math.min(v, max))
    const run = (yy: number, xx: number) => rowRun(front.mask, yy, xx)
    const legX = (hip: number, knee: number, t: number) =>
      g.P[hip].x + t * (g.P[knee].x - g.P[hip].x)
    const torsoX = (g.midS + g.midH) / 2
    widths.bust = cap(run(y.bust, g.midS), shoulderPx * 1.15)
    widths.underBust = cap(run(y.underBust, g.midS), shoulderPx * 1.1)
    widths.waist = cap(run(y.waist, torsoX), shoulderPx * 1.2)
    widths.highHip = cap(run(y.highHip, g.midH), shoulderPx * 1.3)
    widths.hip = cap(run(y.hip, g.midH), shoulderPx * 1.4)
    widths.neck = cap(run(y.neck, g.midS), shoulderPx * 0.6)
    let thigh = run(y.thigh, legX(23, 25, 0.25))
    if (thigh !== null && widths.hip && thigh > widths.hip * 0.7) thigh = thigh / 2
    widths.thigh = thigh
    // Knees and calves: average both legs where the legs stand apart.
    const both = (yy: number, xl: number, xr: number, max: number) => {
      const l = run(yy, xl)
      const r = run(yy, xr)
      const ok = [l, r].filter((v): v is number => v !== null && v < max)
      return ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null
    }
    const legMax = (widths.hip || shoulderPx * 1.3) * 0.45
    widths.knee = both(g.kY, g.P[25].x, g.P[26].x, legMax)
    widths.calf = both(y.calf, (g.P[25].x + g.P[27].x) / 2, (g.P[26].x + g.P[28].x) / 2, legMax)
    // Upper arm and wrist: the arms hang a little away from the body in the front photo.
    const armMax = shoulderPx * 0.3
    widths.upperArm = both(
      (g.P[11].y + g.P[13].y) / 2,
      (g.P[11].x + g.P[13].x) / 2,
      (g.P[12].x + g.P[14].x) / 2,
      armMax,
    )
    widths.wrist = both((g.P[15].y + g.P[16].y) / 2, g.P[15].x, g.P[16].x, armMax * 0.7)
    for (const key of Object.keys(widths))
      if (widths[key] !== null) widths[key] = (widths[key] as number) * k

    shoulderCm = shoulderPx * 1.2 * k
    if (widths.neck) out.shoulderLength = (shoulderCm - widths.neck * 0.9) / 2
    out.armLength =
      ((g.dist(11, 13) + g.dist(13, 15) + g.dist(12, 14) + g.dist(14, 16)) / 2) * 1.06 * k
    out.inseam = g.down(y.crotch, g.aY)
    out.outseam = g.down(y.waist, g.footN)
    out.waistToHip = g.down(y.waist, y.hip)
    out.waistToKnee = g.down(y.waist, g.kY)
    out.shoulderToKnee = g.down(g.sY - 0.03 * g.T, g.kY)
    out.frontLength = g.down(y.neckBase, y.waist) * 1.05
    if (widths.bust) {
      // Bust points sit about 40% of the way across the front of the bust.
      out.bustSpan = widths.bust * 0.42
      const halfSpan = out.bustSpan / 2
      const shoulderMid = (shoulderCm / 2 + (widths.neck || 0) / 2) / 2
      out.shoulderToBust = Math.hypot(
        g.down(g.sY - 0.03 * g.T, y.bust),
        Math.max(0, shoulderMid - halfSpan),
      )
    }
  }

  if (back) {
    const g = geo(back)
    const y = rows(g)
    const backShoulder = g.dist(11, 12) * 1.2 * g.cmPerPx
    shoulderCm = shoulderCm ? (shoulderCm + backShoulder) / 2 : backShoulder
    out.backLength = g.down(g.sY - 0.1 * g.T, y.waist)
  }
  if (shoulderCm) out.shoulderWidth = shoulderCm

  if (side) {
    const g = geo(side)
    const k = g.cmPerPx
    const y = rows(g)
    const mid = (a: number, b: number) => (g.P[a].x + g.P[b].x) / 2
    const run = (yy: number, xx: number) => {
      const v = rowRun(side.mask, yy, xx)
      return v === null ? null : v * k
    }
    const torso = (mid(11, 12) + mid(23, 24)) / 2
    depths.bust = run(y.bust, mid(11, 12))
    depths.underBust = run(y.underBust, mid(11, 12))
    depths.waist = run(y.waist, torso)
    depths.highHip = run(y.highHip, mid(23, 24))
    depths.hip = run(y.hip, mid(23, 24))
    const thigh = run(y.thigh, mid(23, 24))
    depths.thigh = thigh !== null && depths.hip ? Math.min(thigh, depths.hip * 0.75) : thigh
    depths.knee = run(g.kY, mid(25, 26))
    depths.calf = run(y.calf, (mid(25, 26) + mid(27, 28)) / 2)
  }

  // Girth = ellipse from the front width and the side depth (or a typical depth when the side photo misses it).
  const depthRatio: Record<string, number> = {
    bust: 0.72,
    underBust: 0.7,
    waist: 0.75,
    highHip: 0.78,
    hip: 0.8,
    thigh: 1,
    neck: 0.95,
    knee: 1,
    calf: 1,
    upperArm: 0.95,
    wrist: 0.65,
  }
  for (const key of Object.keys(depthRatio)) {
    const w = widths[key]
    if (!w) continue
    const d = depths[key] && depths[key]! < w * 1.6 ? depths[key]! : w * depthRatio[key]
    out[key] = ellipse(w, d)
  }

  const values: Values = {}
  const estimated: string[] = []
  for (const f of FIELDS) {
    const v = out[f.key]
    const guess = est[f.key]
    if (v && Number.isFinite(v) && v > guess * 0.55 && v < guess * 1.7)
      values[f.key] = Math.round(v * 2) / 2
    else {
      values[f.key] = guess
      estimated.push(f.key)
    }
  }
  return { values, estimated }
}

function useSpeaker(lang: string) {
  const muted = useRef(false)
  const last = useRef({ text: '', at: 0 })
  const voiceLang = useRef('en-GB')
  const say = useCallback((text: string, force = false) => {
    if (muted.current || typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const now = Date.now()
    if (!force) {
      if (last.current.text === text && now - last.current.at < 6000) return
      if (window.speechSynthesis.speaking && now - last.current.at < 2800) return
    }
    last.current = { text, at: now }
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = voiceLang.current
    u.rate = 0.95
    window.speechSynthesis.speak(u)
  }, [])
  useEffect(() => {
    voiceLang.current = langInfo(lang).voice
  }, [lang])
  return { say, muted, voiceLang }
}

function LiveCamera({
  heightCm,
  lang,
  onDone,
  onCancel,
  onManual,
}: {
  heightCm: number
  lang: string
  onDone: (shots: Shot[]) => void
  onCancel: () => void
  onManual: () => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [phase, setPhase] = useState<'loading' | 'live' | 'error'>('loading')
  const [problem, setProblem] = useState('')
  const [viewIdx, setViewIdx] = useState(0)
  const [caption, setCaption] = useState(SAY.start)
  const [count, setCount] = useState<number | null>(null)
  const [mutedUi, setMutedUi] = useState(false)
  const [phrases, setPhrases] = useState<Record<string, string>>({})
  const { say, muted, voiceLang } = useSpeaker(lang)
  const phrasesRef = useRef<Record<string, string>>({})
  const shots = useRef<Shot[]>([])

  const text = useCallback(
    (key: string) =>
      phrasesRef.current[key] ||
      SAY[key] ||
      VIEWS.find((v) => 'intro-' + v.id === key)?.intro ||
      key,
    [],
  )

  // Translate the spoken instructions into the client's language.
  useEffect(() => {
    if (lang === 'en') return
    let live = true
    const keys = [...Object.keys(SAY), ...VIEWS.map((v) => 'intro-' + v.id)]
    const source = (k: string) => SAY[k] || VIEWS.find((v) => 'intro-' + v.id === k)!.intro
    Promise.all(keys.map((k) => translateText(source(k), 'en', lang).then((t) => [k, t] as const)))
      .then((pairs) => {
        if (!live) return
        const map = Object.fromEntries(pairs)
        phrasesRef.current = map
        setPhrases(map)
      })
      .catch(() => {
        voiceLang.current = 'en-GB'
      })
    return () => {
      live = false
    }
  }, [lang, voiceLang])

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | null = null
    let raf = 0
    let lastRun = 0
    let goodSince = 0
    let countStart = 0
    let shownCount: number | null = null
    let shownCaption = ''
    let pauseUntil = 0
    let view = 0
    const trail: { t: number; x: number; y: number }[] = []

    const show = (key: string, speak = true, force = false) => {
      const t = text(key)
      if (t !== shownCaption) {
        shownCaption = t
        setCaption(t)
      }
      if (speak) say(t, force)
    }
    const setCountUi = (n: number | null) => {
      if (n !== shownCount) {
        shownCount = n
        setCount(n)
        if (n) say(String(n), true)
      }
    }

    const begin = async () => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
          throw { name: 'NoMedia' }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 1280 } },
          audio: false,
        })
      } catch (e) {
        if (!stopped) {
          setProblem(deviceProblem(e, 'camera'))
          setPhase('error')
        }
        return
      }
      if (stopped) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const video = videoRef.current!
      video.srcObject = stream
      await video.play().catch(() => {})
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let landmarker: any
      try {
        landmarker = await loadPose()
      } catch {
        if (!stopped) {
          setProblem(
            'The measuring tool could not load. Check your internet connection, or enter your measurements by hand.',
          )
          setPhase('error')
        }
        return
      }
      if (stopped) return
      setPhase('live')
      show('start', true, true)
      pauseUntil = performance.now() + 4500
      setTimeout(() => !stopped && show('intro-front', true, true), 4200)

      const tick = () => {
        if (stopped) return
        raf = requestAnimationFrame(tick)
        if (video.readyState < 2) return
        const now = performance.now()
        if (now - lastRun < 70) return
        lastRun = now
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        landmarker.detectForVideo(video, now, (res: any) => {
          if (stopped) return
          const raw = res.landmarks && res.landmarks[0]
          const P: Pt[] | null = raw
            ? raw.map((p: { x: number; y: number; visibility?: number }) => ({
                x: p.x,
                y: p.y,
                v: p.visibility ?? 1,
              }))
            : null
          if (now < pauseUntil) return
          const id = VIEWS[view].id
          const issue = judge(id, P)
          if (issue) {
            goodSince = 0
            countStart = 0
            setCountUi(null)
            show(issue)
            return
          }
          const pts = P as Pt[]
          const cx = (pts[23].x + pts[24].x) / 2
          const cy = (pts[23].y + pts[24].y) / 2
          trail.push({ t: now, x: cx, y: cy })
          while (trail.length && now - trail[0].t > 800) trail.shift()
          const moving = trail.some((p) => Math.abs(p.x - cx) > 0.02 || Math.abs(p.y - cy) > 0.02)
          if (moving) {
            countStart = 0
            setCountUi(null)
            show('still')
            return
          }
          if (!goodSince) goodSince = now
          if (!countStart && now - goodSince > 600) {
            countStart = now
            show('still', false)
          }
          if (!countStart) return
          const left = 3 - Math.floor((now - countStart) / 1000)
          if (left > 0) {
            setCountUi(left)
            return
          }
          // Capture this view.
          setCountUi(null)
          const mask = res.segmentationMasks && res.segmentationMasks[0]
          let maskData: Shot['mask'] = null
          try {
            if (mask)
              maskData = { w: mask.width, h: mask.height, data: mask.getAsFloat32Array().slice() }
          } catch {
            maskData = null
          }
          const canvas = document.createElement('canvas')
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          canvas.getContext('2d')!.drawImage(video, 0, 0)
          shots.current.push({
            view: id,
            pts,
            mask: maskData,
            w: video.videoWidth,
            h: video.videoHeight,
            photo: canvas.toDataURL('image/jpeg', 0.7),
          })
          goodSince = 0
          countStart = 0
          trail.length = 0
          if (view < VIEWS.length - 1) {
            view += 1
            setViewIdx(view)
            show('got', true, true)
            pauseUntil = now + 3200
            setTimeout(() => !stopped && show('intro-' + VIEWS[view].id, true, true), 1100)
          } else {
            show('done', true, true)
            stopped = true
            cancelAnimationFrame(raf)
            stream?.getTracks().forEach((t) => t.stop())
            setTimeout(() => onDone(shots.current), 600)
          }
        })
      }
      raf = requestAnimationFrame(tick)
    }
    void begin()
    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((t) => t.stop())
      if (typeof window !== 'undefined' && 'speechSynthesis' in window)
        window.speechSynthesis.cancel()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleMute = () => {
    muted.current = !muted.current
    setMutedUi(muted.current)
    if (muted.current && 'speechSynthesis' in window) window.speechSynthesis.cancel()
  }

  void phrases

  return (
    <div className="cam">
      <video ref={videoRef} className="cam-video" playsInline muted />
      <div className="cam-top">
        <button className="icon-btn light" onClick={onCancel} aria-label="Close">
          <Icon name="close" />
        </button>
        <div className="cam-steps">
          {VIEWS.map((v, i) => (
            <span key={v.id} className={i < viewIdx ? 'done' : i === viewIdx ? 'on' : ''}>
              {i < viewIdx ? <Icon name="check" size={13} /> : null}
              {v.title}
            </span>
          ))}
        </div>
        <button
          className="icon-btn light"
          onClick={toggleMute}
          aria-label={mutedUi ? 'Turn voice on' : 'Turn voice off'}
        >
          <Icon name={mutedUi ? 'mute' : 'sound'} />
        </button>
      </div>
      {phase === 'live' && (
        <svg className="cam-guide" viewBox="0 0 120 240" aria-hidden="true">
          {VIEWS[viewIdx].id === 'side' ? (
            <path d="M60 14a13 13 0 110 26 13 13 0 010-26zM55 44h11l4 32 2 52-4 46 2 52H58l-4-52-2-46-2-52z" />
          ) : (
            <path d="M60 14a13 13 0 110 26 13 13 0 010-26zM40 46h40l14 54-8 3-8-32v52l4 62H70l-10-58-10 58H38l4-62V71l-8 32-8-3z" />
          )}
        </svg>
      )}
      {count !== null && <div className="cam-count">{count}</div>}
      <div className="cam-caption">
        {phase === 'loading' && (
          <>
            <span className="spinner light" />
            <p>Getting the camera and measuring tool ready…</p>
          </>
        )}
        {phase === 'live' && <p>{caption}</p>}
        {phase === 'error' && (
          <>
            <p>{problem}</p>
            <div className="cam-actions">
              {inFrame() && (
                <button className="btn primary slim" onClick={openOwnTab}>
                  Open in its own tab
                </button>
              )}
              <button className="btn ghost slim" onClick={onManual}>
                Enter measurements by hand
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// `subject` is set when a tailor measures a walk-in client; otherwise the signed-in client measures themselves.
function CaptureFlow({
  me,
  subject,
  onCancel,
  onSaved,
  onManual,
}: {
  me: Account
  subject?: Account
  onCancel: () => void
  onSaved: (m: Measurement) => void
  onManual: () => void
}) {
  const person = subject || me
  const self = !subject
  const [step, setStep] = useState<'intro' | 'camera' | 'review'>('intro')
  const [height, setHeight] = useState('')
  const [voice, setVoice] = useState(true)
  const [shots, setShots] = useState<Shot[]>([])
  const [values, setValues] = useState<Values>({})
  const [flagged, setFlagged] = useState<string[]>([])
  const [label, setLabel] = useState(
    self
      ? 'My measurements'
      : 'Camera ' + new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
  )
  const [busy, setBusy] = useState(false)
  const h = Number(height)

  const start = () => {
    // Speaking once inside the tap unlocks the voice on iPhone.
    if (voice && 'speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(' ')
      window.speechSynthesis.speak(u)
    }
    void loadPose().catch(() => {})
    setStep('camera')
  }

  const save = async () => {
    setBusy(true)
    try {
      const keep: Values = {}
      for (const f of fieldsFor(person.gender)) if (values[f.key]) keep[f.key] = values[f.key]
      const pdf = measurementPdf({
        name: person.name,
        label,
        height: h,
        values: keep,
        gender: person.gender,
        method:
          'Measured with the Stitch Connect camera from front, back and side photos' +
          (self ? '' : ' by ' + me.name + (me.studio ? ', ' + me.studio : '')) +
          '. Please confirm at the first fitting.',
      })
      const file = await uploadBlob(pdf, fileSlug(label))
      const r = self
        ? await api<{ measurement: Measurement }>('saveMeasurement', {
            label,
            source: 'camera',
            height: h,
            values: keep,
            fileId: file.id,
          })
        : await api<{ measurement: Measurement }>('addClientMeasurement', {
            clientId: person.id,
            label,
            method: 'camera',
            height: h,
            values: keep,
            fileId: file.id,
          })
      onSaved(r.measurement)
    } catch (e) {
      toast((e as Error).message)
      setBusy(false)
    }
  }

  if (step === 'camera') {
    return (
      <LiveCamera
        heightCm={h}
        lang={voice ? person.language || me.language : 'en'}
        onCancel={() => setStep('intro')}
        onManual={onManual}
        onDone={(s) => {
          const result = analyse(s, h)
          setShots(s)
          setValues(result.values)
          setFlagged(result.estimated)
          setStep('review')
        }}
      />
    )
  }

  if (step === 'review') {
    return (
      <div className="page fade-in">
        <TopBar
          onBack={() => setStep('intro')}
          title={self ? 'Your measurements' : first(person.name) + "'s measurements"}
        />
        <div className="pad form">
          <div className="shots">
            {shots.map((s) => (
              <figure key={s.view}>
                <img src={s.photo} alt={s.view + ' view'} />
                <figcaption>{s.view}</figcaption>
              </figure>
            ))}
          </div>
          <p className="muted">
            {self
              ? 'These come from your three photos. Check them and fix anything that looks off. Your tailor will confirm at the first fitting.'
              : 'These come from the three photos. Check them against your tape and fix anything that looks off.'}
          </p>
          <ValuesEditor
            values={values}
            onChange={setValues}
            flagged={flagged}
            gender={person.gender}
          />
          <label className="field">
            <span>Save as</span>
            <input value={label} onChange={(e) => setLabel(e.target.value)} />
          </label>
        </div>
        <div className="foot">
          <button className="btn primary" onClick={() => void save()} disabled={busy}>
            {busy ? 'Saving…' : 'Save as PDF'}
          </button>
          <button className="btn ghost" onClick={() => setStep('camera')} disabled={busy}>
            Measure again
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="page fade-in">
      <TopBar onBack={onCancel} title="Live measurement" />
      <div className="pad form">
        <h1 className="serif h1">Three photos, one minute</h1>
        <p className="muted">
          {self
            ? 'The camera guides you by voice through a front, back and side view, then works out your measurements.'
            : 'Stand back with the phone. The voice tells ' +
              first(person.name) +
              ' how to stand for a front, back and side view.'}
        </p>
        <ul className="checklist">
          <li>Wear fitted clothes and tie back long hair.</li>
          <li>Find a spot with about two metres of space and a plain wall.</li>
          <li>Lean your phone at waist height so the camera faces you.</li>
        </ul>
        <label className="field">
          <span>{self ? 'Your height' : first(person.name) + "'s height"}</span>
          <span className="inline-unit big">
            <input
              value={height}
              onChange={(e) => setHeight(e.target.value.replace(/[^\d.]/g, ''))}
              inputMode="decimal"
              placeholder="165"
            />
            <em>cm</em>
          </span>
          <small className="hint">
            Height turns the photos into real sizes, so make it accurate.
          </small>
        </label>
        <button className={'toggle-row' + (voice ? ' on' : '')} onClick={() => setVoice(!voice)}>
          <Icon name={voice ? 'sound' : 'mute'} />
          <span>
            <b>Voice guide</b>
            <small>{voice ? 'On, in ' + langInfo(me.language).name : 'Off'}</small>
          </span>
          <span className="switch-pill" />
        </button>
      </div>
      <div className="foot">
        <button className="btn primary" onClick={start} disabled={!(h >= 100 && h <= 230)}>
          <Icon name="camera" size={18} /> Start camera
        </button>
        <button className="btn ghost" onClick={onManual}>
          Enter by hand instead
        </button>
      </div>
    </div>
  )
}

/* =====================================================================
   Chat
   ===================================================================== */

function VoicePlayer({
  file,
  duration,
  mine,
}: {
  file: FileInfo
  duration: number
  mine: boolean
}) {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const [length, setLength] = useState(duration)
  const toggle = () => {
    const a = audio.current
    if (!a) return
    if (a.paused) void a.play().catch(() => toast('This voice note could not play on this device.'))
    else a.pause()
  }
  return (
    <div className={'voice' + (mine ? ' mine' : '')}>
      <button
        className="voice-btn"
        onClick={toggle}
        aria-label={playing ? 'Pause' : 'Play voice note'}
      >
        <Icon name={playing ? 'pause' : 'play'} size={18} />
      </button>
      <span className="voice-track">
        <span style={{ width: progress * 100 + '%' }} />
      </span>
      <small>{clock(playing || progress ? (audio.current?.currentTime ?? 0) : length)}</small>
      <audio
        ref={audio}
        src={file.url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false)
          setProgress(0)
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration
          if (Number.isFinite(d) && d > 0) setLength(d)
        }}
        onTimeUpdate={(e) => {
          const a = e.currentTarget
          const d = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : length
          setProgress(d ? Math.min(1, a.currentTime / d) : 0)
        }}
      />
    </div>
  )
}

function FileBubble({ file, mine }: { file: FileInfo; mine: boolean }) {
  if (file.mimeType.startsWith('image/')) {
    return (
      <a href={file.url} target="_blank" rel="noreferrer" className="bubble-img">
        <img src={file.url} alt={file.name} />
      </a>
    )
  }
  return (
    <a
      className={'file-chip' + (mine ? ' mine' : '')}
      href={file.url}
      target="_blank"
      rel="noreferrer"
    >
      <Icon name="file" size={22} />
      <span>
        <b>{file.name}</b>
        <small>{sizeOf(file.size)} · tap to open</small>
      </span>
    </a>
  )
}

function TextBubble({ m, mine, myLang }: { m: Msg; mine: boolean; myLang: string }) {
  const needs = !mine && m.lang !== myLang
  const [original, setOriginal] = useState(false)
  const tr = useTranslated(m.text, m.lang, myLang, needs)
  const showText = needs && !original && tr.status === 'done' ? tr.text : m.text
  return (
    <>
      <p className={'bubble' + (needs && tr.status === 'loading' ? ' fading' : '')}>{showText}</p>
      {needs && tr.status === 'done' && (
        <button className="tr-note" onClick={() => setOriginal(!original)}>
          <Icon name="globe" size={12} />
          {original
            ? 'Show translation'
            : 'Translated from ' + langInfo(m.lang).name + ' · see original'}
        </button>
      )}
      {needs && tr.status === 'failed' && (
        <span className="tr-note">Could not translate from {langInfo(m.lang).name}</span>
      )}
    </>
  )
}

function Recorder({
  onCancel,
  onSend,
}: {
  onCancel: () => void
  onSend: (blob: Blob, seconds: number, type: string) => void
}) {
  const [seconds, setSeconds] = useState(0)
  const rec = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const startedAt = useRef(0)
  const sendOnStop = useRef(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setInterval> | undefined
    let cancelled = false
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      } catch (e) {
        toast(deviceProblem(e, 'microphone'))
        onCancel()
        return
      }
      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const type =
        ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(
          (t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t),
        ) || ''
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
      rec.current = r
      r.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data)
      r.onstop = () => {
        stream?.getTracks().forEach((t) => t.stop())
        if (!sendOnStop.current) return
        const mime = (r.mimeType || type || 'audio/webm').split(';')[0]
        const blob = new Blob(chunksRef.current, { type: mime })
        onSend(blob, (performance.now() - startedAt.current) / 1000, mime)
      }
      startedAt.current = performance.now()
      r.start(250)
      timer = setInterval(() => {
        const s = (performance.now() - startedAt.current) / 1000
        setSeconds(s)
        if (s >= 120) {
          sendOnStop.current = true
          r.stop()
        }
      }, 250)
    })()
    return () => {
      cancelled = true
      if (timer) clearInterval(timer)
      if (rec.current && rec.current.state !== 'inactive') rec.current.stop()
      stream?.getTracks().forEach((t) => t.stop())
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
      <button className="icon-btn" onClick={() => finish(false)} aria-label="Delete recording">
        <Icon name="trash" />
      </button>
      <span className="rec-dot" />
      <span className="rec-time">{clock(seconds)}</span>
      <span className="rec-hint">Recording…</span>
      <button className="send" onClick={() => finish(true)} aria-label="Send voice note">
        <Icon name="send" size={18} />
      </button>
    </div>
  )
}

function Thread({
  me,
  otherId,
  draft,
  piece: startPiece,
  onBack,
  onOpenProfile,
  measurements,
}: {
  me: Account
  otherId: string
  draft?: string
  piece?: Piece
  onBack: () => void
  onOpenProfile?: () => void
  measurements?: Measurement[]
}) {
  const [other, setOther] = useState<Account | null>(null)
  const [messages, setMessages] = useState<Msg[] | null>(null)
  const [order, setOrder] = useState<Order | null>(null)
  const [text, setText] = useState(draft || '')
  const [attach, setAttach] = useState(false)
  const [recording, setRecording] = useState(false)
  const [sending, setSending] = useState(false)
  const [about, setAbout] = useState<Piece | null>(startPiece || null)
  const [viewing, setViewing] = useState<Piece | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const latest = useRef('')

  const merge = (incoming: Msg[]) => {
    if (!incoming.length) return
    setMessages((current) => {
      const list = current ? [...current] : []
      const ids = new Set(list.map((m) => m.id))
      incoming.forEach((m) => !ids.has(m.id) && list.push(m))
      list.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
      latest.current = list[list.length - 1].createdAt
      markSeen(otherId, latest.current)
      return list
    })
  }

  usePoll(
    async () => {
      const r = await api<{ other: Account; messages: Msg[]; order?: Order | null }>('messages', {
        otherId,
        since: latest.current || undefined,
      })
      setOther(r.other)
      setOrder(r.order || null)
      if (!latest.current) setMessages(r.messages)
      merge(r.messages)
      if (!r.messages.length) setMessages((c) => c || [])
    },
    2500,
    [otherId],
  )

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages?.length])

  const send = async (body: Record<string, unknown>) => {
    setSending(true)
    try {
      const r = await api<{ message: Msg }>('send', { otherId, lang: me.language, ...body })
      merge([r.message])
      return true
    } catch (e) {
      toast((e as Error).message)
      return false
    } finally {
      setSending(false)
    }
  }

  const sendText = async () => {
    const t = text.trim()
    if (!t) return
    setText('')
    const pieceId = about ? about.id : undefined
    const ok = await send({ kind: 'text', text: t, pieceId })
    if (!ok) setText(t)
    else setAbout(null)
  }

  const sendFile = async (file?: File | null) => {
    if (!file) return
    setAttach(false)
    try {
      setSending(true)
      const blob = await compressImage(file)
      const name = file.type.startsWith('image/')
        ? file.name.replace(/\.[^.]+$/, '') + '.jpg'
        : file.name
      const info = await uploadBlob(blob, name)
      await send({ kind: 'file', fileId: info.id, fileName: name })
    } catch (e) {
      toast((e as Error).message)
      setSending(false)
    }
  }

  const sendVoice = async (blob: Blob, seconds: number, mime: string) => {
    setRecording(false)
    if (seconds < 0.8) return toast('Hold on a little longer to record a voice note.')
    try {
      setSending(true)
      const ext = mime.includes('mp4') ? '.m4a' : mime.includes('ogg') ? '.ogg' : '.webm'
      const info = await uploadBlob(blob, 'Voice note' + ext)
      await send({
        kind: 'voice',
        fileId: info.id,
        fileName: 'Voice note',
        duration: Math.round(seconds),
      })
    } catch (e) {
      toast((e as Error).message)
      setSending(false)
    }
  }

  return (
    <div className="page chat fade-in">
      <TopBar
        onBack={onBack}
        title={other ? titleOf(other) : ''}
        onTitle={onOpenProfile}
        right={
          other ? (
            <a className="icon-btn" href={'tel:+' + other.phone} aria-label={'Call ' + other.name}>
              <Icon name="phone" />
            </a>
          ) : undefined
        }
      />
      {me.role === 'client' && order && <OrderTracker order={order} />}
      {other && other.language !== me.language && (
        <p className="lang-banner">
          <Icon name="globe" size={14} /> {first(other.name)} writes in{' '}
          {langInfo(other.language).name}. Their messages are translated for you.
        </p>
      )}
      <div className="messages">
        {messages === null && <Loading />}
        {messages && messages.length === 0 && (
          <p className="muted center small">
            {other && other.role === 'tailor'
              ? 'Say hello and tell ' + first(other.name) + ' what you would like made.'
              : 'No messages yet.'}
          </p>
        )}
        {messages &&
          messages.map((m, i) => {
            const mine = m.from === me.id
            const showDay =
              i === 0 || shortDate(messages[i - 1].createdAt) !== shortDate(m.createdAt)
            if (m.system === 'recommend') {
              return (
                <div key={m.id}>
                  {showDay && <p className="day">{shortDate(m.createdAt)}</p>}
                  <p className="system-note">
                    <Icon name="share" size={14} />{' '}
                    {mine ? 'You recommended this workshop to a friend.' : m.text}
                  </p>
                </div>
              )
            }
            return (
              <div key={m.id}>
                {showDay && <p className="day">{shortDate(m.createdAt)}</p>}
                <div className={'msg' + (mine ? ' mine' : '')}>
                  {m.piece && (
                    <button className="reply-card" onClick={() => setViewing(m.piece)}>
                      {m.piece.image ? (
                        <img src={m.piece.image} alt="" />
                      ) : (
                        <Swatch piece={m.piece} />
                      )}
                      <span>
                        <small>About this piece</small>
                        <b>{m.piece.name}</b>
                      </span>
                    </button>
                  )}
                  {m.kind === 'text' && <TextBubble m={m} mine={mine} myLang={me.language} />}
                  {m.kind === 'file' && m.file && <FileBubble file={m.file} mine={mine} />}
                  {m.kind === 'voice' && m.file && (
                    <VoicePlayer file={m.file} duration={m.duration} mine={mine} />
                  )}
                  {m.kind === 'measurement' && m.measurement && (
                    <div className="msg-measure">
                      <MeasureCard m={m.measurement} compact={false} />
                    </div>
                  )}
                  {m.kind === 'measurement' && !m.measurement && (
                    <p className="bubble">Measurements (removed)</p>
                  )}
                  <small>{timeOf(m.createdAt)}</small>
                </div>
              </div>
            )
          })}
        <div ref={endRef} />
      </div>
      {about && !recording && (
        <div className="attach-bar">
          {about.image ? <img src={about.image} alt="" /> : <Swatch piece={about} />}
          <span>
            <small>Asking about</small>
            <b>{about.name}</b>
          </span>
          <button className="icon-btn" onClick={() => setAbout(null)} aria-label="Remove the piece">
            <Icon name="close" size={18} />
          </button>
        </div>
      )}
      {viewing && <PieceViewer piece={viewing} onClose={() => setViewing(null)} />}
      {recording ? (
        <Recorder
          onCancel={() => setRecording(false)}
          onSend={(b, s, t) => void sendVoice(b, s, t)}
        />
      ) : (
        <div className="composer">
          <button
            className="icon-btn"
            onClick={() => setAttach(true)}
            aria-label="Attach"
            disabled={sending}
          >
            <Icon name="clip" />
          </button>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void sendText()
            }}
            placeholder={sending ? 'Sending…' : 'Write a message'}
          />
          {text.trim() ? (
            <button
              className="send"
              onClick={() => void sendText()}
              disabled={sending}
              aria-label="Send"
            >
              <Icon name="send" size={18} />
            </button>
          ) : (
            <button
              className="send"
              onClick={() => setRecording(true)}
              disabled={sending}
              aria-label="Record a voice note"
            >
              <Icon name="mic" size={19} />
            </button>
          )}
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*,application/pdf"
        hidden
        onChange={(e) => void sendFile(e.target.files && e.target.files[0])}
      />
      {attach && (
        <Sheet onClose={() => setAttach(false)}>
          <div className="sheet-body">
            <h2 className="serif h2">Send something</h2>
            {me.role === 'client' && measurements && measurements.length > 0 && (
              <>
                <p className="kicker">Your measurements</p>
                <div className="list">
                  {measurements.map((m) => (
                    <button
                      key={m.id}
                      className="row"
                      onClick={() => {
                        setAttach(false)
                        void send({ kind: 'measurement', measurementId: m.id })
                      }}
                    >
                      <span className="row-icon">
                        <Icon name="ruler" />
                      </span>
                      <span className="row-text">
                        <b>{m.label}</b>
                        <small>
                          {shortDate(m.createdAt)} · {sourceLabel(m)}
                        </small>
                      </span>
                      <Icon name="send" size={16} />
                    </button>
                  ))}
                </div>
              </>
            )}
            <button className="btn ghost" onClick={() => fileRef.current?.click()}>
              <Icon name="upload" size={18} /> Photo or PDF
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

function ThreadPreview({ t, me }: { t: Thread; me: Account }) {
  const mine = t.last.from === me.id
  const tr = useTranslated(
    t.last.text,
    t.other.language,
    me.language,
    !mine && t.last.kind === 'text' && t.other.language !== me.language,
  )
  const text =
    t.last.kind === 'voice'
      ? 'Voice note'
      : t.last.kind === 'measurement'
        ? 'Measurements'
        : t.last.kind === 'file'
          ? 'Photo or file'
          : tr.status === 'done'
            ? tr.text
            : t.last.text
  return (
    <small>
      {mine ? 'You: ' : ''}
      {text}
    </small>
  )
}

function Inbox({
  me,
  threads,
  onOpen,
  title,
  empty,
}: {
  me: Account
  threads: Thread[] | null
  onOpen: (id: string) => void
  title: string
  empty: string
}) {
  return (
    <div className="page fade-in">
      <div className="pad">
        <h1 className="serif h1 top">{title}</h1>
      </div>
      {threads === null ? (
        <Loading />
      ) : threads.length === 0 ? (
        <p className="muted pad">{empty}</p>
      ) : (
        <div className="list pad">
          {threads.map((t) => {
            const isNew = unread(t, me)
            return (
              <button
                key={t.other.id}
                className={'row' + (isNew ? ' unread' : '')}
                onClick={() => onOpen(t.other.id)}
              >
                <Avatar account={t.other} size={44} />
                <span className="row-text">
                  <b>{titleOf(t.other)}</b>
                  <ThreadPreview t={t} me={me} />
                  {t.order && (
                    <span className={'order-chip s-' + t.order}>{clientStatus(t.order)}</span>
                  )}
                </span>
                <span className="row-meta">
                  <small className="muted">{shortDate(t.last.createdAt)}</small>
                  {isNew && <i className="dot" />}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/* =====================================================================
   Client side
   ===================================================================== */

type Nearby = 'any' | 'city' | 'region' | 'country'

const sameText = (a: string, b: string) =>
  Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase())

// 0 = same city, 1 = same region, 2 = same country, 3 = elsewhere
function closeness(me: Account, t: Account) {
  if (!me.country || t.country !== me.country) return 3
  if (sameText(t.city, me.city)) return 0
  if (sameText(t.region, me.region)) return 1
  return 2
}

function Tailors({
  me,
  onOpen,
  onPiece,
}: {
  me: Account
  onOpen: (id: string) => void
  onPiece: (p: Piece, t: Account) => void
}) {
  const [tailors, setTailors] = useState<TailorCard[] | null>(null)
  const [near, setNear] = useState<Nearby>('any')
  const [style, setStyle] = useState('')
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{
    q: string
    pieces: FoundPiece[]
    tailors: Account[]
  } | null>(null)
  const [searching, setSearching] = useState(false)
  const term = query.trim()
  useEffect(() => {
    if (term.length < 2) {
      setFound(null)
      return
    }
    let live = true
    setSearching(true)
    const t = setTimeout(() => {
      api<{ q: string; pieces: FoundPiece[]; tailors: Account[] }>('search', { q: term })
        .then((r) => live && setFound(r))
        .catch((e) => live && toast((e as Error).message))
        .finally(() => live && setSearching(false))
    }, 300)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [term])
  usePoll(
    async () => {
      const r = await api<{ tailors: TailorCard[] }>('tailors')
      setTailors(r.tailors)
    },
    15000,
    [],
  )
  const limit = { any: 3, country: 2, region: 1, city: 0 }[near]
  const shown = (tailors || [])
    .filter((t) => closeness(me, t) <= limit)
    .filter((t) => !style || t.specialties.includes(style))
    .sort((a, b) => closeness(me, a) - closeness(me, b))
  const isNew = (t: TailorCard) =>
    t.createdAt && Date.now() - new Date(t.createdAt).getTime() < 7 * 24 * 3600 * 1000

  return (
    <div className="page fade-in">
      <div className="pad home-head">
        <div>
          <p className="muted small">Hi {first(me.name)}</p>
          <h1 className="serif h1 top">Find your tailor</h1>
        </div>
      </div>
      <div className="pad">
        <label className="search">
          <Icon name="search" size={18} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search a style, like kaba, or a tailor"
            enterKeyHint="search"
          />
          {query && (
            <button className="clear" onClick={() => setQuery('')} aria-label="Clear search">
              <Icon name="close" size={16} />
            </button>
          )}
        </label>
        {term.length < 2 && (
          <div className="filters">
            <span className="select-wrap small">
              <Icon name="pin" size={15} />
              <select
                value={near}
                onChange={(e) => setNear(e.target.value as Nearby)}
                aria-label="Where"
              >
                <option value="any">Anywhere</option>
                {me.city && <option value="city">In {me.city}</option>}
                {me.region && <option value="region">In {me.region}</option>}
                {me.countryName && <option value="country">In {me.countryName}</option>}
              </select>
              <Icon name="down" size={14} />
            </span>
            <span className="select-wrap small">
              <Icon name="filter" size={15} />
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                aria-label="Specialisation"
              >
                <option value="">All styles</option>
                {SPECIALTIES.map((x) => (
                  <option key={x} value={x}>
                    {x}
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
          {!found || (searching && found.q !== term) ? (
            <Loading text="Searching every workshop…" />
          ) : (
            <>
              <p className="kicker spaced">
                {found.pieces.length
                  ? found.pieces.length +
                    (found.pieces.length === 1 ? ' piece' : ' pieces') +
                    ' for “' +
                    found.q +
                    '”'
                  : 'No pieces called “' + found.q + '” yet'}
              </p>
              {found.pieces.length > 0 && (
                <div className="grid">
                  {found.pieces.map((p) => (
                    <button key={p.id} className="piece" onClick={() => onPiece(p, p.tailor)}>
                      <Swatch piece={p} />
                      <span className="piece-name">{p.name}</span>
                      <span className="piece-by">
                        <Avatar account={p.tailor} size={20} /> {p.tailor.studio || p.tailor.name}
                      </span>
                      {p.shelf === 'ready' ? (
                        <span className="price">{p.price}</span>
                      ) : (
                        <span className="piece-note">Made to measure</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
              {found.tailors.length > 0 && (
                <>
                  <p className="kicker spaced">Tailors</p>
                  <div className="list">
                    {found.tailors.map((t) => (
                      <button key={t.id} className="row" onClick={() => onOpen(t.id)}>
                        <Avatar account={t} size={44} />
                        <span className="row-text">
                          <b>{t.studio || t.name}</b>
                          <small>
                            {[t.craft, t.location].filter(Boolean).join(' · ') || t.name}
                          </small>
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {!found.pieces.length && !found.tailors.length && (
                <p className="muted">
                  Try another word, or message a tailor and describe what you want. Many make styles
                  they have not posted yet.
                </p>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="pad tailor-list">
          {tailors === null && <Loading text="Finding tailors…" />}
          {shown.map((t) => (
            <button key={t.id} className="tailor-card" onClick={() => onOpen(t.id)}>
              <span className="tailor-top">
                <Avatar account={t} size={52} />
                <span className="row-text">
                  <b className="serif name">
                    {t.studio || t.name}
                    {isNew(t) && <em className="new-tag">New</em>}
                  </b>
                  <small>
                    {t.name}
                    {t.location ? ' · ' + t.location : ''}
                    {closeness(me, t) === 0 ? ' · near you' : ''}
                  </small>
                </span>
              </span>
              {t.craft && <span className="craft">{t.craft}</span>}
              {t.pieces.length > 0 ? (
                <span className="strip">
                  {t.pieces.map((p) => (
                    <Swatch key={p.id} piece={p} />
                  ))}
                </span>
              ) : (
                <span className="craft muted">
                  Workshop is still being set up. You can already send a message.
                </span>
              )}
            </button>
          ))}
          {tailors && shown.length === 0 && (
            <p className="muted">
              {near !== 'any' || style
                ? 'No tailors match. Try a wider area or another style.'
                : 'No tailors yet.'}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function TailorWorkshop({
  id,
  onBack,
  onChat,
  onPiece,
}: {
  id: string
  onBack: () => void
  onChat: () => void
  onPiece: (p: Piece, t: Account) => void
}) {
  const [data, setData] = useState<{ tailor: Account; pieces: Piece[] } | null>(null)
  usePoll(
    async () => {
      setData(await api('workshop', { tailorId: id }))
    },
    20000,
    [id],
  )
  if (!data)
    return (
      <div className="page">
        <TopBar onBack={onBack} />
        <Loading />
      </div>
    )
  return (
    <Workshop
      tailor={data.tailor}
      pieces={data.pieces}
      owner={false}
      onBack={onBack}
      onChat={onChat}
      onOpen={(p) => onPiece(p, data.tailor)}
    />
  )
}

function ClientMeasurements({
  items,
  tailors,
  onCapture,
  onManual,
  onUploaded,
  onSendTo,
  onDelete,
}: {
  items: Measurement[] | null
  tailors: Account[]
  onCapture: () => void
  onManual: () => void
  onUploaded: (m: Measurement) => void
  onSendTo: (m: Measurement, tailorId: string) => void
  onDelete: (m: Measurement) => void
}) {
  const [sending, setSending] = useState<Measurement | null>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const upload = async (file?: File | null) => {
    if (!file) return
    setBusy(true)
    try {
      const blob = await compressImage(file)
      const info = await uploadBlob(blob, file.name)
      const r = await api<{ measurement: Measurement }>('saveMeasurement', {
        label: file.name.replace(/\.[^.]+$/, ''),
        source: 'upload',
        fileId: info.id,
      })
      onUploaded(r.measurement)
      toast('Saved to your measurements')
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page fade-in">
      <div className="pad">
        <h1 className="serif h1 top">Measurements</h1>
        <p className="muted">
          Measure yourself with the camera, or upload a sheet you already have. Send them to any
          tailor in one tap.
        </p>
        <button className="hero-tile" onClick={onCapture}>
          <span className="hero-icon">
            <Icon name="camera" size={26} />
          </span>
          <span>
            <b>Live measurement</b>
            <small>A voice guides you through three poses</small>
          </span>
        </button>
        <div className="two">
          <button className="tile" onClick={() => fileRef.current?.click()} disabled={busy}>
            <Icon name="upload" size={22} />
            <b>{busy ? 'Uploading…' : 'Upload a file'}</b>
            <small>PDF or photo</small>
          </button>
          <button className="tile" onClick={onManual}>
            <Icon name="pen" size={22} />
            <b>Type them in</b>
            <small>If you know your sizes</small>
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf,image/*"
          hidden
          onChange={(e) => {
            void upload(e.target.files && e.target.files[0])
            e.target.value = ''
          }}
        />
        {items === null && <Loading />}
        {items && items.length > 0 && <p className="kicker spaced">Saved</p>}
        <div className="list">
          {items &&
            items.map((m) => (
              <MeasureCard
                key={m.id}
                m={m}
                compact
                actions={
                  <>
                    <button className="chip" onClick={() => setSending(m)}>
                      Send to a tailor
                    </button>
                    {m.source !== 'tailor' && (
                      <button
                        className="chip ghost"
                        onClick={() => onDelete(m)}
                        aria-label="Delete"
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    )}
                  </>
                }
              />
            ))}
        </div>
      </div>
      {sending && (
        <Sheet onClose={() => setSending(null)}>
          <div className="sheet-body">
            <h2 className="serif h2">Send to which tailor?</h2>
            {tailors.length === 0 && <p className="muted">There are no tailors yet.</p>}
            <div className="list">
              {tailors.map((t) => (
                <button
                  key={t.id}
                  className="row"
                  onClick={() => {
                    onSendTo(sending, t.id)
                    setSending(null)
                  }}
                >
                  <Avatar account={t} size={40} />
                  <span className="row-text">
                    <b>{titleOf(t)}</b>
                    <small>{t.name}</small>
                  </span>
                  <Icon name="send" size={16} />
                </button>
              ))}
            </div>
          </div>
        </Sheet>
      )}
    </div>
  )
}

type ClientView =
  | { t: 'tailors' }
  | { t: 'workshop'; id: string }
  | { t: 'inbox' }
  | { t: 'thread'; id: string; draft?: string; piece?: Piece; from: ClientView }
  | { t: 'measure' }
  | { t: 'capture' }
  | { t: 'manual' }
  | { t: 'profile' }

// A shared link like /?t=<tailor id> opens that workshop.
function linkedTailor() {
  try {
    const id = new URLSearchParams(window.location.search).get('t')
    if (id) window.history.replaceState(null, '', window.location.pathname)
    return id
  } catch {
    return null
  }
}

function ClientApp({
  me,
  setMe,
  signOut,
}: {
  me: Account
  setMe: (a: Account) => void
  signOut: () => void
}) {
  const [view, setView] = useState<ClientView>(() => {
    const id = linkedTailor()
    return id ? { t: 'workshop', id } : { t: 'tailors' }
  })
  const [piece, setPiece] = useState<{ p: Piece; t: Account } | null>(null)
  const [threads, setThreads] = useState<Thread[] | null>(null)
  const [measures, setMeasures] = useState<Measurement[] | null>(null)
  const [tailorList, setTailorList] = useState<Account[]>([])

  usePoll(
    async () => {
      const r = await api<{ threads: Thread[] }>('threads')
      setThreads(r.threads)
    },
    5000,
    [],
  )

  const loadMeasures = useCallback(async () => {
    const r = await api<{ measurements: Measurement[] }>('measurements')
    setMeasures(r.measurements)
  }, [])

  useEffect(() => {
    void loadMeasures().catch(() => {})
  }, [loadMeasures])

  useEffect(() => {
    if (view.t !== 'measure') return
    api<{ tailors: TailorCard[] }>('tailors')
      .then((r) => setTailorList(r.tailors))
      .catch(() => {})
    void loadMeasures().catch(() => {})
  }, [view.t, loadMeasures])

  const talked = new Set((threads || []).map((t) => t.other.id))
  const sortedTailors = [...tailorList].sort(
    (a, b) => Number(talked.has(b.id)) - Number(talked.has(a.id)),
  )

  const unreadCount = threads ? threads.filter((t) => unread(t, me)).length : 0
  const tab =
    view.t === 'workshop'
      ? 'tailors'
      : view.t === 'thread'
        ? 'inbox'
        : view.t === 'capture' || view.t === 'manual'
          ? 'measure'
          : view.t
  const showTabs =
    view.t === 'tailors' || view.t === 'inbox' || view.t === 'measure' || view.t === 'profile'

  let screen: ReactNode = null
  if (view.t === 'profile') {
    screen = <ProfilePage me={me} onSignOut={signOut} onUpdated={setMe} />
  } else if (view.t === 'tailors') {
    screen = (
      <Tailors
        me={me}
        onOpen={(id) => setView({ t: 'workshop', id })}
        onPiece={(p, t) => setPiece({ p, t })}
      />
    )
  } else if (view.t === 'workshop') {
    screen = (
      <TailorWorkshop
        id={view.id}
        onBack={() => setView({ t: 'tailors' })}
        onChat={() => setView({ t: 'thread', id: view.id, from: view })}
        onPiece={(p, t) => setPiece({ p, t })}
      />
    )
  } else if (view.t === 'inbox') {
    screen = (
      <Inbox
        me={me}
        threads={threads}
        onOpen={(id) => setView({ t: 'thread', id, from: { t: 'inbox' } })}
        title="Messages"
        empty="When you message a tailor, the conversation shows up here."
      />
    )
  } else if (view.t === 'thread') {
    screen = (
      <Thread
        key={view.id}
        me={me}
        otherId={view.id}
        draft={view.draft}
        piece={view.piece}
        measurements={measures || []}
        onBack={() => setView(view.from)}
        onOpenProfile={() => setView({ t: 'workshop', id: view.id })}
      />
    )
  } else if (view.t === 'measure') {
    screen = (
      <ClientMeasurements
        items={measures}
        tailors={sortedTailors}
        onCapture={() => setView({ t: 'capture' })}
        onManual={() => setView({ t: 'manual' })}
        onUploaded={(m) => setMeasures((c) => [m, ...(c || [])])}
        onDelete={async (m) => {
          try {
            await api('deleteMeasurement', { id: m.id })
            setMeasures((c) => (c || []).filter((x) => x.id !== m.id))
          } catch (e) {
            toast((e as Error).message)
          }
        }}
        onSendTo={async (m, tailorId) => {
          try {
            await api('send', {
              otherId: tailorId,
              kind: 'measurement',
              measurementId: m.id,
              lang: me.language,
            })
            setView({ t: 'thread', id: tailorId, from: { t: 'measure' } })
          } catch (e) {
            toast((e as Error).message)
          }
        }}
      />
    )
  } else if (view.t === 'capture') {
    screen = (
      <CaptureFlow
        me={me}
        onCancel={() => setView({ t: 'measure' })}
        onManual={() => setView({ t: 'manual' })}
        onSaved={(m) => {
          setMeasures((c) => [m, ...(c || [])])
          setView({ t: 'measure' })
          toast('Measurements saved as PDF')
        }}
      />
    )
  } else if (view.t === 'manual') {
    screen = (
      <ManualMeasure
        title="Type in your sizes"
        intro="Fill in what you know. Leave the rest blank."
        defaultLabel="My measurements"
        personName={me.name}
        gender={me.gender}
        method="Entered by the client in Stitch Connect."
        onCancel={() => setView({ t: 'measure' })}
        onSave={async (d) => {
          const r = await api<{ measurement: Measurement }>('saveMeasurement', {
            ...d,
            source: 'manual',
          })
          setMeasures((c) => [r.measurement, ...(c || [])])
          setView({ t: 'measure' })
          toast('Measurements saved')
        }}
      />
    )
  }

  return (
    <>
      <main className={showTabs ? 'with-tabs' : ''}>{screen}</main>
      {showTabs && (
        <TabBar
          items={[
            { id: 'tailors', label: 'Tailors', icon: 'needle' },
            { id: 'inbox', label: 'Messages', icon: 'chat', badge: unreadCount },
            { id: 'measure', label: 'Measurements', icon: 'ruler' },
            { id: 'profile', label: 'Profile', icon: 'user', avatar: me },
          ]}
          active={tab as 'tailors' | 'inbox' | 'measure' | 'profile'}
          onPick={(id) => setView({ t: id } as ClientView)}
        />
      )}
      {piece && (
        <PieceSheet
          piece={piece.p}
          tailor={piece.t}
          owner={false}
          onClose={() => setPiece(null)}
          onRemove={() => {}}
          onAsk={() => {
            const { p, t } = piece
            setPiece(null)
            setView({
              t: 'thread',
              id: t.id,
              draft:
                p.shelf === 'ready'
                  ? 'Hi, is this still available?'
                  : 'Hi, I would like this made. ',
              piece: p,
              from: { t: 'workshop', id: t.id },
            })
          }}
        />
      )}
    </>
  )
}

/* =====================================================================
   Tailor side
   ===================================================================== */

const STATUS: { id: string; label: string }[] = [
  { id: 'new', label: 'New' },
  { id: 'in-progress', label: 'Sewing' },
  { id: 'ready', label: 'Ready' },
  { id: 'delivered', label: 'Delivered' },
]
// What the client sees for each step the tailor sets.
const CLIENT_STATUS: Record<string, string> = {
  new: 'Order received',
  'in-progress': 'Being sewn',
  ready: 'Ready for pickup',
  delivered: 'Delivered',
}
const clientStatus = (id: string) => CLIENT_STATUS[id] || CLIENT_STATUS.new

// The client's view of their order with a tailor.
function OrderTracker({
  order,
}: {
  order: { status: string; garments: string; deadline: string }
}) {
  const at = Math.max(
    0,
    STATUS.findIndex((x) => x.id === order.status),
  )
  const done = order.status === 'delivered'
  return (
    <div
      className={'tracker' + (done ? ' done' : '')}
      aria-label={'Order progress: ' + clientStatus(order.status)}
    >
      <div className="tracker-head">
        <span>
          <small>{order.garments ? 'Your order · ' + order.garments : 'Your order'}</small>
          <b>{clientStatus(order.status)}</b>
        </span>
        {order.deadline && !done ? <DeadlineChip date={order.deadline} /> : null}
      </div>
      <ol className="tracker-steps">
        {STATUS.map((st, i) => (
          <li key={st.id} className={i < at ? 'past' : i === at ? 'now' : ''}>
            <i />
            <span>
              {clientStatus(st.id)
                .replace('Order received', 'Received')
                .replace('Ready for pickup', 'Ready')}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function daysUntil(isoDate: string) {
  const [y, m, d] = isoDate.split('-').map(Number)
  const due = new Date(y, m - 1, d)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((due.getTime() - today.getTime()) / 86400000)
}

function longDate(isoDate: string) {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

function DeadlineChip({ date, done }: { date: string; done?: boolean }) {
  if (!date) return null
  const n = daysUntil(date)
  const when =
    n < 0
      ? n === -1
        ? 'yesterday'
        : -n + ' days ago'
      : n === 0
        ? 'today'
        : n === 1
          ? 'tomorrow'
          : 'in ' + n + ' days'
  const cls = done ? '' : n < 0 ? ' late' : n <= 3 ? ' soon' : ''
  return (
    <span className={'due' + cls}>
      <Icon name="clock" size={13} /> {done ? 'Was due ' : 'Due '}
      {longDate(date)} · {when}
    </span>
  )
}

function OriginTag({ origin }: { origin: string }) {
  return (
    <span className={'origin ' + (origin === 'walk-in' ? 'walk' : 'virt')}>
      {origin === 'walk-in' ? 'Walk-in' : 'Virtual'}
    </span>
  )
}

function ClientsList({ onOpen, onAdd }: { onOpen: (id: string) => void; onAdd: () => void }) {
  const [rows, setRows] = useState<ClientRow[] | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'open' | 'all'>('open')
  const [viewing, setViewing] = useState<Piece | null>(null)
  usePoll(
    async () => {
      const r = await api<{ clients: ClientRow[] }>('clients')
      setRows(r.clients)
    },
    8000,
    [],
  )
  const q = query.trim().toLowerCase()
  const open = (rows || []).filter((r) => r.brief.status !== 'delivered')
  const shown = (filter === 'open' ? open : rows || []).filter(
    (r) =>
      !q ||
      r.client.name.toLowerCase().includes(q) ||
      r.client.phone.includes(q) ||
      r.brief.summary.toLowerCase().includes(q),
  )
  return (
    <div className="page fade-in">
      <div className="pad">
        <h1 className="serif h1 top">Clients</h1>
        <button className="btn primary add-client" onClick={onAdd}>
          <Icon name="plus" size={18} /> Add client
        </button>
        {rows && rows.length > 0 && (
          <>
            <div className="segment inline top-gap" role="tablist">
              <button
                className={filter === 'open' ? 'on' : ''}
                onClick={() => setFilter('open')}
                role="tab"
              >
                Open orders <em>{open.length}</em>
              </button>
              <button
                className={filter === 'all' ? 'on' : ''}
                onClick={() => setFilter('all')}
                role="tab"
              >
                All <em>{rows.length}</em>
              </button>
            </div>
            {rows.length > 5 && (
              <label className="search top-gap">
                <Icon name="search" size={18} />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search clients"
                />
              </label>
            )}
          </>
        )}
      </div>
      {rows === null ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className="muted pad">No clients yet.</p>
      ) : (
        <div className="list pad top-gap">
          {shown.map((r) => {
            const b = r.brief
            return (
              <div
                key={r.client.id}
                className="brief-card"
                role="button"
                tabIndex={0}
                onClick={() => onOpen(r.client.id)}
                onKeyDown={(e) => e.key === 'Enter' && onOpen(r.client.id)}
              >
                <span className="brief-top">
                  <Avatar account={r.client} size={42} />
                  <span className="row-text">
                    <b>
                      {r.client.name} <OriginTag origin={b.origin} />
                    </b>
                    {b.summary ? <small>{b.summary}</small> : null}
                  </span>
                  {r.piece ? (
                    <button
                      className="pin-thumb"
                      onClick={(e) => {
                        e.stopPropagation()
                        setViewing(r.piece)
                      }}
                      aria-label={'See ' + r.piece.name}
                    >
                      {r.piece.image ? (
                        <img src={r.piece.image} alt="" />
                      ) : (
                        <Swatch piece={r.piece} />
                      )}
                    </button>
                  ) : null}
                </span>
                {(b.deadline || r.measurements > 0) && (
                  <span className="brief-meta">
                    {b.deadline ? (
                      <DeadlineChip date={b.deadline} done={b.status === 'delivered'} />
                    ) : null}
                    {r.measurements > 0 && (
                      <span className="tag">
                        <Icon name="ruler" size={13} /> {r.measurements}
                      </span>
                    )}
                  </span>
                )}
              </div>
            )
          })}
          {shown.length === 0 && (
            <p className="muted">{filter === 'open' ? 'No open orders.' : 'No clients match.'}</p>
          )}
        </div>
      )}
      {viewing && <PieceViewer piece={viewing} onClose={() => setViewing(null)} />}
    </div>
  )
}

// A client who walked into the shop.
function WalkInForm({
  me,
  onBack,
  onCreated,
}: {
  me: Account
  onBack: () => void
  onCreated: (client: Account) => void
}) {
  const [name, setName] = useState('')
  const [dialCountry, setDialCountry] = useState(me.country || defaultCountry())
  const [number, setNumber] = useState('')
  const [gender, setGender] = useState('')
  const [consent, setConsent] = useState(false)
  const [anonymous, setAnonymous] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setError('')
    if (!name.trim()) return setError("Type the client's name.")
    if (!gender) return setError('Choose which measurements to take.')
    if (!consent) return setError('The client needs to agree before you measure them.')
    if (number.trim() && !checkPhone(dialCountry, number).ok)
      return setError(checkPhone(dialCountry, number).message)
    setBusy(true)
    try {
      const r = await api<{ client: Account }>('addWalkIn', {
        name,
        phone: fullPhone(dialCountry, number),
        gender,
        consent,
        anonymous,
      })
      onCreated(r.client)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="page fade-in">
      <TopBar onBack={onBack} title="New client" />
      <div className="pad form">
        <div className="consent-box">
          <p className="kicker">Show this to your client</p>
          <p>
            Your photos are used to work out your measurements, then deleted. {me.studio || me.name}{' '}
            keeps the measurements. Add your phone number to get your own copy later.
          </p>
        </div>
        <label className="field">
          <span>Client name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
        </label>
        <PhoneField
          label="Client phone (optional)"
          country={dialCountry}
          onCountry={setDialCountry}
          number={number}
          onNumber={setNumber}
          hint="With a number, the client can sign up later and see their measurements."
        />
        <GenderPicker value={gender} onChange={setGender} />
        <label className="check">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>
            Client agrees to be measured <small>(required)</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={anonymous}
            onChange={(e) => setAnonymous(e.target.checked)}
          />
          <span>
            Client allows anonymous use to improve accuracy <small>(optional)</small>
          </span>
        </label>
        {error && <p className="error">{error}</p>}
      </div>
      <div className="foot">
        <button className="btn primary" onClick={() => void submit()} disabled={busy}>
          {busy ? 'Saving…' : 'Agree and take measurements'}
        </button>
      </div>
    </div>
  )
}

// How the tailor records this client's measurements: by hand, a file, or the camera.
function MeasureChoice({
  client,
  onBack,
  onManual,
  onCamera,
  onUploaded,
}: {
  client: Account
  onBack: () => void
  onManual: () => void
  onCamera: () => void
  onUploaded: () => void
}) {
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const upload = async (file?: File | null) => {
    if (!file) return
    setBusy(true)
    try {
      const blob = await compressImage(file)
      const info = await uploadBlob(blob, file.name)
      await api('addClientMeasurement', {
        clientId: client.id,
        label: file.name.replace(/\.[^.]+$/, ''),
        method: 'upload',
        fileId: info.id,
      })
      toast('Saved to ' + first(client.name) + "'s file")
      onUploaded()
    } catch (e) {
      toast((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="page fade-in">
      <TopBar onBack={onBack} title={'Measure ' + first(client.name)} />
      <div className="pad">
        <p className="muted">
          {client.gender === 'male' ? "Men's" : client.gender === 'female' ? "Women's" : 'All'}{' '}
          measurements. Choose how to take them.
        </p>
        <button className="hero-tile" onClick={onCamera}>
          <span className="hero-icon">
            <Icon name="camera" size={26} />
          </span>
          <span>
            <b>Use the camera</b>
            <small>Front, back and side photos with a voice guide</small>
          </span>
        </button>
        <div className="two">
          <button className="tile" onClick={onManual}>
            <Icon name="pen" size={22} />
            <b>Type them in</b>
            <small>From your tape</small>
          </button>
          <button className="tile" onClick={() => fileRef.current?.click()} disabled={busy}>
            <Icon name="upload" size={22} />
            <b>{busy ? 'Uploading…' : 'Upload a file'}</b>
            <small>PDF or photo</small>
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf,image/*"
          hidden
          onChange={(e) => {
            void upload(e.target.files && e.target.files[0])
            e.target.value = ''
          }}
        />
      </div>
    </div>
  )
}

const BRIEF_ROWS: { key: keyof Brief; label: string; placeholder: string }[] = [
  { key: 'garments', label: 'What to make', placeholder: 'Kaba and slit, 2 shirts' },
  { key: 'occasion', label: 'Occasion', placeholder: 'Wedding' },
  { key: 'fabric', label: 'Fabric', placeholder: 'French lace' },
  { key: 'colours', label: 'Colours', placeholder: 'Blue, gold' },
  { key: 'style', label: 'Style and fit', placeholder: 'Puff sleeves, floor length' },
  { key: 'size', label: 'Size', placeholder: 'Size 14' },
  { key: 'budget', label: 'Budget', placeholder: 'GH₵ 1,200' },
]

function BriefEditor({
  clientId,
  brief,
  onClose,
  onSaved,
}: {
  clientId: string
  brief: Brief
  onClose: () => void
  onSaved: (b: Brief) => void
}) {
  const [draft, setDraft] = useState<Record<string, string>>(() => {
    const d: Record<string, string> = { deadline: brief.deadline, notes: brief.notes }
    for (const r of BRIEF_ROWS) d[r.key] = String(brief[r.key] || '')
    return d
  })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      const edits: Record<string, string> = {}
      for (const k of Object.keys(draft)) {
        const before = k === 'notes' ? brief.notes : String(brief[k as keyof Brief] || '')
        if (draft[k] !== before) edits[k] = draft[k]
      }
      const r = await api<{ brief: Brief }>('updateBrief', { clientId, edits })
      onSaved(r.brief)
    } catch (e) {
      toast((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body form">
        <h2 className="serif h2">Order details</h2>
        <p className="muted small">
          Fix anything the app read wrong. Your changes stay even when new messages come in.
        </p>
        {BRIEF_ROWS.map((r) => (
          <label key={r.key} className="field">
            <span>{r.label}</span>
            <input
              value={draft[r.key]}
              placeholder={r.placeholder}
              onChange={(e) => setDraft({ ...draft, [r.key]: e.target.value })}
            />
          </label>
        ))}
        <label className="field">
          <span>Deadline</span>
          <input
            type="date"
            value={draft.deadline}
            onChange={(e) => setDraft({ ...draft, deadline: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Your notes</span>
          <textarea
            rows={3}
            value={draft.notes}
            placeholder="Deposit paid, second fitting on Saturday"
            onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
          />
        </label>
        <button className="btn primary" onClick={() => void save()} disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </Sheet>
  )
}

function BriefCard({
  clientId,
  brief,
  clientName,
  onChange,
}: {
  clientId: string
  brief: Brief
  clientName: string
  onChange: (b: Brief) => void
}) {
  const [editing, setEditing] = useState(false)
  const setStatus = async (status: string) => {
    const before = brief
    onChange({ ...brief, status })
    try {
      const r = await api<{ brief: Brief }>('updateBrief', { clientId, status })
      onChange(r.brief)
      toast('Progress updated')
    } catch (e) {
      onChange(before)
      toast((e as Error).message)
    }
  }
  const filled = BRIEF_ROWS.filter((r) => brief[r.key])
  const empty = !filled.length && !brief.deadline && !brief.asks.length && !brief.notes
  return (
    <div className="brief">
      <div className="section-head">
        <p className="kicker">Order</p>
        <button className="link small" onClick={() => setEditing(true)}>
          Edit
        </button>
      </div>
      <p className="label-sm">Update progress</p>
      <div className="status-row" role="radiogroup" aria-label="Order progress">
        {STATUS.map((st) => (
          <button
            key={st.id}
            className={brief.status === st.id ? 'on' : ''}
            onClick={() => void setStatus(st.id)}
            role="radio"
            aria-checked={brief.status === st.id}
          >
            {st.label}
          </button>
        ))}
      </div>
      {empty ? (
        <p className="muted small">No order details yet.</p>
      ) : (
        <dl className="brief-grid">
          <div className="wide">
            <dt>Deadline</dt>
            <dd>
              {brief.deadline ? (
                <DeadlineChip date={brief.deadline} done={brief.status === 'delivered'} />
              ) : (
                <span className="muted">Not given yet</span>
              )}
            </dd>
          </div>
          {filled.map((r) => (
            <div key={r.key} className={r.key === 'garments' || r.key === 'style' ? 'wide' : ''}>
              <dt>{r.label}</dt>
              <dd>{String(brief[r.key])}</dd>
            </div>
          ))}
          {brief.notes && (
            <div className="wide">
              <dt>Your notes</dt>
              <dd>{brief.notes}</dd>
            </div>
          )}
        </dl>
      )}
      {brief.asks.length > 0 && (
        <>
          <p className="kicker spaced">What they asked for</p>
          <ul className="asks">
            {brief.asks.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </>
      )}
      {editing && (
        <BriefEditor
          clientId={clientId}
          brief={brief}
          onClose={() => setEditing(false)}
          onSaved={(b) => {
            onChange(b)
            setEditing(false)
            toast('Order details saved')
          }}
        />
      )}
    </div>
  )
}

function ClientFile({
  me,
  id,
  onBack,
  onChat,
  onAdd,
}: {
  me: Account
  id: string
  onBack: () => void
  onChat: () => void
  onAdd: (client: Account) => void
}) {
  const [data, setData] = useState<{
    client: Account
    measurements: Measurement[]
    brief: Brief
    piece: Piece | null
  } | null>(null)
  const [error, setError] = useState('')
  const [viewing, setViewing] = useState<Piece | null>(null)
  usePoll(
    async () => {
      try {
        setData(await api('clientFile', { clientId: id }))
      } catch (e) {
        setError((e as Error).message)
      }
    },
    10000,
    [id],
  )
  if (!data)
    return (
      <div className="page">
        <TopBar onBack={onBack} />
        {error ? <p className="muted pad">{error}</p> : <Loading />}
      </div>
    )
  const { client, measurements, brief, piece } = data
  const canChat = !client.walkIn
  return (
    <div className="page fade-in">
      <TopBar onBack={onBack} title="Client" />
      <div className="pad client-head">
        <Avatar account={client} size={68} />
        <h1 className="serif h1">{client.name}</h1>
        <p className="muted">
          <OriginTag origin={brief.origin} />
          {client.phone ? ' ' + prettyPhone(client.phone) : ''}
          {client.gender ? ' · ' + (client.gender === 'male' ? "men's" : "women's") + ' sizes' : ''}
          {client.language !== me.language ? ' · writes in ' + langInfo(client.language).name : ''}
        </p>
        {(canChat || client.phone) && (
          <div className="shop-actions">
            {canChat && (
              <button className="btn primary slim" onClick={onChat}>
                <Icon name="chat" size={18} /> Message
              </button>
            )}
            {client.phone && (
              <a className="btn ghost slim" href={'tel:+' + client.phone}>
                <Icon name="phone" size={18} /> Call
              </a>
            )}
          </div>
        )}
      </div>
      {piece && (
        <div className="pad">
          <button className="asked-piece" onClick={() => setViewing(piece)}>
            {piece.image ? <img src={piece.image} alt="" /> : <Swatch piece={piece} />}
            <span>
              <small>Asked about</small>
              <b>{piece.name}</b>
            </span>
            <Icon name="expand" size={18} />
          </button>
        </div>
      )}
      <div className="pad">
        <BriefCard
          clientId={client.id}
          clientName={client.name}
          brief={brief}
          onChange={(b) => setData({ ...data, brief: b })}
        />
      </div>
      <div className="pad">
        <div className="section-head">
          <p className="kicker">Measurements</p>
          <button className="link small" onClick={() => onAdd(client)}>
            + Add
          </button>
        </div>
        {measurements.length === 0 ? (
          <div className="empty-card">
            <Icon name="ruler" size={26} />
            <p>No measurements yet.</p>
            <button className="btn primary slim" onClick={() => onAdd(client)}>
              Take measurements
            </button>
          </div>
        ) : (
          <div className="list">
            {measurements.map((m, i) => (
              <MeasureCard key={m.id} m={m} compact={i > 0} />
            ))}
          </div>
        )}
      </div>
      {viewing && <PieceViewer piece={viewing} onClose={() => setViewing(null)} />}
      <div style={{ height: 32 }} />
    </div>
  )
}

type TailorView =
  | { t: 'workshop' }
  | { t: 'requests' }
  | { t: 'clients' }
  | { t: 'profile' }
  | { t: 'client'; id: string; from: TailorView }
  | { t: 'thread'; id: string; from: TailorView }
  | { t: 'walkIn' }
  | { t: 'measureChoice'; client: Account; from: TailorView }
  | { t: 'addMeasure'; client: Account; from: TailorView }
  | { t: 'camera'; client: Account; from: TailorView }

function TailorApp({
  me,
  setMe,
  signOut,
}: {
  me: Account
  setMe: (a: Account) => void
  signOut: () => void
}) {
  const [view, setView] = useState<TailorView>({ t: 'workshop' })
  const [pieces, setPieces] = useState<Piece[] | null>(null)
  const [piece, setPiece] = useState<Piece | null>(null)
  const [adding, setAdding] = useState(false)
  const [threads, setThreads] = useState<Thread[] | null>(null)

  usePoll(
    async () => {
      const r = await api<{ threads: Thread[] }>('threads')
      setThreads(r.threads)
    },
    5000,
    [],
  )

  useEffect(() => {
    api<{ pieces: Piece[] }>('workshop', { tailorId: me.id })
      .then((r) => setPieces(r.pieces))
      .catch((e) => toast((e as Error).message))
  }, [me.id])

  const waiting = threads ? threads.filter((t) => unread(t, me)).length : 0

  let screen: ReactNode = null
  if (view.t === 'workshop') {
    screen =
      pieces === null ? (
        <div className="page">
          <Loading />
        </div>
      ) : (
        <Workshop
          tailor={me}
          pieces={pieces}
          owner
          onOpen={setPiece}
          onAdd={() => setAdding(true)}
          onEdit={() => setView({ t: 'profile' })}
        />
      )
  } else if (view.t === 'profile') {
    screen = <ProfilePage me={me} onSignOut={signOut} onUpdated={setMe} />
  } else if (view.t === 'requests') {
    screen = (
      <Inbox
        me={me}
        threads={threads}
        onOpen={(id) => setView({ t: 'thread', id, from: { t: 'requests' } })}
        title="Requests"
        empty="Messages from clients will land here. Fill your workshop so people have something to ask about."
      />
    )
  } else if (view.t === 'clients') {
    screen = (
      <ClientsList
        onOpen={(id) => setView({ t: 'client', id, from: { t: 'clients' } })}
        onAdd={() => setView({ t: 'walkIn' })}
      />
    )
  } else if (view.t === 'walkIn') {
    screen = (
      <WalkInForm
        me={me}
        onBack={() => setView({ t: 'clients' })}
        onCreated={(client) =>
          setView({
            t: 'measureChoice',
            client,
            from: { t: 'client', id: client.id, from: { t: 'clients' } },
          })
        }
      />
    )
  } else if (view.t === 'client') {
    screen = (
      <ClientFile
        me={me}
        id={view.id}
        onBack={() => setView(view.from)}
        onChat={() => setView({ t: 'thread', id: view.id, from: view })}
        onAdd={(client) => setView({ t: 'measureChoice', client, from: view })}
      />
    )
  } else if (view.t === 'measureChoice') {
    const { client, from } = view
    screen = (
      <MeasureChoice
        client={client}
        onBack={() => setView(from)}
        onManual={() => setView({ t: 'addMeasure', client, from })}
        onCamera={() => setView({ t: 'camera', client, from })}
        onUploaded={() => setView(from)}
      />
    )
  } else if (view.t === 'camera') {
    const { client, from } = view
    screen = (
      <CaptureFlow
        me={me}
        subject={client}
        onCancel={() => setView({ t: 'measureChoice', client, from })}
        onManual={() => setView({ t: 'addMeasure', client, from })}
        onSaved={() => {
          toast('Saved to ' + first(client.name) + "'s file")
          setView(from)
        }}
      />
    )
  } else if (view.t === 'thread') {
    screen = (
      <Thread
        key={view.id}
        me={me}
        otherId={view.id}
        onBack={() => setView(view.from)}
        onOpenProfile={() => setView({ t: 'client', id: view.id, from: view })}
      />
    )
  } else if (view.t === 'addMeasure') {
    const { client, from } = view
    screen = (
      <ManualMeasure
        title={'Measurements for ' + first(client.name)}
        intro="Record what you took with your tape. It is saved to this client's file."
        defaultLabel={
          'Fitting ' + new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
        }
        personName={client.name}
        gender={client.gender}
        method={'Taken by ' + me.name + (me.studio ? ', ' + me.studio : '') + '.'}
        onCancel={() => setView({ t: 'measureChoice', client, from })}
        onSave={async (d) => {
          await api('addClientMeasurement', { ...d, clientId: client.id, method: 'manual' })
          toast('Saved to ' + first(client.name) + "'s file")
          setView(from)
        }}
      />
    )
  }

  const tabOf = (v: TailorView): 'workshop' | 'requests' | 'clients' | 'profile' =>
    v.t === 'thread' ||
    v.t === 'client' ||
    v.t === 'addMeasure' ||
    v.t === 'measureChoice' ||
    v.t === 'camera'
      ? tabOf(v.from)
      : v.t === 'walkIn'
        ? 'clients'
        : v.t
  const showTabs =
    view.t === 'workshop' || view.t === 'requests' || view.t === 'clients' || view.t === 'profile'

  return (
    <>
      <main className={showTabs ? 'with-tabs' : ''}>{screen}</main>
      {showTabs && (
        <TabBar
          items={[
            { id: 'workshop', label: 'Workshop', icon: 'needle' },
            { id: 'requests', label: 'Requests', icon: 'inbox', badge: waiting },
            { id: 'clients', label: 'Clients', icon: 'people' },
            { id: 'profile', label: 'Profile', icon: 'user', avatar: me },
          ]}
          active={tabOf(view)}
          onPick={(id) => setView({ t: id })}
        />
      )}
      {piece && (
        <PieceSheet
          piece={piece}
          tailor={me}
          owner
          onClose={() => setPiece(null)}
          onAsk={() => {}}
          onRemove={async () => {
            try {
              await api('removePiece', { id: piece.id })
              setPieces((c) => (c || []).filter((p) => p.id !== piece.id))
              setPiece(null)
              toast('Removed')
            } catch (e) {
              toast((e as Error).message)
            }
          }}
        />
      )}
      {adding && (
        <AddPieceSheet
          currency={me.currency}
          onClose={() => setAdding(false)}
          onSaved={(p) => {
            setPieces((c) => [...(c || []), p])
            setAdding(false)
            toast('Added to your workshop')
          }}
        />
      )}
    </>
  )
}

/* =====================================================================
   Root
   ===================================================================== */

export default function StitchFlow() {
  const [me, setMe] = useState<Account | null>(null)
  const [booting, setBooting] = useState(true)
  const [splash, setSplash] = useState(true)
  const [note, setNote] = useState('')

  useEffect(() => {
    const t = setTimeout(() => setSplash(false), 1700)
    const token = loadToken()
    if (!token) setBooting(false)
    else
      api<{ me: Account }>('me')
        .then((r) => setMe(r.me))
        .catch(() => saveToken(''))
        .finally(() => setBooting(false))
    const onToast = (e: Event) => setNote((e as CustomEvent<string>).detail)
    const onSignedOut = () => {
      saveToken('')
      setMe(null)
    }
    window.addEventListener('stitch-toast', onToast)
    window.addEventListener('stitch-signed-out', onSignedOut)
    return () => {
      clearTimeout(t)
      window.removeEventListener('stitch-toast', onToast)
      window.removeEventListener('stitch-signed-out', onSignedOut)
    }
  }, [])

  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(''), 2800)
    return () => clearTimeout(t)
  }, [note])

  const signOut = async () => {
    try {
      await api('signout')
    } catch {}
    saveToken('')
    setMe(null)
  }

  return (
    <div className="sf">
      <style>{css}</style>
      {booting || splash ? (
        <Splash />
      ) : !me ? (
        <Auth
          onSignedIn={(token, account) => {
            saveToken(token)
            setMe(account)
          }}
        />
      ) : me.role === 'client' ? (
        <ClientApp key={me.id} me={me} setMe={setMe} signOut={() => void signOut()} />
      ) : (
        <TailorApp key={me.id} me={me} setMe={setMe} signOut={() => void signOut()} />
      )}
      {note && <div className="toast">{note}</div>}
    </div>
  )
}

/* =====================================================================
   Styles
   ===================================================================== */

const css = `
.sf{--teal:#39251f;--teal2:#5a3e33;--ivory:#f6f1ea;--card:#fffcf8;--gold:#af9678;--ink:#2b211d;--muted:#7a6f66;--line:#e7ded3;--error:#b94d4d;
  font-family:Manrope,system-ui,sans-serif;color:var(--ink);background:var(--ivory);min-height:100dvh;max-width:480px;margin:0 auto;position:relative;-webkit-font-smoothing:antialiased}
.sf *{box-sizing:border-box}
.sf button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;padding:0;text-align:left}
.sf button:disabled{cursor:default}
.sf input,.sf select,.sf textarea{font:inherit;color:var(--ink)}
.sf img{display:block}
.sf .serif{font-family:'DM Serif Display',Georgia,serif;font-weight:400;letter-spacing:-.01em}
.sf .h1{font-size:30px;line-height:1.12;margin:6px 0 8px}
.sf .h1.top{margin-top:4px}
.sf .h2{font-size:24px;line-height:1.15;margin:4px 0 10px}
.sf .display{font-size:44px;line-height:1.02;margin:0 0 14px}
.sf .display i{color:var(--teal2)}
.sf .muted{color:var(--muted);margin:0 0 6px;line-height:1.55;font-size:14px}
.sf .small{font-size:12.5px}
.sf .center{text-align:center}
.sf .top-gap{margin-top:14px}
.sf .hint{font-size:12px;color:var(--muted);line-height:1.4}
.sf .kicker{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#8c7255;font-weight:700;margin:0 0 4px}
.sf .kicker.spaced{margin-top:28px;margin-bottom:10px}
.sf .lede{color:var(--muted);font-size:15px;line-height:1.6;margin:0 0 26px;max-width:340px}
.sf .bio{font-size:14.5px;line-height:1.65;margin:10px 0 0;color:#4a3d36}
.sf .pad{padding-left:22px;padding-right:22px}
.sf .page{min-height:100dvh;display:flex;flex-direction:column}
.sf main.with-tabs .page{padding-bottom:92px}
.sf .fade-in{animation:sf-in .35s ease both}
@keyframes sf-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}

.sf .logo{display:inline-grid;place-items:center;border:1.5px solid currentColor;transform:rotate(45deg);border-radius:4px;color:var(--teal);flex:none}
.sf .logo span{transform:rotate(-45deg);font-family:'DM Serif Display',Georgia,serif;font-style:italic;line-height:1}
.sf .wordmark{font-size:13px;letter-spacing:.24em;color:var(--teal);font-weight:500}
.sf .wordmark b{font-weight:800}
.sf .wordmark.light,.sf .welcome-brand .logo{color:#fff}

.sf .splash{min-height:100dvh;display:grid;place-items:center;background:var(--ivory)}
.sf .splash-mark{display:flex;flex-direction:column;align-items:center;gap:26px;animation:sf-splash 1.7s ease both}
@keyframes sf-splash{0%{opacity:0;transform:scale(.94)}25%{opacity:1;transform:none}100%{opacity:1}}

.sf .welcome{min-height:100dvh;display:flex;flex-direction:column;background:var(--ivory)}
.sf .welcome-photo{position:relative;height:58dvh;min-height:340px;overflow:hidden;border-radius:0 0 28px 28px;background:#2b211d}
.sf .welcome-photo .slide{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transform:scale(1.06);transition:opacity 1.1s ease,transform 6s ease-out}
.sf .welcome-photo .slide.on{opacity:1;transform:scale(1)}
.sf .welcome-photo:after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(40,24,19,.5),transparent 30%,transparent 55%,rgba(30,20,16,.78));pointer-events:none}
.sf .slide-caption{position:absolute;left:22px;right:22px;bottom:40px;z-index:2;display:flex;flex-direction:column;gap:6px;color:#fff;animation:sf-in .6s ease both}
.sf .slide-tag{align-self:flex-start;font-size:10.5px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#2b211d;background:var(--gold);padding:4px 10px;border-radius:999px}
.sf .slide-line{font-family:'DM Serif Display',Georgia,serif;font-size:24px;line-height:1.15;max-width:300px;text-shadow:0 2px 12px rgba(0,0,0,.3)}
.sf .slide-dots{position:absolute;left:22px;bottom:18px;z-index:2;display:flex;gap:6px}
.sf .slide-dots button{width:7px;height:7px;border-radius:4px;background:rgba(255,255,255,.45);transition:width .3s ease,background .3s ease}
.sf .slide-dots button.on{width:22px;background:#fff}
@media (prefers-reduced-motion:reduce){.sf .welcome-photo .slide{transition:opacity .4s ease;transform:none}}
.sf .welcome-brand{position:absolute;top:22px;left:22px;display:flex;align-items:center;gap:14px;z-index:1}
.sf .welcome-body{padding:30px 22px 34px;display:flex;flex-direction:column;flex:1}

.sf .btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:54px;border-radius:14px;font-weight:700;font-size:15px;text-decoration:none;transition:transform .15s ease,opacity .15s;text-align:center}
.sf .btn:active{transform:scale(.98)}
.sf .btn:disabled{opacity:.4}
.sf .btn.primary{background:var(--teal);color:#fff}
.sf .btn.ghost{border:1.5px solid var(--line);background:var(--card);margin-top:10px;color:var(--ink)}
.sf .btn.ghost.danger{color:var(--error)}
.sf .btn.slim{height:46px;margin:0;font-size:14px}
.sf .btn.top-gap{margin-top:18px}
.sf .link{color:var(--teal2);font-weight:700;text-decoration:underline;text-underline-offset:3px}
.sf .link.center{display:block;margin:14px auto 0;text-align:center}

.sf .topbar{display:flex;align-items:center;justify-content:space-between;padding:14px 12px 6px;position:sticky;top:0;background:var(--ivory);z-index:5}
.sf .topbar-title{font-weight:700;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:60%;text-align:center}
.sf .link-title{text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:4px}
.sf .icon-btn{width:40px;height:40px;display:grid;place-items:center;border-radius:12px;color:var(--ink);text-decoration:none;flex:none}
.sf .icon-btn.light{color:#fff;background:rgba(255,255,255,.16)}
.sf .icon-btn.ring{border:1.5px solid var(--line);background:var(--card)}

.sf .foot{margin-top:auto;padding:16px 22px 28px}
.sf .roles{display:grid;gap:14px;margin-top:22px}
.sf .role-card{display:flex;align-items:center;gap:14px;padding:12px;border-radius:18px;background:var(--card);border:1.5px solid var(--line);transition:border-color .2s}
.sf .role-card.on{border-color:var(--teal)}
.sf .role-icon{width:72px;height:72px;border-radius:18px;background:var(--teal);color:var(--gold);display:grid;place-items:center;flex:none}
.sf .role-card.on .role-icon{background:var(--teal2)}
.sf .role-text{display:flex;flex-direction:column;gap:4px;flex:1}
.sf .role-text b{font-size:16px}
.sf .role-text small{color:var(--muted);font-size:13px}
.sf .role-tick{width:24px;height:24px;border-radius:50%;border:1.5px solid var(--line);display:grid;place-items:center;color:#fff;flex:none}
.sf .role-card.on .role-tick{background:var(--teal);border-color:var(--teal)}

.sf .form{display:flex;flex-direction:column;gap:14px}
.sf .form .h1{margin-bottom:10px}
.sf .field{display:flex;flex-direction:column;gap:7px}
.sf .field.full{width:100%;text-align:left;margin:14px 0 4px}
.sf .field>span:first-child{font-size:13px;font-weight:600;color:#5c4f47}
.sf .field input,.sf .field textarea,.sf .phone-row select{height:52px;border:1.5px solid var(--line);border-radius:12px;background:var(--card);padding:0 14px;font-size:16px;outline:none;width:100%}
.sf .field textarea{height:auto;padding:12px 14px;resize:none;line-height:1.5}
.sf .field input:focus,.sf .field textarea:focus{border-color:var(--teal2)}
.sf .phone-row{display:flex;gap:8px}
.sf .phone-row .dial{position:relative;flex:none;width:96px;height:52px;border:1.5px solid var(--line);border-radius:12px;background:var(--card);display:flex;align-items:center;justify-content:center;gap:4px;font-size:15px}
.sf .phone-row .dial select{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer}
.sf .phone-row .dial b{font-weight:700}
.sf .pin{letter-spacing:.5em;font-size:20px !important}
.sf .inline-unit{display:flex;align-items:center;gap:10px}
.sf .inline-unit input{width:140px !important}
.sf .inline-unit em{font-style:normal;color:var(--muted)}
.sf .inline-unit.big input{height:70px;font-size:34px;font-family:'DM Serif Display',Georgia,serif}
.sf .error{color:var(--error);font-size:13.5px;margin:0}
.sf .label-sm{font-size:12.5px;font-weight:600;color:var(--muted);margin:2px 0 6px}
.sf .tracker{margin:8px 16px 4px;padding:12px 14px 10px;border:1px solid var(--line);border-radius:14px;background:var(--card)}
.sf .tracker-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.sf .tracker-head>span{display:flex;flex-direction:column;gap:2px;min-width:0}
.sf .tracker-head small{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sf .tracker-head b{font-size:15.5px}
.sf .tracker-head .due{flex:none;font-size:11.5px;white-space:nowrap}
.sf .tracker-steps{list-style:none;display:grid;grid-template-columns:repeat(4,1fr);margin:12px 0 0;padding:0}
.sf .tracker-steps li{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;font-size:11.5px;color:var(--muted);text-align:center}
.sf .tracker-steps li::before{content:'';position:absolute;top:5px;left:-50%;width:100%;height:2px;background:var(--line)}
.sf .tracker-steps li:first-child::before{display:none}
.sf .tracker-steps li i{position:relative;z-index:1;width:12px;height:12px;border-radius:50%;background:var(--card);border:2px solid var(--line)}
.sf .tracker-steps li.past::before,.sf .tracker-steps li.now::before{background:var(--teal2)}
.sf .tracker-steps li.past i{background:var(--teal2);border-color:var(--teal2)}
.sf .tracker-steps li.now i{background:#fff;border-color:var(--teal2);box-shadow:0 0 0 3px rgba(92,61,46,.15)}
.sf .tracker-steps li.now span{color:var(--ink);font-weight:700}
.sf .tracker.done .tracker-steps li.now i{background:#2f6b35;border-color:#2f6b35}
.sf .order-chip{align-self:flex-start;margin-top:4px;font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px;background:#efe6db;color:var(--teal2)}
.sf .order-chip.s-ready{background:#e3f0e3;color:#2f6b35}
.sf .order-chip.s-delivered{background:#ece9e5;color:var(--muted)}
.sf .phone-row input{flex:1;min-width:0;width:auto}
.sf .field.invalid input{border-color:var(--error)}
.sf .field-error{font-size:12.5px;color:var(--error);line-height:1.4}
.sf .nowrap{white-space:nowrap}
.sf .otp-boxes{position:relative;display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin:6px 0 2px;cursor:text}
.sf .otp-hidden{position:absolute;inset:0;width:100%;height:100%;opacity:0;border:0;font-size:16px;color:transparent;background:transparent;caret-color:transparent;z-index:1}
.sf .otp-box{height:58px;border:1.5px solid var(--line);border-radius:12px;background:var(--card);display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:700;font-variant-numeric:tabular-nums;transition:border-color .15s,box-shadow .15s}
.sf .otp-box.filled{border-color:var(--teal2)}
.sf .otp-boxes:focus-within .otp-box.current{border-color:var(--teal2);box-shadow:0 0 0 3px rgba(92,61,46,.12)}
.sf .otp-box.bad{border-color:var(--error)}
.sf .switch{text-align:center;color:var(--muted);font-size:14px;margin:4px 0 0}
.sf .lang-select{display:flex;align-items:center;gap:10px;height:52px;border:1.5px solid var(--line);border-radius:12px;background:var(--card);padding:0 14px;color:var(--teal2)}
.sf .lang-select select{flex:1;border:0;background:none;outline:none;font-size:16px;appearance:none;height:100%;color:var(--ink)}

.sf .loading{display:flex;align-items:center;justify-content:center;gap:10px;padding:40px 0;color:var(--muted);font-size:14px}
.sf .spinner{width:18px;height:18px;border-radius:50%;border:2px solid var(--line);border-top-color:var(--teal);animation:sf-spin .8s linear infinite;flex:none}
.sf .spinner.light{border-color:rgba(255,255,255,.25);border-top-color:#fff}
@keyframes sf-spin{to{transform:rotate(360deg)}}

.sf .home-head{display:flex;justify-content:space-between;align-items:flex-end;padding-top:26px;padding-bottom:14px}
.sf .search{display:flex;align-items:center;gap:10px;height:48px;padding:0 14px;border-radius:14px;background:var(--card);border:1.5px solid var(--line);color:var(--muted)}
.sf .search input{border:0;outline:0;background:none;flex:1;font-size:15px}
.sf .tailor-list{display:grid;gap:14px;padding-top:18px;padding-bottom:16px}
.sf .tailor-card{display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:20px;background:var(--card);border:1px solid var(--line);transition:transform .15s}
.sf .tailor-card:active{transform:scale(.99)}
.sf .tailor-top{display:flex;align-items:center;gap:14px}
.sf .name{font-size:20px;font-weight:400;display:flex;align-items:center;gap:8px}
.sf .new-tag{font-family:Manrope,sans-serif;font-style:normal;font-size:10.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--teal);background:#efe6db;padding:3px 8px;border-radius:999px}
.sf .craft{font-size:13px;color:#5c4f47}
.sf .strip{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.sf .strip .swatch{aspect-ratio:1;border-radius:10px}
.sf .strip .swatch span{font-size:20px}

.sf .avatar{display:inline-grid;place-items:center;border-radius:50%;color:#fff;font-weight:700;flex:none;letter-spacing:.04em}
.sf .row-text{display:flex;flex-direction:column;gap:3px;flex:1;min-width:0}
.sf .row-text b{font-size:15px}
.sf .row-text small{color:var(--muted);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sf .row-meta{display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.sf .dot{width:9px;height:9px;border-radius:50%;background:var(--teal);display:block}
.sf .row.unread b{color:var(--teal)}
.sf .row.unread .row-text small{color:var(--ink);font-weight:600}

.sf .cover{height:140px;position:relative;background-image:repeating-linear-gradient(45deg,rgba(255,255,255,.06) 0 2px,transparent 2px 9px) !important}
.sf .cover-bar{display:flex;justify-content:space-between;padding:14px 12px}
.sf .cover-actions{display:flex;gap:8px}
.sf .shop-head{margin-top:-40px;position:relative}
.sf .shop-head .avatar{border:4px solid var(--ivory)}
.sf .shop-head .h1{margin-top:12px}
.sf .shop-actions{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px;width:100%}
.sf .segment{display:flex;gap:6px;margin:26px 22px 16px;padding:4px;background:#ece3d8;border-radius:14px}
.sf .segment button{flex:1;height:40px;border-radius:10px;font-size:13.5px;font-weight:700;color:var(--muted);text-align:center}
.sf .segment button em{font-style:normal;font-weight:600;opacity:.6;margin-left:4px}
.sf .segment button.on{background:var(--card);color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.06)}
.sf .segment.inline{margin:0}
.sf .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px 12px}
.sf .piece{display:flex;flex-direction:column;gap:6px}
.sf .swatch{width:100%;aspect-ratio:4/5;border-radius:16px;object-fit:cover;display:grid;place-items:center;color:rgba(255,255,255,.85)}
.sf .woven{background-image:repeating-linear-gradient(0deg,rgba(255,255,255,.07) 0 1px,transparent 1px 6px),repeating-linear-gradient(90deg,rgba(0,0,0,.08) 0 1px,transparent 1px 6px)}
.sf .swatch span{font-size:44px}
.sf .piece-name{font-weight:700;font-size:14.5px;margin-top:4px}
.sf .piece-note{font-size:12.5px;color:var(--muted)}
.sf .price{display:inline-block;width:max-content;font-size:12.5px;font-weight:700;color:var(--teal);background:#efe6db;padding:3px 9px;border-radius:999px}
.sf .price.big{font-size:15px;padding:5px 12px;margin:0 0 4px}
.sf .add-box{width:100%;aspect-ratio:4/5;border-radius:16px;border:1.5px dashed #cdbda9;display:grid;place-items:center;color:var(--teal2)}
.sf .empty{grid-column:1/-1}

.sf .sheet-backdrop{position:fixed;inset:0;background:rgba(30,20,16,.45);z-index:40;display:flex;align-items:flex-end;justify-content:center;animation:sf-fade .2s ease}
@keyframes sf-fade{from{opacity:0}}
.sf .sheet{width:100%;max-width:480px;max-height:90dvh;overflow:auto;background:var(--ivory);border-radius:24px 24px 0 0;padding:10px 0 26px;animation:sf-up .28s cubic-bezier(.2,.8,.2,1)}
@keyframes sf-up{from{transform:translateY(40px);opacity:.4}}
.sf .sheet-grip{display:block;width:40px;height:4px;border-radius:4px;background:#dccfc0;margin:0 auto 12px}
.sf .sheet>.swatch{width:calc(100% - 44px);margin:0 22px;aspect-ratio:4/3}
.sf .sheet-body{padding:16px 22px 0}
.sf .center-col{display:flex;flex-direction:column;align-items:center;text-align:center}
.sf .photo-pick{display:grid;place-items:center;height:160px;border-radius:16px;border:1.5px dashed #cdbda9;background:var(--card);overflow:hidden;cursor:pointer;color:var(--teal2);font-weight:700;font-size:14px}
.sf .photo-pick span{display:flex;flex-direction:column;align-items:center;gap:8px}
.sf .photo-pick img{width:100%;height:100%;object-fit:cover}

.sf .list{display:flex;flex-direction:column;gap:8px}
.sf .row{display:flex;align-items:center;gap:12px;padding:12px;border-radius:16px;background:var(--card);border:1px solid var(--line);width:100%}
.sf .row-icon{width:42px;height:42px;border-radius:12px;background:#efe6db;color:var(--teal);display:grid;place-items:center;flex:none}
.sf .chip{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;border-radius:999px;background:var(--teal);color:#fff !important;font-size:13px;font-weight:700;text-decoration:none}
.sf .chip.ghost{background:#ece3d8;color:var(--ink) !important}
.sf .sheet .list{margin-bottom:12px}
.sf .section-head{display:flex;justify-content:space-between;align-items:center;margin:26px 0 10px}
.sf .section-head .kicker{margin:0}

.sf .mcard{background:var(--card);border:1px solid var(--line);border-radius:18px;overflow:hidden;width:100%}
.sf .mcard-head{display:flex;align-items:center;gap:12px;padding:12px;width:100%}
.sf .chev{width:28px;height:28px;display:grid;place-items:center;border-radius:50%;background:#ece3d8;font-weight:700;color:var(--muted);flex:none}
.sf .mgrid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:1px;background:var(--line);border-top:1px solid var(--line)}
.sf .mgrid span{background:var(--card);padding:10px 12px;display:flex;flex-direction:column;gap:2px}
.sf .mgrid small{font-size:11px;color:var(--muted)}
.sf .mgrid b{font-size:15px}
.sf .mnotes{margin:0;padding:10px 14px;font-size:13.5px;color:#5c4f47;border-top:1px solid var(--line);line-height:1.5}
.sf .mcard-foot{display:flex;gap:8px;flex-wrap:wrap;padding:10px 12px;border-top:1px solid var(--line)}
.sf .empty-card{display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;padding:26px 20px;border:1.5px dashed #cdbda9;border-radius:18px;color:var(--teal2)}
.sf .empty-card p{margin:0;color:var(--muted);font-size:14px;line-height:1.5}
.sf .client-head{display:flex;flex-direction:column;align-items:flex-start}
.sf .client-head .h1{margin-top:12px;margin-bottom:2px}

.sf .chat{height:100dvh;min-height:0}
.sf .lang-banner{display:flex;align-items:center;gap:6px;margin:0 16px 4px;padding:8px 12px;border-radius:10px;background:#efe6db;color:var(--teal);font-size:12.5px;line-height:1.4}
.sf .messages{flex:1;overflow-y:auto;padding:8px 16px 16px;display:flex;flex-direction:column;gap:4px}
.sf .day{text-align:center;font-size:11.5px;color:var(--muted);margin:14px 0 8px;letter-spacing:.04em}
.sf .msg{display:flex;flex-direction:column;align-items:flex-start;gap:4px;margin:3px 0;max-width:84%}
.sf .msg.mine{align-items:flex-end;margin-left:auto}
.sf .msg>small{font-size:10.5px;color:var(--muted);padding:0 6px}
.sf .bubble{margin:0;padding:10px 14px;border-radius:18px 18px 18px 6px;background:var(--card);border:1px solid var(--line);font-size:14.5px;line-height:1.5;white-space:pre-wrap;transition:opacity .2s}
.sf .bubble.fading{opacity:.55}
.sf .msg.mine .bubble{background:var(--teal);color:#fff;border-color:var(--teal);border-radius:18px 18px 6px 18px}
.sf .tr-note{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--teal2);padding:0 6px}
.sf .file-chip{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:16px;background:var(--card);border:1px solid var(--line);color:var(--ink);text-decoration:none;max-width:260px}
.sf .file-chip.mine{background:#efe6db;border-color:#e2d3c1}
.sf .file-chip span{display:flex;flex-direction:column;min-width:0}
.sf .file-chip b{font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sf .file-chip small{font-size:11.5px;color:var(--muted)}
.sf .bubble-img img{max-width:220px;border-radius:16px}
.sf .msg-measure{width:280px;max-width:100%}
.sf .msg-measure .mgrid{grid-template-columns:1fr 1fr}
.sf .voice{display:flex;align-items:center;gap:10px;padding:8px 14px 8px 8px;border-radius:22px;background:var(--card);border:1px solid var(--line);width:230px}
.sf .voice.mine{background:var(--teal);border-color:var(--teal);color:#fff}
.sf .voice-btn{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:var(--teal);color:#fff;flex:none}
.sf .voice.mine .voice-btn{background:#fff;color:var(--teal)}
.sf .voice-track{flex:1;height:4px;border-radius:4px;background:rgba(0,0,0,.12);overflow:hidden}
.sf .voice.mine .voice-track{background:rgba(255,255,255,.3)}
.sf .voice-track span{display:block;height:100%;background:currentColor;transition:width .2s linear}
.sf .voice small{font-size:11.5px;font-variant-numeric:tabular-nums;min-width:30px;text-align:right}
.sf .composer,.sf .recorder{display:flex;align-items:center;gap:8px;padding:10px 12px 18px;border-top:1px solid var(--line);background:var(--ivory)}
.sf .composer input{flex:1;height:46px;border-radius:23px;border:1.5px solid var(--line);background:var(--card);padding:0 16px;font-size:15px;outline:none;min-width:0}
.sf .send{width:46px;height:46px;border-radius:50%;background:var(--teal) !important;color:#fff !important;display:grid;place-items:center;flex:none}
.sf .send:disabled{opacity:.35}
.sf .rec-dot{width:10px;height:10px;border-radius:50%;background:#d64545;animation:sf-pulse 1s ease-in-out infinite}
@keyframes sf-pulse{50%{opacity:.3}}
.sf .rec-time{font-weight:700;font-variant-numeric:tabular-nums}
.sf .rec-hint{flex:1;color:var(--muted);font-size:13.5px}

.sf .hero-tile{display:flex;align-items:center;gap:16px;width:100%;margin-top:18px;padding:20px 18px;border-radius:20px;background:var(--teal);color:#fff}
.sf .hero-tile b{display:block;font-size:17px}
.sf .hero-tile small{color:#d9c6b1;font-size:13px}
.sf .hero-icon{width:52px;height:52px;border-radius:16px;background:rgba(255,255,255,.1);display:grid;place-items:center;color:var(--gold);flex:none}
.sf .two{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}
.sf .tile{display:flex;flex-direction:column;gap:4px;padding:16px;border-radius:18px;background:var(--card);border:1px solid var(--line);color:var(--teal)}
.sf .tile b{font-size:14.5px;color:var(--ink);margin-top:8px}
.sf .tile small{font-size:12.5px;color:var(--muted)}
.sf .checklist{margin:4px 0 6px;padding:0;list-style:none;display:flex;flex-direction:column;gap:10px}
.sf .checklist li{position:relative;padding-left:26px;font-size:14.5px;line-height:1.5}
.sf .checklist li:before{content:'';position:absolute;left:4px;top:7px;width:8px;height:8px;border-radius:50%;background:var(--gold)}
.sf .toggle-row{display:flex;align-items:center;gap:12px;padding:14px;border-radius:16px;background:var(--card);border:1px solid var(--line);color:var(--teal)}
.sf .toggle-row span{display:flex;flex-direction:column;flex:1}
.sf .toggle-row b{color:var(--ink);font-size:14.5px}
.sf .toggle-row small{color:var(--muted);font-size:12.5px}
.sf .switch-pill{flex:none !important;width:44px;height:26px;border-radius:13px;background:#dccfc0;position:relative;transition:background .2s}
.sf .switch-pill:after{content:'';position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:transform .2s}
.sf .toggle-row.on .switch-pill{background:var(--teal)}
.sf .toggle-row.on .switch-pill:after{transform:translateX(18px)}

.sf .values{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:16px;background:var(--card);overflow:hidden}
.sf .value-row{display:flex;align-items:center;gap:10px;padding:0 14px;height:50px;border-bottom:1px solid var(--line)}
.sf .value-row:last-child{border-bottom:0}
.sf .value-row span{flex:1;font-size:14.5px;display:flex;align-items:center;gap:8px}
.sf .value-row input{width:72px;height:36px;text-align:right;border:0;background:none;font-weight:700;font-size:16px;outline:none}
.sf .value-row>em{font-style:normal;color:var(--muted);font-size:13px;width:22px}
.sf .flag{font-style:normal;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#9a6a1e;background:#f3e6cf;padding:2px 7px;border-radius:999px}
.sf .shots{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.sf .shots figure{margin:0;position:relative}
.sf .shots img{width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:12px;transform:scaleX(-1)}
.sf .shots figcaption{position:absolute;left:8px;bottom:6px;color:#fff;font-size:11px;font-weight:700;text-transform:capitalize;text-shadow:0 1px 3px rgba(0,0,0,.5)}

.sf .cam{position:fixed;inset:0;z-index:50;background:#160f0c;display:flex;flex-direction:column;max-width:480px;margin:0 auto}
.sf .cam-video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scaleX(-1)}
.sf .cam-top{position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:14px 12px;background:linear-gradient(180deg,rgba(0,0,0,.5),transparent)}
.sf .cam-steps{display:flex;gap:6px}
.sf .cam-steps span{display:inline-flex;align-items:center;gap:4px;padding:6px 11px;border-radius:999px;background:rgba(255,255,255,.14);color:rgba(255,255,255,.7);font-size:12.5px;font-weight:700}
.sf .cam-steps span.on{background:#fff;color:var(--teal)}
.sf .cam-steps span.done{background:var(--teal2);color:#fff}
.sf .cam-guide{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);height:72%;z-index:1;fill:none;stroke:rgba(255,255,255,.55);stroke-width:1;stroke-dasharray:3 3;pointer-events:none}
.sf .cam-count{position:absolute;inset:0;display:grid;place-items:center;z-index:2;font-family:'DM Serif Display',Georgia,serif;font-size:140px;color:#fff;text-shadow:0 4px 30px rgba(0,0,0,.4);animation:sf-pop .9s ease both;pointer-events:none}
@keyframes sf-pop{from{transform:scale(1.25);opacity:0}30%{opacity:1;transform:none}}
.sf .cam-caption{position:relative;z-index:2;margin-top:auto;padding:22px 22px 34px;background:linear-gradient(0deg,rgba(0,0,0,.72),rgba(0,0,0,.35) 70%,transparent);color:#fff;display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center}
.sf .cam-caption p{margin:0;font-size:19px;line-height:1.4;font-weight:600;max-width:380px}
.sf .cam-actions{display:flex;flex-direction:column;gap:8px;width:100%}
.sf .cam-actions .btn.ghost{background:transparent;color:#fff;border-color:rgba(255,255,255,.4);margin:0}

.sf .tabbar{position:fixed;bottom:0;left:50%;transform:translateX(-50%);width:100%;max-width:480px;display:flex;justify-content:space-around;padding:10px 12px 20px;background:rgba(246,241,234,.95);backdrop-filter:blur(10px);border-top:1px solid var(--line);z-index:20}
.sf .tab{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11.5px;font-weight:600;color:#a39588;min-width:84px;text-align:center}
.sf .tab.on{color:var(--teal)}
.sf .tab-icon{position:relative;display:grid;place-items:center}
.sf .badge{position:absolute;top:-6px;right:-12px;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#c4492f;color:#fff;font-style:normal;font-size:10.5px;font-weight:800;display:grid;place-items:center}
.sf .toast{position:fixed;left:50%;bottom:104px;transform:translateX(-50%);background:var(--ink);color:#fff;padding:11px 18px;border-radius:16px;font-size:13.5px;z-index:60;animation:sf-in .25s ease;max-width:calc(100% - 40px);text-align:center;line-height:1.4}

.sf .logo-img{display:block;object-fit:contain;flex:none}
.sf .welcome-brand{background:none;padding:0;box-shadow:none;filter:drop-shadow(0 2px 8px rgba(0,0,0,.45))}
.sf .avatar.photo{object-fit:cover;background:#e7ded3}
.sf .cover{overflow:hidden}
.sf .cover-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.sf .cover-img.contain{object-fit:contain;padding:14px 60px;background:#fffcf8}
.sf .cover-bar{position:relative;z-index:1}
.sf .cover .chip{background:rgba(30,20,16,.62);backdrop-filter:blur(6px)}
.sf .overlay{position:fixed;inset:0;z-index:30;background:var(--ivory);overflow:auto;max-width:480px;margin:0 auto}
.sf .profile-head{display:flex;flex-direction:column;align-items:flex-start;gap:12px;padding-top:18px}
.sf .profile-head.lifted{margin-top:-46px;position:relative;z-index:1}
.sf .profile-head .avatar{border:4px solid var(--ivory);box-sizing:content-box}
.sf .photo-actions{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.sf .setting{display:flex;align-items:center;gap:12px;padding:14px;border-radius:16px;background:var(--card);border:1px solid var(--line)}
.sf .panel{display:flex;flex-direction:column;gap:12px;padding:14px;border-radius:16px;background:#efe6db}
.sf .otp{height:60px;border:1.5px solid var(--line);border-radius:14px;background:var(--card);font-size:28px;letter-spacing:.45em;text-align:center;font-weight:700;outline:none;width:100%;padding-left:.45em}
.sf .otp:focus{border-color:var(--teal2)}
.sf .test-code{display:flex;flex-direction:column;gap:6px;padding:14px;border-radius:14px;background:#f3e6cf;color:#6b4a14;font-size:13.5px}
.sf .test-code b{font-size:11px;letter-spacing:.12em;text-transform:uppercase}
.sf .code-chip{align-self:flex-start;font-size:22px;font-weight:800;letter-spacing:.3em;padding:6px 14px;border-radius:10px;background:#fffcf8;color:var(--ink)}
.sf .wa-badge{display:inline-flex;align-items:center;gap:6px;width:max-content;font-size:12px;font-weight:700;color:#1b7a43;background:#e3f5ea;padding:5px 10px;border-radius:999px}
.sf .alt-row{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
.sf .top-space{padding-top:56px}
.sf .search .clear{color:var(--muted);display:grid;place-items:center;width:28px;height:28px}
.sf .piece-by{display:flex;align-items:center;gap:6px;font-size:12.5px;color:#5c4f47;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sf .piece-by .avatar{font-size:8px !important}
.sf .value-group{display:flex;flex-direction:column;gap:8px}
.sf .value-group .kicker{margin:6px 0 0}
.sf .brief-card{display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:18px;background:var(--card);border:1px solid var(--line);width:100%;text-align:left}
.sf .brief-top{display:flex;align-items:center;gap:12px}
.sf .brief-top .row-text small{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;color:var(--ink)}
.sf .brief-meta{display:flex;gap:8px;flex-wrap:wrap}
.sf .brief-ask{font-size:13px;color:var(--muted);font-style:italic;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sf .due,.sf .tag{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:700;padding:4px 9px;border-radius:999px;background:#efe6db;color:var(--teal2)}
.sf .due.soon{background:#f6e3c4;color:#8a5a10}
.sf .due.late{background:#f5d9d6;color:#a03a32}
.sf .due.none{font-weight:600;color:var(--muted)}
.sf .tag{font-weight:600;color:#5c4f47;background:#f3ede5}
.sf .status{font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;padding:4px 9px;border-radius:999px;flex:none;background:#efe6db;color:var(--teal2)}
.sf .status.s-new{background:var(--teal);color:#fff}
.sf .status.s-ready{background:#e3f0e3;color:#2f6b35}
.sf .status.s-delivered{background:#ece9e5;color:var(--muted)}
.sf .brief{display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:20px;background:var(--card);border:1px solid var(--line);margin:22px 0}
.sf .brief-grid dd::first-letter,.sf .brief-top .row-text small::first-letter{text-transform:uppercase}
.sf .cover .icon-btn.light{background:rgba(30,20,16,.55);backdrop-filter:blur(6px)}
.sf .brief .section-head{margin:0}
.sf .status-row{display:flex;gap:4px;padding:4px;background:#efe6db;border-radius:12px}
.sf .status-row button{flex:1;height:34px;border-radius:9px;font-size:12.5px;font-weight:700;color:var(--muted)}
.sf .status-row button.on{background:var(--card);color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.08)}
.sf .brief-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px 14px;margin:0}
.sf .brief-grid .wide{grid-column:1/-1}
.sf .brief-grid dt{font-size:11.5px;color:var(--muted);font-weight:600;display:flex;gap:6px;align-items:center;margin-bottom:3px}
.sf .brief-grid dd{margin:0;font-size:14.5px;font-weight:600;display:flex;flex-direction:column;align-items:flex-start;gap:4px}
.sf .brief .said{font-weight:500;color:var(--muted);font-size:12px}
.sf .asks{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;font-size:14px;line-height:1.45}
.sf .brief .kicker.spaced{margin:4px 0 0}
.sf .engine{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);margin:0;padding-top:10px;border-top:1px dashed var(--line)}

.sf .welcome-body .display{margin-bottom:26px}
.sf .optional{font-style:normal;font-weight:500;color:var(--muted);margin-left:4px;font-size:12px}
.sf .select-wrap{position:relative;display:flex;align-items:center;height:52px;border:1.5px solid var(--line);border-radius:12px;background:var(--card);padding:0 12px;gap:8px;color:var(--muted)}
.sf .select-wrap select{appearance:none;border:0;background:none;flex:1;height:100%;font-size:16px;color:var(--ink);outline:none;min-width:0}
.sf .select-wrap.small{height:40px;border-radius:999px;padding:0 12px;font-size:13.5px}
.sf .select-wrap.small select{font-size:13.5px;font-weight:600}
.sf .filters{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
.sf .filters .select-wrap{flex:1;min-width:140px}
.sf .dropdown{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:52px;border:1.5px solid var(--line);border-radius:12px;background:var(--card);padding:10px 14px;font-size:15px;text-align:left;width:100%}
.sf .dropdown .placeholder{color:#a3968c}
.sf .dropdown.open{border-color:var(--teal2)}
.sf .dropdown-list{border:1.5px solid var(--line);border-radius:12px;background:var(--card);max-height:280px;overflow:auto;padding:6px}
.sf .dropdown-list button{display:flex;align-items:center;gap:10px;width:100%;padding:10px 8px;border-radius:8px;font-size:15px;text-align:left}
.sf .dropdown-list button.on{background:#f3ece4;font-weight:600}
.sf .dropdown-list .tick{width:20px;height:20px;border-radius:6px;border:1.5px solid var(--line);display:grid;place-items:center;flex:none;color:#fff}
.sf .dropdown-list button.on .tick{background:var(--teal);border-color:var(--teal)}
.sf .dropdown-list .done{justify-content:center;font-weight:700;color:var(--teal2);position:sticky;bottom:0;background:var(--card)}
.sf .check{display:flex;gap:12px;align-items:flex-start;font-size:15px;line-height:1.4}
.sf .check input{width:20px;height:20px;margin-top:1px;accent-color:var(--teal);flex:none}
.sf .check small{color:var(--muted)}
.sf .consent-box{background:#efe6db;border-radius:16px;padding:16px}
.sf .consent-box .kicker{margin:0 0 6px}
.sf .consent-box p:last-child{margin:0;font-size:14.5px;line-height:1.55}
.sf .add-client{margin-top:14px}
.sf .origin{display:inline-block;vertical-align:middle;margin-left:6px;font-size:10.5px;font-weight:700;letter-spacing:.04em;padding:2px 7px;border-radius:999px;border:1px solid var(--line);color:var(--muted);background:transparent}
.sf .origin.walk{color:#7a5a24;border-color:#e2cfa8}
.sf .brief-card{cursor:pointer}
.sf .brief-meta .status{margin-right:2px}
.sf .pin-thumb{width:46px;height:56px;border-radius:10px;overflow:hidden;flex:none;border:1px solid var(--line);padding:0;background:#efe6db}
.sf .pin-thumb img,.sf .pin-thumb .swatch{width:100%;height:100%;object-fit:cover}
.sf .asked-piece{display:flex;align-items:center;gap:12px;width:100%;padding:10px;border-radius:16px;border:1px solid var(--line);background:var(--card);text-align:left;margin-top:8px}
.sf .asked-piece img,.sf .asked-piece .swatch{width:54px;height:66px;border-radius:10px;object-fit:cover;flex:none}
.sf .asked-piece span{flex:1;display:flex;flex-direction:column;gap:2px}
.sf .asked-piece small{color:var(--muted);font-size:12px}
.sf .reply-card{display:flex;align-items:center;gap:10px;padding:6px;border-radius:12px;background:rgba(0,0,0,.05);border-left:3px solid var(--gold);text-align:left;margin-bottom:4px;max-width:260px}
.sf .msg.mine .reply-card{background:rgba(255,255,255,.14)}
.sf .reply-card img,.sf .reply-card .swatch{width:44px;height:54px;border-radius:8px;object-fit:cover;flex:none}
.sf .reply-card span{display:flex;flex-direction:column;gap:2px;min-width:0}
.sf .reply-card small{font-size:11.5px;opacity:.75}
.sf .reply-card b{font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sf .attach-bar{display:flex;align-items:center;gap:10px;padding:8px 12px;border-top:1px solid var(--line);background:var(--card)}
.sf .attach-bar img,.sf .attach-bar .swatch{width:38px;height:46px;border-radius:8px;object-fit:cover;flex:none}
.sf .attach-bar span{flex:1;display:flex;flex-direction:column;min-width:0;border-left:3px solid var(--gold);padding-left:8px}
.sf .attach-bar small{font-size:11.5px;color:var(--muted)}
.sf .attach-bar b{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sf .system-note{display:flex;align-items:center;justify-content:center;gap:6px;margin:10px auto;font-size:12.5px;color:var(--muted);background:#efe6db;padding:6px 12px;border-radius:999px;width:max-content;max-width:90%;text-align:center}
.sf .viewer{position:fixed;inset:0;z-index:60;background:rgba(10,7,6,.96);display:flex;flex-direction:column;align-items:center;justify-content:center}
.sf .viewer img{max-width:100%;max-height:calc(100% - 90px);object-fit:contain}
.sf .viewer-bar{position:absolute;top:0;left:0;right:0;display:flex;justify-content:space-between;align-items:center;padding:16px 18px;color:#fff}
.sf .viewer-bar span{display:flex;flex-direction:column}
.sf .viewer-bar small{opacity:.7}
.sf .share-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:8px}
.sf .share-btn{display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 4px;border-radius:14px;background:#f3ece4;font-size:12.5px;font-weight:600;color:var(--ink);text-decoration:none}
.sf .money{display:flex;align-items:center;height:52px;border:1.5px solid var(--line);border-radius:12px;background:var(--card);overflow:hidden}
.sf .money b{padding:0 12px;height:100%;display:grid;place-items:center;background:#f3ece4;font-size:15px}
.sf .money input{border:0 !important;height:100% !important;border-radius:0 !important}
.sf .place{display:flex;align-items:center;gap:5px;font-size:13.5px;color:var(--muted);margin:2px 0 0}
.sf .spec-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.sf .spec-chips span{font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;background:#efe6db;color:var(--teal2)}
.sf .tab-avatar{width:24px;height:24px;border-radius:50%;object-fit:cover;display:block}
.sf .tab.on .tab-avatar{box-shadow:0 0 0 2px var(--teal)}
.sf .top-space{height:40px}
`
