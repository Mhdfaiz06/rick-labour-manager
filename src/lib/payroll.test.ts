import { describe, expect, it } from 'vitest'
import { adjustedNet, countsForPayroll, payableTotal } from './payroll'

describe('payroll (rejected labourers and revisions)', () => {
  it('only approved entries are paid', () => {
    expect(['pending', 'approved', 'rejected', 'labour_rejected', 'superseded'].filter(countsForPayroll)).toEqual([
      'approved',
    ])
  })

  it('adjusted total leaves out the rejected labourers', () => {
    const lines = [
      { id: 'a', net: 5100 },
      { id: 'b', net: 1700 },
      { id: 'c', net: 850 },
    ]
    expect(adjustedNet(lines, [])).toBe(7650)
    expect(adjustedNet(lines, ['b'])).toBe(5950)
    expect(adjustedNet(lines, new Set(['b', 'c']))).toBe(5100)
  })

  it('an original and its approved revision are counted once', () => {
    // Labour-rejected original: nothing paid while waiting for the revision.
    expect(payableTotal([{ status: 'labour_rejected', total_net: 7650 }, { status: 'pending', total_net: 7650 }])).toBe(0)
    // Revision approved → original superseded: only the revision counts.
    expect(payableTotal([{ status: 'superseded', total_net: 7650 }, { status: 'approved', total_net: 7400 }])).toBe(7400)
    // Revision rejected → original stays labour-rejected, still nothing paid.
    expect(payableTotal([{ status: 'labour_rejected', total_net: 7650 }, { status: 'rejected', total_net: 7400 }])).toBe(0)
  })
})
