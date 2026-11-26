// When the server refuses an entry, a bill or an attendance sheet: what went wrong, and how to fix it.
import { S } from './strings'

export type RefusalKind =
  | 'attendance' // a manual entry pays a day that is in attendance
  | 'entry' // the labourer is already in another entry / bill that day
  | 'duplicate' // same road, week (or date) and section
  | 'labourer' // inactive, twice, not on the road's list
  | 'days' // a labourer without days, no labourers
  | 'details' // section, date, week, road, plan
  | 'amount' // deduction, extra work, amounts
  | 'stale' // changed by someone else / reviewed since it was opened
  | 'nothing' // an edit with no change
  | 'locked' // attendance day locked or billed
  | 'access' // no access / turned off / not allowed
  | 'other'

export interface Refusal {
  kind: RefusalKind
  /** The server's message, as written for users. */
  message: string
  /** What to do about it, in plain words. */
  fix: string
  /** The entry the message points at ("entry #12"), if any. */
  entryNo: number | null
}

// First match wins: the order matters (e.g. a locked day mentions a bill number too).
const RULES: [RegExp, RefusalKind][] = [
  [/marked present in attendance on/i, 'attendance'],
  [/open it again|changed since you opened|changed this entry while|reload|has already been reviewed|already (approved|reviewed|rejected) this entry|not found|no longer exists|already resent as/i, 'stale'],
  [/nothing has changed|nothing to save/i, 'nothing'],
  [/was locked at|can't be changed|hasn't come yet|hasn't started yet|is final/i, 'locked'],
  [/is already in (weekly|daily) entry #\d+|already billed in #\d+|is already present on/i, 'entry'],
  [/already exists|has rejected labourers/i, 'duplicate'],
  [/access has been turned off|don't have access|^only |sign in again/i, 'access'],
  [/inactive|added twice|listed twice|not on the .* list/i, 'labourer'],
  [/at least one attendance day|add at least one labourer|mark at least one|at most \d+ labourers|did not work/i, 'days'],
  [/days \(|days can't|days must|deduction|extra work|amount|₹|whole number|quantity|added day|only one day/i, 'amount'],
  [/section|week|date|road|wage plan|\bday/i, 'details'],
]

/** Turn a refusal message from the server into: kind, message and a plain "how to fix". */
export function explainRefusal(message: string): Refusal {
  const kind = RULES.find(([re]) => re.test(message))?.[1] ?? 'other'
  const no = /#(\d+)/.exec(message)
  return { kind, message, fix: S.refusal.fix[kind], entryNo: no ? Number(no[1]) : null }
}

/** A stable key for "what is about to be sent", so a refusal blocks only until something is changed. */
export function sendKey(value: unknown): string {
  return JSON.stringify(value ?? null)
}
