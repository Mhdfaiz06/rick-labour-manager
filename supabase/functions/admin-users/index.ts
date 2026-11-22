// admin-users – user management for the DGM (admin).
// The service-role key is provided by Supabase as an env var and never leaves the server.
//
// POST { action: 'create' | 'reset_pin' | 'set_active' | 'update' | 'list', ... }
// Errors return { error: "<plain English>" } with a 4xx/5xx status.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2'
import { generateTempPin, normalisePhone, phoneToEmail } from '../_shared/phone.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
// Comma-separated list, e.g. "https://rick-labour.pages.dev". Localhost is always allowed for development.
const EXTRA_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://rick-labour.pages.dev')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

const ROLES = ['admin', 'supervisor'] as const
type Role = (typeof ROLES)[number]
/** 'ALL' or a road code from the roads table. */
type RoadAccess = string

interface Profile {
  id: string
  full_name: string
  phone: string
  role: Role
  road_access: RoadAccess
  active: boolean
  must_change_pin: boolean
  created_at: string
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin
  if (EXTRA_ORIGINS.includes(origin)) return origin
  // Cloudflare Pages preview deployments of the allowed project(s).
  for (const o of EXTRA_ORIGINS) {
    const host = o.replace(/^https:\/\//, '')
    if (origin.startsWith('https://') && origin.endsWith('.' + host)) return origin
  }
  return null
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = allowedOrigin(req.headers.get('origin'))
  return {
    ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

function json(req: Request, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
  })
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

function validName(v: unknown): string {
  const name = str(v).replace(/\s+/g, ' ')
  if (name.length < 2 || name.length > 80) throw new HttpError(400, 'Please enter a name (2 to 80 letters).')
  return name
}

function validRole(v: unknown): Role {
  if (!ROLES.includes(v as Role)) throw new HttpError(400, 'Please choose a role.')
  return v as Role
}

async function validRoad(db: SupabaseClient, v: unknown): Promise<RoadAccess> {
  const code = str(v)
  if (code === 'ALL') return code
  const { data } = code ? await db.from('roads').select('code').eq('code', code).maybeSingle() : { data: null }
  if (!data) throw new HttpError(400, 'Please choose road access.')
  return code
}

function validId(v: unknown): string {
  const id = str(v)
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'User not found.')
  return id
}

async function audit(db: SupabaseClient, actor: string, action: string, entityId: string, details: unknown) {
  const { error } = await db
    .from('audit_log')
    .insert({ actor, action, entity: 'user', entity_id: entityId, details })
  if (error) console.error('audit insert failed', error)
}

async function getProfile(db: SupabaseClient, id: string): Promise<Profile> {
  const { data, error } = await db.from('profiles').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw new HttpError(404, 'User not found.')
  return data as Profile
}

// ------------------------------------------------------------------ actions

async function createUser(db: SupabaseClient, me: Profile, body: Record<string, unknown>) {
  const full_name = validName(body.full_name)
  const phone = normalisePhone(str(body.phone))
  if (!phone) throw new HttpError(400, 'Please enter a valid 10-digit mobile number.')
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
    if (authErr && /already/i.test(authErr.message)) {
      throw new HttpError(409, 'This mobile number is already registered.')
    }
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

async function resetPin(db: SupabaseClient, me: Profile, body: Record<string, unknown>) {
  const target = await getProfile(db, validId(body.user_id))
  const tempPin = generateTempPin()
  const { error } = await db.auth.admin.updateUserById(target.id, { password: tempPin })
  if (error) throw error
  const { error: pErr } = await db.from('profiles').update({ must_change_pin: true }).eq('id', target.id)
  if (pErr) throw pErr
  await audit(db, me.id, 'user.pin_reset', target.id, { full_name: target.full_name })
  return { tempPin }
}

async function setActive(db: SupabaseClient, me: Profile, body: Record<string, unknown>) {
  const target = await getProfile(db, validId(body.user_id))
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

async function updateUser(db: SupabaseClient, me: Profile, body: Record<string, unknown>) {
  const target = await getProfile(db, validId(body.user_id))
  const patch: Partial<Profile> = {}
  if (body.full_name !== undefined) patch.full_name = validName(body.full_name)
  if (body.role !== undefined) patch.role = validRole(body.role)
  if (body.road_access !== undefined) patch.road_access = await validRoad(db, body.road_access)
  if (target.id === me.id && patch.role && patch.role !== 'admin') {
    throw new HttpError(400, "You can't remove your own admin role.")
  }
  if ((patch.role ?? target.role) === 'admin') patch.road_access = 'ALL'
  if (Object.keys(patch).length === 0) return { user: target }

  const { data, error } = await db.from('profiles').update(patch).eq('id', target.id).select('*').single()
  if (error) throw error
  const changes: Record<string, { from: unknown; to: unknown }> = {}
  for (const k of Object.keys(patch) as (keyof Profile)[]) {
    if (target[k] !== patch[k]) changes[k] = { from: target[k], to: patch[k] }
  }
  if (Object.keys(changes).length) await audit(db, me.id, 'user.updated', target.id, { full_name: data.full_name, changes })
  return { user: data }
}

async function listUsers(db: SupabaseClient) {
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
    users: (profiles as Profile[]).map((p) => ({ ...p, last_sign_in_at: lastSignIn.get(p.id) ?? null })),
  }
}

// ------------------------------------------------------------------ handler

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, 405, { error: 'Method not allowed.' })

  try {
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!jwt) throw new HttpError(401, 'Please sign in again.')

    const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: who, error: whoErr } = await db.auth.getUser(jwt)
    if (whoErr || !who.user) throw new HttpError(401, 'Please sign in again.')

    const { data: me } = await db.from('profiles').select('*').eq('id', who.user.id).maybeSingle()
    if (!me || !me.active || me.role !== 'admin') {
      throw new HttpError(403, 'Only the DGM can manage users.')
    }

    let body: Record<string, unknown>
    try {
      body = await req.json()
    } catch {
      throw new HttpError(400, 'Bad request.')
    }

    switch (body.action) {
      case 'create':
        return json(req, 200, await createUser(db, me as Profile, body))
      case 'reset_pin':
        return json(req, 200, await resetPin(db, me as Profile, body))
      case 'set_active':
        return json(req, 200, await setActive(db, me as Profile, body))
      case 'update':
        return json(req, 200, await updateUser(db, me as Profile, body))
      case 'list':
        return json(req, 200, await listUsers(db))
      default:
        throw new HttpError(400, 'Unknown action.')
    }
  } catch (e) {
    if (e instanceof HttpError) return json(req, e.status, { error: e.message })
    console.error(e)
    return json(req, 500, { error: 'Something went wrong on the server. Please try again.' })
  }
})
