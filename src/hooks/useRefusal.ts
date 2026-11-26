import { useCallback, useState } from 'react'
import { explainRefusal, type Refusal } from '../lib/refusal'

/**
 * Remembers a refusal from the server for exactly what was sent (`key`). While nothing has changed the
 * send button stays greyed out (sending the same thing again would be refused again); any change to the
 * form gives a new key and frees it. `popup` is the pop-up shown right after the refusal.
 */
export function useRefusal(key: string) {
  const [state, setState] = useState<{ key: string; refusal: Refusal } | null>(null)
  const [popup, setPopup] = useState(false)
  const refusal = state && state.key === key ? state.refusal : null
  const refuse = useCallback(
    (message: string) => {
      setState({ key, refusal: explainRefusal(message) })
      setPopup(true)
    },
    [key],
  )
  return {
    /** The refusal for the form as it is now (null once anything is changed). */
    refusal,
    blocked: refusal !== null,
    popupOpen: popup && refusal !== null,
    refuse,
    closePopup: useCallback(() => setPopup(false), []),
    clear: useCallback(() => setState(null), []),
  }
}
