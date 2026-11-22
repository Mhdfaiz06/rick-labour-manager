// Shared HTTP helpers for the Edge Functions (CORS, JSON replies, plain-English errors).
// Plain TypeScript only (no Deno APIs), so the same handlers also run in Node for local tests.

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
  SUPABASE_ANON_KEY?: string
  /** Comma-separated, e.g. "https://rick-labour.pages.dev". Localhost is always allowed. */
  ALLOWED_ORIGINS?: string
}

function allowedOrigin(env: Env, origin: string | null): string | null {
  if (!origin) return null
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin
  const extra = (env.ALLOWED_ORIGINS ?? 'https://rick-labour.pages.dev')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (extra.includes(origin)) return origin
  // Cloudflare Pages preview deployments of the allowed project(s).
  for (const o of extra) {
    const host = o.replace(/^https:\/\//, '')
    if (origin.startsWith('https://') && origin.endsWith('.' + host)) return origin
  }
  return null
}

export function corsHeaders(env: Env, req: Request): Record<string, string> {
  const origin = allowedOrigin(env, req.headers.get('origin'))
  return {
    ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

export function json(env: Env, req: Request, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(env, req), 'Content-Type': 'application/json' },
  })
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json()
    if (b && typeof b === 'object' && !Array.isArray(b)) return b as Record<string, unknown>
  } catch {
    /* fall through */
  }
  throw new HttpError(400, 'Bad request.')
}

export function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

export function bearer(req: Request): string {
  return (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
}

/** Database / API error → status + plain-English message for the app. */
export function toHttpError(e: unknown): HttpError {
  if (e instanceof HttpError) return e
  const err = (e ?? {}) as { code?: string; message?: string; details?: string }
  switch (err.code) {
    case 'P0001':
      return new HttpError(400, err.message ?? 'Not allowed.')
    case '23503':
      return new HttpError(
        409,
        "Other records still use this one, so it can't be deleted or changed this way.",
      )
    case '23505':
      return new HttpError(409, 'That value is already used by another record.')
    case '23514':
      return new HttpError(400, `A value isn't allowed here (${err.message ?? 'check failed'}).`)
    case '23502':
      return new HttpError(400, `A required value is missing (${err.message ?? 'not null'}).`)
    case '22P02':
    case '22007':
    case '22008':
    case '22003':
      return new HttpError(400, `A value has the wrong format (${err.message ?? 'invalid input'}).`)
  }
  return new HttpError(500, 'Something went wrong on the server. Please try again.')
}

/** Standard request wrapper: CORS preflight, POST only, errors → { error }. */
export async function serve(env: Env, req: Request, fn: () => Promise<unknown>): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(env, req) })
  if (req.method !== 'POST') return json(env, req, 405, { error: 'Method not allowed.' })
  try {
    return json(env, req, 200, await fn())
  } catch (e) {
    const h = toHttpError(e)
    if (h.status >= 500) console.error(e)
    return json(env, req, h.status, { error: h.message })
  }
}
