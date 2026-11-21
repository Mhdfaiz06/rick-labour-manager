// The weekly-entry draft lives on the phone (localStorage), one per user.
// It is saved on every change and removed after a successful send.
import { readJson, writeJson } from '../../lib/storage'
import { emptyDays, type Days } from '../../lib/wages'

export interface DraftLine {
  labourer_id: string
  name: string
  days: Days
  grass_days: number
  deduction: number
}

export interface Draft {
  v: 1
  road: string
  week: string
  section: string
  lines: DraftLine[]
  step: 1 | 2 | 3
  resubmissionOf: string | null
  updatedAt: number
}

const key = (userId: string) => `rick.draft.${userId}`

export function newDraft(road = '', week = ''): Draft {
  return { v: 1, road, week, section: '', lines: [], step: 1, resubmissionOf: null, updatedAt: Date.now() }
}

export function newLine(labourerId: string, name: string): DraftLine {
  return { labourer_id: labourerId, name, days: emptyDays(), grass_days: 0, deduction: 0 }
}

function isDraft(x: unknown): x is Draft {
  const d = x as Draft
  return !!d && d.v === 1 && typeof d.road === 'string' && Array.isArray(d.lines)
}

export function loadDraft(userId: string): Draft | null {
  const d = readJson<unknown>(key(userId))
  return isDraft(d) ? d : null
}

export function saveDraft(userId: string, d: Draft): boolean {
  return writeJson(key(userId), { ...d, updatedAt: Date.now() })
}

export function clearDraft(userId: string): void {
  writeJson(key(userId), null)
}

/** A draft worth offering to continue (has something typed in). */
export function hasContent(d: Draft | null): boolean {
  return !!d && (d.lines.length > 0 || d.section.trim() !== '')
}
