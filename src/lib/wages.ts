// Live wage PREVIEW. Mirrors the database trigger (tg_line_compute) exactly;
// the database recomputes everything on submit and is the source of truth.

export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
export type DayKey = (typeof DAY_KEYS)[number]
export type Days = Record<DayKey, boolean>

export const MAX_LABOURERS = 10

export interface Rates {
  basic_rate: number
  grass_rate: number
}

export interface LineInput {
  days: Days
  grass_days: number
  deduction: number
}

export interface LineResult {
  days: number
  basic: number
  allowance: number
  gross: number
  net: number
}

export interface Totals {
  labourers: number
  days: number
  grass_days: number
  basic: number
  allowance: number
  deduction: number
  net: number
}

export function emptyDays(): Days {
  return { mon: false, tue: false, wed: false, thu: false, fri: false, sat: false }
}

export function allDays(): Days {
  return { mon: true, tue: true, wed: true, thu: true, fri: true, sat: true }
}

export function countDays(d: Days): number {
  return DAY_KEYS.reduce((n, k) => n + (d[k] ? 1 : 0), 0)
}

export function computeLine(line: LineInput, rates: Rates): LineResult {
  const days = countDays(line.days)
  const basic = days * rates.basic_rate
  const allowance = line.grass_days * rates.grass_rate
  const gross = basic + allowance
  return { days, basic, allowance, gross, net: gross - line.deduction }
}

export function computeTotals(lines: LineInput[], rates: Rates): Totals {
  const t: Totals = { labourers: lines.length, days: 0, grass_days: 0, basic: 0, allowance: 0, deduction: 0, net: 0 }
  for (const l of lines) {
    const r = computeLine(l, rates)
    t.days += r.days
    t.grass_days += l.grass_days
    t.basic += r.basic
    t.allowance += r.allowance
    t.deduction += l.deduction
    t.net += r.net
  }
  return t
}

/** Plain-English problems with one line, matching the database rules. */
export function lineProblems(name: string, line: LineInput, rates: Rates): string[] {
  const r = computeLine(line, rates)
  const out: string[] = []
  if (r.days === 0) out.push(`${name}: tick at least one day, or remove them.`)
  if (!Number.isInteger(line.grass_days) || line.grass_days < 0) {
    out.push(`${name}: grass-cutting days must be 0 or more.`)
  } else if (line.grass_days > r.days) {
    out.push(`${name}: grass-cutting days (${line.grass_days}) can't be more than attendance days (${r.days}).`)
  }
  if (!Number.isInteger(line.deduction) || line.deduction < 0) {
    out.push(`${name}: deduction must be a whole number of rupees.`)
  } else if (line.deduction > r.gross) {
    out.push(`${name}: deduction (₹${line.deduction}) can't be more than their earnings (₹${r.gross}).`)
  }
  return out
}
