// Guided tour: remembered per user on this device, and can be started again from the menu.
import { readStore, writeStore } from '../../lib/storage'

const doneKey = (userId: string) => `rick.tourDone.${userId}`
const EVENT = 'rick:start-tour'

export const tourDone = (userId: string): boolean => readStore(doneKey(userId)) === '1'
export function markTourDone(userId: string): void {
  writeStore(doneKey(userId), '1')
}

/** Ask the app shell to (re)start the tour, e.g. from More → Tutorial. */
export function requestTour(): void {
  window.dispatchEvent(new Event(EVENT))
}

export function onTourRequested(fn: () => void): () => void {
  window.addEventListener(EVENT, fn)
  return () => window.removeEventListener(EVENT, fn)
}
