// "What's new" after an update: shown once per version, on the first open of that version.
import { readStore, writeStore } from '../../lib/storage'
import { compareVersions } from './version'

const SEEN_KEY = 'rick.version.seen'
/** Written by apps before 2.4.0 (build stamp): its presence means this phone is upgrading, not new. */
const LEGACY_KEY = 'rick.build'

/** Show the card? `seen` = last version opened on this phone; `upgraded` = an app before 2.4.0 ran here. */
export function shouldShowWhatsNew(current: string, seen: string | null, upgraded: boolean): boolean {
  if (seen) return compareVersions(current, seen) > 0
  return upgraded
}

let decided: boolean | null = null

/** Decides once per app start and remembers the version, so the card can't show twice. */
export function takeWhatsNew(current: string): boolean {
  if (decided !== null) return decided
  const show = shouldShowWhatsNew(current, readStore(SEEN_KEY), readStore(LEGACY_KEY) !== null)
  const seen = readStore(SEEN_KEY)
  if (!seen || compareVersions(current, seen) > 0) writeStore(SEEN_KEY, current)
  decided = show
  return show
}
