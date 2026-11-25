// Forms with unsaved changes tell the update system they are open, so the update popup never covers them
// (a small banner shows instead) and a required update first saves them to their draft on the phone.
import { useEffect, useRef, useSyncExternalStore } from 'react'

interface Entry {
  /** Saves the form to its draft on the phone now (forms that keep a draft). */
  flush?: () => void
  hasDraft: boolean
}

const open = new Map<symbol, Entry>()
const listeners = new Set<() => void>()
let snapshot = { unsaved: false, hasDraft: true }

function changed() {
  const all = [...open.values()]
  snapshot = { unsaved: all.length > 0, hasDraft: all.every((e) => e.hasDraft) }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const unsavedSnapshot = () => snapshot

/** Saves every open form that keeps a draft (before a required update reloads the app). */
export function flushUnsavedWork() {
  for (const e of open.values()) {
    try {
      e.flush?.()
    } catch {
      // A draft that can't be written (storage full) must not stop the update.
    }
  }
}

/**
 * Call in a form: `active` = it has changes that aren't saved on the server yet. `hasDraft` = they are
 * also kept on the phone (entry, attendance, billing); `flush` writes that draft immediately.
 */
export function useUnsavedWork(active: boolean, opts: { hasDraft: boolean; flush?: () => void }) {
  const flushRef = useRef(opts.flush)
  useEffect(() => {
    flushRef.current = opts.flush
  })
  const { hasDraft } = opts
  useEffect(() => {
    if (!active) return
    const id = Symbol('unsaved')
    open.set(id, { hasDraft, flush: () => flushRef.current?.() })
    changed()
    return () => {
      open.delete(id)
      changed()
    }
  }, [active, hasDraft])
}

export function useUnsavedSnapshot() {
  return useSyncExternalStore(subscribe, unsavedSnapshot, unsavedSnapshot)
}
