// Meta calls this address when someone sends a message to the app's WhatsApp number.
// It is how WhatsApp phone checks work: the person sends "Stitch Connect code 123456"
// from their own WhatsApp, and we mark that code as confirmed for their number.
// Set it up in Meta → your app → WhatsApp → Configuration → Webhook:
//   Callback URL: https://<your site>/api/whatsapp
//   Verify token: the same word saved in "Stitch Connect settings"
//   Then subscribe to the "messages" field.
import { NextResponse } from 'next/server'
import { createHash, createHmac, timingSafeEqual } from 'crypto'
import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Doc = Record<string, any>
const CODES = 'stitch-codes'
const sha = (v: string) => createHash('sha256').update(v).digest('hex')
const clean = (v: unknown, max = 300) =>
  String(v ?? '')
    .trim()
    .slice(0, max)

async function settings() {
  const payload: any = await getPayloadClient()
  let g: Doc = {}
  try {
    g =
      (await payload.findGlobal({ slug: 'stitch-settings', depth: 0, overrideAccess: true })) || {}
  } catch {}
  const env = process.env
  const pick = (envKey: string, key: string) => clean(env[envKey] || g[key] || '')
  return {
    payload,
    verifyToken: pick('APP_WHATSAPP_VERIFY_TOKEN', 'whatsappVerifyToken'),
    appSecret: pick('APP_WHATSAPP_APP_SECRET', 'whatsappAppSecret'),
    phoneNumberId: pick('APP_META_PHONE_NUMBER_ID', 'metaPhoneNumberId'),
    accessToken: pick('APP_META_ACCESS_TOKEN', 'metaAccessToken'),
  }
}

// Meta checks the address once when you save it.
export async function GET(req: Request) {
  const url = new URL(req.url)
  const s = await settings()
  const mode = url.searchParams.get('hub.mode')
  const token = url.searchParams.get('hub.verify_token') || ''
  const challenge = url.searchParams.get('hub.challenge') || ''
  if (mode === 'subscribe' && s.verifyToken && token === s.verifyToken) {
    return new NextResponse(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } })
  }
  return new NextResponse('Forbidden', { status: 403 })
}

function signatureOk(raw: string, header: string | null, secret: string) {
  if (!secret) return false
  if (!header || !header.startsWith('sha256=')) return false
  const expected = Buffer.from('sha256=' + createHmac('sha256', secret).update(raw).digest('hex'))
  const given = Buffer.from(header)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

// WhatsApp numbers sometimes differ from what people type (an extra 0 after the country code).
function samePhone(a: string, b: string) {
  if (a === b) return true
  const strip = (x: string) => x.replace(/^(\d{1,3})0+/, '$1')
  return (
    strip(a) === strip(b) ||
    (a.length >= 9 &&
      b.length >= 9 &&
      a.slice(-9) === b.slice(-9) &&
      a.slice(0, 2) === b.slice(0, 2))
  )
}

// Replying inside the 24 hours after someone messages us is free on WhatsApp.
async function reply(s: Doc, to: string, text: string) {
  if (!s.phoneNumberId || !s.accessToken) return
  await fetch(
    'https://graph.facebook.com/v21.0/' + encodeURIComponent(s.phoneNumberId) + '/messages',
    {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + s.accessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: text },
      }),
      signal: AbortSignal.timeout(10000),
    },
  ).catch(() => null)
}

async function handleMessage(s: Doc, from: string, body: string) {
  const match = body.match(/(\d{6})/)
  if (!match) {
    await reply(
      s,
      from,
      'Hi! This number only checks Stitch Connect codes. Open the app to sign up or reset your PIN.',
    )
    return
  }
  const p = s.payload
  const found = await p.find({
    collection: CODES,
    where: {
      and: [
        { codeHash: { equals: sha(match[1]) } },
        { provider: { equals: 'wa-in' } },
        { used: { not_equals: true } },
      ],
    },
    sort: '-createdAt',
    limit: 5,
    depth: 0,
    overrideAccess: true,
  })
  const doc = (found.docs as Doc[]).find(
    (d) => samePhone(String(d.phone), from) && new Date(d.expiresAt).getTime() > Date.now(),
  )
  if (!doc) {
    await reply(
      s,
      from,
      'That code did not match. Make sure you send it from the WhatsApp number you typed in the app, or ask the app for a new code.',
    )
    return
  }
  if (!doc.confirmedAt) {
    await p.update({
      collection: CODES,
      id: doc.id,
      data: { confirmedAt: new Date().toISOString() },
      depth: 0,
      overrideAccess: true,
    })
  }
  await reply(s, from, 'Your number is confirmed. Go back to Stitch Connect to carry on.')
}

export async function POST(req: Request) {
  const raw = await req.text()
  try {
    const s = await settings()
    if (!signatureOk(raw, req.headers.get('x-hub-signature-256'), s.appSecret)) {
      return new NextResponse('Bad signature', { status: 401 })
    }
    const data = JSON.parse(raw || '{}') as Doc
    for (const entry of data.entry || []) {
      for (const change of entry.changes || []) {
        for (const m of change.value?.messages || []) {
          const from = String(m.from || '').replace(/\D/g, '')
          const body =
            m.type === 'text'
              ? String(m.text?.body || '')
              : m.type === 'button'
                ? String(m.button?.text || '')
                : ''
          if (from) await handleMessage(s, from, body)
        }
      }
    }
  } catch (error) {
    console.error('WhatsApp webhook error', error)
  }
  // Always say "got it" so Meta does not keep re-sending the same message.
  return NextResponse.json({ ok: true })
}
