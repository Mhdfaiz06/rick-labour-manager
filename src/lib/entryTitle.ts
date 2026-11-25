// How an entry is named everywhere: "Daily · Mon 23 Nov 2026" or "Week ending 28 Nov 2026".
import { dayName, formatDate, formatShort } from './dates'
import { S } from './strings'

interface EntryLike {
  entry_type?: string | null
  source?: string | null
  week_ending: string
}

export const isDaily = (s: EntryLike) => s.entry_type === 'daily'

export function entryTitle(s: EntryLike, short = false): string {
  if (isDaily(s)) return S.statements.dailyTitle(`${dayName(s.week_ending)} ${short ? formatShort(s.week_ending) : formatDate(s.week_ending)}`)
  return S.home.weekEnding(short ? formatShort(s.week_ending) : formatDate(s.week_ending))
}

/** Where the edit / resend form for this entry lives. */
export const entryFormPath = (s: EntryLike) =>
  s.source === 'attendance' ? '/attendance/bill' : isDaily(s) ? '/entry/daily' : '/entry'

/** A bill made from Live attendance. */
export const isAttendanceBill = (s: EntryLike) => s.source === 'attendance'
