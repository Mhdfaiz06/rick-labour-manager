import { describe, expect, it } from 'vitest'
import { allProblems, labourerProblems, weekSiteProblems } from './validation'
import { newDraft, newLine, upgradeDraft, type Draft } from './draft'
import { entryPlan, isOverridden, linePlan } from './planChoice'
import { allDays } from '../../lib/wages'
import type { WagePlan } from '../../lib/plans'

const base = { version: 1, description: null, custom_name: null, updated_at: '', used: false }
const plans: WagePlan[] = [
  {
    ...base,
    id: 1,
    name: 'BW:850; GC:150',
    auto_name: 'BW:850; GC:150',
    active: true,
    is_default: true,
    components: [
      { kind: 'basic', code: 'BW', name: 'Basic wage', rate: 850 },
      { kind: 'work', code: 'GC', name: 'Grass cutting', rate: 150 },
    ],
  },
  {
    ...base,
    id: 2,
    name: 'High',
    auto_name: 'BW:1000',
    active: true,
    is_default: false,
    components: [{ kind: 'basic', code: 'BW', name: 'Basic wage', rate: 1000 }],
  },
]

function draft(over: Partial<Draft> = {}): Draft {
  return { ...newDraft('KK', '2026-12-12'), section: 'Ch 1+000', ...over }
}

describe('week & site', () => {
  it('ok', () => expect(weekSiteProblems(draft(), '2026-12-19', plans)).toEqual([]))
  it('needs road, a week and section', () => {
    expect(weekSiteProblems(draft({ road: '', week: 'rubbish', section: ' ' }), '2026-12-19')).toHaveLength(3)
  })
  it('the week must be one the server offers', () => {
    const periods = [{ start: '2026-12-13', end: '2026-12-19', days: 7 }]
    expect(weekSiteProblems(draft({ week: '2026-12-11' }), '2026-12-19', null, periods)).toHaveLength(1)
    expect(weekSiteProblems(draft({ week: '2026-12-19' }), '2026-12-19', null, periods)).toEqual([])
  })
  it('blocks future weeks', () => {
    expect(weekSiteProblems(draft({ week: '2026-12-26' }), '2026-12-19')).toEqual([
      "You can't enter a week that hasn't started yet.",
    ])
  })
  it('a plan that is no longer available is flagged', () => {
    expect(weekSiteProblems(draft({ planId: 99 }), '2026-12-19', plans)).toHaveLength(1)
  })
})

describe('labourers', () => {
  it('needs at least one', () => {
    expect(labourerProblems(draft(), plans)).toEqual(['Add at least one labourer.'])
  })
  it('valid line passes', () => {
    const l = { ...newLine('a', 'Ravi'), days: allDays(), work: { GC: 2 }, deduction: 500 }
    expect(allProblems(draft({ lines: [l] }), plans, '2026-12-19')).toEqual([])
  })
  it('max 10 and duplicates', () => {
    const lines = Array.from({ length: 11 }, (_, i) => ({ ...newLine(i === 10 ? '0' : String(i), `L${i}`), days: allDays() }))
    const p = labourerProblems(draft({ lines }), plans)
    expect(p).toContain('A statement can have at most 10 labourers. Start another statement for the rest.')
    expect(p).toContain('L10 is added twice.')
  })
  it('checks each labourer against their own plan', () => {
    // GC days are allowed on the entry plan but the override plan has no GC → ignored, so no problem.
    const l = { ...newLine('a', 'Ravi'), days: { ...allDays(), sat: false }, planId: 2, work: { GC: 9 } }
    expect(labourerProblems(draft({ lines: [l] }), plans)).toEqual([])
    const l2 = { ...l, planId: null }
    expect(labourerProblems(draft({ lines: [l2] }), plans)[0]).toMatch(/grass cutting days \(9\)/)
  })
})

describe('plan choice', () => {
  it('default plan when none chosen; overrides resolve per labourer', () => {
    const d = draft()
    const e = entryPlan(d, plans)
    expect(e?.id).toBe(1)
    expect(linePlan({ planId: null }, e, plans)?.id).toBe(1)
    expect(linePlan({ planId: 2 }, e, plans)?.id).toBe(2)
    expect(isOverridden({ planId: 2 }, e)).toBe(true)
    expect(isOverridden({ planId: 1 }, e)).toBe(false)
  })
})

describe('old drafts', () => {
  it('v1 drafts (before wage plans) are upgraded: grass days become GC days', () => {
    const v1 = {
      v: 1,
      road: 'KK',
      week: '2026-12-12',
      section: 'A',
      step: 2,
      resubmissionOf: null,
      updatedAt: 1,
      lines: [{ labourer_id: 'a', name: 'Ravi', days: allDays(), grass_days: 2, deduction: 5 }],
    }
    const d = upgradeDraft(v1)
    expect(d?.v).toBe(2)
    expect(d?.planId).toBeNull()
    expect(d?.lines[0]).toEqual({
      labourer_id: 'a',
      name: 'Ravi',
      days: allDays(),
      planId: null,
      work: { GC: 2 },
      extras: [],
      deduction: 5,
    })
  })
})
