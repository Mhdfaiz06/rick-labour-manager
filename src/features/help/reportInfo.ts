// Report a problem: categories, the information attached automatically, and the email version.
// Pure functions (unit-tested). Never includes PINs, tokens or keys – only what is listed in ReportInfo.
import { SUPPORT_EMAIL } from '../../lib/strings'

export type ReportCategory = 'bug' | 'data' | 'login' | 'suggestion' | 'other'

export const REPORT_CATEGORIES: { value: ReportCategory; label: string }[] = [
  { value: 'bug', label: 'Bug' },
  { value: 'data', label: 'Wrong amount or data' },
  { value: 'login', label: "Can't log in" },
  { value: 'suggestion', label: 'Suggestion' },
  { value: 'other', label: 'Other' },
]

export type ReportStatus = 'new' | 'in_progress' | 'resolved' | 'wont_fix'

/** Badge colour per status. */
export const STATUS_TONE: Record<ReportStatus, 'primary' | 'warning' | 'accent' | 'neutral'> = {
  new: 'primary',
  in_progress: 'warning',
  resolved: 'accent',
  wont_fix: 'neutral',
}

export const categoryLabel = (c: string) => REPORT_CATEGORIES.find((x) => x.value === c)?.label ?? 'Other'

export const MIN_DESCRIPTION = 10
export const MAX_DESCRIPTION = 4000

/** Shown to the user before sending and attached to the report. */
export interface ReportInfo {
  appVersion: string
  /** The screen they came from (path only). */
  page: string
  device: string
  /** IST date and time, e.g. "25 Nov 2026, 3:45 PM". */
  when: string
  user: string
}

/** "Android 14 · Chrome 131 · installed app · 390×844" – no identifiers, just enough to reproduce. */
export function describeDevice(ua: string, installed: boolean, width: number, height: number): string {
  // The first pattern that matches wins.
  const first = (rules: [RegExp, (m: RegExpExecArray) => string][], fallback: string) => {
    for (const [re, f] of rules) {
      const m = re.exec(ua)
      if (m) return f(m)
    }
    return fallback
  }
  const os = first(
    [
      [/Android ([\d.]+)/, (m) => `Android ${m[1]}`],
      [/(iPhone|iPad).*? OS (\d+)[_.](\d+)/, (m) => `${m[1]} iOS ${m[2]}.${m[3]}`],
      [/Windows NT/, () => 'Windows'],
      [/Mac OS X/, () => 'Mac'],
      [/Linux/, () => 'Linux'],
    ],
    'Unknown system',
  )
  const browser = first(
    [
      [/EdgA?\/(\d+)/, (m) => `Edge ${m[1]}`],
      [/SamsungBrowser\/(\d+)/, (m) => `Samsung Internet ${m[1]}`],
      [/(?:Chrome|CriOS)\/(\d+)/, (m) => `Chrome ${m[1]}`],
      [/Firefox\/(\d+)/, (m) => `Firefox ${m[1]}`],
      [/Version\/(\d+).*Safari/, (m) => `Safari ${m[1]}`],
    ],
    'Unknown browser',
  )
  return [os, browser, installed ? 'installed app' : 'in the browser', `${Math.round(width)}×${Math.round(height)}`].join(' · ')
}

/** The entry a report is about, when the user came from an entry's screen. */
export function entryIdFromPath(path: string): string | null {
  const m = /^\/statements\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i.exec(path)
  return m ? m[1].toLowerCase() : null
}

/** Long mail links are cut off by some phones' email apps: keep the whole link under this. */
export const MAILTO_LIMIT = 1800

export function reportSubject(category: string, version: string) {
  return `RICK Labour Manager – ${categoryLabel(category)} – v${version}`
}

/** mailto: link with the subject and the description + attached info (description shortened if needed). */
export function reportMailto(category: string, description: string, info: ReportInfo): string {
  const tail = [
    '',
    '---',
    `App version: ${info.appVersion}`,
    `Page: ${info.page || '-'}`,
    `Device: ${info.device}`,
    `Date/time (IST): ${info.when}`,
    `User: ${info.user}`,
    '',
    '(Attach screenshots to this email yourself.)',
  ].join('\n')
  const subject = encodeURIComponent(reportSubject(category, info.appVersion))
  const head = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=`
  let text = description.trim()
  const build = (t: string) => head + encodeURIComponent(t + '\n' + tail)
  if (build(text).length > MAILTO_LIMIT) {
    // Shorten the description (never the attached info) until the link fits.
    let lo = 0
    let hi = text.length
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2)
      if (build(text.slice(0, mid) + '…').length <= MAILTO_LIMIT) lo = mid
      else hi = mid - 1
    }
    text = text.slice(0, lo) + '…'
  }
  return build(text)
}

/** Scales an image down to fit `max` pixels on its longer side (never up). */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export const SCREENSHOT_MAX_BYTES = 5 * 1024 * 1024
/** Photos larger than this aren't even read (a phone screenshot is far smaller). */
export const SCREENSHOT_MAX_INPUT_BYTES = 25 * 1024 * 1024
