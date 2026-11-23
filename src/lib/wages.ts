// Live wage PREVIEW. Mirrors the database function line_compute() exactly;
// the database recomputes everything on submit and is the source of truth.
//
// Pay = basic rate × days present + Σ (work rate × work days) + extra work − deduction.
// Each work type's days can't be more than the days present.
import type { PlanSnapshot } from './plans'

/** Weekday keys in ISO order (Monday first). A week shows them in the order of its own dates. */
export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type DayKey = (typeof DAY_KEYS)[number]
export type Days = Record<DayKey, boolean>
/** Days per work code, e.g. { GC: 2, WD: 1 }. */
export type Work = Record<string, number>

export const MAX_LABOURERS = 10

/** Extra work outside the wage plan: name, description and amount required; quantity optional. */
export interface Extra {
  name: string
  description: string
  qty: number | null
  amount: number
}

export const MAX_EXTRAS = 10

export interface LineInput {
  days: Days
  work: Work
  extras?: Extra[]
  deduction: number
}

export type BreakdownItem =
  | { kind: 'basic' | 'work'; code: string; name: string; qty: number; rate: number; amount: number }
  | { kind: 'extra'; name: string; description: string; qty: number | null; amount: number }

export interface LineResult {
  days: number
  basic: number
  /** Everything above the basic wage from the plan (all work types). */
  allowance: number
  /** Extra work outside the plan. */
  extra: number
  gross: number
  net: number
  breakdown: BreakdownItem[]
}

export interface Totals {
  labourers: number
  days: number
  basic: number
  allowance: number
  extra: number
  deduction: number
  net: number
}

export function emptyDays(): Days {
  return { mon: false, tue: false, wed: false, thu: false, fri: false, sat: false, sun: false }
}

/** All days ticked (or only `keys`, e.g. the days of a short changeover week). */
export function allDays(keys: readonly DayKey[] = DAY_KEYS): Days {
  const d = emptyDays()
  for (const k of keys) d[k] = true
  return d
}

/** A daily entry: present on that one day. */
export function dailyDays(date: string): Days {
  const d = emptyDays()
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) d[dayKeyOf(date)] = true
  return d
}

/** The weekday key of a 'YYYY-MM-DD' date (calendar maths, timezone-free). */
export function dayKeyOf(date: string): DayKey {
  const [y, m, d] = date.split('-').map(Number)
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay() // Sunday = 0
  return DAY_KEYS[(js + 6) % 7]
}

export function countDays(d: Days): number {
  return DAY_KEYS.reduce((n, k) => n + (d[k] ? 1 : 0), 0)
}

/** Only the work types that are in the plan, and only non-zero days (what is sent). */
export function cleanWork(work: Work, plan: PlanSnapshot): Work {
  const out: Work = {}
  for (const c of plan.components) {
    if (c.kind === 'work' && (work[c.code] ?? 0) !== 0) out[c.code] = work[c.code]
  }
  return out
}

export function computeLine(line: LineInput, plan: PlanSnapshot): LineResult {
  const days = countDays(line.days)
  const breakdown: BreakdownItem[] = []
  let basic = 0
  let allowance = 0
  for (const c of plan.components) {
    if (c.kind === 'basic') {
      basic = days * c.rate
      breakdown.push({ kind: 'basic', code: c.code, name: c.name, qty: days, rate: c.rate, amount: basic })
    } else {
      const qty = line.work[c.code] ?? 0
      if (qty > 0) {
        allowance += qty * c.rate
        breakdown.push({ kind: 'work', code: c.code, name: c.name, qty, rate: c.rate, amount: qty * c.rate })
      }
    }
  }
  let extra = 0
  for (const e of line.extras ?? []) {
    extra += e.amount
    breakdown.push({ kind: 'extra', name: e.name.trim(), description: e.description.trim(), qty: e.qty, amount: e.amount })
  }
  const gross = basic + allowance + extra
  return { days, basic, allowance, extra, gross, net: gross - line.deduction, breakdown }
}

export function computeTotals(lines: { line: LineInput; plan: PlanSnapshot }[]): Totals {
  const t: Totals = { labourers: lines.length, days: 0, basic: 0, allowance: 0, extra: 0, deduction: 0, net: 0 }
  for (const { line, plan } of lines) {
    const r = computeLine(line, plan)
    t.days += r.days
    t.basic += r.basic
    t.allowance += r.allowance
    t.extra += r.extra
    t.deduction += line.deduction
    t.net += r.net
  }
  return t
}

/** Plain-English problems with one line, matching the database rules. */
export function lineProblems(name: string, line: LineInput, plan: PlanSnapshot): string[] {
  const r = computeLine(line, plan)
  const out: string[] = []
  if (r.days === 0) out.push(`${name}: tick at least one day, or remove them.`)
  for (const c of plan.components) {
    if (c.kind !== 'work') continue
    const qty = line.work[c.code] ?? 0
    if (!Number.isInteger(qty) || qty < 0) {
      out.push(`${name}: ${c.name.toLowerCase()} days must be 0 or more.`)
    } else if (qty > r.days) {
      out.push(`${name}: ${c.name.toLowerCase()} days (${qty}) can't be more than attendance days (${r.days}).`)
    }
  }
  const extras = line.extras ?? []
  if (extras.length > MAX_EXTRAS) out.push(`${name}: at most ${MAX_EXTRAS} extra work items.`)
  for (const e of extras) {
    const n = e.name.trim()
    if (n.length < 1 || n.length > 60) out.push(`${name}: each extra work needs a name (up to 60 letters).`)
    else if (e.description.trim().length < 1 || e.description.trim().length > 200)
      out.push(`${name}: extra work "${n}" needs a short description (up to 200 letters).`)
    else if (!Number.isInteger(e.amount) || e.amount < 1 || e.amount > 100000)
      out.push(`${name}: extra work "${n}": enter an amount between ₹1 and ₹1,00,000.`)
    else if (e.qty !== null && (e.qty < 0 || e.qty > 999))
      out.push(`${name}: extra work "${n}": quantity must be between 0 and 999.`)
  }
  if (!Number.isInteger(line.deduction) || line.deduction < 0) {
    out.push(`${name}: deduction must be a whole number of rupees.`)
  } else if (line.deduction > r.gross) {
    out.push(`${name}: deduction (₹${line.deduction}) can't be more than their earnings (₹${r.gross}).`)
  }
  return out
}
