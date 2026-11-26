import { supabase } from '../../lib/supabase'
import { cleanWork, DAY_KEYS, emptyDays, type Days, type Extra, type Work } from '../../lib/wages'
import type { WagePlan } from '../../lib/plans'
import type { Json } from '../../lib/database.types'
import type { Draft, DraftLine } from './draft'
import { entryPlan, linePlan } from './planChoice'
import { notifyStatementsChanged } from '../../lib/events'

/** What is sent: inputs only (the database recomputes every amount from the plan copies). */
export function buildPayload(d: Draft, plans: WagePlan[]) {
  const entry = entryPlan(d, plans)
  const daily = d.type === 'daily'
  return {
    entry_type: daily ? 'daily' : 'weekly',
    road_code: d.road,
    // Daily: the work date (the server ticks that day for everyone). Weekly: the week-ending date.
    ...(daily ? { work_date: d.week } : { week_ending: d.week }),
    section: d.section.trim(),
    plan_id: entry?.id ?? null,
    resubmission_of: d.resubmissionOf,
    lines: d.lines.map((l) => {
      const plan = linePlan(l, entry, plans)
      return {
        labourer_id: l.labourer_id,
        ...(daily ? {} : { days: l.days }),
        plan_id: l.planId !== null && l.planId !== entry?.id ? l.planId : null,
        work: plan ? cleanWork(l.work, plan) : l.work,
        extras: l.extras.map((e) => ({
          name: e.name.trim(),
          description: e.description.trim(),
          ...(daily ? {} : { qty: e.qty }),
          amount: e.amount,
        })),
        deduction: l.deduction,
      }
    }),
  }
}

/** Send for approval. */
export async function submitStatement(d: Draft, plans: WagePlan[]): Promise<string> {
  const { data, error } = await supabase.rpc('submit_statement', { p: buildPayload(d, plans) as unknown as Json })
  if (error) throw error
  notifyStatementsChanged()
  return data
}

/** A labourer-day in the draft that is already paid elsewhere. */
export interface Clash {
  labourer_id: string
  labourer_name: string
  date: string
  day: string
  kind: 'attendance' | 'entry'
  road: string
  entry_no: number | null
  entry_type: string | null
  source: string | null
  entry_id: string | null
}

export interface EntryCheck {
  ok: boolean
  code?: string
  message?: string
  clashes: Clash[]
}

/** Would the server accept this entry (new, or my pending one being edited)? Nothing is saved. */
export async function checkEntry(d: Draft, plans: WagePlan[]): Promise<EntryCheck> {
  const p = buildPayload(d, plans)
  const { data, error } = await supabase.rpc('check_entry', {
    p: (d.editOf ? { ...p, resubmission_of: undefined } : p) as unknown as Json,
    ...(d.editOf ? { p_edit: d.editOf, p_version: d.editVersion ?? 0 } : {}),
  })
  if (error) throw error
  const r = data as unknown as EntryCheck
  return { ...r, clashes: Array.isArray(r.clashes) ? r.clashes : [] }
}

type LineRow = {
  labourer_id: string
  labourer_name: string
  deduction: number
  plan_id: number | null
  plan_overridden: boolean
  work: Json
  rejected: boolean
  reject_reason: string | null
  extras: Json
} & Days

function toDraftLine(r: LineRow, keepAmounts: boolean): DraftLine {
  const days = Object.fromEntries(DAY_KEYS.map((k) => [k, r[k]])) as Days
  return {
    labourer_id: r.labourer_id,
    name: r.labourer_name,
    days: keepAmounts ? days : emptyDays(),
    planId: keepAmounts && r.plan_overridden ? r.plan_id : null,
    work: keepAmounts && r.work && typeof r.work === 'object' && !Array.isArray(r.work) ? (r.work as Work) : {},
    deduction: keepAmounts ? r.deduction : 0,
    extras: keepAmounts && Array.isArray(r.extras) ? (r.extras as unknown as Extra[]) : [],
    rejectReason: keepAmounts && r.rejected ? r.reject_reason : null,
  }
}

const LINE_COLS =
  'labourer_id, labourer_name, mon, tue, wed, thu, fri, sat, sun, deduction, plan_id, plan_overridden, work, extras, rejected, reject_reason, position'

/**
 * Labourers from my most recent statement on this road — same section if there is one,
 * otherwise any section. Copies WHO worked only; days, work days and deductions start empty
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

/** Save changes to my pending entry. Fails with a clear message if it was reviewed or changed meanwhile. */
export async function saveEdit(d: Draft, plans: WagePlan[]): Promise<string> {
  if (!d.editOf || d.editVersion == null) throw new Error('Nothing to save.')
  const p = buildPayload(d, plans)
  const { error } = await supabase.rpc('update_statement', {
    p_id: d.editOf,
    p_version: d.editVersion,
    p: { ...p, resubmission_of: undefined } as unknown as Json,
  })
  if (error) throw error
  notifyStatementsChanged()
  return d.editOf
}

/**
 * Build a draft from one of my statements: a rejected one ("Fix and resend": a new entry linked to it)
 * or a pending one ("Edit": saves over it, with a version check).
 */
export async function draftFromStatement(
  statementId: string,
  mode: 'resend' | 'edit',
): Promise<Omit<Draft, 'v' | 'updatedAt' | 'step'>> {
  const { data: s, error } = await supabase.from('statements').select('*').eq('id', statementId).single()
  if (error) throw error
  const { data: lines, error: e2 } = await supabase
    .from('statement_lines')
    .select(LINE_COLS)
    .eq('statement_id', statementId)
    .order('position')
  if (e2) throw e2
  return {
    type: s.entry_type === 'daily' ? 'daily' : 'weekly',
    road: s.road_code,
    week: s.week_ending,
    section: s.section,
    planId: s.plan_id,
    lines: lines.map((l) => toDraftLine(l, true)),
    resubmissionOf: mode === 'resend' ? s.id : null,
    editOf: mode === 'edit' ? s.id : null,
    editVersion: mode === 'edit' ? s.version : null,
  }
}
