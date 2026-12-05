/**
 * Stitch Connect Worker (AD-13).
 * Static files (the built app) are served by Cloudflare's asset handler with public/_headers.
 * This code runs for /api/* only (wrangler.jsonc → assets.run_worker_first), and for the daily cron.
 * Every /api response gets the security headers. Nothing about the caller is logged.
 */
import type { Deps } from './lib/deps'
import { withSecurityHeaders } from './lib/headers'
import { isForeignOrigin, isTooLarge, json } from './lib/http'
import { makeDeps, type SecretsEnv } from './lib/supabase'
import * as auth from './routes/auth'

export interface Env extends SecretsEnv {
  ASSETS: Fetcher
}

type Wait = (p: Promise<unknown>) => void
interface Ctx {
  request: Request
  url: URL
  env: Env
  deps: Deps | null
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
      const type = (c.request.headers.get('content-type') ?? '').split(';')[0].trim()
      if (type !== 'application/json') return json(415, { error: 'unsupported_type' })
      try {
        const parsed = await c.request.json()
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json(400, { error: 'bad_request' })
        body = parsed as Record<string, unknown>
      } catch {
        return json(400, { error: 'bad_request' })
      }
    }
    return fn(c.deps, c, body)
  }

/** Route table: path → method → handler (spec reference in the comment). */
const ROUTES: Record<string, Partial<Record<string, Handler>>> = {
  '/api/health': { GET: () => json(200, { ok: true }) }, // M0
  '/api/config': {
    // M1: public settings only.
    GET: ({ env }) =>
      json(200, {
        turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? '',
        whatsappNumber: (env.WHATSAPP_BUSINESS_NUMBER ?? '').replace(/\D/g, ''),
        termsVersion: '0.1',
        phoneCheck: env.PHONE_CHECK === 'off' ? 'off' : 'whatsapp',
      }),
  },
  '/api/verify/start': { POST: needs((d, c, b) => auth.verifyStart(d, c.request, b)) },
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
}

export async function handleApi(request: Request, env: Env, deps: Deps | null, wait: Wait = () => {}): Promise<Response> {
  const url = new URL(request.url)
  if (isForeignOrigin(request, url)) return json(403, { error: 'forbidden' })
  if (isTooLarge(request)) return json(413, { error: 'too_large' })

  const route = ROUTES[url.pathname]
  if (!route) return json(404, { error: 'not_found' })

  const handler = route[request.method]
  if (!handler) return json(405, { error: 'method_not_allowed' }, { allow: Object.keys(route).join(', ') })

  try {
    return await handler({ request, url, env, deps, wait })
  } catch {
    // SEC-90/91: generic message, fail closed. Details are not logged (they may hold personal data).
    return json(500, { error: 'server_error' })
  }
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    const res = await handleApi(request, env, makeDeps(env), (p) => ctx.waitUntil(p))
    return withSecurityHeaders(res)
  },
  async scheduled(_event, env, ctx): Promise<void> {
    const deps = makeDeps(env)
    if (deps) ctx.waitUntil(auth.daily(deps))
  },
} satisfies ExportedHandler<Env>
