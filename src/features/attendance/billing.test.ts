// Billing from attendance: the wage maths for one labourer (plan, per-labourer plan, GC, extras, added day, advance).
import { describe, expect, it } from 'vitest'
import { computeLine } from '../../lib/wages'
import type { PlanSnapshot } from '../../lib/plans'
import { billLine, canAdd, dayStates, emptyChoice, mergeExtras, unpaidWork } from './billing'

const plan: PlanSnapshot = {
  id: 1,
  version: 1,
  name: 'Default',
  description: null,
  components: [
    { kind: 'basic', code: 'BW', name: 'Basic wage', rate: 850 },
    { kind: 'work', code: 'GC', name: 'Grass cutting', rate: 150 },
  ],
}
const other: PlanSnapshot = {
  id: 2,
  version: 1,
  name: 'Senior',
  description: null,
  components: [{ kind: 'basic', code: 'BW', name: 'Basic wage', rate: 1000 }],
}
// Thu 26 and Fri 27 Nov present, grass cutting on Thu, ₹300 extra on Fri.
const att = {
  dates: ['2026-11-26', '2026-11-27'],
  work: { GC: 1 },
  extras: [{ name: 'Culvert', description: 'Ch 1', amount: 300, date: '2026-11-27' }],
}

describe('billing from attendance', () => {
  it('days, grass cutting and extra work come from the attendance', () => {
    const r = computeLine(billLine(att, emptyChoice(), plan), plan)
    expect(r.days).toBe(2)
    expect(r.net).toBe(2 * 850 + 150 + 300)
  })

  it('the added day counts as a day; its grass cutting too', () => {
    const line = billLine(att, { ...emptyChoice(), addedDay: '2026-11-28', addedWork: { GC: true } }, plan)
    expect(line.days.sat).toBe(true)
    expect(computeLine(line, plan).net).toBe(3 * 850 + 2 * 150 + 300)
  })

  it('the advance is taken off', () => {
    expect(computeLine(billLine(att, { ...emptyChoice(), deduction: 500 }, plan), plan).net).toBe(2 * 850 + 150 + 300 - 500)
  })

  it('a per-labourer plan without grass cutting pays basic + extras only, and says what is not paid', () => {
    const line = billLine(att, { ...emptyChoice(), planId: 2 }, other)
    expect(computeLine(line, other).net).toBe(2 * 1000 + 300)
    expect(unpaidWork(att, other)).toEqual(['GC'])
    expect(unpaidWork(att, plan)).toEqual([])
  })

  it('extra work with the same name is one item', () => {
    expect(
      mergeExtras([
        { name: 'Culvert', description: 'a', amount: 100 },
        { name: 'Culvert', description: 'b', amount: 200 },
        { name: 'Drain', description: 'c', amount: 50 },
      ]).map((e) => [e.name, e.amount]),
    ).toEqual([
      ['Culvert', 300],
      ['Drain', 50],
    ])
  })

  it('a day can be added only inside the period, not in the future, not when already present', () => {
    const period = { start: '2026-11-26', end: '2026-11-28' }
    expect(canAdd('2026-11-28', att, period, '2026-11-28')).toBe(true)
    expect(canAdd('2026-11-28', att, period, '2026-11-27')).toBe(false) // future
    expect(canAdd('2026-11-25', att, period, '2026-11-28')).toBe(false) // outside
    expect(canAdd('2026-11-26', att, period, '2026-11-28')).toBe(false) // present
  })

  it('day chips: outside the period, present, added – and only one day can be added', () => {
    const week = { start: '2026-11-22', end: '2026-11-28' }
    const period = { start: '2026-11-26', end: '2026-11-28' }
    const before = dayStates(week, period, att, null, '2026-11-28')
    expect(before.map((d) => d.state)).toEqual(['outside', 'outside', 'outside', 'outside', 'present', 'present', 'addable'])
    const after = dayStates(week, period, { ...att, dates: ['2026-11-26'] }, '2026-11-28', '2026-11-28')
    expect(after.map((d) => d.state).slice(4)).toEqual(['present', 'off', 'added'])
  })
})
