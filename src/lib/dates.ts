// Business dates in Asia/Kolkata.
// Dates are plain 'YYYY-MM-DD' strings. Weeks run Monday–Saturday and are
// identified by their week-ending Saturday. Never use toISOString() for dates
// (it converts to UTC and shifts early-morning IST times to the previous day).

export const TZ = 'Asia/Kolkata'
export type ISODate = string // 'YYYY-MM-DD'

const ymdFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

function pad(n: number, w = 2): string {
  return String(n).padStart(w, '0')
}

function parts(d: ISODate): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d)
  if (!m) throw new Error(`Bad date: ${d}`)
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

/** Calendar maths on a date-only value (UTC is used only as a neutral calendar). */
function toUtcMs(d: ISODate): number {
  const [y, m, day] = parts(d)
  return Date.UTC(y, m - 1, day)
}

function fromUtcMs(ms: number): ISODate {
  const x = new Date(ms)
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`
}

export function isValidDate(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false
  return fromUtcMs(toUtcMs(d)) === d
}

/** Today's date in India for a given instant (default: now). */
export function todayIST(now: Date = new Date()): ISODate {
  return ymdFormatter.format(now) // en-CA formats as YYYY-MM-DD
}

export function addDays(d: ISODate, n: number): ISODate {
  return fromUtcMs(toUtcMs(d) + n * 86_400_000)
}

/** ISO day of week: Monday = 1 … Sunday = 7. */
export function isoDow(d: ISODate): number {
  const js = new Date(toUtcMs(d)).getUTCDay() // Sunday = 0
  return js === 0 ? 7 : js
}

export function isSaturday(d: string): boolean {
  return isValidDate(d) && isoDow(d) === 6
}

/** The Saturday ending the week that contains `d` (Sunday rolls to the next Saturday). */
export function upcomingSaturday(d: ISODate = todayIST()): ISODate {
  return addDays(d, (6 - isoDow(d) + 7) % 7)
}

/** The latest week-ending a statement may be entered for. */
export function latestAllowedWeek(now: Date = new Date()): ISODate {
  return upcomingSaturday(todayIST(now))
}

/** Most recent `count` week-ending Saturdays, newest first, starting at the upcoming one. */
export function recentSaturdays(count: number, now: Date = new Date()): ISODate[] {
  const first = latestAllowedWeek(now)
  return Array.from({ length: count }, (_, i) => addDays(first, -7 * i))
}

/** Monday…Saturday dates of the week ending `sat`. */
export function weekDates(sat: ISODate): ISODate[] {
  return Array.from({ length: 6 }, (_, i) => addDays(sat, i - 5))
}

/** First day of the month containing `d`, shifted by `offset` months; and first day of the next. */
export function monthRange(d: ISODate, offset = 0): { from: ISODate; to: ISODate } {
  const [y, m] = parts(d)
  const start = Date.UTC(y, m - 1 + offset, 1)
  const end = Date.UTC(y, m + offset, 1)
  return { from: fromUtcMs(start), to: fromUtcMs(end) }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** '2026-12-14' → '14 Dec 2026' */
export function formatDate(d: ISODate): string {
  const [y, m, day] = parts(d)
  return `${day} ${MONTHS[m - 1]} ${y}`
}

/** '2026-12-14' → '14 Dec' */
export function formatShort(d: ISODate): string {
  const [, m, day] = parts(d)
  return `${day} ${MONTHS[m - 1]}`
}

export function dayName(d: ISODate): string {
  return DAYS[isoDow(d) - 1]
}

/** '2026-11-25' → 'Wed 25 Nov' */
export function formatDay(d: ISODate): string {
  return `${dayName(d)} ${formatShort(d)}`
}

const dateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: TZ,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
})

/** Timestamp from the DB → '14 Dec 2026, 3:05 pm' in IST. */
export function formatDateTime(ts: string | Date): string {
  return dateTimeFormatter.format(typeof ts === 'string' ? new Date(ts) : ts)
}

const hourFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' })

/** Hour of day (0–23) in IST, for greetings. */
export function hourIST(now: Date = new Date()): number {
  return Number(hourFormatter.format(now))
}

// ---------------------------------------------------------------- live clock helpers (v2.2.11)

/** Greeting for an IST hour: morning 05:00–11:59, afternoon 12:00–16:59, evening 17:00–04:59. */
export function greetingFor(hour: number): 'morning' | 'afternoon' | 'evening' {
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 17) return 'afternoon'
  return 'evening'
}

const IST_OFFSET_MS = 5.5 * 3_600_000
/** Milliseconds from `now` until the next IST midnight or greeting change (05:00, 12:00, 17:00). */
export function msToNextBoundary(now: Date = new Date()): number {
  const ist = now.getTime() + IST_OFFSET_MS
  const dayStart = Math.floor(ist / 86_400_000) * 86_400_000
  const next = [5, 12, 17, 24].map((h) => dayStart + h * 3_600_000).find((t) => t > ist) as number
  return next - ist
}

/** Every date from `start` to `end` (inclusive). */
export function datesBetween(start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = []
  for (let d = start; d <= end && out.length < 31; d = addDays(d, 1)) out.push(d)
  return out
}

/** A week (period) from the server: start..end, `days` long (1–7). */
export interface Period {
  start: ISODate
  end: ISODate
  days: number
}
