import { supabase } from '../../lib/supabase'
import type { Statement, StatementLine, Status, StatementEdit } from '../../lib/database.types'
import { notifyStatementsChanged } from '../../lib/events'

export interface StatementFilters {
  road: string // '' = all accessible
  status: Status | ''
  /** '' = both, 'daily' or 'weekly'. */
  type?: '' | 'daily' | 'weekly'
  from: string // week_ending >= (inclusive), '' = no limit
  to: string // week_ending < (exclusive), '' = no limit
  q: string
}

export const PAGE_SIZE = 30

function applyFilters<T extends { eq: (c: string, v: string) => T; gte: (c: string, v: string) => T; lt: (c: string, v: string) => T; or: (f: string) => T }>(
  query: T,
  f: StatementFilters,
): T {
  let q = query
  if (f.road) q = q.eq('road_code', f.road)
  if (f.status) q = q.eq('status', f.status)
  if (f.type) q = q.eq('entry_type', f.type)
  if (f.from) q = q.gte('week_ending', f.from)
  if (f.to) q = q.lt('week_ending', f.to)
  // Characters that would break the PostgREST `or` syntax are dropped.
  const needle = f.q.trim().replace(/[,()*%\\]/g, ' ').trim()
  if (needle) q = q.or(`section.ilike.*${needle}*,supervisor_name.ilike.*${needle}*`)
  return q
}

export async function listStatements(f: StatementFilters, page: number): Promise<{ rows: Statement[]; total: number }> {
  const from = page * PAGE_SIZE
  const query = applyFilters(supabase.from('statements').select('*', { count: 'exact' }), f)
    .order('week_ending', { ascending: false })
    .order('created_at', { ascending: false })
    .range(from, from + PAGE_SIZE - 1)
  const { data, error, count } = await query
  if (error) throw error
  return { rows: data, total: count ?? data.length }
}

/** Every matching statement (for CSV export). */
export async function listAllStatements(f: StatementFilters): Promise<Statement[]> {
  const out: Statement[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await applyFilters(supabase.from('statements').select('*'), f)
      .order('week_ending', { ascending: false })
      .order('road_code')
      .range(from, from + 999)
    if (error) throw error
    out.push(...data)
    if (data.length < 1000) return out
  }
}

export async function linesFor(statementIds: string[]): Promise<StatementLine[]> {
  const out: StatementLine[] = []
  for (let i = 0; i < statementIds.length; i += 100) {
    const { data, error } = await supabase
      .from('statement_lines')
      .select('*')
      .in('statement_id', statementIds.slice(i, i + 100))
      .order('position')
    if (error) throw error
    out.push(...data)
  }
  return out
}

export interface StatementDetail {
  statement: Statement
  lines: StatementLine[]
  /** The entry this one was resent from (rejected) – null if none. */
  original: Pick<Statement, 'id' | 'entry_no' | 'status' | 'review_note'> | null
  /** The entry made from this one by "Edit & resend" – null if none. */
  resentAs: Pick<Statement, 'id' | 'entry_no' | 'status'> | null
  edits: StatementEdit[]
}

export async function getStatement(id: string): Promise<StatementDetail | null> {
  const { data: statement, error } = await supabase.from('statements').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!statement) return null
  const [lines, resent, edits, original] = await Promise.all([
    linesFor([id]),
    supabase.from('statements').select('id, entry_no, status').eq('resubmission_of', id).order('created_at', { ascending: false }).limit(1),
    supabase.from('statement_edits').select('*').eq('statement_id', id).order('at'),
    statement.resubmission_of
      ? supabase.from('statements').select('id, entry_no, status, review_note').eq('id', statement.resubmission_of).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  if (resent.error) throw resent.error
  if (edits.error) throw edits.error
  if (original.error) throw original.error
  return { statement, lines, resentAs: resent.data[0] ?? null, edits: edits.data, original: original.data }
}

export interface LabourerRejection {
  lineId: string
  reason: string
}

/**
 * `version` = the version the DGM is looking at; the database refuses if the entry changed since.
 * Approving with `rejected` labourers makes the entry "Labour rejected".
 */
export async function reviewStatement(
  id: string,
  decision: 'approved' | 'rejected',
  note: string,
  version?: number,
  rejected: LabourerRejection[] = [],
): Promise<void> {
  const { error } = await supabase.rpc('review_statement', {
    p_id: id,
    p_decision: decision,
    p_note: note.trim() || undefined,
    p_version: version,
    p_rejected: rejected.length ? rejected.map((r) => ({ line_id: r.lineId, reason: r.reason })) : undefined,
  })
  if (error) throw error
  notifyStatementsChanged()
}
