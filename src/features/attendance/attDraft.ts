// Unsaved attendance sheets kept on the phone, so nothing marked is lost when the network fails.
import { readJson, writeJson, writeStore } from '../../lib/storage'
import type { AttRow } from './api'

export interface AttDraft {
  road: string
  date: string
  /** Sheet version the changes were made on (null = new sheet). */
  version: number | null
  rows: AttRow[]
  /** true = the slide was done but the save didn't reach the server yet ("Not synced"). */
  pending: boolean
  at: number
}

const PREFIX = 'rick.att.draft.'
const key = (uid: string, road: string, date: string) => `${PREFIX}${uid}.${road}.${date}`

export const loadAttDraft = (uid: string, road: string, date: string) => readJson<AttDraft>(key(uid, road, date))

export function saveAttDraft(uid: string, d: Omit<AttDraft, 'at'>) {
  writeJson(key(uid, d.road, d.date), { ...d, at: Date.now() })
}

export function clearAttDraft(uid: string, road: string, date: string) {
  writeStore(key(uid, road, date), null)
}

/** Sheets marked on this phone that didn't reach the server yet. */
export function pendingAttDrafts(uid: string): AttDraft[] {
  const out: AttDraft[] = []
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i)
      if (!k?.startsWith(`${PREFIX}${uid}.`)) continue
      const d = readJson<AttDraft>(k)
      if (d?.pending) out.push(d)
    }
  } catch {
    /* storage unavailable */
  }
  return out
}
