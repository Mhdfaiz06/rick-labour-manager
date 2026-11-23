import { describe, expect, it } from 'vitest'
import { allDays, cleanWork, computeLine, computeTotals, dayKeyOf, emptyDays, lineProblems } from './wages'
import { autoName, componentsProblem, planChangedSince, planOptionLabel, planSpec, suggestCode, type PlanSnapshot } from './plans'
import { formatRupees, parseRupees } from './money'

const plan: PlanSnapshot = {
  id: 1,
  version: 1,
  name: 'BW:850; GC:150',
  description: null,
  components: [
    { kind: 'basic', code: 'BW', name: 'Basic wage', rate: 850 },
    { kind: 'work', code: 'GC', name: 'Grass cutting', rate: 150 },
  ],
}
const plan2: PlanSnapshot = {
  id: 2,
  version: 3,
  name: 'Monsoon',
  description: 'Drains',
  components: [
    { kind: 'basic', code: 'BW', name: 'Basic wage', rate: 900 },
    { kind: 'work', code: 'GC', name: 'Grass cutting', rate: 350 },
    { kind: 'work', code: 'WD', name: 'Weeding', rate: 400 },
  ],
}
const mon = { ...emptyDays(), mon: true }
const sixDays = allDays(['mon', 'tue', 'wed', 'thu', 'fri', 'sat'])

describe('wage maths (mirrors the database)', () => {
  it('acceptance example: 6 days + 2 grass − ₹500 = ₹4,900', () => {
    const r = computeLine({ days: sixDays, work: { GC: 2 }, deduction: 500 }, plan)
    expect(r).toMatchObject({ days: 6, basic: 5100, allowance: 300, gross: 5400, net: 4900 })
    expect(r.breakdown).toEqual([
      { kind: 'basic', code: 'BW', name: 'Basic wage', qty: 6, rate: 850, amount: 5100 },
      { kind: 'work', code: 'GC', name: 'Grass cutting', qty: 2, rate: 150, amount: 300 },
    ])
  })

  it('several work types in one plan', () => {
    const r = computeLine({ days: { ...mon, tue: true, wed: true }, work: { GC: 2, WD: 1 }, deduction: 100 }, plan2)
    expect(r.net).toBe(3 * 900 + 2 * 350 + 400 - 100)
    expect(r.breakdown.map((b) => ('code' in b ? b.code : b.name))).toEqual(['BW', 'GC', 'WD'])
  })

  it('work codes not in the plan are ignored (and dropped when sending)', () => {
    expect(computeLine({ days: allDays(), work: { WD: 3 }, deduction: 0 }, plan).allowance).toBe(0)
    expect(cleanWork({ WD: 3, GC: 0 }, plan)).toEqual({})
    expect(cleanWork({ WD: 3, GC: 2 }, plan2)).toEqual({ WD: 3, GC: 2 })
  })

  it('totals add up across labourers on different plans (per-labourer override)', () => {
    const t = computeTotals([
      { line: { days: sixDays, work: { GC: 2 }, deduction: 500 }, plan },
      { line: { days: { ...mon, tue: true }, work: { WD: 1 }, deduction: 0 }, plan: plan2 },
    ])
    expect(t).toEqual({ labourers: 2, days: 8, basic: 5100 + 1800, allowance: 300 + 400, extra: 0, deduction: 500, net: 4900 + 2200 })
  })

  it('flags work days above attendance', () => {
    const p = lineProblems('Ravi', { days: mon, work: { GC: 2 }, deduction: 0 }, plan)
    expect(p).toEqual(["Ravi: grass cutting days (2) can't be more than attendance days (1)."])
  })

  it('flags deduction above gross', () => {
    const p = lineProblems('Ravi', { days: mon, work: {}, deduction: 851 }, plan)
    expect(p).toEqual(["Ravi: deduction (₹851) can't be more than their earnings (₹850)."])
  })

  it('flags zero days', () => {
    expect(lineProblems('Ravi', { days: emptyDays(), work: {}, deduction: 0 }, plan)).toHaveLength(1)
  })

  it('valid line has no problems', () => {
    expect(lineProblems('Ravi', { days: allDays(), work: { GC: 6 }, deduction: 6000 }, plan)).toEqual([])
  })
})

describe('extra work outside the plan', () => {
  const extras = [
    { name: 'Culvert cleaning', description: 'Ch 3+200', qty: 1, amount: 500 },
    { name: 'Night watch', description: 'Friday', qty: null, amount: 300 },
  ]
  it('is added to pay and listed as separate breakdown lines', () => {
    const r = computeLine({ days: mon, work: {}, extras, deduction: 900 }, plan)
    expect(r).toMatchObject({ basic: 850, allowance: 0, extra: 800, gross: 1650, net: 750 })
    expect(r.breakdown.filter((b) => b.kind === 'extra').map((b) => b.name)).toEqual(['Culvert cleaning', 'Night watch'])
  })
  it('counts in the totals', () => {
    const t = computeTotals([{ line: { days: mon, work: {}, extras, deduction: 0 }, plan }])
    expect(t.extra).toBe(800)
    expect(t.net).toBe(1650)
  })
  it('needs name, description and an amount', () => {
    const p = (e: Partial<(typeof extras)[number]>) =>
      lineProblems('Ravi', { days: mon, work: {}, extras: [{ ...extras[0], ...e }], deduction: 0 }, plan)
    expect(p({})).toEqual([])
    expect(p({ name: ' ' })[0]).toMatch(/needs a name/)
    expect(p({ description: '' })[0]).toMatch(/needs a short description/)
    expect(p({ amount: 0 })[0]).toMatch(/enter an amount/)
    expect(p({ qty: -1 })[0]).toMatch(/quantity must be/)
  })
})

describe('wage plans', () => {
  it('auto name puts the basic wage first', () => {
    expect(autoName([plan2.components[2], plan2.components[0], plan2.components[1]])).toBe('BW:900; WD:400; GC:350')
    expect(autoName(plan.components)).toBe('BW:850; GC:150')
  })
  it('spec lists every work type with its rate', () => {
    expect(planSpec(plan)).toBe('Basic wage ₹850 · Grass cutting ₹150')
  })
  it('suggests short codes from names', () => {
    expect(suggestCode('Weeding')).toBe('WE')
    expect(suggestCode('Drain cleaning')).toBe('DC')
    expect(suggestCode('Drain cleaning', ['DC'])).toBe('DC2')
    expect(suggestCode('  ')).toBe('W')
  })
})

describe('money', () => {
  it('formats in Indian grouping', () => {
    expect(formatRupees(123450)).toBe('₹1,23,450')
    expect(formatRupees(4900)).toBe('₹4,900')
    expect(formatRupees(0)).toBe('₹0')
  })
  it('parses rupees', () => {
    expect(parseRupees('1,500')).toBe(1500)
    expect(parseRupees('₹ 500')).toBe(500)
    expect(parseRupees('')).toBe(0)
    expect(parseRupees('12.5')).toBeNull()
    expect(parseRupees('-5')).toBeNull()
  })
})

describe('plan changed since submission', () => {
  const live = (version: number) => ({ ...plan2, id: 2, version, custom_name: null, auto_name: '', active: true, is_default: false, updated_at: '', used: true })
  it('notices a newer version of a copied plan', () => {
    expect(planChangedSince([plan, plan2], [live(4)])).toBe(true)
    expect(planChangedSince([plan, plan2], [live(3)])).toBe(false)
    expect(planChangedSince([null, { ...plan2, id: null }], [live(9)])).toBe(false)
  })
})

describe('plan form checks (mirror the database)', () => {
  const ok = [
    { kind: 'basic' as const, name: 'Basic wage', code: 'BW', rate: '850' },
    { kind: 'work' as const, name: 'Weeding', code: 'WE', rate: '400' },
  ]
  it('accepts a valid plan', () => expect(componentsProblem(ok)).toBeNull())
  it('needs a basic wage above ₹0', () => {
    expect(componentsProblem([{ ...ok[0], rate: '0' }])).toMatch(/Basic wage must be more than/)
    expect(componentsProblem([ok[1]])).toMatch(/Basic wage must be more than/)
  })
  it('checks names, codes and rates', () => {
    expect(componentsProblem([ok[0], { ...ok[1], name: ' ' }])).toMatch(/needs a name/)
    expect(componentsProblem([ok[0], { ...ok[1], code: '1X' }])).toMatch(/short code must be/)
    expect(componentsProblem([ok[0], { ...ok[1], code: 'BW' }])).toBe('The short code BW is used twice.')
    expect(componentsProblem([ok[0], { ...ok[1], rate: '' }])).toMatch(/enter a rate/)
    expect(componentsProblem([ok[0], ...Array.from({ length: 12 }, (_, i) => ({ ...ok[1], code: `W${i}` }))])).toMatch(/at most 12/)
  })
  it('drop-down label shows rates unless the name already is the rates', () => {
    expect(planOptionLabel(plan2)).toBe('Monsoon (BW 900 · GC 350 · WD 400)')
    expect(planOptionLabel(plan)).toBe('BW:850; GC:150')
  })
})

describe('Sunday and week days (v2.2.11)', () => {
  it('Sunday counts as a working day', () => {
    expect(computeLine({ days: { ...emptyDays(), sun: true, mon: true }, work: {}, deduction: 0 }, plan).basic).toBe(1700)
  })
  it('weekday of a date and "all days" of a short week', () => {
    expect(dayKeyOf('2026-11-22')).toBe('sun')
    expect(dayKeyOf('2026-11-23')).toBe('mon')
    expect(allDays(['sun', 'mon', 'tue'])).toEqual({ ...emptyDays(), sun: true, mon: true, tue: true })
  })
})
