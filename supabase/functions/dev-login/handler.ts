// dev-login – sign-in for the developer (system) account with its 6-digit PIN.
//
// The developer's Supabase password is a long random value nobody knows, so the
// PIN can only be tried here. Wrong PINs are counted in the database: 5 in a row
// lock the account for 15 minutes. On success a normal Supabase session is issued
// (admin magic-link token, verified server-side) and returned to the app.
//
// POST { pin } → { access_token, refresh_token }   (no sign-in needed: verify_jwt = false)

import type { createClient as CreateClient } from 'npm:@supabase/supabase-js@2.119.2'
import { HttpError, readBody, serve, str, type Env } from '../_shared/http.ts'
import { verifyPin } from '../_shared/pin_hash.ts'
import { DEVELOPER_PHONE, phoneToEmail } from '../_shared/phone.ts'

interface LoginState {
  user_id: string
  active: boolean
  pin_hash: string | null
  locked_until: string | null
  now: string
}

function lockedError(until: string, now: string): HttpError {
  const mins = Math.max(1, Math.ceil((new Date(until).getTime() - new Date(now).getTime()) / 60000))
  return new HttpError(429, `Too many wrong PINs. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`)
}

export function makeHandler(deps: { createClient: typeof CreateClient; env: Env }) {
  const { env } = deps
  const opts = { auth: { persistSession: false, autoRefreshToken: false } }
  return (req: Request) =>
    serve(env, req, async () => {
      const body = await readBody(req)
      const pin = str(body.pin)
      if (!/^\d{6}$/.test(pin)) throw new HttpError(400, 'Please enter all 6 digits of your PIN.')

      const db = deps.createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, opts)
      const { data, error } = await db.rpc('dev_login_state')
      if (error) throw error
      const state = data as LoginState | null
      // Same wording as a normal failed sign-in.
      if (!state || !state.pin_hash || !state.active) throw new HttpError(400, 'Wrong mobile number or PIN.')
      if (state.locked_until && new Date(state.locked_until) > new Date(state.now)) {
        throw lockedError(state.locked_until, state.now)
      }

      const ok = await verifyPin(pin, state.pin_hash)
      const { data: rec, error: recErr } = await db.rpc('dev_login_record', { p_ok: ok })
      if (recErr) throw recErr
      if (!ok) {
        const r = rec as { locked_until: string | null; remaining: number; now: string }
        if (r.locked_until) throw lockedError(r.locked_until, r.now)
        throw new HttpError(
          400,
          `Wrong PIN. ${r.remaining} ${r.remaining === 1 ? 'try' : 'tries'} left before a 15-minute lock.`,
        )
      }

      const { data: link, error: linkErr } = await db.auth.admin.generateLink({
        type: 'magiclink',
        email: phoneToEmail(DEVELOPER_PHONE),
      })
      if (linkErr || !link.properties?.hashed_token) throw linkErr ?? new Error('no sign-in token')
      const pub = deps.createClient(
        env.SUPABASE_URL,
        env.SUPABASE_ANON_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY,
        opts,
      )
      const { data: v, error: vErr } = await pub.auth.verifyOtp({
        token_hash: link.properties.hashed_token,
        type: 'magiclink',
      })
      if (vErr || !v.session) throw vErr ?? new Error('no session')
      return { access_token: v.session.access_token, refresh_token: v.session.refresh_token }
    })
}
