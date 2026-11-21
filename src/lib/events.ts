// Tiny app-wide signal: "statements changed" (sent / approved / rejected),
// so things like the pending badge refresh without a page change.
const EVENT = 'rick:statements-changed'

export function notifyStatementsChanged(): void {
  window.dispatchEvent(new Event(EVENT))
}

export function onStatementsChanged(cb: () => void): () => void {
  window.addEventListener(EVENT, cb)
  return () => window.removeEventListener(EVENT, cb)
}
