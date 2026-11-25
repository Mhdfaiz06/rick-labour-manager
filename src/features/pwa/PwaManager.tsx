import { useEffect } from 'react'
import { initAppUpdate } from './appUpdate'
import { UpdatePrompt } from './UpdatePrompt'

/**
 * Starts the service worker and the automatic update checks (see appUpdate.ts) and shows the
 * "Update available" popup – also on the sign-in screen, so a required update can't be missed.
 */
export function PwaManager() {
  useEffect(() => {
    initAppUpdate()
  }, [])
  return <UpdatePrompt />
}
