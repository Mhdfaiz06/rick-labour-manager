// When the app looks for a new version: on open, when it comes back to the foreground, every 30 minutes
// while it is open and visible, and when the phone gets back online. Kept apart from the browser APIs so
// the unit tests can drive it with fake events and timers.

export type CheckReason = 'open' | 'foreground' | 'interval' | 'online' | 'worker' | 'manual'

export const CHECK_INTERVAL_MS = 30 * 60 * 1000

interface Env {
  doc: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>
  win: Pick<Window, 'addEventListener' | 'removeEventListener' | 'setInterval' | 'clearInterval'>
}

/**
 * Starts the checks. `onForeground` runs (before the check) each time the app comes back into view: it is
 * how "Later" lasts only until the app is opened again. Returns a function that stops everything.
 */
export function startUpdateChecks(
  check: (reason: CheckReason) => void,
  onForeground: () => void,
  { doc, win }: Env,
  intervalMs = CHECK_INTERVAL_MS,
): () => void {
  const visible = () => doc.visibilityState === 'visible'
  const onVisibility = () => {
    if (!visible()) return
    onForeground()
    check('foreground')
  }
  const onOnline = () => check('online')
  doc.addEventListener('visibilitychange', onVisibility)
  win.addEventListener('online', onOnline)
  const timer = win.setInterval(() => {
    if (visible()) check('interval')
  }, intervalMs)
  check('open')
  return () => {
    doc.removeEventListener('visibilitychange', onVisibility)
    win.removeEventListener('online', onOnline)
    win.clearInterval(timer)
  }
}

/** What the update UI shows, from the update state and any unsaved form on screen. */
export type PromptMode = 'none' | 'popup' | 'banner' | 'required' | 'required-banner'

export function promptMode(s: {
  available: boolean
  required: boolean
  later: boolean
  /** A form with unsaved changes is open. */
  unsaved: boolean
  /** Every open unsaved form keeps a draft on the phone (so a required update can go ahead). */
  unsavedHasDraft: boolean
}): PromptMode {
  if (!s.available) return 'none'
  if (s.required) return s.unsaved && !s.unsavedHasDraft ? 'required-banner' : 'required'
  if (s.unsaved) return 'banner'
  return s.later ? 'none' : 'popup'
}
