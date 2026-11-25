// The billing screen's choices (plan, added days, advances, …) kept on the phone until the bill is sent,
// so an app update or a closed app doesn't lose them. One draft per bill being made or edited.
import { readJson, writeJson, writeStore } from '../../lib/storage'
import type { BillChoice } from './billing'

export interface BillDraft {
  planId: number | null
  choices: Record<string, BillChoice>
  at: number
}

export interface BillDraftKey {
  uid: string
  road: string
  periodStart: string
  periodEnd: string
  /** The bill being edited / resent (null = a new bill) and its version. */
  entryId: string | null
  entryVersion: number | null
}

const key = (k: BillDraftKey) =>
  `rick.bill.draft.${k.uid}.${k.road}.${k.periodStart}.${k.periodEnd}.${k.entryId ?? 'new'}.${k.entryVersion ?? 0}`

/** Older than 3 days: the attendance has probably changed – start fresh. */
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000

export function loadBillDraft(k: BillDraftKey): BillDraft | null {
  const d = readJson<BillDraft>(key(k))
  return d && Date.now() - d.at < MAX_AGE_MS ? d : null
}

export const saveBillDraft = (k: BillDraftKey, d: Omit<BillDraft, 'at'>) => writeJson(key(k), { ...d, at: Date.now() })

export const clearBillDraft = (k: BillDraftKey) => writeStore(key(k), null)

/** The saved choices on top of the fresh ones, only for labourers still on the bill. */
export function mergeBillChoices(fresh: Record<string, BillChoice>, saved: Record<string, BillChoice> | undefined) {
  if (!saved) return fresh
  const out = { ...fresh }
  for (const id of Object.keys(fresh)) if (saved[id]) out[id] = { ...fresh[id], ...saved[id] }
  return out
}
