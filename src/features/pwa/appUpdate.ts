// The app's update system: registers the service worker, looks for a new version (/version.json) on open,
// on return to the foreground, every 30 minutes and when a new worker is waiting, and switches to it when the
// user taps "Update now". UI: UpdatePrompt (popup / banner), WhatsNew (after updating), VersionStatus.
import { useSyncExternalStore } from 'react'
import { Workbox } from 'workbox-window'
import { startUpdateChecks, type CheckReason } from './checkTriggers'
import { flushUnsavedWork, unsavedSnapshot } from './unsavedWork'
import { compareVersions, parseVersionInfo, updateStatus, type VersionInfo } from './version'

export interface UpdateState {
  /** The newest /version.json seen (null = not fetched yet, or offline). */
  server: VersionInfo | null
  available: boolean
  required: boolean
  /** The new version is downloaded on the phone and ready to switch to. */
  waiting: boolean
  checking: boolean
  /** Last successful check (ms). */
  checkedAt: number | null
  /** "Later" was tapped: no popup until the app is opened again / comes back to the foreground. */
  later: boolean
  updating: boolean
  /** Shown in the popup when "Update now" could not start (e.g. offline). */
  error: 'offline' | null
}

export const RUNNING_VERSION = __APP_VERSION__
const RELOAD_GUARD = 'rick.update.reload'
const CHUNK_GUARD = 'rick.update.chunk'
const MIN_GAP_MS = 15_000

let state: UpdateState = {
  server: null,
  available: false,
  required: false,
  waiting: false,
  checking: false,
  checkedAt: null,
  later: false,
  updating: false,
  error: null,
}
const listeners = new Set<() => void>()
let wb: Workbox | null = null
let reg: ServiceWorkerRegistration | null = null
/** A new worker already took over this page (another window updated): a plain reload finishes the update. */
let takenOver = false
let started = false
let lastCheck = 0
let inFlight: Promise<UpdateState> | null = null

function set(patch: Partial<UpdateState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export const getUpdateState = () => state

export function useAppUpdate(): UpdateState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    getUpdateState,
    getUpdateState,
  )
}

function readSession(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function writeSession(key: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, value)
  } catch {
    // Private mode: the guard just doesn't persist.
  }
}

/**
 * Reloads into the new version. Automatic reloads happen at most once in 20 seconds, so a broken deploy
 * can't loop; `byUser` (the user tapped Update now) always reloads.
 */
function reloadOnce(url?: string, byUser = false): boolean {
  const prev = Number(readSession(RELOAD_GUARD) ?? 0)
  if (!byUser && prev && Date.now() - prev < 20_000) {
    set({ updating: false })
    return false
  }
  writeSession(RELOAD_GUARD, String(Date.now()))
  if (url) window.location.replace(url)
  else window.location.reload()
  return true
}

async function fetchVersionInfo(): Promise<VersionInfo | null> {
  const ctl = new AbortController()
  const t = window.setTimeout(() => ctl.abort(), 10_000)
  try {
    const res = await fetch('/version.json', { cache: 'no-store', signal: ctl.signal, headers: { Accept: 'application/json' } })
    if (!res.ok) return null
    return parseVersionInfo(await res.json())
  } finally {
    window.clearTimeout(t)
  }
}

/**
 * Looks for a new version now. Automatic checks are skipped while offline or when one ran in the last
 * 15 seconds; a failed check is silent and never blocks the app.
 */
export function checkForUpdates(reason: CheckReason = 'manual'): Promise<UpdateState> {
  if (inFlight) return inFlight
  if (reason !== 'manual' && reason !== 'worker' && Date.now() - lastCheck < MIN_GAP_MS) return Promise.resolve(state)
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(state)
  lastCheck = Date.now()
  set({ checking: true })
  inFlight = (async () => {
    // The service worker downloads the new version in the background meanwhile.
    void reg?.update().catch(() => {})
    try {
      const server = await fetchVersionInfo()
      if (server) {
        const s = updateStatus(RUNNING_VERSION, server)
        set({ server, available: s.available || takenOver, required: s.required, checkedAt: Date.now() })
      }
    } catch {
      // Offline or the site is unreachable: try again at the next trigger.
    } finally {
      set({ checking: false })
      inFlight = null
    }
    return state
  })()
  return inFlight
}

/** "Later": hide the popup until the app is opened again or comes back to the foreground. */
export function dismissUpdate() {
  if (!state.required) set({ later: true })
}

/** More / Settings "Update now": show the popup again. */
export function showUpdate() {
  set({ later: false })
}

function waitForWaitingWorker(timeoutMs: number): Promise<ServiceWorker | null> {
  return new Promise((resolve) => {
    if (!reg) return resolve(null)
    if (reg.waiting) return resolve(reg.waiting)
    const r = reg
    const done = window.setTimeout(() => resolve(r.waiting), timeoutMs)
    const watch = (w: ServiceWorker | null) =>
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' || w.state === 'redundant') {
          window.clearTimeout(done)
          resolve(r.waiting)
        }
      })
    watch(r.installing)
    r.addEventListener('updatefound', () => watch(r.installing))
    void r.update().catch(() => {})
  })
}

/**
 * "Update now": saves open drafts, tells the waiting worker to take over and reloads once it does.
 * If no new worker is ready, the page reloads with a cache-busting address instead.
 */
export async function applyUpdate() {
  if (state.updating) return
  if (navigator.onLine === false && !state.waiting && !takenOver) {
    set({ error: 'offline' })
    return
  }
  set({ updating: true, error: null })
  flushUnsavedWork()
  if (takenOver || !reg) {
    reloadOnce(takenOver ? undefined : bustedUrl(), true)
    return
  }
  const waiting = await waitForWaitingWorker(15_000)
  if (waiting && wb) {
    // The 'controlling' listener reloads once the new worker is in charge. Safety net if it never fires:
    window.setTimeout(() => reloadOnce(undefined, true), 10_000)
    wb.messageSkipWaiting()
  } else {
    reloadOnce(bustedUrl(), true)
  }
}

function bustedUrl(): string {
  const u = new URL(window.location.href)
  u.searchParams.set('_v', state.server?.version ?? String(Date.now()))
  return u.pathname + u.search + u.hash
}

/** Starts the update system once (from PwaManager). */
export function initAppUpdate() {
  if (started || typeof window === 'undefined') return
  started = true

  // The reload finished (or the user opened a new version): the loop guard and the "?_v=" are not needed.
  const guardAt = Number(readSession(RELOAD_GUARD) ?? 0)
  if (guardAt && Date.now() - guardAt > 20_000) writeSession(RELOAD_GUARD, null)
  const url = new URL(window.location.href)
  if (url.searchParams.has('_v')) {
    url.searchParams.delete('_v')
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  }

  // A screen's code that no longer exists on the server (an old page left open across a deploy): reload once.
  window.addEventListener('vite:preloadError', (e) => {
    if (readSession(CHUNK_GUARD) === RUNNING_VERSION) return
    writeSession(CHUNK_GUARD, RUNNING_VERSION)
    e.preventDefault()
    window.location.reload()
  })

  if (!import.meta.env.DEV && 'serviceWorker' in navigator) {
    wb = new Workbox('/sw.js', { scope: '/' })
    wb.addEventListener('waiting', () => {
      set({ waiting: true })
      void checkForUpdates('worker')
    })
    wb.addEventListener('controlling', (e) => {
      if (!e.isUpdate) return
      takenOver = true
      if (state.updating) reloadOnce(undefined, true)
      else if (!unsavedSnapshot().unsaved) reloadOnce()
      else set({ available: true })
    })
    void wb.register().then(
      (r) => {
        reg = r ?? null
        if (r?.waiting) set({ waiting: true })
      },
      () => {},
    )
  }

  startUpdateChecks(
    (reason) => void checkForUpdates(reason),
    () => set({ later: false }),
    { doc: document, win: window },
  )
}

/** For the "What's new" card: is `v` newer than the version last seen on this phone? */
export const newerThanSeen = (v: string, seen: string) => compareVersions(v, seen) > 0
