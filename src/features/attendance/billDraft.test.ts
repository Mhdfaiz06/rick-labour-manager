import { describe, expect, it } from 'vitest'
import { mergeBillChoices } from './billDraft'
import { emptyChoice } from './billing'

describe('mergeBillChoices', () => {
  it('restores saved choices only for labourers still on the bill', () => {
    const fresh = { a: emptyChoice(), b: emptyChoice() }
    const saved = { a: { ...emptyChoice(), deduction: 500, addedDay: '2026-11-28' }, gone: { ...emptyChoice(), deduction: 9 } }
    const out = mergeBillChoices(fresh, saved)
    expect(out.a.deduction).toBe(500)
    expect(out.a.addedDay).toBe('2026-11-28')
    expect(out.b).toEqual(emptyChoice())
    expect('gone' in out).toBe(false)
    expect(mergeBillChoices(fresh, undefined)).toBe(fresh)
  })
})
