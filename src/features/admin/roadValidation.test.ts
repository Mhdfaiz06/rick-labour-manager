import { describe, expect, it } from 'vitest'
import { validateRoad } from './roadValidation'

describe('validateRoad (same rules as add_road in the database)', () => {
  it('accepts a code, name and optional length', () => {
    expect(validateRoad('MR', 'Main Road', '')).toEqual({ km: null })
    expect(validateRoad('ABCD', 'Main Road', '12.5')).toEqual({ km: 12.5 })
    expect(validateRoad('MR', 'Main Road', '12,5')).toEqual({ km: 12.5 })
  })
  it('rejects bad codes', () => {
    for (const c of ['', 'M', 'MRTXX', 'ALL', 'M1']) expect(validateRoad(c, 'Main Road', '').error).toBeTruthy()
  })
  it('rejects a missing name and bad lengths', () => {
    expect(validateRoad('MR', ' ', '').error).toBeTruthy()
    for (const l of ['0', '-3', 'abc', '10000']) expect(validateRoad('MR', 'Main Road', l).error).toBeTruthy()
  })
})
