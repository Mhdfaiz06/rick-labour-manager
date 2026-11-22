// User management shared by the admin-users (DGM) and developer Edge Functions.
// The developer account is never changed here: every action refuses it, and the
// database refuses it too (trigger profiles_protect_developer).

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2'
import { generateTempPin, normalisePhone, phoneToEmail } from './phone.ts'
import { HttpError, str } from './http.ts'

export type Role = 'admin' | 'supervisor' | 'developer'

export interface Profile {
  id: string
  full_name: string
  phone: string
  role: Role
  road_access: string
  active: boolean
  must_change_pin: boolean
  created_at: string
}

export const PROTECTED_MESSAGE = "The developer account is protected and can't be changed here."

/** Roles anyone may give through the app. 'developer' is only ever created by the setup script. */
const ASSIGNABLE: Role[] = ['admin', 'supervisor']

export function validName(v: unknown): string {
  const name = str(v).replace(/\s+/g, ' ')
  if (name.length < 2 || name.length > 80) throw new HttpError(400, 'Please enter a name (2 to 80 letters).')
  return name
}

export function validRole(v: unknown): Role {
  if (!ASSIGNABLE.includes(v as Role)) throw new HttpError(400, 'Please choose a role.')
  return v as Role
}

export function validPhone(v: unknown): string {
  const phone = normalisePhone(str(v))
  if (!phone) throw new HttpError(400, 'Please enter a valid 10-digit mobile number.')
  return phone
}

export async function validRoad(db: SupabaseClient, v: unknown): Promise<string> {
  const code = str(v)
  if (code === 'ALL') return code
  const { data } = code
    ? await db.from('roads').select('code').eq('code', code).maybeSingle()
    : { data: null }
  if (!data) throw new HttpError(400, 'Please choose road access.')
  return code
}

export function validId(v: unknown): string {
  const id = str(v)
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'User not found.')
  return id
}

export async function audit(
  db: SupabaseClient,
  actor: string,
  action: string,
  entityId: string,
  details: unknown,
) {
  const { error } = await db
    .from('audit_log')
    .insert({ actor, action, entity: 'user', entity_id: entityId, details })
  if (error) console.error('audit insert failed', error)
}

export async function getProfile(db: SupabaseClient, id: string): Promise<Profile> {
  const { data, error } = await db.from('profiles').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw new HttpError(404, 'User not found.')
  return data as Profile
}

/** Load a user that may be changed: never the developer account. */
export async function getChangeable(db: SupabaseClient, id: unknown): Promise<Profile> {
  const target = await getProfile(db, validId(id))
  if (target.role === 'developer') throw new HttpError(403, PROTECTED_MESSAGE)
  return target
}

/** Signed-in caller's profile; must be active and have one of the roles. */
export async function caller(
  db: SupabaseClient,
  jwt: string,
  roles: Role[],
  denied: string,
): Promise<Profile> {
  if (!jwt) throw new HttpError(401, 'Please sign in again.')
  const { data: who, error } = await db.auth.getUser(jwt)
  if (error || !who.user) throw new HttpError(401, 'Please sign in again.')
  const { data: me } = await db.from('profiles').select('*').eq('id', who.user.id).maybeSingle()
  if (!me || !me.active || !roles.includes(me.role)) throw new HttpError(403, denied)
  return me as Profile
}

// ------------------------------------------------------------------ actions

export async function createUser(db: SupabaseClient, me: Profile, body: Record<string, unknown>) {
  const full_name = validName(body.full_name)
  const phone = validPhone(body.phone)
  const role = validRole(body.role ?? 'supervisor')
  const road_access = role === 'admin' ? 'ALL' : await validRoad(db, body.road_access ?? 'ALL')

  const { data: existing } = await db.from('profiles').select('id').eq('phone', phone).maybeSingle()
  if (existing) throw new HttpError(409, 'This mobile number is already registered.')

  const tempPin = generateTempPin()
  const { data: created, error: authErr } = await db.auth.admin.createUser({
    email: phoneToEmail(phone),
    password: tempPin,
    email_confirm: true,
    user_metadata: { full_name, phone },
  })
  if (authErr || !created.user) {
    if (authErr && /already/i.test(authErr.message))
      throw new HttpError(409, 'This mobile number is already registered.')
    throw authErr ?? new Error('createUser returned no user')
  }

  const { data: profile, error: profErr } = await db
    .from('profiles')
    .insert({ id: created.user.id, full_name, phone, role, road_access, must_change_pin: true })
    .select('*')
    .single()
  if (profErr) {
    await db.auth.admin.deleteUser(created.user.id) // undo half-created user
    throw profErr
  }

  await audit(db, me.id, 'user.created', created.user.id, { full_name, phone, role, road_access })
  return { tempPin, user: profile }
}

export async function resetPin(db: SupabaseClient, me: Profile, body: Record<string, unknown>) {
  const target = await getChangeable(db, body.user_id)
  const tempPin = generateTempPin()
  const { error } = await db.auth.admin.updateUserById(target.id, { password: tempPin })
  if (error) throw error
  const { error: pErr } = await db.from('profiles').update({ must_change_pin: true }).eq('id', target.id)
  if (pErr) throw pErr
  await audit(db, me.id, 'user.pin_reset', target.id, { full_name: target.full_name })
  return { tempPin }
}

export async function setActive(db: SupabaseClient, me: Profile, body: Record<string, unknown>) {
  const target = await getChangeable(db, body.user_id)
  if (typeof body.active !== 'boolean') throw new HttpError(400, 'Choose on or off.')
  const active = body.active
  if (target.id === me.id && !active) throw new HttpError(400, "You can't turn off your own access.")

  const { error } = await db.auth.admin.updateUserById(target.id, {
    ban_duration: active ? 'none' : '876000h',
  })
  if (error) throw error
  const { data, error: pErr } = await db
    .from('profiles')
    .update({ active })
    .eq('id', target.id)
    .select('*')
    .single()
  if (pErr) throw pErr
  await audit(db, me.id, active ? 'user.reactivated' : 'user.deactivated', target.id, {
    full_name: target.full_name,
  })
  return { user: data }
}

/** Edit name / role / road access, and (developer only) mobile number. */
export async function updateUser(
  db: SupabaseClient,
  me: Profile,
  body: Record<string, unknown>,
  opts: { allowPhone: boolean } = { allowPhone: false },
) {
  const target = await getChangeable(db, body.user_id)
  const patch: Partial<Profile> = {}
  if (body.full_name !== undefined) patch.full_name = validName(body.full_name)
  if (body.role !== undefined) patch.role = validRole(body.role)
  if (body.road_access !== undefined) patch.road_access = await validRoad(db, body.road_access)
  if (opts.allowPhone && body.phone !== undefined) {
    const phone = validPhone(body.phone)
    if (phone !== target.phone) {
      const { data: clash } = await db.from('profiles').select('id').eq('phone', phone).maybeSingle()
      if (clash) throw new HttpError(409, 'This mobile number is already registered.')
      patch.phone = phone
    }
  }
  if (target.id === me.id && patch.role && patch.role !== me.role) {
    throw new HttpError(400, "You can't change your own role.")
  }
  if ((patch.role ?? target.role) === 'admin') patch.road_access = 'ALL'
  for (const k of Object.keys(patch) as (keyof Profile)[]) if (patch[k] === target[k]) delete patch[k]
  if (Object.keys(patch).length === 0) return { user: target }

  if (patch.phone) {
    // The login is tied to the number: move it first, so a failure leaves nothing half-changed.
    const { error } = await db.auth.admin.updateUserById(target.id, {
      email: phoneToEmail(patch.phone),
      email_confirm: true,
    })
    if (error) throw error
  }
  const { data, error } = await db.from('profiles').update(patch).eq('id', target.id).select('*').single()
  if (error) {
    if (patch.phone)
      await db.auth.admin.updateUserById(target.id, {
        email: phoneToEmail(target.phone),
        email_confirm: true,
      })
    throw error
  }
  const changes: Record<string, { from: unknown; to: unknown }> = {}
  for (const k of Object.keys(patch) as (keyof Profile)[]) changes[k] = { from: target[k], to: patch[k] }
  await audit(db, me.id, 'user.updated', target.id, {
    full_name: data.full_name,
    changes,
    old: Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.from])),
    new: Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.to])),
  })
  return { user: data }
}

export async function listUsers(db: SupabaseClient) {
  const { data: profiles, error } = await db.from('profiles').select('*').order('full_name')
  if (error) throw error
  const lastSignIn = new Map<string, string | null>()
  for (let page = 1; page < 20; page++) {
    const { data, error: lErr } = await db.auth.admin.listUsers({ page, perPage: 200 })
    if (lErr) throw lErr
    for (const u of data.users) lastSignIn.set(u.id, u.last_sign_in_at ?? null)
    if (data.users.length < 200) break
  }
  return {
    users: (profiles as Profile[]).map((p) => ({
      ...p,
      last_sign_in_at: lastSignIn.get(p.id) ?? null,
      protected: p.role === 'developer',
    })),
  }
}
