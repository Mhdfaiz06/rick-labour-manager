// developer – tools for the developer (system) account only.
//
// Every request: verify the caller's session → caller must be the active developer →
// only then use the service-role key. Data changes go through dev_* database
// functions (service-role only), which write the change and its audit entry
// (who, when, table, record, old and new values) in one transaction.
//
// POST { action, ... } — see the switch below. Errors return { error }.

import type { createClient as CreateClient, SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2'
import { bearer, HttpError, readBody, serve, str, type Env } from '../_shared/http.ts'
import { hashPin, verifyPin } from '../_shared/pin_hash.ts'
import { isValidPin } from '../_shared/phone.ts'
import {
  audit,
  caller,
  createUser,
  getChangeable,
  listUsers,
  resetPin,
  setActive,
  updateUser,
  validName,
  type Profile,
} from '../_shared/users.ts'

async function rpc<T>(db: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(fn, args)
  if (error) throw error
  return data as T
}

function table(v: unknown): string {
  const t = str(v)
  if (!/^[a-z_]+$/.test(t)) throw new HttpError(400, 'Unknown table.')
  return t
}

function values(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'Nothing to save.')
  return v as Record<string, unknown>
}

function uuid(v: unknown): string {
  const s = str(v)
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) {
    throw new HttpError(400, 'That entry was not found.')
  }
  return s
}

/** Entry filter: only the known keys, as plain strings. */
function filter(v: unknown): Record<string, string> {
  const src = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  const out: Record<string, string> = {}
  for (const k of ['status', 'type', 'submitted_by', 'from', 'to', 'search']) {
    const s = str(src[k]).trim()
    if (s) out[k] = s.slice(0, 120)
  }
  return out
}

interface Dependent {
  table: string
  column: string
  count: number
  effect: string
}

/** The developer's own PIN must be confirmed for account changes; wrong PINs count towards the lock. */
async function checkOwnPin(db: SupabaseClient, pin: unknown) {
  const p = str(pin)
  const state = await rpc<{ pin_hash: string | null; locked_until: string | null; now: string } | null>(
    db,
    'dev_login_state',
  )
  if (state?.locked_until && new Date(state.locked_until) > new Date(state.now)) {
    throw new HttpError(429, 'Too many wrong PINs. Try again later.')
  }
  const ok = /^\d{6}$/.test(p) && (await verifyPin(p, state?.pin_hash))
  await rpc(db, 'dev_login_record', { p_ok: ok, p_what: 'pin_check' })
  if (!ok) throw new HttpError(400, 'Your current PIN is wrong.')
}

async function deleteUser(db: SupabaseClient, me: Profile, body: Record<string, unknown>) {
  const target = await getChangeable(db, body.user_id)
  if (target.id === me.id) throw new HttpError(400, "You can't delete your own account.")
  const deps = await rpc<Dependent[]>(db, 'dev_dependents', { p_table: 'profiles', p_pk: target.id })
  const blocking = deps.filter((d) => d.effect === 'blocks the delete')
  if (blocking.length) {
    const list = blocking.map((d) => `${d.count} in ${d.table}`).join(', ')
    throw new HttpError(
      409,
      `${target.full_name} still has records (${list}), so they can't be deleted. Turn off their access instead.`,
    )
  }
  const { error } = await db.auth.admin.deleteUser(target.id) // profile row goes with it (on delete cascade)
  if (error) throw error
  await audit(db, me.id, 'dev.user_deleted', target.id, { table: 'profiles', old: target })
  return { ok: true }
}

const REPORT_BUCKET = 'report-shots'

/** Report inbox filter: only the known keys, as short plain strings. */
function reportFilter(v: unknown): Record<string, string> {
  const src = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  const out: Record<string, string> = {}
  for (const k of ['status', 'category', 'user_id', 'version', 'from', 'to', 'search']) {
    const s = str(src[k]).trim()
    if (s) out[k] = s.slice(0, 120)
  }
  for (const k of ['from', 'to']) if (out[k] && !/^\d{4}-\d{2}-\d{2}$/.test(out[k])) throw new HttpError(400, 'Bad date.')
  return out
}

/** An attendance sheet id (a positive whole number). */
function sheetId(v: unknown): number {
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1) throw new HttpError(400, 'Bad sheet id.')
  return n
}

export function makeHandler(deps: { createClient: typeof CreateClient; env: Env }) {
  const { env } = deps
  return (req: Request) =>
    serve(env, req, async () => {
      const db = deps.createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const me = await caller(db, bearer(req), ['developer'], 'Only the developer can use this.')
      const body = await readBody(req)

      switch (body.action) {
        // ---------------- overview + data browser
        case 'stats':
          return rpc(db, 'dev_stats')
        case 'schema':
          return rpc(db, 'dev_schema')
        case 'rows':
          return rpc(db, 'dev_rows', {
            p_table: table(body.table),
            p_search: str(body.search),
            p_limit: Number(body.limit ?? 25),
            p_offset: Number(body.offset ?? 0),
          })
        case 'fk_options':
          return rpc(db, 'dev_fk_options', { p_table: table(body.table) })
        case 'dependents':
          return rpc(db, 'dev_dependents', { p_table: table(body.table), p_pk: str(body.pk) })
        case 'insert':
          return rpc(db, 'dev_insert', {
            p_actor: me.id,
            p_table: table(body.table),
            p_values: values(body.values),
          })
        case 'update':
          return rpc(db, 'dev_update', {
            p_actor: me.id,
            p_table: table(body.table),
            p_pk: str(body.pk),
            p_values: values(body.values),
          })
        case 'delete':
          await rpc(db, 'dev_delete', { p_actor: me.id, p_table: table(body.table), p_pk: str(body.pk) })
          return { ok: true }

        // ---------------- entries (statements of any status)
        case 'entries':
          return rpc(db, 'dev_entries', {
            p_filter: filter(body.filter),
            p_limit: Number(body.limit ?? 50),
            p_offset: Number(body.offset ?? 0),
          })
        case 'entry_detail':
          return rpc(db, 'dev_entry_detail', { p_id: uuid(body.id) })
        case 'entries_impact':
          return rpc(db, 'dev_entries_filtered_impact', { p_filter: filter(body.filter) })
        case 'entry_delete':
          return rpc(db, 'dev_delete_entry', { p_actor: me.id, p_id: uuid(body.id) })
        case 'entries_delete': {
          const expected = Number(body.expected)
          if (!Number.isInteger(expected) || expected < 1) throw new HttpError(400, 'Nothing to delete.')
          return rpc(db, 'dev_delete_entries_filtered', {
            p_actor: me.id,
            p_filter: filter(body.filter),
            p_expected: expected,
            p_include_approved: body.include_approved === true,
          })
        }

        // ---------------- attendance (any road, ignoring the editing deadline; every change audited)
        case 'attendance':
          return rpc(db, 'dev_attendance', {
            p_filter: filter(body.filter),
            p_limit: Number(body.limit ?? 50),
            p_offset: Number(body.offset ?? 0),
          })
        case 'attendance_detail':
          return rpc(db, 'dev_attendance_detail', { p_id: sheetId(body.id) })
        case 'attendance_save':
          if (!Array.isArray(body.rows)) throw new HttpError(400, 'Rows are missing.')
          return rpc(db, 'dev_attendance_save', {
            p_actor: me.id,
            p_id: sheetId(body.id),
            p_version: Number(body.version),
            p_rows: body.rows,
          })
        case 'attendance_delete':
          return rpc(db, 'dev_attendance_delete', { p_actor: me.id, p_id: sheetId(body.id) })
        case 'attendance_delete_filtered': {
          const expected = Number(body.expected)
          if (!Number.isInteger(expected) || expected < 1) throw new HttpError(400, 'Nothing to delete.')
          return rpc(db, 'dev_attendance_delete_filtered', { p_actor: me.id, p_filter: filter(body.filter), p_expected: expected })
        }
        case 'attendance_release': {
          const dates = Array.isArray(body.dates) ? body.dates.map(str) : []
          if (!dates.length || !dates.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))) throw new HttpError(400, 'Choose the days to release.')
          return rpc(db, 'dev_release_days', {
            p_actor: me.id,
            p_statement: uuid(body.statement_id),
            p_dates: dates,
            p_reason: str(body.reason),
          })
        }

        // ---------------- problem reports (v2.4.2)
        case 'reports':
          return rpc(db, 'dev_reports', {
            p_filter: reportFilter(body.filter),
            p_limit: Math.min(Math.max(Number(body.limit) || 50, 1), 200),
            p_offset: Math.max(Number(body.offset) || 0, 0),
          })
        case 'report_detail': {
          const id = uuid(body.id)
          await rpc(db, 'dev_report_open', { p_id: id })
          const detail = await rpc<{ report: { screenshot_path: string | null } } | null>(db, 'dev_report_detail', { p_id: id })
          if (!detail) throw new HttpError(404, 'That report was not found.')
          // A link to the screenshot, valid for 10 minutes (the bucket is private).
          let screenshot_url: string | null = null
          if (detail.report.screenshot_path) {
            const s = await db.storage.from(REPORT_BUCKET).createSignedUrl(detail.report.screenshot_path, 600)
            screenshot_url = s.data?.signedUrl ?? null
          }
          return { ...detail, screenshot_url }
        }
        case 'report_status':
          return rpc(db, 'dev_report_set_status', { p_actor: me.id, p_id: uuid(body.id), p_status: str(body.status) })
        case 'report_reply':
          return rpc(db, 'dev_report_reply', { p_actor: me.id, p_id: uuid(body.id), p_body: str(body.body) })
        case 'report_delete': {
          const out = await rpc<{ deleted: number; screenshot_path: string | null }>(db, 'dev_report_delete', {
            p_actor: me.id,
            p_id: uuid(body.id),
          })
          // The report (and its audit entry) is gone/written; remove the screenshot file too.
          if (out.screenshot_path) await db.storage.from(REPORT_BUCKET).remove([out.screenshot_path])
          return { deleted: out.deleted }
        }

        // ---------------- users (never the developer account)
        case 'users':
          return listUsers(db)
        case 'user_create':
          return createUser(db, me, body)
        case 'user_update':
          return updateUser(db, me, body, { allowPhone: true })
        case 'user_set_active':
          return setActive(db, me, body)
        case 'user_reset_pin':
          return resetPin(db, me, body)
        case 'user_dependents': {
          const target = await getChangeable(db, body.user_id)
          return rpc(db, 'dev_dependents', { p_table: 'profiles', p_pk: target.id })
        }
        case 'user_delete':
          return deleteUser(db, me, body)

        // ---------------- own account (current PIN required)
        case 'me_change_name':
          await checkOwnPin(db, body.current_pin)
          await rpc(db, 'dev_set_developer_name', { p_full_name: validName(body.full_name) })
          return { ok: true }
        case 'me_change_pin': {
          await checkOwnPin(db, body.current_pin)
          const next = str(body.new_pin)
          if (!isValidPin(next)) {
            throw new HttpError(400, 'New PIN must be 6 digits, not all the same, and not 123456 or 654321.')
          }
          if (next !== str(body.new_pin_again)) throw new HttpError(400, "The two new PINs don't match.")
          await rpc(db, 'dev_set_pin_hash', { p_hash: await hashPin(next), p_via: 'developer dashboard' })
          return { ok: true }
        }
        default:
          throw new HttpError(400, 'Unknown action.')
      }
    })
}
