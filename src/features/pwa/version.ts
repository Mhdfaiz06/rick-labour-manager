// Version numbers, the /version.json manifest and the release notes it is built from.
// Pure functions: used by the app, by vite.config.ts (at build time) and by the unit tests.

/** What /version.json holds (written at build time from package.json + release-notes.json). */
export interface VersionInfo {
  version: string
  released_at: string
  /** true = every older app must update before it can be used. */
  required: boolean
  /** Apps older than this must update (null = no minimum). */
  min_supported_version: string | null
  notes: string[]
}

export interface ReleaseNote {
  notes: string[]
  required?: boolean
  min_supported_version?: string | null
}

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/

function parts(v: string): [number, number, number] | null {
  const m = VERSION.exec(v.trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

export const isVersion = (v: unknown): v is string => typeof v === 'string' && parts(v) !== null

/** -1 / 0 / 1 like a sort comparator, comparing each number (2.4.10 > 2.4.9). Invalid versions sort lowest. */
export function compareVersions(a: string, b: string): number {
  const pa = parts(a)
  const pb = parts(b)
  if (!pa || !pb) return pa ? 1 : pb ? -1 : 0
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1
  return 0
}

export const isNewer = (candidate: string, than: string) => isVersion(candidate) && compareVersions(candidate, than) > 0

/** Is an update available for the running app, and must it be installed before the app can be used? */
export function updateStatus(running: string, server: VersionInfo | null): { available: boolean; required: boolean } {
  if (!server || !isNewer(server.version, running)) return { available: false, required: false }
  const tooOld = !!server.min_supported_version && compareVersions(running, server.min_supported_version) < 0
  return { available: true, required: server.required || tooOld }
}

/** Checks a downloaded /version.json. Anything unexpected → null (treated like "no information"). */
export function parseVersionInfo(raw: unknown): VersionInfo | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!isVersion(r.version)) return null
  const notes = Array.isArray(r.notes) ? r.notes.filter((n): n is string => typeof n === 'string' && n.trim() !== '').slice(0, 8) : []
  return {
    version: r.version,
    released_at: typeof r.released_at === 'string' ? r.released_at : '',
    required: r.required === true,
    min_supported_version: isVersion(r.min_supported_version) ? r.min_supported_version : null,
    notes,
  }
}

export const MAX_NOTES = 5
export const MAX_NOTE_LENGTH = 140

/**
 * The release notes for `version` from release-notes.json. Throws (= the build fails) when they are
 * missing or not short plain points, so a release can't go out without telling users what changed.
 */
export function releaseNoteFor(file: unknown, version: string): Required<ReleaseNote> {
  const fail = (why: string): never => {
    throw new Error(`release-notes.json: ${why}. Add release notes for ${version} before building.`)
  }
  if (!isVersion(version)) fail(`package.json version "${version}" is not like 1.2.3`)
  if (!file || typeof file !== 'object') fail('the file is not a JSON object')
  const entry = (file as Record<string, unknown>)[version]
  if (!entry || typeof entry !== 'object') fail(`there are no notes for ${version}`)
  const e = entry as Record<string, unknown>
  if (!Array.isArray(e.notes) || e.notes.length === 0) fail(`"notes" for ${version} must be a list of 1-${MAX_NOTES} points`)
  const notes = e.notes as unknown[]
  if (notes.length > MAX_NOTES) fail(`${version} has ${notes.length} notes; keep it to ${MAX_NOTES} or fewer`)
  for (const n of notes) {
    if (typeof n !== 'string' || n.trim() === '') fail(`every note for ${version} must be non-empty text`)
    if ((n as string).length > MAX_NOTE_LENGTH) fail(`a note for ${version} is longer than ${MAX_NOTE_LENGTH} characters`)
  }
  if (e.required !== undefined && typeof e.required !== 'boolean') fail(`"required" for ${version} must be true or false`)
  const min = e.min_supported_version ?? null
  if (min !== null && !isVersion(min)) fail(`"min_supported_version" for ${version} must be like 1.2.3`)
  if (min !== null && compareVersions(min as string, version) > 0) fail(`"min_supported_version" can't be newer than ${version}`)
  return { notes: (notes as string[]).map((n) => n.trim()), required: e.required === true, min_supported_version: min as string | null }
}
