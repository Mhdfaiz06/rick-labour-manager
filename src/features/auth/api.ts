import { supabase } from '../../lib/supabase'
import { phoneToEmail } from '../../lib/phone'
import type { Profile } from '../../lib/database.types'

export async function signInWithPin(e164: string, pin: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: phoneToEmail(e164), password: pin })
  if (error) throw error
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
