/**
 * Stitch Connect Worker (AD-13).
 * Static files (the built app) are served by Cloudflare's asset handler with public/_headers.
 * This code runs for /api/* only (wrangler.jsonc → assets.run_worker_first).
 * Every /api response gets the security headers. Nothing about the caller is logged.
 */
import { withSecurityHeaders } from './lib/headers'
import { isForeignOrigin, isTooLarge, json } from './lib/http'

export interface Env {
  ASSETS: Fetcher
  SUPABASE_URL: string
  /** Public by design (Supabase "publishable" key); used by sign-in routes from M1. */
  SUPABASE_PUBLISHABLE_KEY: string
}

type Handler = (request: Request, env: Env) => Response | Promise<Response>

/** Route table: path → method → handler. New routes are added here with their spec reference. */
const ROUTES: Record<string, Partial<Record<string, Handler>>> = {
  '/api/health': {
    GET: () => json(200, { ok: true }),
  },
}

export async function handleApi(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  if (isForeignOrigin(request, url)) return json(403, { error: 'forbidden' })
  if (isTooLarge(request)) return json(413, { error: 'too_large' })

  const route = ROUTES[url.pathname]
  if (!route) return json(404, { error: 'not_found' })

  const handler = route[request.method]
  if (!handler) return json(405, { error: 'method_not_allowed' }, { allow: Object.keys(route).join(', ') })

  try {
    return await handler(request, env)
  } catch {
    // SEC-90/91: generic message, fail closed.
    return json(500, { error: 'server_error' })
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    return withSecurityHeaders(await handleApi(request, env))
  },
} satisfies ExportedHandler<Env>
