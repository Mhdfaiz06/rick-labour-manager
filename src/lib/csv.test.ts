import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'

describe('toCsv', () => {
  it('starts with a UTF-8 BOM and uses CRLF', () => {
    const csv = toCsv(['a', 'b'], [[1, 'x']])
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv).toBe('﻿a,b\r\n1,x\r\n')
  })
  it('quotes commas, quotes and new lines', () => {
    expect(toCsv(['s'], [['Ch 1+000, left']])).toContain('"Ch 1+000, left"')
    expect(toCsv(['s'], [['say "hi"']])).toContain('"say ""hi"""')
    expect(toCsv(['s'], [['a\nb']])).toContain('"a\nb"')
  })
  it('keeps numbers numeric and blanks empty', () => {
    expect(toCsv(['n', 'e'], [[4900, null]])).toBe('﻿n,e\r\n4900,\r\n')
  })
  it('neutralises spreadsheet formulas', () => {
    expect(toCsv(['s'], [['=HYPERLINK("x")']])).toContain(`"'=HYPERLINK(""x"")"`)
    expect(toCsv(['s'], [['-5']])).toContain("'-5")
  })
  it('keeps non-ASCII text', () => {
    expect(toCsv(['s'], [['ച 12 – 14']])).toContain('ച 12 – 14')
  })
})
