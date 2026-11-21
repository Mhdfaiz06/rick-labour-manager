import { supabase } from '../../lib/supabase'
import { DAY_KEYS, emptyDays, type Days } from '../../lib/wages'
import type { Draft, DraftLine } from './draft'
import { notifyStatementsChanged } from '../../lib/events'

/** Send for approval. The database recomputes every amount; only inputs are sent. */
export async function submitStatement(d: Draft): Promise<string> {
  const payload = {
    road_code: d.road,
    week_ending: d.week,
    section: d.section.trim(),
    resubmission_of: d.resubmissionOf,
    lines: d.lines.map((l) => ({
      labourer_id: l.labourer_id,
      days: l.days,
      grass_days: l.grass_days,
      deduction: l.deduction,
    })),
  }
  const { data, error } = await supabase.rpc('submit_statement', { p: payload })
  if (error) throw error
  notifyStatementsChanged()
  return data
}

type LineRow = {
  labourer_id: string
  labourer_name: string
  grass_days: number
  deduction: number
} & Days

function toDraftLine(r: LineRow, keepAmounts: boolean): DraftLine {
  const days = Object.fromEntries(DAY_KEYS.map((k) => [k, r[k]])) as Days
  return {
    labourer_id: r.labourer_id,
    name: r.labourer_name,
    days: keepAmounts ? days : emptyDays(),
    grass_days: keepAmounts ? r.grass_days : 0,
    deduction: keepAmounts ? r.deduction : 0,
  }
}

const LINE_COLS = 'labourer_id, labourer_name, mon, tue, wed, thu, fri, sat, grass_days, deduction, position'

/**
 * Labourers from my most recent statement on this road — same section if there is one,
 * otherwise any section. Copies WHO worked only; days, grass days and deductions start empty
 * (copied attendance would be too easy to send unchanged by mistake).
 */
export async function lastWeekLines(userId: string, road: string, section: string): Promise<DraftLine[]> {
  const { data, error } = await supabase
    .from('statements')
    .select('id, section, week_ending')
    .eq('submitted_by', userId)
    .eq('road_code', road)
    .order('week_ending', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) throw error
  const want = section.trim().toLowerCase()
  const pick = data.find((s) => s.section.trim().toLowerCase() === want) ?? data[0]
  if (!pick) return []
  const { data: lines, error: e2 } = await supabase
    .from('statement_lines')
    .select(LINE_COLS)
    .eq('statement_id', pick.id)
    .order('position')
  if (e2) throw e2
  return lines.map((l) => toDraftLine(l, false))
}

/** Build a draft from my rejected statement ("Fix and resend"). */
export async function draftFromRejected(statementId: string): Promise<Omit<Draft, 'v' | 'updatedAt' | 'step'>> {
  const { data: s, error } = await supabase.from('statements').select('*').eq('id', statementId).single()
  if (error) throw error
  const { data: lines, error: e2 } = await supabase
    .from('statement_lines')
    .select(LINE_COLS)
    .eq('statement_id', statementId)
    .order('position')
  if (e2) throw e2
  return {
    road: s.road_code,
    week: s.week_ending,
    section: s.section,
    lines: lines.map((l) => toDraftLine(l, true)),
    resubmissionOf: s.id,
  }
}
