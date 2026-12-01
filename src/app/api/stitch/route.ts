/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server'
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'crypto'
import { getPayloadClient } from '@/lib/payload'
import { checkFullPhone, countryByCode, countryFromPhone, SPECIALTIES } from '@/lib/stitchData'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Doc = Record<string, any>

const ACC = 'stitch-accounts'
const SES = 'stitch-sessions'
const PIE = 'stitch-pieces'
const MEA = 'stitch-measurements'
const MSG = 'stitch-messages'
const CODES = 'stitch-codes'
const BRIEF = 'stitch-briefs'
const MEDIA = 'media'

const LANGS = new Set(['en', 'fr', 'ar', 'sw', 'pt', 'es', 'ha', 'yo', 'ig', 'am', 'zh', 'de'])
const TONES = [
  '#8a5a33',
  '#6e4b36',
  '#7a4a3a',
  '#8a6a48',
  '#7a4b2a',
  '#5a3e33',
  '#4b3329',
  '#866b4f',
]
const FIELDS = [
  'neck',
  'shoulderWidth',
  'shoulderLength',
  'bust',
  'underBust',
  'bustSpan',
  'shoulderToBust',
  'frontLength',
  'backLength',
  'waist',
  'highHip',
  'hip',
  'waistToHip',
  'armLength',
  'upperArm',
  'wrist',
  'inseam',
  'outseam',
  'thigh',
  'knee',
  'calf',
  'waistToKnee',
  'shoulderToKnee',
]
// Older saved measurements used these names.
const LEGACY: Record<string, string> = {
  shoulder: 'shoulderWidth',
  chest: 'bust',
  hips: 'hip',
  sleeve: 'armLength',
  back: 'backLength',
}
const MAX_UPLOAD = 15 * 1024 * 1024

class ApiError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}
const bad = (message: string, status = 400): never => {
  throw new ApiError(message, status)
}

/* ---------- small helpers ---------- */

const toId = (v: unknown): any => (typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v)
const idOf = (v: any): any => (v && typeof v === 'object' ? v.id : v)
const sid = (v: any) => String(idOf(v))
const same = (a: any, b: any) => sid(a) === sid(b)
const clean = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const sha = (v: string) => createHash('sha256').update(v).digest('hex')

function hashPin(pin: string) {
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + scryptSync(pin, salt, 32).toString('hex')
}

function checkPin(pin: string, stored?: string) {
  if (!stored || !stored.includes(':')) return false
  const [salt, hash] = stored.split(':')
  const expected = Buffer.from(hash, 'hex')
  const actual = scryptSync(pin, salt, 32)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

function phoneOf(v: unknown) {
  const digits = String(v || '').replace(/\D/g, '')
  if (digits.length < 8 || digits.length > 15) bad('Enter a valid phone number.')
  return digits
}

function pinOf(v: unknown) {
  const pin = String(v || '')
  if (!/^\d{4,6}$/.test(pin)) bad('Your PIN must be 4 to 6 digits.')
  return pin
}

function langOf(v: unknown) {
  const code = clean(v, 8)
  return LANGS.has(code) ? code : 'en'
}

function valuesOf(v: unknown) {
  if (!v || typeof v !== 'object') return null
  const out: Record<string, number> = {}
  const src = v as Record<string, unknown>
  for (const key of FIELDS) {
    const old = Object.keys(LEGACY).find((k) => LEGACY[k] === key)
    const n = Number(src[key] ?? (old ? src[old] : undefined))
    if (Number.isFinite(n) && n > 0 && n < 400) out[key] = Math.round(n * 10) / 10
  }
  return Object.keys(out).length ? out : null
}

function placeOf(b: Doc, role: string) {
  const country = countryByCode(clean(b.country, 4).toUpperCase())
  if (!country) bad('Choose your country.')
  const region = clean(b.region, 80)
  if (country!.regions.length && !country!.regions.includes(region)) bad('Choose your region.')
  const city = clean(b.city, 80)
  if (!city)
    bad(role === 'tailor' ? 'Type the city or town where your shop is.' : 'Type your city or town.')
  return { country: country!.code, region, city, area: role === 'tailor' ? clean(b.area, 80) : '' }
}

function specialtiesOf(v: unknown) {
  const list = Array.isArray(v)
    ? v.map((x) => clean(x, 60)).filter((x) => SPECIALTIES.includes(x))
    : []
  return [...new Set(list)].slice(0, 5)
}

function genderOf(v: unknown) {
  return v === 'male' || v === 'female' ? v : ''
}

const isRealPhone = (phone: string) => /^\d+$/.test(phone || '')

function pub(a: Doc) {
  const country =
    countryByCode(a.country) || (isRealPhone(a.phone) ? countryFromPhone(a.phone) : undefined)
  const specialties = a.specialties ? String(a.specialties).split(' | ').filter(Boolean) : []
  const place = [a.area, a.city].filter(Boolean).join(', ')
  return {
    id: sid(a.id),
    role: a.role,
    name: a.name,
    phone: isRealPhone(a.phone) ? a.phone : '',
    studio: a.studio || '',
    location: place || a.location || '',
    country: a.country || '',
    countryName: a.country && country ? country.name : '',
    region: a.region || '',
    city: a.city || '',
    area: a.area || '',
    currency: country ? country.symbol : '',
    specialties,
    gender: a.gender || '',
    walkIn: Boolean(a.walkIn),
    craft: specialties.length ? specialties.join(', ') : a.craft || '',
    bio: a.bio || '',
    tone: a.tone || '#5a3e33',
    language: a.language || 'en',
    avatar: a.avatarUrl || '',
    cover: a.coverUrl || '',
    phoneVerified: Boolean(a.phoneVerified),
    hasPin: Boolean(a.pinHash),
    createdAt: a.createdAt,
  }
}

async function accountsById(p: any, ids: any[]) {
  const list = [...new Set(ids.filter(Boolean).map(sid))]
  const map: Record<string, Doc> = {}
  if (!list.length) return map
  const r = await p.find({
    collection: ACC,
    where: { id: { in: list.map(toId) } },
    limit: list.length,
    depth: 0,
    showHiddenFields: true,
  })
  for (const a of r.docs) map[sid(a.id)] = a
  return map
}

async function mediaById(p: any, ids: any[]) {
  const list = [...new Set(ids.filter(Boolean).map(sid))]
  const map: Record<string, Doc> = {}
  if (!list.length) return map
  const r = await p.find({
    collection: MEDIA,
    where: { id: { in: list.map(toId) } },
    limit: list.length,
    depth: 0,
  })
  for (const m of r.docs) {
    map[sid(m.id)] = {
      id: sid(m.id),
      url: m.url,
      name: m.alt || m.filename,
      mimeType: m.mimeType || '',
      size: m.filesize || 0,
    }
  }
  return map
}

function pieceOut(d: Doc, media: Record<string, Doc>) {
  const img = d.image ? media[sid(d.image)] : null
  return {
    id: sid(d.id),
    tailorId: sid(d.tailor),
    shelf: d.shelf,
    name: d.name,
    about: d.about || '',
    price: d.price || '',
    tone: d.tone || '#5a3e33',
    image: img ? img.url : null,
  }
}

function measureOut(d: Doc, media: Record<string, Doc>, accounts: Record<string, Doc>) {
  const by = d.addedBy ? accounts[sid(d.addedBy)] : null
  return {
    id: sid(d.id),
    ownerId: sid(d.owner),
    label: d.label,
    source: d.source,
    height: d.height || null,
    values: d.values || null,
    notes: d.notes || '',
    file: d.file ? media[sid(d.file)] || null : null,
    addedBy: by ? { id: sid(by.id), name: by.name } : null,
    method: d.method || (d.source === 'tailor' ? 'manual' : d.source),
    createdAt: d.createdAt,
  }
}

async function measurementsOut(p: any, docs: Doc[]) {
  const media = await mediaById(
    p,
    docs.map((d) => d.file),
  )
  const accounts = await accountsById(
    p,
    docs.map((d) => d.addedBy),
  )
  return docs.map((d) => measureOut(d, media, accounts))
}

async function messagesOut(p: any, docs: Doc[]) {
  const measureIds = docs.map((d) => d.measurement).filter(Boolean)
  const measures: Record<string, any> = {}
  if (measureIds.length) {
    const r = await p.find({
      collection: MEA,
      where: { id: { in: [...new Set(measureIds.map(sid))].map(toId) } },
      limit: measureIds.length,
      depth: 0,
    })
    for (const m of await measurementsOut(p, r.docs)) measures[m.id] = m
  }
  const pieceIds = [
    ...new Set(
      docs
        .map((d) => d.piece)
        .filter(Boolean)
        .map(sid),
    ),
  ]
  const pieces: Record<string, Doc> = {}
  if (pieceIds.length) {
    const r = await p.find({
      collection: PIE,
      where: { id: { in: pieceIds.map(toId) } },
      limit: pieceIds.length,
      depth: 0,
    })
    const pm = await mediaById(
      p,
      r.docs.map((d: Doc) => d.image),
    )
    for (const d of r.docs) pieces[sid(d.id)] = pieceOut(d, pm)
  }
  const media = await mediaById(
    p,
    docs.map((d) => d.file),
  )
  return docs.map((d) => {
    const file = d.file ? media[sid(d.file)] : null
    return {
      id: sid(d.id),
      clientId: sid(d.client),
      tailorId: sid(d.tailor),
      from: sid(d.from),
      kind: d.kind,
      text: d.text || '',
      lang: d.lang || 'en',
      duration: d.duration || 0,
      file: file ? { ...file, name: d.fileName || file.name } : null,
      measurement: d.measurement ? measures[sid(d.measurement)] || null : null,
      piece: d.piece ? pieces[sid(d.piece)] || null : null,
      system: d.system || '',
      createdAt: d.createdAt,
    }
  })
}

async function getAccount(p: any, id: unknown) {
  if (!id) return null
  return p.findByID({
    collection: ACC,
    id: toId(id),
    depth: 0,
    disableErrors: true,
    showHiddenFields: true,
  })
}

async function startSession(p: any, account: Doc, viaCode = false) {
  const token = randomBytes(24).toString('hex')
  await p.create({
    collection: SES,
    data: {
      token: sha(token),
      account: account.id,
      ...(viaCode ? { viaCodeAt: new Date().toISOString() } : {}),
    },
  })
  return { token, me: pub(account) }
}

async function currentSession(p: any, req: Request) {
  const token = req.headers.get('x-stitch-token')
  if (!token) return null
  const r = await p.find({
    collection: SES,
    where: { token: { equals: sha(token) } },
    limit: 1,
    depth: 0,
  })
  const session = r.docs[0]
  if (!session) return null
  const account = await getAccount(p, idOf(session.account))
  return account ? { session, account } : null
}

async function currentAccount(p: any, req: Request) {
  return (await currentSession(p, req))?.account ?? null
}

/* ---------- one-time codes, sent to the person on WhatsApp ---------- */

type Purpose = 'signup' | 'reset' | 'change'
type Channel = 'sms' | 'whatsapp'
const PROOF_LIFE_MS = 20 * 60 * 1000
const CODE_LIFE_MIN = 10

// Meta WhatsApp Cloud API details. Environment variables win; otherwise the Stitch Connect settings in the CMS.
async function waSettings(p: any) {
  let g: Doc = {}
  try {
    g = (await p.findGlobal({ slug: 'stitch-settings', depth: 0 })) || {}
  } catch {}
  const env = process.env
  const pick = (keys: string[], field: string) =>
    clean(keys.map((k) => env[k]).find(Boolean) || g[field] || '', 600)
  return {
    phoneId: pick(
      ['WHATSAPP_PHONE_NUMBER_ID', 'APP_META_PHONE_NUMBER_ID'],
      'metaPhoneNumberId',
    ).replace(/\D/g, ''),
    wabaId: pick(['WHATSAPP_BUSINESS_ACCOUNT_ID'], 'whatsappBusinessAccountId').replace(/\D/g, ''),
    token: pick(['WHATSAPP_ACCESS_TOKEN', 'APP_META_ACCESS_TOKEN'], 'metaAccessToken').replace(
      /\s/g,
      '',
    ),
    template: (pick(['WHATSAPP_OTP_TEMPLATE'], 'metaTemplateName') || 'stitch_connect_code')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_'),
    lang: pick(['WHATSAPP_OTP_LANGUAGE'], 'metaTemplateLanguage') || 'en_US',
    version: clean(env.WHATSAPP_GRAPH_VERSION || 'v23.0', 10),
    lastError: String(g.whatsappLastError || ''),
  }
}
type WaSettings = Awaited<ReturnType<typeof waSettings>>

async function codeOptions(p: any) {
  const s = await waSettings(p)
  return { whatsapp: Boolean(s.phoneId && s.token), sms: false }
}

async function graph(s: WaSettings, path: string, body?: Doc) {
  const res = await fetch('https://graph.facebook.com/' + s.version + '/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + s.token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  }).catch(() => null)
  if (!res)
    return { ok: false, status: 0, data: {} as Doc, error: { code: -1, message: 'network' } as Doc }
  const data = (await res.json().catch(() => ({}))) as Doc
  return { ok: res.ok, status: res.status, data, error: (data.error || {}) as Doc }
}

// Makes sure the Authentication template exists. Returns its status (APPROVED, PENDING, …).
async function ensureTemplate(s: WaSettings) {
  if (!s.wabaId) return 'NO_ACCOUNT_ID'
  const list = await graph(
    s,
    s.wabaId +
      '/message_templates?fields=name,status,language&limit=100&name=' +
      encodeURIComponent(s.template),
  )
  const found = ((list.data.data as Doc[]) || []).filter((x) => x.name === s.template)
  const match = found.find((x) => x.language === s.lang) || found[0]
  if (match) return String(match.status || 'UNKNOWN')
  const made = await graph(s, s.wabaId + '/message_templates', {
    name: s.template,
    language: s.lang,
    category: 'AUTHENTICATION',
    components: [
      { type: 'BODY', add_security_recommendation: true },
      { type: 'FOOTER', code_expiration_minutes: CODE_LIFE_MIN },
      { type: 'BUTTONS', buttons: [{ type: 'OTP', otp_type: 'COPY_CODE', text: 'Copy code' }] },
    ],
  })
  if (!made.ok) {
    console.error(
      'WhatsApp template could not be created',
      made.status,
      JSON.stringify(made.error).slice(0, 400),
    )
    return 'CREATE_FAILED'
  }
  return String(made.data.status || 'PENDING')
}

function templateMessage(s: WaSettings, phone: string, code: string, withButton: boolean) {
  const components: Doc[] = [{ type: 'body', parameters: [{ type: 'text', text: code }] }]
  if (withButton)
    components.push({
      type: 'button',
      sub_type: 'url',
      index: '0',
      parameters: [{ type: 'text', text: code }],
    })
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: phone,
    type: 'template',
    template: { name: s.template, language: { code: s.lang }, components },
  }
}

const UNAVAILABLE = 'We can’t send verification codes right now. Please try again in a few minutes.'

// Sends the code. Throws a message the person can act on; the full reason goes to the server log.
// Saves the last sending problem in Stitch Connect settings so it can be fixed from the CMS.
async function noteProblem(p: any, s: WaSettings, problem: string) {
  if ((s.lastError || '') === problem) return
  try {
    await p.updateGlobal({
      slug: 'stitch-settings',
      data: {
        whatsappLastError: problem
          ? new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC: ' + problem
          : '',
      },
      depth: 0,
    })
  } catch {}
}

async function sendWhatsAppCode(p: any, s: WaSettings, phone: string, code: string) {
  if (!s.phoneId || !s.token) {
    console.error('WhatsApp codes: phone number ID or access token missing')
    await noteProblem(p, s, 'Phone number ID or access token is missing.')
    bad(UNAVAILABLE, 503)
  }
  let r = await graph(s, s.phoneId + '/messages', templateMessage(s, phone, code, true))
  let ec = Number(r.error.code || 0)
  // A template made by hand without the "Copy code" button only takes the body value.
  if (!r.ok && [131008, 132000, 132018].includes(ec)) {
    r = await graph(s, s.phoneId + '/messages', templateMessage(s, phone, code, false))
    ec = Number(r.error.code || 0)
  }
  // Template missing or not approved yet: create it, and send again if it is already approved.
  if (!r.ok && [132001, 132015, 132016].includes(ec)) {
    const status = await ensureTemplate(s)
    if (status === 'APPROVED') {
      r = await graph(s, s.phoneId + '/messages', templateMessage(s, phone, code, true))
      ec = Number(r.error.code || 0)
    } else {
      console.error('WhatsApp code template not ready:', s.template, status)
      await noteProblem(
        p,
        s,
        status === 'NO_ACCOUNT_ID'
          ? 'The code template "' +
              s.template +
              '" does not exist yet. Add the WhatsApp Business Account ID so the app can create it.'
          : status === 'CREATE_FAILED'
            ? 'The app could not create the code template "' +
              s.template +
              '". Check that the access token has whatsapp_business_management permission.'
            : 'The code template "' +
              s.template +
              '" is waiting for Meta approval (status: ' +
              status +
              ').',
      )
      bad(UNAVAILABLE, 503)
    }
  }
  if (r.ok) {
    if (s.lastError) await noteProblem(p, s, '')
    return
  }
  await noteProblem(
    p,
    s,
    'Meta error ' +
      (ec || r.status) +
      ': ' +
      String(r.error.message || r.error.error_user_msg || 'unknown').slice(0, 200) +
      (ec === 131030
        ? ' (add this number to the allowed list while using the test number)'
        : ec === 190
          ? ' (the access token has expired or is wrong)'
          : ''),
  )
  console.error('WhatsApp code send failed', r.status, JSON.stringify(r.error).slice(0, 500))
  if (ec === 131030)
    bad('We couldn’t send a code to this number. Check the number and try again.', 422)
  if (ec === 131026 || ec === 131021)
    bad(
      'We couldn’t reach this number on WhatsApp. Make sure it is your WhatsApp number and try again.',
      422,
    )
  if (ec === 130429 || ec === 131056 || ec === 80007)
    bad('Too many attempts. Please wait a moment and try again.', 429)
  if (ec === -1) bad('We couldn’t send your code. Check your connection and try again.', 502)
  bad(UNAVAILABLE, 503)
}

const codeHashOf = (phone: string, code: string) => sha('code:' + phone + ':' + code)

async function startCode(p: any, phone: string, purpose: Purpose) {
  const recent = await p.find({
    collection: CODES,
    where: {
      and: [
        { phone: { equals: phone } },
        { createdAt: { greater_than: new Date(Date.now() - 15 * 60 * 1000).toISOString() } },
      ],
    },
    sort: '-createdAt',
    limit: 10,
    depth: 0,
  })
  if (recent.docs[0] && Date.now() - new Date(recent.docs[0].createdAt).getTime() < 20 * 1000)
    bad('Please wait a few seconds before requesting another code.', 429)
  if (recent.totalDocs >= 6)
    bad('Too many codes requested for this number. Please try again in 15 minutes.', 429)

  const s = await waSettings(p)
  const code = String(100000 + (randomBytes(4).readUInt32BE(0) % 900000))
  const doc = await p.create({
    collection: CODES,
    data: {
      phone,
      purpose,
      provider: 'wa-out',
      codeHash: codeHashOf(phone, code),
      expiresAt: new Date(Date.now() + CODE_LIFE_MIN * 60 * 1000).toISOString(),
      attempts: 0,
    },
    depth: 0,
  })
  try {
    await sendWhatsAppCode(p, s, phone, code)
  } catch (e) {
    await p.delete({ collection: CODES, id: doc.id, depth: 0 }).catch(() => null)
    throw e
  }
  return { sent: 'whatsapp' as Channel, expiresIn: CODE_LIFE_MIN * 60 }
}

async function issueProof(p: any, id: unknown) {
  const proof = randomBytes(24).toString('hex')
  await p.update({
    collection: CODES,
    id,
    data: {
      proofHash: sha(proof),
      proofExpiresAt: new Date(Date.now() + PROOF_LIFE_MS).toISOString(),
    },
    depth: 0,
  })
  return proof
}

// Checks the code the person typed. Returns a short-lived proof the next step uses.
async function verifyCode(p: any, phone: string, purpose: Purpose, code: unknown) {
  const entered = String(code || '').replace(/\D/g, '')
  if (!/^\d{6}$/.test(entered)) bad('Enter the 6-digit code sent to your WhatsApp.')
  const r = await p.find({
    collection: CODES,
    where: {
      and: [
        { phone: { equals: phone } },
        { purpose: { equals: purpose } },
        { provider: { equals: 'wa-out' } },
        { used: { not_equals: true } },
      ],
    },
    sort: '-createdAt',
    limit: 1,
    depth: 0,
  })
  const doc = r.docs[0]
  if (!doc || new Date(doc.expiresAt).getTime() < Date.now())
    bad('This code has expired. Request a new code.')
  if (doc.proofHash) bad('This code has already been used. Request a new code.')
  if ((doc.attempts || 0) >= 5) bad('Too many incorrect attempts. Request a new code.')
  const want = Buffer.from(String(doc.codeHash || ''))
  const got = Buffer.from(codeHashOf(phone, entered))
  if (want.length !== got.length || !timingSafeEqual(want, got)) {
    await p.update({
      collection: CODES,
      id: doc.id,
      data: { attempts: (doc.attempts || 0) + 1 },
      depth: 0,
    })
    bad('That code is incorrect. Check your WhatsApp and try again.')
  }
  return issueProof(p, doc.id)
}

async function useProof(p: any, phone: string, purpose: Purpose, proof: unknown) {
  const token = clean(proof, 100)
  if (!token) bad('Verify your number first.')
  const r = await p.find({
    collection: CODES,
    where: {
      and: [
        { proofHash: { equals: sha(token) } },
        { phone: { equals: phone } },
        { purpose: { equals: purpose } },
        { used: { not_equals: true } },
      ],
    },
    limit: 1,
    depth: 0,
  })
  const doc = r.docs[0]
  if (!doc || !doc.proofExpiresAt || new Date(doc.proofExpiresAt).getTime() < Date.now())
    bad('Your verification has expired. Request a new code.')
  await p.update({ collection: CODES, id: doc.id, data: { used: true }, depth: 0 })
}

/* ---------- client briefs: what each client wants ---------- */

type Extract = {
  garments: string[]
  dates: { date: string; text: string }[]
  deadline: string
  deadlineText: string
  occasion: string
  fabric: string[]
  colours: string[]
  style: string[]
  size: string
  budget: string
  asks: string[]
  measurements: string[]
  files: string
}

const BRIEF_KEYS = [
  'garments',
  'deadline',
  'occasion',
  'fabric',
  'colours',
  'style',
  'size',
  'budget',
  'notes',
] as const
const STATUSES = ['new', 'in-progress', 'ready', 'delivered']

const GARMENTS = [
  'kaba and slit',
  'wedding gown',
  'wedding dress',
  'school uniform',
  'maxi dress',
  'midi dress',
  'wrap dress',
  'shift dress',
  'peplum top',
  'kente cloth',
  'kaba',
  'slit',
  'agbada',
  'kaftan',
  'caftan',
  'dashiki',
  'boubou',
  'buba',
  'iro',
  'wrapper',
  'fugu',
  'smock',
  'batakari',
  'senator',
  'jalabiya',
  'abaya',
  'gown',
  'dress',
  'suit',
  'blazer',
  'jacket',
  'waistcoat',
  'shirt',
  'blouse',
  'trousers',
  'pants',
  'shorts',
  'skirt',
  'jumpsuit',
  'kimono',
  'corset',
  'bodice',
  'uniform',
  'top',
]
const FABRICS = [
  'french lace',
  'cord lace',
  'wax print',
  'aso oke',
  'aso-oke',
  'tie and dye',
  'tie-dye',
  'smock cloth',
  'kente',
  'ankara',
  'lace',
  'silk',
  'cotton',
  'linen',
  'chiffon',
  'satin',
  'velvet',
  'brocade',
  'damask',
  'organza',
  'tulle',
  'denim',
  'wool',
  'jersey',
  'batik',
  'adire',
  'kitenge',
  'chitenge',
  'voile',
  'crepe',
  'mikado',
  'polyester',
]
const COLOURS = [
  'off-white',
  'off white',
  'navy blue',
  'sky blue',
  'royal blue',
  'wine',
  'burgundy',
  'maroon',
  'red',
  'blue',
  'navy',
  'green',
  'emerald',
  'yellow',
  'gold',
  'silver',
  'white',
  'ivory',
  'cream',
  'black',
  'brown',
  'beige',
  'tan',
  'pink',
  'purple',
  'lilac',
  'orange',
  'grey',
  'gray',
  'teal',
  'turquoise',
  'peach',
  'coral',
  'mustard',
  'olive',
  'champagne',
]
const OCCASIONS = [
  'traditional marriage',
  'naming ceremony',
  'independence day',
  'engagement',
  'wedding',
  'funeral',
  'graduation',
  'church',
  'birthday',
  'party',
  'outdooring',
  'anniversary',
  'prom',
  'dinner',
  'office',
  'interview',
  'conference',
  'festival',
  'eid',
  'christmas',
  'easter',
]
const STYLES = [
  'off-shoulder',
  'off shoulder',
  'long sleeves',
  'long sleeve',
  'short sleeves',
  'short sleeve',
  'puff sleeves',
  'puff sleeve',
  'bell sleeves',
  'sleeveless',
  'knee length',
  'floor length',
  'ankle length',
  'high neck',
  'v-neck',
  'v neck',
  'round neck',
  'slim fit',
  'a-line',
  'mermaid',
  'fitted',
  'loose',
  'relaxed',
  'flared',
  'peplum',
  'embroidery',
  'beading',
  'beads',
  'stones',
  'pockets',
  'lining',
  'lined',
  'collar',
  'zip',
  'buttons',
  'train',
]
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
}

const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function findAll(text: string, words: string[]) {
  let t = ' ' + text.toLowerCase() + ' '
  const found: string[] = []
  for (const w of words) {
    const re = new RegExp('(^|[^a-z])(' + esc(w) + ')(e?s)?(?=[^a-z]|$)', 'g')
    if (re.test(t)) {
      found.push(w)
      t = t.replace(re, '$1 ')
    }
  }
  return found
}

const iso = (d: Date) =>
  d.getFullYear() +
  '-' +
  String(d.getMonth() + 1).padStart(2, '0') +
  '-' +
  String(d.getDate()).padStart(2, '0')

function findDate(text: string, sent: Date): { date: string; text: string; cue: boolean } | null {
  const t = text.toLowerCase()
  const base = new Date(sent.getFullYear(), sent.getMonth(), sent.getDate())
  const future = (d: Date) => {
    while (d < base) d.setFullYear(d.getFullYear() + 1)
    return d
  }
  const hits: { date: Date; at: number; text: string }[] = []
  const monthRe = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*'
  let m: RegExpExecArray | null
  const reA = new RegExp(
    '\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+' + monthRe + '(?:,?\\s+(\\d{4}))?',
    'g',
  )
  while ((m = reA.exec(t))) {
    const d = new Date(m[3] ? Number(m[3]) : base.getFullYear(), MONTHS.indexOf(m[2]), Number(m[1]))
    hits.push({ date: m[3] ? d : future(d), at: m.index, text: m[0] })
  }
  const reB = new RegExp(
    '\\b' + monthRe + '\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?',
    'g',
  )
  while ((m = reB.exec(t))) {
    const d = new Date(m[3] ? Number(m[3]) : base.getFullYear(), MONTHS.indexOf(m[1]), Number(m[2]))
    hits.push({ date: m[3] ? d : future(d), at: m.index, text: m[0] })
  }
  const reC = /\b(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?\b/g
  while ((m = reC.exec(t))) {
    const day = Number(m[1])
    const month = Number(m[2])
    if (day < 1 || day > 31 || month < 1 || month > 12) continue
    const year = m[3]
      ? m[3].length === 2
        ? 2000 + Number(m[3])
        : Number(m[3])
      : base.getFullYear()
    const d = new Date(year, month - 1, day)
    hits.push({ date: m[3] ? d : future(d), at: m.index, text: m[0] })
  }
  const exact = hits.map((h) => [h.at, h.at + h.text.length])
  const add = (days: number) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + days)
  const rel: [RegExp, (x: RegExpExecArray) => Date][] = [
    [/\b(today|tonight)\b/g, () => add(0)],
    [/\btomorrow\b/g, () => add(1)],
    [
      /\bin (\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten) (day|week|month)s?\b/g,
      (x) => {
        const n = Number(x[1]) || NUMBERS[x[1]] || 1
        return x[2] === 'day'
          ? add(n)
          : x[2] === 'week'
            ? add(7 * n)
            : new Date(base.getFullYear(), base.getMonth() + n, base.getDate())
      },
    ],
    [/\b(?:in )?a fortnight\b|\bin two weeks' time\b/g, () => add(14)],
    [/\b(?:this|the) weekend\b/g, () => add((6 - base.getDay() + 7) % 7 || 7)],
    [/\bnext weekend\b/g, () => add(((6 - base.getDay() + 7) % 7 || 7) + 7)],
    [/\bnext week\b/g, () => add(7)],
    [/\bend of next month\b/g, () => new Date(base.getFullYear(), base.getMonth() + 2, 0)],
    [/\bnext month\b/g, () => new Date(base.getFullYear(), base.getMonth() + 1, base.getDate())],
    [
      /\b(?:end of|by the end of) (?:the |this )?(?:month)\b/g,
      () => new Date(base.getFullYear(), base.getMonth() + 1, 0),
    ],
    [
      /\b(?:end of|by the end of) (?:the |this )?week\b/g,
      () => add((5 - base.getDay() + 7) % 7 || 7),
    ],
    [
      /\b(?:mid|middle of)[- ](jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g,
      (x) => future(new Date(base.getFullYear(), MONTHS.indexOf(x[1]), 15)),
    ],
    [
      /\b(?:end of|late) (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g,
      (x) => future(new Date(base.getFullYear(), MONTHS.indexOf(x[1]) + 1, 0)),
    ],
    [
      /\b(?:first|1st) week of (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g,
      (x) => future(new Date(base.getFullYear(), MONTHS.indexOf(x[1]), 7)),
    ],
    [
      /\b(?:this |next |on |by |before )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/g,
      (x) => {
        let diff = (DAYS.indexOf(x[1]) - base.getDay() + 7) % 7 || 7
        if (x[0].startsWith('next') && diff < 7) diff += 7
        return add(diff)
      },
    ],
    [/\bchristmas\b/g, () => future(new Date(base.getFullYear(), 11, 25))],
    [/\bnew year\b/g, () => future(new Date(base.getFullYear() + 1, 0, 1))],
    [/\beaster\b/g, () => future(new Date(base.getFullYear(), 3, 5))],
  ]
  for (const [re, fn] of rel) {
    while ((m = re.exec(t))) {
      const start = m.index
      const end = start + m[0].length
      // "Friday 5th Dec": the written date wins over the weekday next to it.
      if (exact.some(([a, b]) => Math.abs(a - end) < 6 || Math.abs(start - b) < 6)) continue
      hits.push({ date: fn(m), at: start, text: m[0] })
    }
  }
  if (!hits.length) return null
  const cueRe =
    /\b(by|before|due|deadline|latest|not later than|no later than|on or before|need(?:ed)? (?:it|them|this|that|everything)|need(?:ed)? by|want (?:it|them|this)|would like (?:it|them)|ready|finish(?:ed)?|done|deliver(?:ed|y)?|collect(?:ion)?|pick(?:ing)? (?:it )?up|fitting|wear(?:ing)?|wedding|event|ceremony|programme|program|occasion|party|funeral|outdooring|graduation|travel(?:ling)?|flight|leaving|on|for)\b/g
  const cueAt: number[] = []
  while ((m = cueRe.exec(t))) cueAt.push(m.index)
  const scored = hits
    .filter((h) => !Number.isNaN(h.date.getTime()))
    .map((h) => ({ ...h, cue: cueAt.some((c) => c <= h.at && h.at - c < 40) }))
    .sort((a, b) => Number(b.cue) - Number(a.cue) || a.at - b.at)
  const best = scored[0]
  return best ? { date: iso(best.date), text: best.text.trim(), cue: best.cue } : null
}

function rulesExtract(msgs: Doc[], measures: Doc[]): Extract {
  const out: Extract = {
    garments: [],
    dates: [],
    deadline: '',
    deadlineText: '',
    occasion: '',
    fabric: [],
    colours: [],
    style: [],
    size: '',
    budget: '',
    asks: [],
    measurements: [],
    files: '',
  }
  const addUnique = (list: string[], items: string[]) => {
    for (const i of items) if (!list.includes(i)) list.push(i)
  }
  let photos = 0
  let voice = 0
  let deadlineCue = false
  for (const m of msgs) {
    if (m.kind === 'file') photos += 1
    if (m.kind === 'voice') voice += 1
    const text = String(m.text || '')
    if (!text) continue
    const lower = text.toLowerCase()
    for (const g of findAll(text, GARMENTS)) {
      const q = new RegExp(
        '\\b(\\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten)\\s+(?:[a-z-]+\\s+){0,2}' +
          esc(g),
      ).exec(lower)
      const n = q ? Number(q[1]) || NUMBERS[q[1]] || 1 : 1
      const label = n > 1 ? n + ' × ' + g : g
      const existing = out.garments.findIndex((x) => x === g || x.endsWith('× ' + g))
      if (existing >= 0) out.garments[existing] = label
      else out.garments.push(label)
    }
    addUnique(out.fabric, findAll(text, FABRICS))
    addUnique(
      out.colours,
      findAll(text, COLOURS).map((c) =>
        c.replace('gray', 'grey').replace('off white', 'off-white'),
      ),
    )
    addUnique(out.style, findAll(text, STYLES))
    const occ = findAll(text, OCCASIONS)
    if (occ.length) out.occasion = occ[0]
    const size = /\bsize\s*(\d{1,2}|xxs|xs|s|m|l|xl|xxl|xxxl|small|medium|large)\b/i.exec(text)
    if (size) out.size = 'Size ' + size[1].toUpperCase()
    const money =
      /(gh₵|gh¢|ghs|ghc|₦|ngn|ksh|kes|ugx|ssp|usd|\$|£|€)\s?\d[\d,.]*|\d[\d,.]*\s?(cedis?|ghs|naira|dollars|usd|ksh|shillings|pounds)/i.exec(
        text,
      )
    if (money && /budget|price|cost|pay|afford|spend|charge|how much|cedi|₵|\$/i.test(text))
      out.budget = money[0].replace(/[.,]+$/, '')
    const date = findDate(text, new Date(m.createdAt))
    if (date && date.cue) {
      out.dates = out.dates.filter((d) => d.date !== date.date)
      out.dates.push({ date: date.date, text: date.text })
    }
    // The latest date the client gave is taken as the deadline.
    if (date && (date.cue || !deadlineCue)) {
      out.deadline = date.date
      out.deadlineText = date.text
      deadlineCue = date.cue
    }
    const sentences = text
      .split(/(?<=[.!?])\s+|\n+/)
      .map((x) => x.trim())
      .filter(Boolean)
    for (const sentence of sentences) {
      if (sentence.length < 12) continue
      if (
        /\b(want|would like|i'd like|i need|need|please|make|can you|could you|should|must|prefer|don't|do not|without|with|add|change|like the)\b/i.test(
          sentence,
        )
      ) {
        const short = sentence.length > 170 ? sentence.slice(0, 167) + '…' : sentence
        out.asks = out.asks.filter((a) => a !== short)
        out.asks.push(short)
      }
    }
  }
  if (out.garments.includes('kaba and slit'))
    out.garments = out.garments.filter((g) => !['kaba', 'slit', 'skirt', 'top'].includes(g))
  out.dates = out.dates.filter((d) => d.date !== out.deadline).slice(-4)
  out.asks = out.asks.slice(-6)
  out.measurements = measures.map(
    (m) =>
      m.label +
      ' (' +
      new Date(m.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) +
      ')',
  )
  const parts = []
  if (photos) parts.push(photos + (photos === 1 ? ' photo or file' : ' photos or files'))
  if (voice) parts.push(voice + (voice === 1 ? ' voice note' : ' voice notes'))
  out.files = parts.join(', ')
  return out
}

let aiPausedUntil = 0

async function aiExtract(msgs: Doc[], fallback: Extract): Promise<Extract | null> {
  const key = process.env.APP_OPENAI_API_KEY
  if (!key || Date.now() < aiPausedUntil) return null
  const lines = msgs
    .filter((m) => m.text)
    .slice(-40)
    .map((m) => '[' + String(m.createdAt).slice(0, 10) + '] ' + String(m.text).slice(0, 800))
    .join('\n')
  if (!lines) return null
  try {
    const res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4.1-mini',
        instructions:
          'You read messages a client sent to their tailor (any language) and pull out the order details. Today is ' +
          iso(new Date()) +
          '. Reply with JSON only, keys: garments (array of short English names, with "2 × " for quantities), deadline (YYYY-MM-DD or ""), deadlineText (the words the client used), occasion, fabric (array), colours (array), style (array of short fit/design notes), size, budget (with currency), asks (array of up to 6 short sentences in English saying what the client asked for). Use "" or [] when not mentioned. Never invent details.',
        input: lines,
        max_output_tokens: 500,
        text: { format: { type: 'json_object' } },
      }),
      signal: AbortSignal.timeout(15000),
    })
    const raw = await res.text()
    if (!res.ok) {
      aiPausedUntil = Date.now() + 10 * 60 * 1000
      return null
    }
    const data = JSON.parse(raw)
    const outText = (data.output || [])
      .flatMap((o: Doc) => o.content || [])
      .map((c: Doc) => c.text || '')
      .join('')
    const j = JSON.parse(outText)
    const arr = (v: unknown) =>
      Array.isArray(v)
        ? v
            .map((x) => clean(String(x), 120))
            .filter(Boolean)
            .slice(0, 8)
        : []
    const str = (v: unknown, n = 80) => clean(typeof v === 'string' ? v : '', n)
    return {
      ...fallback,
      garments: arr(j.garments),
      deadline: /^\d{4}-\d{2}-\d{2}$/.test(j.deadline || '') ? j.deadline : '',
      deadlineText: str(j.deadlineText),
      occasion: str(j.occasion),
      fabric: arr(j.fabric),
      colours: arr(j.colours),
      style: arr(j.style),
      size: str(j.size, 40),
      budget: str(j.budget, 40),
      asks: arr(j.asks).slice(0, 6),
    }
  } catch {
    aiPausedUntil = Date.now() + 10 * 60 * 1000
    return null
  }
}

function briefSummary(b: Doc) {
  const parts: string[] = []
  if (b.garments) parts.push(b.garments)
  if (b.fabric) parts.push(b.fabric)
  if (b.occasion) parts.push('for ' + b.occasion)
  return parts.join(' · ')
}

function mergedBrief(doc: Doc | null) {
  const x: Doc = (doc && doc.extracted) || {}
  const e: Doc = (doc && doc.edits) || {}
  const list = (v: unknown) => (Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v : '')
  const pick = (key: string, auto: string) => (typeof e[key] === 'string' ? e[key] : auto)
  const b: Doc = {
    garments: pick('garments', list(x.garments)),
    deadline: pick('deadline', x.deadline || ''),
    deadlineText: typeof e.deadline === 'string' ? '' : x.deadlineText || '',
    occasion: pick('occasion', x.occasion || ''),
    fabric: pick('fabric', list(x.fabric)),
    colours: pick('colours', list(x.colours)),
    style: pick('style', list(x.style)),
    size: pick('size', x.size || ''),
    budget: pick('budget', x.budget || ''),
    notes: typeof e.notes === 'string' ? e.notes : '',
    asks: Array.isArray(x.asks) ? x.asks : [],
    dates: Array.isArray(x.dates) ? x.dates : [],
    measurements: Array.isArray(x.measurements) ? x.measurements : [],
    files: x.files || '',
    status: (doc && doc.status) || 'new',
    origin: (doc && doc.origin) || 'virtual',
    pieceId: doc && doc.piece ? sid(doc.piece) : '',
    engine: (doc && doc.engine) || 'rules',
    edited: Object.keys(e).filter((k) => typeof e[k] === 'string'),
    updatedAt: doc ? doc.updatedAt : null,
  }
  b.summary = briefSummary(b)
  return b
}

async function findBrief(p: any, tailorId: any, clientId: any) {
  const r = await p.find({
    collection: BRIEF,
    where: {
      and: [{ tailor: { equals: toId(tailorId) } }, { client: { equals: toId(clientId) } }],
    },
    limit: 1,
    depth: 0,
  })
  return (r.docs[0] as Doc) || null
}

async function refreshBrief(p: any, tailorId: any, clientId: any, useAi: boolean) {
  const msgs = await p.find({
    collection: MSG,
    where: {
      and: [
        { tailor: { equals: toId(tailorId) } },
        { client: { equals: toId(clientId) } },
        { from: { equals: toId(clientId) } },
      ],
    },
    sort: 'createdAt',
    limit: 400,
    depth: 0,
  })
  const measures = await p.find({
    collection: MEA,
    where: {
      and: [{ owner: { equals: toId(clientId) } }, { sharedWith: { in: [toId(tailorId)] } }],
    },
    sort: '-createdAt',
    limit: 20,
    depth: 0,
  })
  const said = msgs.docs.filter((m: Doc) => !m.system)
  const rules = rulesExtract(said, measures.docs)
  const ai = useAi ? await aiExtract(said, rules) : null
  const extracted = ai || rules
  const lastMessageAt = msgs.docs.length ? msgs.docs[msgs.docs.length - 1].createdAt : ''
  const existing = await findBrief(p, tailorId, clientId)
  const withPiece = [...msgs.docs].reverse().find((m: Doc) => m.piece)
  const data: Doc = {
    ...(withPiece ? { piece: idOf(withPiece.piece) } : {}),
    extracted,
    engine: ai ? 'ai' : 'rules',
    lastMessageAt,
    deadline: extracted.deadline,
    summary: briefSummary(mergedBrief({ extracted, edits: existing?.edits || {} })),
  }
  if (existing) return p.update({ collection: BRIEF, id: existing.id, data, depth: 0 })
  return p.create({
    collection: BRIEF,
    data: { ...data, tailor: toId(tailorId), client: toId(clientId), status: 'new', edits: {} },
    depth: 0,
  })
}

async function connected(p: any, tailorId: any, clientId: any) {
  const r = await p.find({
    collection: MSG,
    where: {
      and: [{ tailor: { equals: toId(tailorId) } }, { client: { equals: toId(clientId) } }],
    },
    limit: 1,
    depth: 0,
  })
  if (r.totalDocs > 0) return true
  return Boolean(await findBrief(p, tailorId, clientId))
}

async function piecesById(p: any, ids: any[]) {
  const list = [...new Set(ids.filter(Boolean).map(sid))]
  const map: Record<string, Doc> = {}
  if (!list.length) return map
  const r = await p.find({
    collection: PIE,
    where: { id: { in: list.map(toId) } },
    limit: list.length,
    depth: 0,
  })
  const media = await mediaById(
    p,
    r.docs.map((d: Doc) => d.image),
  )
  for (const d of r.docs) map[sid(d.id)] = pieceOut(d, media)
  return map
}

/* ---------- starter data (only when the app has no accounts yet) ---------- */

let seeding: Promise<void> | null = null

function ensureSeed(p: any) {
  if (!seeding) {
    seeding = (async () => {
      const existing = await p.find({ collection: ACC, limit: 1, depth: 0 })
      if (existing.totalDocs > 0) return
      const pin = hashPin('1234')
      const ama = await p.create({
        collection: ACC,
        data: {
          role: 'tailor',
          name: 'Ama Owusu',
          phone: '233501234567',
          pinHash: pin,
          language: 'en',
          studio: 'Ama Kente House',
          location: 'Osu, Accra',
          craft: 'Kaba and slit, kente, bridal',
          tone: '#8a5a33',
          bio: 'Eleven years of kaba and slit for brides, their mothers and the odd nervous groom. Everything is cut and sewn in my Osu workshop.',
        },
      })
      const kwame = await p.create({
        collection: ACC,
        data: {
          role: 'tailor',
          name: 'Kwame Mensah',
          phone: '233241112233',
          pinHash: pin,
          language: 'en',
          studio: 'Mensah & Sons',
          location: 'Adum, Kumasi',
          craft: 'Suits, shirts, smocks',
          tone: '#6e4b36',
          bio: 'Third generation in the family shop. Suits cut by hand, shirts with collars that keep their shape.',
        },
      })
      const abena = await p.create({
        collection: ACC,
        data: {
          role: 'client',
          name: 'Abena',
          phone: '233201234567',
          pinHash: pin,
          language: 'en',
        },
      })
      const pieces: Doc[] = [
        {
          tailor: ama.id,
          shelf: 'make',
          name: 'Kaba and slit',
          about:
            'Fitted top with a soft peplum and a long slit skirt. Bring your own cloth or pick from mine.',
          tone: '#8a5a33',
        },
        {
          tailor: ama.id,
          shelf: 'make',
          name: 'Kente wedding gown',
          about:
            'Floor length with a structured bodice and a kente panel down the back. Two fittings.',
          tone: '#b0812f',
        },
        {
          tailor: ama.id,
          shelf: 'ready',
          name: 'Ankara wrap dress',
          about: 'Size 12. Cotton wax print with a tie waist. One available.',
          price: 'GH₵ 650',
          tone: '#a2452f',
        },
        {
          tailor: kwame.id,
          shelf: 'make',
          name: 'Two-piece suit',
          about: 'Half-canvassed and fitted over two visits. Wool or linen.',
          tone: '#6e4b36',
        },
        {
          tailor: kwame.id,
          shelf: 'make',
          name: 'Fugu smock',
          about: 'Northern strip cloth, sewn the old way with a long body.',
          tone: '#6e5236',
        },
        {
          tailor: kwame.id,
          shelf: 'ready',
          name: 'Linen shirt',
          about: 'Size M, off-white, mother-of-pearl buttons.',
          price: 'GH₵ 280',
          tone: '#9a9487',
        },
      ]
      for (const data of pieces) await p.create({ collection: PIE, data })
      await p.create({
        collection: MSG,
        data: {
          client: abena.id,
          tailor: ama.id,
          from: ama.id,
          kind: 'text',
          lang: 'en',
          text: 'Akwaaba! Tell me what you have in mind and send your measurements when you are ready.',
        },
      })
    })().catch((error) => {
      seeding = null
      console.error('Stitch seed failed', error)
    })
  }
  return seeding
}

/* ---------- uploads ---------- */

const EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/mpeg': '.mp3',
  'audio/aac': '.aac',
  'application/pdf': '.pdf',
}

async function handleUpload(p: any, req: Request, me: Doc) {
  const form = await req.formData()
  const file = form.get('file')
  if (!file || typeof file === 'string') bad('No file was sent.')
  const blob = file as File
  if (blob.size > MAX_UPLOAD) bad('That file is too big. The limit is 15 MB.')
  const mimetype = (blob.type || 'application/octet-stream').split(';')[0]
  const allowed =
    mimetype.startsWith('image/') || mimetype.startsWith('audio/') || mimetype === 'application/pdf'
  if (!allowed) bad('You can send photos, PDFs and voice notes.')
  const original = clean(form.get('name'), 120) || blob.name || 'file'
  const ext = EXT[mimetype] || (original.match(/\.[a-z0-9]{2,5}$/i)?.[0] ?? '')
  const name = 'stitch-' + randomBytes(10).toString('hex') + ext
  const data = Buffer.from(await blob.arrayBuffer())
  const doc = await p.create({
    collection: MEDIA,
    data: { alt: original + ' (from ' + me.name + ')' },
    file: { data, mimetype, name, size: blob.size },
  })
  return NextResponse.json({
    file: { id: sid(doc.id), url: doc.url, name: original, mimeType: mimetype, size: blob.size },
  })
}

/* ---------- operations ---------- */

type Ctx = { p: any; me: Doc | null; session: Doc | null; b: Record<string, any> }

function requireMe(ctx: Ctx, role?: 'client' | 'tailor') {
  if (!ctx.me) bad('Please sign in again.', 401)
  if (role && ctx.me!.role !== role) bad('That is not available for your account.', 403)
  return ctx.me as Doc
}

const NO_SIGN_IN = "You can't sign in with this number."

async function accountByPhone(p: any, phone: string) {
  const r = await p.find({
    collection: ACC,
    where: { phone: { equals: phone } },
    limit: 1,
    depth: 0,
    showHiddenFields: true,
  })
  return (r.docs[0] as Doc) || null
}

// A walk-in client the tailor added at the shop, who has never signed in, can take over their record.
const claimable = (a: Doc | null, role: string) =>
  Boolean(a && a.walkIn && !a.pinHash && a.role === 'client' && role === 'client')

const ops: Record<string, (ctx: Ctx) => Promise<unknown>> = {
  // Step 1 of sign up, PIN reset and number change: send a code to the number on WhatsApp.
  async sendCode(ctx) {
    const { p, b } = ctx
    const phone = phoneOf(b.phone)
    if (!checkFullPhone(phone)) bad('Enter a valid WhatsApp number.')
    const role = b.role === 'tailor' ? 'tailor' : 'client'
    const purpose: Purpose =
      b.purpose === 'reset' ? 'reset' : b.purpose === 'change' ? 'change' : 'signup'
    const owner = await accountByPhone(p, phone)
    if (purpose === 'signup' && owner && !claimable(owner, role))
      bad('That number already has an account. Sign in instead.')
    if (purpose === 'reset' && (!owner || owner.role !== role || !owner.pinHash))
      bad("We can't reset a PIN for this number.")
    if (purpose === 'change') {
      const me = requireMe(ctx)
      if (owner && !same(owner.id, me.id)) bad('That number is already used by another account.')
      if (same(phone, me.phone)) bad('That is already your number.')
    }
    return startCode(p, phone, purpose)
  },

  // Which ways of getting a code are switched on.
  async codeOptions({ p }) {
    return codeOptions(p)
  },

  // Step 2: check the code the person typed. Returns a proof for the final step.
  async verifyCode({ p, b }) {
    const phone = phoneOf(b.phone)
    const purpose: Purpose =
      b.purpose === 'reset' ? 'reset' : b.purpose === 'change' ? 'change' : 'signup'
    return { proof: await verifyCode(p, phone, purpose, b.code) }
  },

  async signup({ p, b }) {
    const role = b.role === 'tailor' ? 'tailor' : 'client'
    const name = clean(b.name, 80)
    if (!name) bad('Tell us your name.')
    const studio = clean(b.studio, 80)
    if (role === 'tailor' && !studio) bad('What is your workshop called?')
    const place = placeOf(b, role)
    const specialties = role === 'tailor' ? specialtiesOf(b.specialties) : []
    if (role === 'tailor' && !specialties.length) bad('Pick at least one thing you specialise in.')
    const gender = role === 'client' ? genderOf(b.gender) : ''
    const phone = phoneOf(b.phone)
    const pin = pinOf(b.pin)
    const existing = await accountByPhone(p, phone)
    if (existing && !claimable(existing, role))
      bad('That number already has an account. Sign in instead.')
    await useProof(p, phone, 'signup', b.proof)
    const data: Doc = {
      role,
      name,
      phone,
      phoneVerified: true,
      pinHash: hashPin(pin),
      hasPin: true,
      language: langOf(b.language),
      ...place,
      location: place.city,
      walkIn: false,
      ...(role === 'tailor'
        ? {
            studio,
            specialties: specialties.join(' | '),
            craft: specialties.join(', '),
            bio: '',
            tone: TONES[Math.floor(Math.random() * TONES.length)],
          }
        : { gender: gender || existing?.gender || '' }),
    }
    const account = existing
      ? await p.update({ collection: ACC, id: existing.id, data, depth: 0, showHiddenFields: true })
      : await p.create({ collection: ACC, data, showHiddenFields: true })
    return startSession(p, account)
  },

  async signin({ p, b }) {
    const phone = phoneOf(b.phone)
    const pin = pinOf(b.pin)
    const account = await accountByPhone(p, phone)
    if (!account || !account.pinHash || (b.role && account.role !== b.role)) bad(NO_SIGN_IN)
    if (!checkPin(pin, account!.pinHash))
      bad('That PIN is not right. Try again, or tap "Forgot PIN?".')
    return startSession(p, account!)
  },

  // Forgot PIN: after the code is checked, choose a new PIN and sign in.
  async resetPin({ p, b }) {
    const phone = phoneOf(b.phone)
    const pin = pinOf(b.pin)
    const role = b.role === 'tailor' ? 'tailor' : 'client'
    const account = await accountByPhone(p, phone)
    if (!account || account.role !== role) bad("We can't reset a PIN for this number.")
    await useProof(p, phone, 'reset', b.proof)
    const updated = await p.update({
      collection: ACC,
      id: account!.id,
      data: { pinHash: hashPin(pin), hasPin: true, phoneVerified: true },
      depth: 0,
      showHiddenFields: true,
    })
    await p.delete({ collection: SES, where: { account: { equals: account!.id } } })
    return startSession(p, updated)
  },

  async setPin(ctx) {
    const me = requireMe(ctx)
    const pin = pinOf(ctx.b.pin)
    if (me.pinHash && !checkPin(String(ctx.b.currentPin || ''), me.pinHash))
      bad('Your current PIN is not right.')
    const updated = await ctx.p.update({
      collection: ACC,
      id: me.id,
      data: { pinHash: hashPin(pin), hasPin: true },
      depth: 0,
      showHiddenFields: true,
    })
    return { me: pub(updated) }
  },

  async changePhone(ctx) {
    const me = requireMe(ctx)
    const phone = phoneOf(ctx.b.phone)
    const owner = await accountByPhone(ctx.p, phone)
    if (owner && !same(owner.id, me.id)) bad('That number is already used by another account.')
    await useProof(ctx.p, phone, 'change', ctx.b.proof)
    const updated = await ctx.p.update({
      collection: ACC,
      id: me.id,
      data: { phone, phoneVerified: true },
      depth: 0,
      showHiddenFields: true,
    })
    return { me: pub(updated) }
  },

  async signout({ p, b }) {
    const token = clean(b.token, 100)
    if (token) await p.delete({ collection: SES, where: { token: { equals: sha(token) } } })
    return { ok: true }
  },

  async me(ctx) {
    return { me: pub(requireMe(ctx)) }
  },

  async updateMe(ctx) {
    const me = requireMe(ctx)
    const b = ctx.b
    const data: Doc = {}
    if (typeof b.name === 'string' && clean(b.name, 80)) data.name = clean(b.name, 80)
    if (typeof b.language === 'string') data.language = langOf(b.language)
    if (b.country !== undefined) {
      const place = placeOf(b, me.role)
      Object.assign(data, place, { location: place.city })
    }
    if (me.role === 'tailor') {
      if (typeof b.studio === 'string') data.studio = clean(b.studio, 80)
      if (typeof b.studio === 'string' && !data.studio) bad('Your workshop needs a name.')
      if (typeof b.bio === 'string') data.bio = clean(b.bio, 600)
      if (Array.isArray(b.specialties)) {
        const list = specialtiesOf(b.specialties)
        if (!list.length) bad('Pick at least one thing you specialise in.')
        data.specialties = list.join(' | ')
        data.craft = list.join(', ')
      }
    }
    if (me.role === 'client' && b.gender !== undefined) data.gender = genderOf(b.gender)
    for (const kind of ['avatar', 'cover'] as const) {
      if (kind === 'cover' && me.role !== 'tailor') continue
      const idKey = kind + 'Id'
      if (b[idKey]) {
        const media = await ctx.p.findByID({
          collection: MEDIA,
          id: toId(b[idKey]),
          depth: 0,
          disableErrors: true,
        })
        if (!media || !String(media.mimeType || '').startsWith('image/'))
          bad('That picture did not upload. Try again.')
        data[kind] = media.id
        data[kind + 'Url'] = media.url
      } else if (b[idKey] === null) {
        data[kind] = null
        data[kind + 'Url'] = ''
      }
    }
    const updated = await ctx.p.update({
      collection: ACC,
      id: me.id,
      data,
      depth: 0,
      showHiddenFields: true,
    })
    return { me: pub(updated) }
  },

  async tailors(ctx) {
    requireMe(ctx)
    const { p } = ctx
    const tailors = await p.find({
      collection: ACC,
      where: { role: { equals: 'tailor' } },
      sort: '-createdAt',
      limit: 500,
      depth: 0,
    })
    const pieces = await p.find({ collection: PIE, sort: '-createdAt', limit: 3000, depth: 0 })
    const byTailor: Record<string, Doc[]> = {}
    for (const piece of pieces.docs) (byTailor[sid(piece.tailor)] ||= []).push(piece)
    const preview = Object.values(byTailor).flatMap((list) => list.slice(0, 4))
    const media = await mediaById(
      p,
      preview.map((d) => d.image),
    )
    return {
      tailors: tailors.docs.map((t: Doc) => {
        const list = byTailor[sid(t.id)] || []
        return {
          ...pub(t),
          pieceCount: list.length,
          pieces: list.slice(0, 4).map((d) => pieceOut(d, media)),
        }
      }),
    }
  },

  // Find pieces across every workshop, e.g. "kaba".
  async search(ctx) {
    requireMe(ctx)
    const { p, b } = ctx
    const q = clean(b.q, 60)
    if (q.length < 2) return { q, pieces: [], tailors: [] }
    const words = q
      .split(/\s+/)
      .filter((w) => w.length > 1)
      .slice(0, 4)
    const pieceWhere = {
      and: words.map((w) => ({ or: [{ name: { like: w } }, { about: { like: w } }] })),
    }
    const found = await p.find({
      collection: PIE,
      where: pieceWhere,
      sort: '-createdAt',
      limit: 80,
      depth: 0,
    })
    const tailorWhere = {
      and: [
        { role: { equals: 'tailor' } },
        ...words.map((w) => ({
          or: [
            { name: { like: w } },
            { studio: { like: w } },
            { craft: { like: w } },
            { specialties: { like: w } },
            { location: { like: w } },
            { city: { like: w } },
            { region: { like: w } },
            { area: { like: w } },
          ],
        })),
      ],
    }
    const tailorHits = await p.find({ collection: ACC, where: tailorWhere, limit: 20, depth: 0 })
    const accounts = await accountsById(
      p,
      found.docs.map((d: Doc) => d.tailor),
    )
    const media = await mediaById(
      p,
      found.docs.map((d: Doc) => d.image),
    )
    const lower = q.toLowerCase()
    const pieces = found.docs
      .filter((d: Doc) => accounts[sid(d.tailor)])
      .map((d: Doc) => ({ ...pieceOut(d, media), tailor: pub(accounts[sid(d.tailor)]) }))
      .sort(
        (a: Doc, c: Doc) =>
          Number(c.name.toLowerCase().includes(lower)) -
          Number(a.name.toLowerCase().includes(lower)),
      )
    return { q, pieces, tailors: tailorHits.docs.map(pub) }
  },

  async workshop(ctx) {
    requireMe(ctx)
    const { p, b } = ctx
    const tailor = await getAccount(p, b.tailorId)
    if (!tailor || tailor.role !== 'tailor') bad('That workshop could not be found.', 404)
    const pieces = await p.find({
      collection: PIE,
      where: { tailor: { equals: tailor.id } },
      sort: 'createdAt',
      limit: 500,
      depth: 0,
    })
    const media = await mediaById(
      p,
      pieces.docs.map((d: Doc) => d.image),
    )
    return { tailor: pub(tailor), pieces: pieces.docs.map((d: Doc) => pieceOut(d, media)) }
  },

  async addPiece(ctx) {
    const me = requireMe(ctx, 'tailor')
    const { p, b } = ctx
    const name = clean(b.name, 80)
    if (!name) bad('Give the piece a name.')
    const shelf = b.shelf === 'ready' ? 'ready' : 'make'
    // Prices are stored with the tailor's own currency, e.g. "GH₵ 450".
    const raw = clean(b.price, 40)
    const symbol = pub(me).currency
    const amount = raw.replace(/[^\d.,]/g, '')
    const price = symbol && amount ? symbol + ' ' + amount : raw
    if (shelf === 'ready' && !amount) bad('Add a price for pieces that are ready to buy.')
    const doc = await p.create({
      collection: PIE,
      data: {
        tailor: me.id,
        shelf,
        name,
        about: clean(b.about, 600),
        price: shelf === 'ready' ? price : '',
        image: b.imageId ? toId(b.imageId) : undefined,
        tone: me.tone || '#5a3e33',
      },
    })
    const media = await mediaById(p, [doc.image])
    return { piece: pieceOut(doc, media) }
  },

  async removePiece(ctx) {
    const me = requireMe(ctx, 'tailor')
    const piece = await ctx.p.findByID({
      collection: PIE,
      id: toId(ctx.b.id),
      depth: 0,
      disableErrors: true,
    })
    if (!piece || !same(piece.tailor, me.id)) bad('That piece could not be found.', 404)
    await ctx.p.delete({ collection: PIE, id: piece.id })
    return { ok: true }
  },

  async threads(ctx) {
    const me = requireMe(ctx)
    const { p } = ctx
    const mine =
      me.role === 'client' ? { client: { equals: me.id } } : { tailor: { equals: me.id } }
    const r = await p.find({
      collection: MSG,
      where: mine,
      sort: '-createdAt',
      limit: 2000,
      depth: 0,
    })
    const latest = new Map<string, Doc>()
    for (const m of r.docs) {
      const other = sid(me.role === 'client' ? m.tailor : m.client)
      if (!latest.has(other)) latest.set(other, m)
    }
    const accounts = await accountsById(p, [...latest.keys()])
    const statusOf: Record<string, string> = {}
    if (me.role === 'client') {
      const briefs = await p.find({
        collection: BRIEF,
        where: { client: { equals: me.id } },
        limit: 500,
        depth: 0,
      })
      for (const x of briefs.docs) if (x.statusAt) statusOf[sid(x.tailor)] = x.status || 'new'
    }
    return {
      threads: [...latest.entries()]
        .filter(([other]) => accounts[other])
        .map(([other, m]) => ({
          other: pub(accounts[other]),
          last: { from: sid(m.from), kind: m.kind, text: m.text || '', createdAt: m.createdAt },
          ...(statusOf[other] ? { order: statusOf[other] } : {}),
        })),
    }
  },

  async messages(ctx) {
    const me = requireMe(ctx)
    const { p, b } = ctx
    const other = await getAccount(p, b.otherId)
    if (!other || other.role === me.role) bad('That conversation could not be found.', 404)
    const clientId = me.role === 'client' ? me.id : other.id
    const tailorId = me.role === 'tailor' ? me.id : other.id
    const and: Doc[] = [{ client: { equals: clientId } }, { tailor: { equals: tailorId } }]
    if (typeof b.since === 'string' && b.since) and.push({ createdAt: { greater_than: b.since } })
    const r = await p.find({
      collection: MSG,
      where: { and },
      sort: b.since ? 'createdAt' : '-createdAt',
      limit: 300,
      depth: 0,
    })
    const docs = b.since ? r.docs : [...r.docs].reverse()
    // Clients see the progress of their order once the tailor has set it.
    let order: Doc | null = null
    if (me.role === 'client') {
      const brief = await findBrief(p, tailorId, clientId)
      if (brief && brief.statusAt) {
        const m = mergedBrief(brief)
        order = {
          status: m.status,
          garments: m.garments,
          deadline: m.deadline,
          updatedAt: brief.statusAt,
        }
      }
    }
    return { other: pub(other), messages: await messagesOut(p, docs), order }
  },

  async send(ctx) {
    const me = requireMe(ctx)
    const { p, b } = ctx
    const other = await getAccount(p, b.otherId)
    if (!other || other.role === me.role) bad('That person could not be found.', 404)
    const clientId = me.role === 'client' ? me.id : other.id
    const tailorId = me.role === 'tailor' ? me.id : other.id
    const kind = ['text', 'file', 'voice', 'measurement'].includes(b.kind) ? b.kind : 'text'
    const data: Doc = {
      client: clientId,
      tailor: tailorId,
      from: me.id,
      kind,
      lang: langOf(b.lang || me.language),
    }

    if (kind === 'text') {
      data.text = clean(b.text, 4000)
      if (!data.text) bad('Write a message first.')
    }
    if (b.pieceId) {
      const piece = await p.findByID({
        collection: PIE,
        id: toId(b.pieceId),
        depth: 0,
        disableErrors: true,
      })
      if (piece && same(piece.tailor, tailorId)) data.piece = piece.id
    }
    if (kind === 'file' || kind === 'voice') {
      if (!b.fileId) bad('The file did not upload. Try again.')
      data.file = toId(b.fileId)
      data.fileName = clean(b.fileName, 120)
      data.duration = Math.max(0, Math.min(600, Number(b.duration) || 0))
      data.text = clean(b.text, 1000)
    }
    if (kind === 'measurement') {
      const m = await p.findByID({
        collection: MEA,
        id: toId(b.measurementId),
        depth: 0,
        disableErrors: true,
      })
      if (!m) bad('That measurement could not be found.', 404)
      const shared = (m.sharedWith || []).map(sid)
      const mineToShare =
        same(m.owner, me.id) || (me.role === 'tailor' && shared.includes(sid(me.id)))
      if (!mineToShare) bad('You can only send your own measurements.', 403)
      if (!shared.includes(sid(tailorId))) {
        await p.update({
          collection: MEA,
          id: m.id,
          data: { sharedWith: [...shared.map(toId), tailorId] },
          depth: 0,
        })
      }
      data.measurement = m.id
    }

    const doc = await p.create({ collection: MSG, data, depth: 0 })
    const [message] = await messagesOut(p, [doc])
    if (me.role === 'client') {
      void refreshBrief(p, tailorId, clientId, true).catch((error) =>
        console.error('Brief update failed', error),
      )
    }
    return { message }
  },

  async measurements(ctx) {
    const me = requireMe(ctx, 'client')
    const r = await ctx.p.find({
      collection: MEA,
      where: { owner: { equals: me.id } },
      sort: '-createdAt',
      limit: 200,
      depth: 0,
    })
    return { measurements: await measurementsOut(ctx.p, r.docs) }
  },

  async saveMeasurement(ctx) {
    const me = requireMe(ctx, 'client')
    const { p, b } = ctx
    const source = ['camera', 'upload', 'manual'].includes(b.source) ? b.source : 'manual'
    const values = valuesOf(b.values)
    if (!values && !b.fileId) bad('Add at least one measurement or a file.')
    const doc = await p.create({
      collection: MEA,
      data: {
        owner: me.id,
        label: clean(b.label, 80) || 'My measurements',
        source,
        height: Number(b.height) || undefined,
        values: values || undefined,
        notes: clean(b.notes, 600),
        file: b.fileId ? toId(b.fileId) : undefined,
        sharedWith: [],
      },
      depth: 0,
    })
    const [measurement] = await measurementsOut(p, [doc])
    return { measurement }
  },

  async deleteMeasurement(ctx) {
    const me = requireMe(ctx)
    const m = await ctx.p.findByID({
      collection: MEA,
      id: toId(ctx.b.id),
      depth: 0,
      disableErrors: true,
    })
    if (!m) bad('That measurement could not be found.', 404)
    const allowed = same(m.owner, me.id) || (m.addedBy && same(m.addedBy, me.id))
    if (!allowed) bad('You can only remove measurements you added.', 403)
    await ctx.p.delete({ collection: MEA, id: m.id })
    return { ok: true }
  },

  async clients(ctx) {
    const me = requireMe(ctx, 'tailor')
    const { p } = ctx
    const msgs = await p.find({
      collection: MSG,
      where: { tailor: { equals: me.id } },
      sort: '-createdAt',
      limit: 3000,
      depth: 0,
    })
    const shared = await p.find({
      collection: MEA,
      where: { sharedWith: { in: [me.id] } },
      sort: '-createdAt',
      limit: 3000,
      depth: 0,
    })
    const info = new Map<string, { lastAt: string; count: number }>()
    for (const m of msgs.docs) {
      const id = sid(m.client)
      if (!info.has(id)) info.set(id, { lastAt: m.createdAt, count: 0 })
    }
    for (const m of shared.docs) {
      const id = sid(m.owner)
      const row = info.get(id) || { lastAt: m.createdAt, count: 0 }
      row.count += 1
      if (m.createdAt > row.lastAt) row.lastAt = m.createdAt
      info.set(id, row)
    }
    const briefs = await p.find({
      collection: BRIEF,
      where: { tailor: { equals: me.id } },
      limit: 3000,
      depth: 0,
    })
    const briefOf: Record<string, Doc> = {}
    for (const d of briefs.docs) {
      briefOf[sid(d.client)] = d
      // Walk-in clients may not have any messages yet.
      if (!info.has(sid(d.client))) info.set(sid(d.client), { lastAt: d.createdAt, count: 0 })
    }
    const accounts = await accountsById(p, [...info.keys()])
    // Bring any brief that is behind the latest client message up to date (quick rules pass).
    const lastFromClient: Record<string, string> = {}
    for (const m of msgs.docs) {
      const id = sid(m.client)
      if (same(m.from, m.client) && !lastFromClient[id]) lastFromClient[id] = m.createdAt
    }
    const stale = Object.keys(lastFromClient).filter(
      (id) =>
        accounts[id] && (!briefOf[id] || (briefOf[id].lastMessageAt || '') < lastFromClient[id]),
    )
    for (const id of stale.slice(0, 15)) briefOf[id] = await refreshBrief(p, me.id, id, false)
    const rank = (b: Doc) => (b.status === 'delivered' ? 2 : b.deadline ? 0 : 1)
    const pieces = await piecesById(
      p,
      Object.values(briefOf).map((d) => d.piece),
    )
    // Measurements the tailor took themselves for walk-ins are not "shared", so count them too.
    const own = await p.find({
      collection: MEA,
      where: { addedBy: { equals: me.id } },
      limit: 3000,
      depth: 0,
    })
    for (const m of own.docs) {
      const row = info.get(sid(m.owner))
      if (row && !(m.sharedWith || []).map(sid).includes(sid(me.id))) row.count += 1
    }
    return {
      clients: [...info.entries()]
        .filter(([id]) => accounts[id])
        .map(([id, row]) => {
          const brief = mergedBrief(briefOf[id] || null)
          return {
            client: pub(accounts[id]),
            measurements: row.count,
            lastAt: row.lastAt,
            brief,
            piece: brief.pieceId ? pieces[brief.pieceId] || null : null,
          }
        })
        .sort(
          (a, b) =>
            rank(a.brief) - rank(b.brief) ||
            (a.brief.deadline && b.brief.deadline
              ? a.brief.deadline < b.brief.deadline
                ? -1
                : 1
              : a.lastAt < b.lastAt
                ? 1
                : -1),
        ),
    }
  },

  async clientFile(ctx) {
    const me = requireMe(ctx, 'tailor')
    const { p, b } = ctx
    const client = await getAccount(p, b.clientId)
    if (!client || client.role !== 'client') bad('That client could not be found.', 404)
    const r = await p.find({
      collection: MEA,
      where: { and: [{ owner: { equals: client.id } }, { sharedWith: { in: [me.id] } }] },
      sort: '-createdAt',
      limit: 200,
      depth: 0,
    })
    if (!r.totalDocs && !(await connected(p, me.id, client.id)))
      bad('That client has not contacted you yet.', 403)
    let brief = await findBrief(p, me.id, client.id)
    const latest = await p.find({
      collection: MSG,
      where: {
        and: [
          { tailor: { equals: me.id } },
          { client: { equals: client.id } },
          { from: { equals: client.id } },
        ],
      },
      sort: '-createdAt',
      limit: 1,
      depth: 0,
    })
    const lastAt = latest.docs[0]?.createdAt || ''
    if (lastAt && (!brief || (brief.lastMessageAt || '') < lastAt))
      brief = await refreshBrief(p, me.id, client.id, !brief || brief.engine !== 'ai')
    const merged = mergedBrief(brief)
    const pieces = await piecesById(p, [merged.pieceId])
    return {
      client: pub(client),
      measurements: await measurementsOut(p, r.docs),
      brief: merged,
      piece: pieces[merged.pieceId] || null,
    }
  },

  // Tailor corrects the brief or moves the order along.
  async updateBrief(ctx) {
    const me = requireMe(ctx, 'tailor')
    const { p, b } = ctx
    const client = await getAccount(p, b.clientId)
    if (!client || client.role !== 'client') bad('That client could not be found.', 404)
    if (!(await connected(p, me.id, client.id))) bad('That client has not contacted you yet.', 403)
    let brief = await findBrief(p, me.id, client.id)
    if (!brief) brief = await refreshBrief(p, me.id, client.id, false)
    const edits: Doc = { ...((brief && brief.edits) || {}) }
    if (b.edits && typeof b.edits === 'object') {
      for (const key of BRIEF_KEYS) {
        const v = b.edits[key]
        if (v === null) delete edits[key]
        else if (typeof v === 'string') edits[key] = clean(v, key === 'notes' ? 1000 : 200)
      }
      if (
        typeof edits.deadline === 'string' &&
        edits.deadline &&
        !/^\d{4}-\d{2}-\d{2}$/.test(edits.deadline)
      )
        bad('Pick the deadline from the calendar.')
    }
    const data: Doc = { edits }
    if (typeof b.status === 'string' && STATUSES.includes(b.status)) {
      data.status = b.status
      data.statusAt = new Date().toISOString()
    }
    const merged = mergedBrief({ ...brief, ...data })
    data.summary = merged.summary
    data.deadline = merged.deadline
    const saved = await p.update({ collection: BRIEF, id: brief!.id, data, depth: 0 })
    return { brief: mergedBrief(saved) }
  },

  async addClientMeasurement(ctx) {
    const me = requireMe(ctx, 'tailor')
    const { p, b } = ctx
    const client = await getAccount(p, b.clientId)
    if (!client || client.role !== 'client') bad('That client could not be found.', 404)
    if (!(await connected(p, me.id, client.id)))
      bad('You can add measurements once this client has messaged you.', 403)
    const values = valuesOf(b.values)
    if (!values && !b.fileId) bad('Add at least one measurement.')
    const doc = await p.create({
      collection: MEA,
      data: {
        owner: client.id,
        addedBy: me.id,
        sharedWith: [me.id],
        source: 'tailor',
        label: clean(b.label, 80) || 'Fitting measurements',
        height: Number(b.height) || undefined,
        values: values || undefined,
        notes: clean(b.notes, 600),
        file: b.fileId ? toId(b.fileId) : undefined,
        method: ['camera', 'manual', 'upload'].includes(b.method) ? b.method : 'manual',
      },
      depth: 0,
    })
    const [measurement] = await measurementsOut(p, [doc])
    return { measurement }
  },

  // A client who walked into the shop. Phone is optional; consent to be measured is required.
  async addWalkIn(ctx) {
    const me = requireMe(ctx, 'tailor')
    const { p, b } = ctx
    const name = clean(b.name, 80)
    if (!name) bad("Type the client's name.")
    const gender = genderOf(b.gender)
    if (!gender) bad('Choose women’s or men’s measurements.')
    if (b.consent !== true) bad('The client needs to agree before you measure them.')
    const hasPhone = String(b.phone || '').replace(/\D/g, '').length > 4
    let client: Doc | null = null
    if (hasPhone) {
      const phone = phoneOf(b.phone)
      const owner = await accountByPhone(p, phone)
      if (owner && owner.role !== 'client')
        bad('That number belongs to a tailor account. Leave the number out or use another.')
      client = owner
      if (!client) {
        const c = countryFromPhone(phone)
        client = await p.create({
          collection: ACC,
          data: {
            role: 'client',
            name,
            phone,
            gender,
            walkIn: true,
            addedBy: me.id,
            language: me.language || 'en',
            country: c ? c.code : me.country || '',
          },
          showHiddenFields: true,
        })
      }
    } else {
      client = await p.create({
        collection: ACC,
        data: {
          role: 'client',
          name,
          phone: 'walkin-' + randomBytes(8).toString('hex'),
          gender,
          walkIn: true,
          addedBy: me.id,
          language: me.language || 'en',
          country: me.country || '',
        },
        showHiddenFields: true,
      })
    }
    const existing = await findBrief(p, me.id, client!.id)
    const consent = { consentAt: new Date().toISOString(), consentAnonymous: b.anonymous === true }
    if (existing) await p.update({ collection: BRIEF, id: existing.id, data: consent, depth: 0 })
    else {
      await p.create({
        collection: BRIEF,
        data: {
          tailor: me.id,
          client: client!.id,
          origin: 'walk-in',
          status: 'new',
          edits: {},
          extracted: {},
          summary: '',
          ...consent,
        },
        depth: 0,
      })
    }
    if (!client!.gender && gender)
      client = await p.update({
        collection: ACC,
        id: client!.id,
        data: { gender },
        depth: 0,
        showHiddenFields: true,
      })
    return { client: pub(client!) }
  },

  // A client tells someone about a tailor. The tailor gets a message saying so.
  async recommend(ctx) {
    const me = requireMe(ctx, 'client')
    const { p, b } = ctx
    const tailor = await getAccount(p, b.tailorId)
    if (!tailor || tailor.role !== 'tailor') bad('That workshop could not be found.', 404)
    const recent = await p.find({
      collection: MSG,
      where: {
        and: [
          { client: { equals: me.id } },
          { tailor: { equals: tailor.id } },
          { system: { equals: 'recommend' } },
          { createdAt: { greater_than: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString() } },
        ],
      },
      limit: 1,
      depth: 0,
    })
    if (!recent.totalDocs) {
      await p.create({
        collection: MSG,
        data: {
          client: me.id,
          tailor: tailor.id,
          from: me.id,
          kind: 'text',
          lang: 'en',
          system: 'recommend',
          text: me.name + ' recommended ' + (tailor.studio || tailor.name) + ' to a friend.',
        },
        depth: 0,
      })
    }
    return { ok: true }
  },
}

/* ---------- entry point ---------- */

function withOverride(payload: any) {
  const add = (fn: string) => (args: Doc) => payload[fn]({ overrideAccess: true, ...args })
  return {
    find: add('find'),
    findByID: add('findByID'),
    create: add('create'),
    update: add('update'),
    delete: add('delete'),
    findGlobal: add('findGlobal'),
    updateGlobal: add('updateGlobal'),
  }
}

export async function POST(req: Request) {
  try {
    const p = withOverride(await getPayloadClient())
    await ensureSeed(p)
    const type = req.headers.get('content-type') || ''

    if (type.includes('multipart/form-data')) {
      const me = await currentAccount(p, req)
      if (!me) bad('Please sign in again.', 401)
      return await handleUpload(p, req, me as Doc)
    }

    const b = (await req.json().catch(() => null)) as Record<string, any> | null
    if (!b || typeof b.op !== 'string' || !ops[b.op]) bad('Unknown request.')
    const publicOps = ['signup', 'signin', 'verifyCode', 'codeOptions', 'resetPin']
    const current = publicOps.includes(b!.op) ? null : await currentSession(p, req)
    if (b!.op === 'signout') b!.token = req.headers.get('x-stitch-token') || ''
    const result = await ops[b!.op]({
      p,
      me: current?.account ?? null,
      session: current?.session ?? null,
      b: b!,
    })
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof ApiError)
      return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('Stitch API error', error)
    return NextResponse.json(
      { error: 'Something went wrong on our side. Try again.' },
      { status: 500 },
    )
  }
}
