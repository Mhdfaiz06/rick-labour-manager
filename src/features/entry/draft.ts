// The weekly-entry draft lives on the phone (localStorage), one per user.
// It is saved on every change and removed after a successful send.
import { readJson, writeJson } from '../../lib/storage'
import { emptyDays, type Days, type Extra, type Work } from '../../lib/wages'

export interface DraftLine {
  labourer_id: string
  name: string
  days: Days
  /** null = same plan as the entry. */
  planId: number | null
  work: Work
  /** Extra work outside the wage plan (v2.2.9). */
  extras: Extra[]
  deduction: number
  /** The DGM's reason, when this labourer was rejected in the entry being revised (shown, not sent). */
  rejectReason?: string | null
}

export type EntryType = 'weekly' | 'daily'

export interface Draft {
  v: 2
  /** Weekly (default) or daily (v2.2.12). Each type has its own saved draft. */
  type?: EntryType
  road: string
  /** Weekly: the week-ending date. Daily: the work date. */
  week: string
  section: string
  /** null = the default plan. */
  planId: number | null
  lines: DraftLine[]
  step: 1 | 2 | 3
  resubmissionOf: string | null
  /** Editing my pending entry (v2.2.5): its id and the version I opened. */
  editOf?: string | null
  editVersion?: number | null
  updatedAt: number
}

const key = (userId: string, type: EntryType = 'weekly') =>
  type === 'daily' ? `rick.draft.daily.${userId}` : `rick.draft.${userId}`

export function newDraft(road = '', week = '', type: EntryType = 'weekly'): Draft {
  return {
    v: 2,
    type,
    road,
    week,
    section: '',
    planId: null,
    lines: [],
    step: 1,
    resubmissionOf: null,
    editOf: null,
    editVersion: null,
    updatedAt: Date.now(),
  }
}

export function newLine(labourerId: string, name: string): DraftLine {
  return { labourer_id: labourerId, name, days: emptyDays(), planId: null, work: {}, extras: [], deduction: 0 }
}

interface DraftV1 {
  v: 1
  road: string
  week: string
  section: string
  lines: { labourer_id: string; name: string; days: Days; grass_days: number; deduction: number }[]
  step: 1 | 2 | 3
  resubmissionOf: string | null
  updatedAt: number
}

/** Drafts saved by the app before wage plans (v2.2.2): grass days become GC work days. */
export function upgradeDraft(x: unknown): Draft | null {
  const d = x as Draft | DraftV1
  if (!d || typeof d.road !== 'string' || !Array.isArray(d.lines)) return null
  // Drafts saved before extra work (v2.2.9) have no extras.
  if (d.v === 2)
    return {
      ...d,
      lines: d.lines.map((l) => ({ ...l, days: { ...emptyDays(), ...l.days }, extras: l.extras ?? [] })),
    }
  if (d.v !== 1) return null
  return {
    ...d,
    v: 2,
    planId: null,
    lines: d.lines.map((l) => ({
      labourer_id: l.labourer_id,
      name: l.name,
      days: { ...emptyDays(), ...l.days },
      planId: null,
      work: (l.grass_days ? { GC: l.grass_days } : {}) as Work,
      extras: [],
      deduction: l.deduction,
    })),
  }
}

export function loadDraft(userId: string, type: EntryType = 'weekly'): Draft | null {
  const d = upgradeDraft(readJson<unknown>(key(userId, type)))
  return d ? { ...d, type } : null
}

export function saveDraft(userId: string, d: Draft): boolean {
  return writeJson(key(userId, d.type ?? 'weekly'), { ...d, updatedAt: Date.now() })
}

export function clearDraft(userId: string, type: EntryType = 'weekly'): void {
  writeJson(key(userId, type), null)
}

/** A draft worth offering to continue (has something typed in). */
export function hasContent(d: Draft | null): boolean {
  return !!d && (d.lines.length > 0 || d.section.trim() !== '')
}
