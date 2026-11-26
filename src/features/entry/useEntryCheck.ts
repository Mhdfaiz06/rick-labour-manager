import { useEffect, useState } from 'react'
import type { WagePlan } from '../../lib/plans'
import { sendKey } from '../../lib/refusal'
import { buildPayload, checkEntry, type Clash, type EntryCheck } from './api'
import type { Draft } from './draft'

export interface EntryCheckState {
  /** True while the server is checking the current draft. */
  checking: boolean
  /** The server's answer for the draft exactly as it is now (null: not checked / not checkable). */
  result: EntryCheck | null
  clashes: Clash[]
  /** Clashes from the last answer received (kept while a new check runs, so marks don't flicker). */
  lastClashes: Clash[]
}

const WAIT_MS = 600

/**
 * Asks the server (a dry run of the real send) whether the draft would be accepted, a moment after each
 * change. Only once the labourers step is reached, with a road, a date and at least one labourer.
 * A network problem just means "not checked" – the real send still checks everything.
 */
export function useEntryCheck(draft: Draft, plans: WagePlan[] | null, enabled: boolean): EntryCheckState {
  const can = enabled && !!plans && draft.step >= 2 && !!draft.road && !!draft.week && draft.lines.length > 0
  const key = can && plans ? sendKey([buildPayload(draft, plans), draft.editOf, draft.editVersion]) : ''
  // The last answer and the draft it was for (result null: could not be checked).
  const [state, setState] = useState<{ key: string; result: EntryCheck | null } | null>(null)
  const [lastClashes, setLastClashes] = useState<Clash[]>([])

  useEffect(() => {
    if (!key || !plans) return
    let cancelled = false
    const t = window.setTimeout(() => {
      checkEntry(draft, plans).then(
        (result) => {
          if (cancelled) return
          setState({ key, result })
          setLastClashes(result.clashes)
        },
        // Not checked (offline, server busy): leave it to the real send.
        () => !cancelled && setState({ key, result: null }),
      )
    }, WAIT_MS)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key covers everything that is sent
  }, [key])

  const done = !!state && state.key === key
  const result = done ? state.result : null
  return { checking: !!key && !done, result, clashes: result?.clashes ?? [], lastClashes }
}
