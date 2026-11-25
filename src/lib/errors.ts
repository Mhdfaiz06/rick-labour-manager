// Turn any error from Supabase / the network into short, plain English.

import { S } from './strings'

interface ErrorLike {
  message?: string
  code?: string
  status?: number
  name?: string
  details?: string
}

/** An error whose message is already written for users; shown as-is. */
export class UserMessage extends Error {}

function asErrorLike(e: unknown): ErrorLike {
  if (e && typeof e === 'object') return e as ErrorLike
  if (typeof e === 'string') return { message: e }
  return {}
}

/** The request didn't reach the server (no connection, timeout) – worth keeping the data and retrying. */
export function isNetworkError(e: unknown): boolean {
  if (isOffline()) return true
  const err = asErrorLike(e)
  const msg = err.message ?? ''
  return (
    (err.name === 'TypeError' && /fetch|network|load failed/i.test(msg)) ||
    /failed to fetch|networkerror|load failed|fetch failed/i.test(msg) ||
    err.name === 'FunctionsFetchError'
  )
}

export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

/** Plain-English message for any error. Business-rule messages from the DB (P0001) are shown as-is. */
export function friendlyError(e: unknown): string {
  if (e instanceof UserMessage) return e.message
  if (isOffline()) return S.errors.offline
  const err = asErrorLike(e)
  const msg = err.message ?? ''

  // Our own database rules – already written for users.
  if (err.code === 'P0001' && msg) return msg

  // Postgres codes from PostgREST
  switch (err.code) {
    case '23505':
      if (/labourers_road_name/.test(msg + (err.details ?? ''))) return S.errors.labourerExists
      return S.errors.duplicate
    case '42501':
      return S.errors.noPermission
    case '23514':
    case '22P02':
      return S.errors.invalidInput
    case 'PGRST301':
    case 'PGRST303':
      return S.errors.sessionExpired
  }

  // Supabase Auth
  if (err.code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) return S.errors.wrongPin
  if (err.code === 'user_banned' || /banned/i.test(msg)) return S.errors.deactivated
  if (err.code === 'over_request_rate_limit' || err.status === 429 || /rate limit|too many/i.test(msg)) {
    return S.errors.tooMany
  }
  if (err.code === 'same_password' || /should be different/i.test(msg)) return S.errors.samePin
  if (err.code === 'weak_password') return S.errors.weakPin
  if (/jwt|refresh token|session/i.test(msg) && /expired|invalid|not found|missing/i.test(msg)) {
    return S.errors.sessionExpired
  }

  // Network
  if (err.name === 'TypeError' && /fetch|network|load failed/i.test(msg)) return S.errors.network
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(msg)) return S.errors.network
  if (err.name === 'FunctionsFetchError') return S.errors.network

  return S.errors.generic
}

/**
 * Edge Function errors carry `{ error: "..." }` in the response body.
 * Read it so the user sees e.g. "This mobile number is already registered."
 */
export async function functionError(e: unknown): Promise<string> {
  const ctx = (e as { context?: unknown })?.context
  if (ctx instanceof Response) {
    try {
      const body = (await ctx.clone().json()) as { error?: string }
      if (body?.error) return body.error
    } catch {
      /* not JSON */
    }
    if (ctx.status === 401) return S.errors.sessionExpired
    if (ctx.status === 403) return S.errors.noPermission
  }
  return friendlyError(e)
}
