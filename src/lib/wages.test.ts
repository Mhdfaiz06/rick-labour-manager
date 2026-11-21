import { describe, expect, it } from 'vitest'
import { allDays, computeLine, computeTotals, emptyDays, lineProblems } from './wages'
import { formatRupees, parseRupees } from './money'

const rates = { basic_rate: 850, grass_rate: 150 }

describe('wage maths (mirrors the database)', () => {
  it('acceptance example: 6 days + 2 grass − ₹500 = ₹4,900', () => {
    const r = computeLine({ days: allDays(), grass_days: 2, deduction: 500 }, rates)
    expect(r).toEqual({ days: 6, basic: 5100, allowance: 300, gross: 5400, net: 4900 })
  })

  it('totals add up', () => {
    const t = computeTotals(
      [
        { days: allDays(), grass_days: 2, deduction: 500 },
        { days: { ...emptyDays(), mon: true, tue: true }, grass_days: 0, deduction: 0 },
      ],
      rates,
    )
    expect(t).toEqual({ labourers: 2, days: 8, grass_days: 2, basic: 6800, allowance: 300, deduction: 500, net: 6600 })
  })

  it('flags grass days above attendance', () => {
    const p = lineProblems('Ravi', { days: { ...emptyDays(), mon: true }, grass_days: 2, deduction: 0 }, rates)
    expect(p).toEqual(["Ravi: grass-cutting days (2) can't be more than attendance days (1)."])
  })

  it('flags deduction above gross', () => {
    const p = lineProblems('Ravi', { days: { ...emptyDays(), mon: true }, grass_days: 0, deduction: 851 }, rates)
    expect(p).toEqual(["Ravi: deduction (₹851) can't be more than their earnings (₹850)."])
  })

  it('flags zero days', () => {
    expect(lineProblems('Ravi', { days: emptyDays(), grass_days: 0, deduction: 0 }, rates)).toHaveLength(1)
  })

  it('valid line has no problems', () => {
    expect(lineProblems('Ravi', { days: allDays(), grass_days: 6, deduction: 6000 }, rates)).toEqual([])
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
