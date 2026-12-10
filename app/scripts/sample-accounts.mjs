/**
 * M6 sample accounts on the live app (owner, 2026-12-10): tailors in Cameroon and Ghana with pieces on all
 * three shelves, a few clients, chats and an order. Every account is tagged "Sample" in the app.
 *
 *   node scripts/sample-accounts.mjs            create (or complete) the sample accounts
 *   node scripts/sample-accounts.mjs --remove   delete every sample account
 *
 * Needs, all in samples.local/ (git-ignored, never committed):
 *   token.txt        the SAMPLE_TOKEN secret set on the live Worker for this run only (then deleted)
 *   photos/          the free-licence photos and credits.json (Wikimedia Commons)
 * Writes samples.local/sample-accounts.local.md with every number, PIN and detail.
 * Numbers are in the sample block +237 699 00 0xxx (owner approval), including the Ghana tailors.
 * Running it again signs in to existing accounts and only fills in what is missing.
 */
import { createClient } from '@supabase/supabase-js'
import { randomInt } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const local = join(app, 'samples.local')
const BASE = process.env.SAMPLE_BASE ?? 'https://stitch-connect.patience-sombang.workers.dev'
const wrangler = readFileSync(join(app, 'wrangler.jsonc'), 'utf8')
const SUPABASE_URL = /"SUPABASE_URL":\s*"([^"]+)"/.exec(wrangler)[1]
const PUBLISHABLE = /"SUPABASE_PUBLISHABLE_KEY":\s*"([^"]+)"/.exec(wrangler)[1]
const TOKEN = readFileSync(join(local, 'token.txt'), 'utf8').trim()
const TERMS = /TERMS_VERSION\s*=\s*'([^']+)'/.exec(readFileSync(join(app, 'worker/lib/validate.ts'), 'utf8'))[1]
const credits = JSON.parse(readFileSync(join(local, 'photos/credits.json'), 'utf8'))
const outFile = join(local, 'sample-accounts.local.md')

// Network calls retry a dropped connection (slow or unsteady links); the script is safe to rerun anyway.
async function retrying(url, init, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      return await fetch(url, init)
    } catch (e) {
      if (i >= tries) throw e
      await new Promise((r) => setTimeout(r, 2000 * i))
    }
  }
}

const auth = { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', origin: BASE }

async function post(path, body) {
  const res = await retrying(BASE + path, { method: 'POST', headers: auth, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${path}: ${res.status} ${data.error ?? ''}`)
  return data
}

if (process.argv.includes('--remove')) {
  const r = await post('/api/samples/remove', {})
  console.log(`removed ${r.removed} sample accounts`)
  process.exit(0)
}

// ---------- the cast ----------
const CM = (region, city, area = '') => ({ country: 'CM', region, city, area })
const GH = (region, city, area = '') => ({ country: 'GH', region, city, area })
const XAF = 'XAF'
const GHS = 'GHS'

/** Tailors: workshop, place, languages, specialties, cover photo, bio and pieces (photo numbers from credits.json). */
const TAILORS = [
  {
    n: 101, name: 'Mireille Ekambi', workshop: 'Maison Ebène Couture', place: CM('Littoral', 'Douala', 'Akwa'), lang: 'fr', currency: XAF,
    specialties: ["Women's wear", 'Kaba and slit', 'Evening and party wear'], cover: '42',
    bio: 'Robes en pagne, kaba et tenues de soirée sur mesure à Akwa. Atelier d’exemple pour découvrir Stitch Connect.',
    pieces: [
      { shelf: 'make', type: 'dress', name: 'Robes en basin brodé', about: 'Basin riche, broderie au col. Coupe selon vos mesures.', front: '19' },
      { shelf: 'ready', type: 'dress', name: 'Robes en pagne, prêtes à porter', about: 'Trois modèles disponibles en plusieurs tailles.', front: '28', price: 18000, chart: 'women', sizes: ['S', 'M', 'L', 'XL'], sold: ['S'] },
      { shelf: 'material', name: 'Pagne wax (6 yards)', about: 'Wax coton, couleurs vives.', front: '05', price: 9000, unit: 'piece' },
      { shelf: 'material', name: 'Tissus imprimés', about: 'Imprimés africains, vendus au yard.', front: '10', price: 2500, unit: 'yard' },
    ],
  },
  {
    n: 102, name: 'Serge Mbarga', workshop: 'Atelier Nkolbisson', place: CM('Centre', 'Yaoundé', 'Nkolbisson'), lang: 'fr', currency: XAF,
    specialties: ["Men's wear", 'Agbada and kaftans', 'Embroidery and beading'], cover: '39',
    bio: 'Kaftans, boubous et broderie pour hommes. Atelier d’exemple pour découvrir Stitch Connect.',
    pieces: [
      { shelf: 'make', type: 'agbada', name: 'Kaftan brodé or', about: 'Kaftan long, broderie dorée devant. Sur mesure.', front: '20' },
      { shelf: 'make', type: 'traditional', name: 'Boubou en ndop', about: 'Ndop indigo, finitions frangées.', front: '17' },
      { shelf: 'ready', type: 'shirt', name: 'Chemise en wax', about: 'Manches longues, coupe ajustée.', front: '32', price: 15000, chart: 'men', sizes: ['M', 'L', 'XL'] },
    ],
  },
  {
    n: 103, name: 'Comfort Ngwa', workshop: 'Toghu Heritage Bamenda', place: CM('Nord-Ouest', 'Bamenda', 'Commercial Avenue'), lang: 'en', currency: XAF,
    specialties: ['Cultural and traditional wear', 'Embroidery and beading', "Women's wear"], cover: '08',
    bio: 'Hand-embroidered toghu for weddings, cultural days and church. A sample workshop to show Stitch Connect.',
    pieces: [
      { shelf: 'make', type: 'traditional', name: 'Toghu gown', about: 'Black velvet with traditional embroidery. Made to your measurements.', front: '12', back: '13' },
      { shelf: 'ready', type: 'traditional', name: 'Toghu dress, ready to wear', about: 'Bold embroidered panels.', front: '14', price: 35000, chart: 'women', sizes: ['M', 'L', 'XL'] },
      { shelf: 'ready', type: 'traditional', name: 'Toghu outfit', about: 'Matching top and wrapper.', front: '16', price: 45000, chart: 'women', sizes: ['S', 'M', 'L'], sold: ['M'] },
      { shelf: 'material', name: 'Toghu cloth', about: 'Embroidered toghu fabric, sold per yard.', front: '09', price: 12000, unit: 'yard' },
    ],
  },
  {
    n: 104, name: 'Hervé Fotso', workshop: 'Couture Mifi Style', place: CM('Ouest', 'Bafoussam', 'Marché A'), lang: 'fr', currency: XAF,
    specialties: ['Cultural and traditional wear', "Men's wear"], cover: '41',
    bio: 'Tenues traditionnelles de l’Ouest pour hommes et femmes. Atelier d’exemple pour découvrir Stitch Connect.',
    pieces: [
      { shelf: 'make', type: 'traditional', name: 'Tenue traditionnelle brodée', about: 'Velours noir, broderie multicolore.', front: '15' },
      { shelf: 'ready', type: 'traditional', name: 'Ensemble brodé', about: 'Prêt à porter, plusieurs tailles.', front: '41', price: 30000, chart: 'men', sizes: ['M', 'L', 'XL'] },
    ],
  },
  {
    n: 105, name: 'Divine Mokake', workshop: 'Mount Fako Tailoring', place: CM('Sud-Ouest', 'Buea', 'Molyko'), lang: 'en', currency: XAF,
    specialties: ['Shirts', "Men's wear", 'Uniforms'], cover: '07',
    bio: 'Shirts, dashikis and school or office uniforms in Molyko. A sample workshop to show Stitch Connect.',
    pieces: [
      { shelf: 'make', type: 'shirt', name: 'Dashiki shirt', about: 'Short sleeves, embroidered neckline. Choose your colours.', front: '33' },
      { shelf: 'make', type: 'top', name: 'Long dashiki', about: 'Knee length, embroidered V neck.', front: '34' },
      { shelf: 'material', name: 'Printed cotton', about: 'Soft printed cotton, sold per yard.', front: '07', price: 2000, unit: 'yard' },
    ],
  },
  {
    n: 106, name: 'Akosua Mensah', workshop: 'Osu Kente & Co.', place: GH('Greater Accra', 'Accra', 'Osu'), lang: 'en', currency: GHS,
    specialties: ['Kente', 'Bridal', 'Evening and party wear'], cover: '02',
    bio: 'Kente for weddings, graduations and naming ceremonies. A sample workshop to show Stitch Connect.',
    pieces: [
      { shelf: 'ready', type: 'traditional', name: 'Kente stole', about: 'Handwoven kente stole for graduations.', front: '36', price: 250, chart: 'women', sizes: ['M'] },
      { shelf: 'material', name: 'Kente cloth, full piece', about: 'Handwoven Bonwire style kente.', front: '03', price: 1800, unit: 'piece' },
      { shelf: 'material', name: 'Ewe kente strips', about: 'Bright Ewe kente, sold per yard.', front: '04', price: 300, unit: 'yard' },
    ],
  },
  {
    n: 107, name: 'Abdul-Rahman Iddrisu', workshop: 'Batakari House Tamale', place: GH('Northern', 'Tamale', 'Aboabo'), lang: 'en', currency: GHS,
    specialties: ['Cultural and traditional wear', "Men's wear"], cover: '40',
    bio: 'Northern smocks (batakari) sewn from handwoven strips. A sample workshop to show Stitch Connect.',
    pieces: [
      { shelf: 'make', type: 'traditional', name: 'Striped batakari smock', about: 'Blue and gold strips. Made to your size.', front: '23' },
      { shelf: 'ready', type: 'traditional', name: 'Embroidered smock', about: 'Blue embroidery on the chest.', front: '40', price: 450, chart: 'men', sizes: ['L', 'XL'] },
    ],
  },
  {
    n: 108, name: 'Elikem Agbeko', workshop: 'Tafi Weave & Sew', place: GH('Volta', 'Ho', 'Bankoe'), lang: 'en', currency: GHS,
    specialties: ['Kente', 'Cultural and traditional wear'], cover: '01',
    bio: 'Ewe kente from the Volta region, woven and sewn to order. A sample workshop to show Stitch Connect.',
    pieces: [
      { shelf: 'material', name: 'Ewe kente, red and gold', about: 'Handwoven in the Volta region.', front: '01', price: 1500, unit: 'piece' },
      { shelf: 'material', name: 'Kente strips, mixed', about: 'Mixed patterns, per yard.', front: '02', price: 280, unit: 'yard' },
      { shelf: 'make', type: 'traditional', name: 'Kente cloth for men', about: 'Woven and finished to your length.', front: '03' },
    ],
  },
]

const CLIENTS = [
  { n: 201, name: 'Nadège Tchoua', place: CM('Littoral', 'Douala', 'Bonapriso'), gender: 'female', lang: 'fr' },
  { n: 202, name: 'Patrick Essomba', place: CM('Centre', 'Yaoundé', 'Bastos'), gender: 'male', lang: 'fr' },
  { n: 203, name: 'Ama Owusu', place: GH('Ashanti', 'Kumasi', 'Adum'), gender: 'female', lang: 'en' },
  { n: 204, name: 'Kwame Boateng', place: GH('Greater Accra', 'Accra', 'East Legon'), gender: 'male', lang: 'en' },
]

/** Chats: client → tailor about a piece, then the tailor answers. An order follows where `order` is set. */
const CHATS = [
  { client: 201, tailor: 101, piece: 1, say: ['Bonjour, la robe en pagne existe en taille M ?'], reply: ['Bonjour Nadège, oui la M est disponible. Vous pouvez passer à l’atelier à Akwa.'] },
  { client: 202, tailor: 102, piece: 0, say: ['Bonsoir, je voudrais un kaftan brodé pour un mariage en janvier.'], reply: ['Bonsoir Patrick, avec plaisir. Envoyez-moi vos mesures et nous fixons un essayage.'],
    order: { what: 'Kaftan brodé or', occasion: 'Mariage', fabric: 'Basin riche', price: 65000, deposit: 30000, days: 30 } },
  { client: 203, tailor: 106, piece: 0, say: ['Hello, is the kente stole still available for a graduation in March?'], reply: ['Hello Ama, yes it is. I can add your name in gold thread too.'] },
  { client: 204, tailor: 107, piece: 0, say: ['Good day, can you make a striped smock in size XL?'], reply: ['Yes Kwame. It takes about two weeks.'],
    order: { what: 'Striped batakari smock', size: 'XL', colours: 'Blue and gold', price: 550, deposit: 200, days: 14 } },
]

// ---------- helpers ----------
const phoneOf = (n) => `+237699000${n}`
const newPin = () => String(randomInt(1000, 10000)).replace(/^(\d)\1{3}$/, '4826')
const credit = (n) => {
  const c = credits.find((x) => x.n === n)
  return c ? `Photo: ${c.artist.replace(/\s*\(talk\)/, '')}, ${c.licence}, Wikimedia Commons.` : ''
}

// Keep PINs across reruns: they are read back from the local file.
const known = new Map()
// pins.local.md is written as soon as each account exists, so a broken run never loses a PIN.
const pinFile = join(local, 'pins.local.md')
for (const f of [outFile, pinFile])
  if (existsSync(f)) for (const m of readFileSync(f, 'utf8').matchAll(/\| (\+237699000\d{3}) \| (\d{4}) \|/g)) known.set(m[1], m[2])
const savePins = () => writeFileSync(pinFile, [...known].map(([ph, pi]) => `| ${ph} | ${pi} |`).join('\n') + '\n')

// The account's own token for every database call (supabase-js accessToken option: one Authorization header).
function supa(session) {
  return createClient(SUPABASE_URL, PUBLISHABLE, { accessToken: async () => session.access_token, global: { fetch: retrying } })
}
// The account id is the token's subject; the Worker has just issued the token.
const userIdOf = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).sub

async function account(person, role) {
  const phone = phoneOf(person.n)
  const pin = known.get(phone) ?? newPin()
  const body = {
    phone, pin, role, name: person.name, place: person.place, chatLanguage: person.lang, uiLanguage: person.lang, termsVersion: TERMS,
    ...(role === 'tailor' ? { workshop: person.workshop, specialties: person.specialties } : { genderSet: person.gender }),
  }
  const r = await post('/api/samples/account', body)
  known.set(phone, pin)
  savePins()
  const db = supa(r.session)
  return { ...person, phone, pin, role, db, token: r.session.access_token, id: userIdOf(r.session.access_token), created: r.created }
}

async function upload(token, n) {
  const res = await retrying(BASE + '/api/upload', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'image/jpeg', origin: BASE },
    body: readFileSync(join(local, 'photos', `${n}.jpg`)),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.id) throw new Error(`upload ${n}: ${res.status} ${data.error ?? ''}`)
  return data.id
}

const ok = ({ data, error }, what) => {
  if (error) throw new Error(`${what}: ${error.message}`)
  return data
}

// ---------- run ----------
const tailors = []
for (const t of TAILORS) {
  const a = await account(t, 'tailor')
  const existing = ok(await a.db.from('pieces').select('id, name').eq('tailor_id', a.id).eq('status', 'active'), 'pieces')
  const shop = ok(await a.db.from('tailor_profiles').select('cover_file, bio').eq('profile_id', a.id).single(), 'shop')
  if (!shop.cover_file) {
    const cover = await upload(a.token, t.cover)
    ok(await a.db.from('tailor_profiles').update({ cover_file: cover }).eq('profile_id', a.id), 'cover')
  }
  if (!shop.bio) ok(await a.db.from('tailor_profiles').update({ bio: t.bio }).eq('profile_id', a.id), 'bio')
  // Pieces in the list order; a run that stopped half-way is completed piece by piece (matched by name).
  a.pieceIds = []
  {
    for (const p of t.pieces) {
      const have = existing.find((x) => x.name === p.name)
      if (have) {
        a.pieceIds.push(have.id)
        continue
      }
      const front = await upload(a.token, p.front)
      const back = p.back ? await upload(a.token, p.back) : null
      const priced = p.shelf !== 'make'
      const id = ok(
        await a.db.rpc('save_piece', {
          p_id: null,
          p_shelf: p.shelf,
          p_garment_type: p.shelf === 'material' ? null : p.type,
          p_name: p.name,
          p_description: `${p.about}\n\n${credit(p.front)}`.trim(),
          p_price: priced ? p.price : null,
          p_currency: priced ? t.currency : null,
          p_price_unit: p.shelf === 'material' ? p.unit : null,
          p_size_chart: p.shelf === 'ready' ? p.chart : null,
          p_photo_front: front,
          p_photo_back: back,
          p_sizes: p.shelf === 'ready' ? p.sizes : [],
          p_sold: p.shelf === 'ready' ? (p.sold ?? []) : [],
        }),
        `piece ${p.name}`,
      )
      a.pieceIds.push(id)
    }
  }
  console.log(`tailor ${a.n} ${a.created ? 'created' : 'existing'}, ${a.pieceIds.length} pieces`)
  tailors.push(a)
}

const clients = []
for (const c of CLIENTS) {
  const a = await account(c, 'client')
  console.log(`client ${a.n} ${a.created ? 'created' : 'existing'}`)
  clients.push(a)
}

const byN = (list, n) => list.find((x) => x.n === n)
for (const chat of CHATS) {
  const c = byN(clients, chat.client)
  const t = byN(tailors, chat.tailor)
  const conv = ok(await c.db.rpc('start_conversation', { p_tailor: t.id }), 'conversation')
  const { count } = await c.db.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', conv)
  if (count) continue
  const send = (who, text, piece = null) =>
    who.db.rpc('send_message', { p_conversation: conv, p_kind: 'text', p_body: text, p_file: null, p_file_name: null, p_duration: null, p_piece: piece })
  for (const text of chat.say) ok(await send(c, text, t.pieceIds[chat.piece] ?? null), 'message')
  for (const text of chat.reply) ok(await send(t, text), 'reply')
  if (chat.order) {
    const { price, deposit, days, ...details } = chat.order
    const deadline = new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
    ok(await t.db.rpc('create_order', { p_client: c.id, p_walk_in: null, p_details: details, p_deadline: deadline, p_price: price, p_deposit: deposit }), 'order')
  }
}

// ---------- the local file for the owner ----------
const row = (a) => `| ${a.phone} | ${a.pin} | ${a.name} | ${a.role === 'tailor' ? a.workshop : '–'} | ${a.place.city}, ${a.place.country} | ${a.lang.toUpperCase()} |`
const pieceLines = TAILORS.map(
  (t) => `- **${t.workshop}** (${t.place.city}): ` + t.pieces.map((p) => `${p.name} (${p.shelf}${p.price ? `, ${p.price} ${t.currency}` : ''})`).join('; '),
)
const chatLines = CHATS.map((x) => `- ${byN(clients, x.client).name} ↔ ${byN(tailors, x.tailor).workshop}${x.order ? ' (with an order)' : ''}`)
writeFileSync(
  outFile,
  `# Stitch Connect sample accounts (local only, never commit)

Made ${new Date().toISOString().slice(0, 10)} on ${BASE}. Every account shows a "Sample" tag. Numbers are in the
sample block +237 699 00 0xxx (also for the Ghana tailors). Sign in with the number and PIN; the role is shown.
Remove them all with: \`node scripts/sample-accounts.mjs --remove\` (needs the SAMPLE_TOKEN secret again).

## Tailors

| Number | PIN | Name | Workshop | Place | Language |
|---|---|---|---|---|---|
${tailors.map(row).join('\n')}

## Clients

| Number | PIN | Name | Workshop | Place | Language |
|---|---|---|---|---|---|
${clients.map(row).join('\n')}

## Pieces

${pieceLines.join('\n')}

## Chats

${chatLines.join('\n')}

## Photos

Free-licence photos from Wikimedia Commons; each piece's description credits its author and licence.

${credits.map((c) => `- ${c.n}: ${c.title}, ${c.artist}, ${c.licence}, ${c.page}`).join('\n')}
`,
)
console.log(`done: details in ${outFile}`)
