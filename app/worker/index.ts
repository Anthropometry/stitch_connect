/**
 * Stitch Connect Worker (AD-13).
 * Static files (the built app) are served by Cloudflare's asset handler with public/_headers.
 * This code runs for /api/* only (wrangler.jsonc → assets.run_worker_first), and for the daily cron.
 * Every /api response gets the security headers. Nothing about the caller is logged.
 */
import { createClient } from '@supabase/supabase-js'
import type { Deps } from './lib/deps'
import { withSecurityHeaders } from './lib/headers'
import { isForeignOrigin, isTooLarge, json, readJsonBody } from './lib/http'
import { makeDeps, type SecretsEnv } from './lib/supabase'
import { supabaseFiles } from './lib/media'
import { type AiBinding, supabaseChat, workersAiTranslator } from './lib/chat'
import { supabasePush, webPushSender } from './lib/push'
import { supabaseOrders, workersAiSummariser } from './lib/orders'
import * as auth from './routes/auth'
import * as chats from './routes/chat'
import * as files from './routes/media'
import * as pushes from './routes/push'
import * as orderRoutes from './routes/orders'
import * as researchRoutes from './routes/research'
import { supabaseResearch } from './lib/research'
import * as monitorRoutes from './routes/monitor'
import { supabaseMonitor } from './lib/monitor'
import { MODEL_PREFIX, serveModel, type ModelBucket } from './routes/models'

export interface Env extends SecretsEnv {
  ASSETS: Fetcher
  /** R2 bucket sc-public (M2): public catalogue images. */
  PUBLIC_BUCKET?: R2Bucket
  /** R2 bucket sc-private (M3): chat photos, PDFs and voice notes, served only to participants. */
  PRIVATE_BUCKET?: R2Bucket
  /** R2 bucket sc-research (M5): face-hidden photos kept with agreement (AD-36). Never served. */
  RESEARCH_BUCKET?: R2Bucket
  /** R2 bucket sc-models (M8, AD-47): Body M files, served read-only at /models/anthro/. */
  MODELS_BUCKET?: R2Bucket
  /** M8 (F41, AD-29): "on" while the app is non-commercial; anything else stops serving Body M. */
  BODYM_ALLOWED?: string
  /** Workers AI (M3): EN↔FR translation (AD-19); M4b: order summary (AD-18). */
  AI?: AiBinding
  /** M3b: public push key (VAPID), given to the app. */
  VAPID_PUBLIC_KEY?: string
  /** M3b secret: private push key, base64url (wrangler secret put VAPID_PRIVATE_KEY). */
  VAPID_PRIVATE_KEY?: string
  /** M3b secret: shared with the Supabase database webhook (wrangler secret put PUSH_WEBHOOK_SECRET). */
  PUSH_WEBHOOK_SECRET?: string
}

type Wait = (p: Promise<unknown>) => void
interface Ctx {
  request: Request
  url: URL
  env: Env
  deps: Deps | null
  media: files.Media | null
  chat: chats.Chat | null
  push: pushes.Push | null
  orders: orderRoutes.Orders | null
  research: researchRoutes.Research | null
  monitor: monitorRoutes.MonitorStore | null
  wait: Wait
}
type Handler = (c: Ctx) => Response | Promise<Response>

/** Routes that need the server secrets refuse with 503 until they are set (SETUP.md). */
const needs =
  (fn: (deps: Deps, c: Ctx, body: Record<string, unknown>) => Promise<Response> | Response, parse = true): Handler =>
  async (c) => {
    if (!c.deps) return json(503, { error: 'not_configured' })
    let body: Record<string, unknown> = {}
    if (parse) {
      const read = await readJsonBody(c.request)
      if (read instanceof Response) return read
      body = read
    }
    return fn(c.deps, c, body)
  }

/**
 * The newest migration in supabase/migrations (a test keeps this in step). /api/health answers 503 when
 * the database is older, so the deploy job fails loudly instead of reporting a healthy release.
 */
export const EXPECTED_MIGRATION = '20261220000000'

export async function health(deps: Deps | null): Promise<Response> {
  if (!deps) return json(200, { ok: true })
  const v = await deps.store.schemaVersion().catch(() => null)
  if (!v || v < EXPECTED_MIGRATION) return json(503, { ok: false, error: 'database_behind' })
  return json(200, { ok: true })
}

/** wrangler.jsonc triggers: daily at 03:00 for everything, and this one hourly for files only. */
export const HOURLY = '30 * * * *'

/** Route table: path → method → handler (spec reference in the comment). */
const ROUTES: Record<string, Partial<Record<string, Handler>>> = {
  '/api/health': { GET: (c) => health(c.deps) }, // M0; database check: security review, finding 7
  '/api/config': {
    // M1: public settings only.
    GET: ({ env }) =>
      json(200, {
        turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? '',
        whatsappNumber: (env.WHATSAPP_BUSINESS_NUMBER ?? '').replace(/\D/g, ''),
        termsVersion: '0.1',
        phoneCheck: env.PHONE_CHECK === 'off' ? 'off' : 'whatsapp',
        vapidPublicKey: env.VAPID_PUBLIC_KEY ?? '',
        // M8: Body M may run (licence flag, F41); off sends the camera to entry by hand.
        bodymAllowed: env.BODYM_ALLOWED === 'on',
      }),
  },
  '/api/verify/start': { POST: needs((d, c, b) => auth.verifyStart(d, c.request, b)) },
  '/api/email/start': { POST: needs((d, c, b) => auth.emailStart(d, c.request, b)) }, // M9
  '/api/verify/status': { GET: needs((d, c) => auth.verifyStatus(d, c.url), false) },
  '/api/whatsapp': {
    GET: needs((d, c) => auth.whatsappVerify(d, c.url), false),
    POST: needs((d, c) => auth.whatsappInbound(d, c.request, c.wait), false),
  },
  '/api/signup': { POST: needs((d, c, b) => auth.signup(d, c.request, b)) },
  '/api/login': { POST: needs((d, c, b) => auth.login(d, c.request, b)) },
  '/api/pin/reset': { POST: needs((d, _c, b) => auth.pinReset(d, b)) },
  '/api/pin/change': { POST: needs((d, c, b) => auth.pinChange(d, c.request, b)) },
  '/api/phone/change': { POST: needs((d, c, b) => auth.phoneChange(d, c.request, b)) },
  '/api/account/delete': { POST: needs((d, c, b) => auth.accountDelete(d, c.request, b)) },
  '/api/account/finish': { POST: needs((d, c, b) => auth.accountFinish(d, c.request, b)) },
  '/api/appeal': { POST: needs((d, c, b) => auth.appeal(d, c.request, b)) },
  '/api/account/export': { POST: needs((d, c, b) => auth.accountExport(d, c.request, b)) },
  // M6: sample accounts, open only while the SAMPLE_TOKEN secret is set.
  '/api/samples/account': { POST: needs((d, c, b) => auth.sampleAccount(d, c.request, b)) },
  '/api/samples/remove': { POST: needs((d, c) => auth.sampleRemove(d, c.request), false) },
  '/api/upload': {
    // M2: public images; the body is the raw file (not JSON), limits in routes/media.ts.
    POST: needs((d, c) => (c.media ? files.upload(d, c.media, c.request, c.url) : json(503, { error: 'not_configured' })), false),
  },
  // M3: a chat file by message id, only for the two participants (SEC-03).
  '/api/file': {
    GET: needs((d, c) => (c.media ? files.privateFile(d, c.media, c.request, c.url) : json(503, { error: 'not_configured' })), false),
  },
  // M3: EN↔FR translation of one message (AD-19).
  '/api/translate': {
    POST: needs((d, c, b) => (c.chat ? chats.translate(d, c.chat, c.request, b) : json(503, { error: 'not_configured' }))),
  },
  // M3b: this device's push subscription, and the database webhook for new messages.
  '/api/push/subscribe': {
    POST: needs((d, c, b) => (c.push ? pushes.subscribe(d, c.push, c.request, b) : json(503, { error: 'not_configured' }))),
  },
  '/api/push/unsubscribe': {
    POST: needs((d, c, b) => (c.push ? pushes.unsubscribe(d, c.push, c.request, b) : json(503, { error: 'not_configured' }))),
  },
  '/api/push/send': {
    POST: needs((_d, c, b) => (c.push ? pushes.send(c.push, c.request, b, c.wait) : json(503, { error: 'not_configured' }))),
  },
  // M4b: fill an order's details from the client's recent messages (spec §1.8).
  '/api/research-photos': {
    // M5: the face-hidden JPEG as the body (not JSON); limits in routes/research.ts.
    POST: needs((d, c) => (c.research ? researchRoutes.researchPhoto(d, c.research, c.request, c.url) : json(503, { error: 'not_configured' })), false),
  },
  '/api/measure-event': {
    // M10 (AD-57): one row per measuring attempt; an alert pushes to admins.
    POST: needs((d, c, b) => (c.monitor ? monitorRoutes.measureEvent(d, c.monitor, c.push, c.request, b, c.wait) : json(503, { error: 'not_configured' }))),
  },
  '/api/orders/summarise': {
    POST: needs((d, c, b) => (c.orders ? orderRoutes.summarise(d, c.orders, c.request, b) : json(503, { error: 'not_configured' }))),
  },
}

export async function handleApi(
  request: Request,
  env: Env,
  deps: Deps | null,
  wait: Wait = () => {},
  media: files.Media | null = null,
  chat: chats.Chat | null = null,
  push: pushes.Push | null = null,
  orders: orderRoutes.Orders | null = null,
  research: researchRoutes.Research | null = null,
  monitor: monitorRoutes.MonitorStore | null = null,
): Promise<Response> {
  const url = new URL(request.url)
  if (isForeignOrigin(request, url)) return json(403, { error: 'forbidden' })
  // Uploads have their own, larger limit (checked while reading).
  if (url.pathname !== '/api/upload' && url.pathname !== '/api/research-photos' && isTooLarge(request)) return json(413, { error: 'too_large' })

  const route = ROUTES[url.pathname]
  if (!route) return json(404, { error: 'not_found' })

  const handler = route[request.method]
  if (!handler) return json(405, { error: 'method_not_allowed' }, { allow: Object.keys(route).join(', ') })

  try {
    return await handler({ request, url, env, deps, media, chat, push, orders, research, monitor, wait })
  } catch {
    // SEC-90/91: generic message, fail closed. Details are not logged (they may hold personal data).
    return json(500, { error: 'server_error' })
  }
}

/** Upload storage, or null until the bucket is bound and the server key is set. */
function mediaFor(env: Env): files.Media | null {
  if (!env.PUBLIC_BUCKET || !env.SUPABASE_SECRET_KEY) return null
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return {
    bucket: env.PUBLIC_BUCKET as unknown as files.Media['bucket'],
    privateBucket: (env.PRIVATE_BUCKET as unknown as files.Media['bucket']) ?? null,
    files: supabaseFiles(admin),
  }
}

/** Translation, or null until the server key is set. Without the AI binding only the cache answers. */
function chatFor(env: Env): chats.Chat | null {
  if (!env.SUPABASE_SECRET_KEY) return null
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return { store: supabaseChat(admin), translate: env.AI ? workersAiTranslator(env.AI) : null }
}

/** Push, or null until the server key is set. Sending also needs the private push key. */
function pushFor(env: Env): pushes.Push | null {
  if (!env.SUPABASE_SECRET_KEY) return null
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return {
    store: supabasePush(admin),
    send:
      env.VAPID_PRIVATE_KEY?.trim() && env.VAPID_PUBLIC_KEY
        ? webPushSender({ publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY.trim() })
        : null,
    webhookSecret: env.PUSH_WEBHOOK_SECRET ?? '',
  }
}

/** Order summary, or null until the server key is set. Without the AI binding the rules fill orders. */
function ordersFor(env: Env): orderRoutes.Orders | null {
  if (!env.SUPABASE_SECRET_KEY) return null
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return { store: supabaseOrders(admin), summarise: env.AI ? workersAiSummariser(env.AI) : null }
}

/** Face-hidden photo storage, or null until the server key is set; 503 until sc-research is bound. */
function researchFor(env: Env): researchRoutes.Research | null {
  if (!env.SUPABASE_SECRET_KEY) return null
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return { bucket: (env.RESEARCH_BUCKET as unknown as researchRoutes.Research['bucket']) ?? null, store: supabaseResearch(admin) }
}

/** Measuring monitor, or null until the server key is set. */
function monitorFor(env: Env): monitorRoutes.MonitorStore | null {
  if (!env.SUPABASE_SECRET_KEY) return null
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return supabaseMonitor(admin)
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/media/')) {
      if (!env.PUBLIC_BUCKET) return withSecurityHeaders(new Response('Not found', { status: 404 }))
      const media = mediaFor(env)
      const live = media ? (key: string) => media.files.publicLive(key) : undefined
      return withSecurityHeaders(await files.serve(env.PUBLIC_BUCKET as unknown as files.Media["bucket"], url.pathname, request, live))
    }
    if (url.pathname.startsWith(MODEL_PREFIX)) {
      const bucket = (env.MODELS_BUCKET as unknown as ModelBucket | undefined) ?? null
      return withSecurityHeaders(await serveModel(bucket, env.BODYM_ALLOWED === 'on', url.pathname, request))
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    const deps = makeDeps(env)
    const res = await handleApi(request, env, deps, (p) => ctx.waitUntil(p), mediaFor(env), chatFor(env), pushFor(env), ordersFor(env), researchFor(env), monitorFor(env))
    return withSecurityHeaders(res)
  },
  async scheduled(event, env, ctx): Promise<void> {
    // Hourly: only files, so a removed piece's photo and withdrawn kept photos are gone soon
    // (security review, findings 2 and 4).
    if (event.cron === HOURLY) {
      const media = mediaFor(env)
      if (media) ctx.waitUntil(files.cleanFiles(media))
      const research = researchFor(env)
      if (research) ctx.waitUntil(researchRoutes.cleanResearch(research))
      return
    }
    const deps = makeDeps(env)
    if (deps) ctx.waitUntil(auth.daily(deps))
    const media = mediaFor(env)
    if (media) ctx.waitUntil(files.cleanFiles(media))
    const research = researchFor(env)
    if (research) ctx.waitUntil(researchRoutes.cleanResearch(research))
  },
} satisfies ExportedHandler<Env>
