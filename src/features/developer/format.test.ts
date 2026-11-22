import { describe, expect, it } from 'vitest'
import type { Column } from './api'
import { collectChanges, display, fromInput, kindOf, toInput } from './format'

const col = (name: string, udt: string, extra: Partial<Column> = {}): Column => ({
  name,
  type: udt,
  udt,
  nullable: false,
  has_default: false,
  readonly: false,
  enum: null,
  fk: null,
  ...extra,
})

describe('developer data browser value conversion', () => {
  it('maps column types', () => {
    expect(kindOf(col('a', 'int4'))).toBe('int')
    expect(kindOf(col('a', 'stmt_status', { enum: ['pending'] }))).toBe('enum')
    expect(kindOf(col('a', 'jsonb'))).toBe('json')
    expect(kindOf(col('a', 'varchar'))).toBe('text')
  })

  it('converts input text to typed values', () => {
    expect(fromInput('42', col('n', 'int4'))).toEqual({ value: 42 })
    expect(fromInput('4.2', col('n', 'int4'))).toHaveProperty('error')
    expect(fromInput('36,1', col('k', 'numeric'))).toEqual({ value: 36.1 })
    expect(fromInput('true', col('b', 'bool'))).toEqual({ value: true })
    expect(fromInput('2026-11-21', col('d', 'date'))).toEqual({ value: '2026-11-21' })
    expect(fromInput('21/11/2026', col('d', 'date'))).toHaveProperty('error')
    expect(fromInput('{"a":1}', col('j', 'jsonb'))).toEqual({ value: { a: 1 } })
    expect(fromInput('{bad', col('j', 'jsonb'))).toHaveProperty('error')
    expect(fromInput('x', col('s', 'stmt_status', { enum: ['pending', 'approved'] }))).toHaveProperty('error')
    expect(fromInput('', col('t', 'text', { nullable: true }))).toEqual({ value: null })
    expect(fromInput('', col('t', 'text'))).toHaveProperty('error')
  })

  it('round-trips values for inputs and shows them briefly', () => {
    expect(toInput(null, 'text')).toBe('')
    expect(toInput(false, 'bool')).toBe('false')
    expect(display(null)).toBe('—')
    expect(display('x'.repeat(100), 10)).toHaveLength(10)
  })

  it('collects only real changes for an edit', () => {
    const cols = [
      col('name', 'text'),
      col('length_km', 'numeric', { nullable: true }),
      col('code', 'text', { readonly: true }),
    ]
    const old = { code: 'KK', name: 'KK Road', length_km: 36.1 }
    const r = collectChanges(cols, old, { name: 'KK Road', length_km: '40', code: 'ZZ' })
    expect(r).toEqual({ values: { length_km: 40 }, changes: [{ field: 'length_km', old: 36.1, next: 40 }] })
  })

  it('leaves empty optional fields out when adding (database defaults apply)', () => {
    const cols = [
      col('id', 'uuid', { has_default: true }),
      col('name', 'text'),
      col('phone', 'text', { nullable: true }),
    ]
    expect(collectChanges(cols, null, { id: '', name: 'Ravi', phone: '' })).toEqual({
      values: { name: 'Ravi' },
      changes: [{ field: 'name', old: undefined, next: 'Ravi' }],
    })
    expect(collectChanges(cols, null, { id: '', name: '', phone: '' })).toHaveProperty('error')
  })
})
