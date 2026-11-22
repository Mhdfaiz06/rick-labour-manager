import { supabase } from '../../lib/supabase'
import { phoneToEmail } from '../../lib/phone'
import { functionError, UserMessage } from '../../lib/errors'
import type { Profile } from '../../lib/database.types'

export async function signInWithPin(e164: string, pin: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: phoneToEmail(e164), password: pin })
  if (error) throw error
  logSignIn()
}

/** Developer (system) account: PIN is checked by the dev-login function, which locks after 5 wrong PINs. */
export async function devSignIn(pin: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke('dev-login', { body: { pin } })
  if (error) throw new UserMessage(await functionError(error))
  const tokens = data as { access_token: string; refresh_token: string }
  const { error: sErr } = await supabase.auth.setSession(tokens)
  if (sErr) throw sErr
}

/** Activity log entry for the sign-in (best effort; never blocks signing in). */
function logSignIn(): void {
  void supabase.rpc('log_sign_in').then(
    () => {},
    () => {},
  )
}

export async function signOut(): Promise<void> {
  // 'local' signs out this device only, and works even when offline.
  await supabase.auth.signOut({ scope: 'local' })
}

export async function fetchOwnProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (error) throw error
  return data
}

/** Change own PIN, then clear the "must change" flag in the database. */
export async function changePin(newPin: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: newPin })
  if (error) throw error
  const { error: rpcErr } = await supabase.rpc('clear_must_change_pin')
  if (rpcErr) throw rpcErr
}
