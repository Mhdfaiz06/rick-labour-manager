import { describe, expect, it } from 'vitest'
import { checkPin, formatPhone, generateTempPin, isValidPin, normalisePhone, phoneToEmail } from './phone'
import * as server from '../../supabase/functions/_shared/phone'

describe('normalisePhone', () => {
  it.each([
    ['9876543210', '+919876543210'],
    ['+91 98765 43210', '+919876543210'],
    ['09876543210', '+919876543210'],
    ['919876543210', '+919876543210'],
    ['+91-98765-43210', '+919876543210'],
    [' 98765 43210 ', '+919876543210'],
    ['9198765432', '+919198765432'],
  ])('%s → %s', (input, want) => {
    expect(normalisePhone(input)).toBe(want)
  })

  it.each(['', '12345', '5876543210', '+1 9876543210', '98765432101', 'abcdefghij', '+9198765'])(
    'rejects %s',
    (input) => {
      expect(normalisePhone(input)).toBeNull()
    },
  )
})

describe('phone helpers', () => {
  it('builds the synthetic email', () => {
    expect(phoneToEmail('+919876543210')).toBe('919876543210@phone.rick.local')
  })
  it('formats for display', () => {
    expect(formatPhone('+919876543210')).toBe('+91 98765 43210')
  })
})

describe('PIN rules', () => {
  it('accepts a normal PIN', () => expect(isValidPin('482915')).toBe(true))
  it.each(['12345', '1234567', '12a456', '111111', '000000', '123456', '654321'])('rejects %s', (pin) => {
    expect(isValidPin(pin)).toBe(false)
  })
  it('reports each rule', () => {
    expect(checkPin('111111')).toEqual({ sixDigits: true, notAllSame: false, notSequence: true })
  })
  it('temporary PINs are always valid', () => {
    for (let i = 0; i < 2000; i++) expect(isValidPin(generateTempPin())).toBe(true)
  })
})

describe('server copy (Edge Function) matches the app', () => {
  it('normalises identically', () => {
    for (const s of ['9876543210', '+91 98765 43210', '09876543210', '5876543210', '+1 9876543210']) {
      expect(server.normalisePhone(s)).toBe(normalisePhone(s))
    }
  })
  it('applies the same PIN rules', () => {
    for (const p of ['482915', '111111', '123456', '654321', '12345']) {
      expect(server.isValidPin(p)).toBe(isValidPin(p))
    }
    expect(server.phoneToEmail('+919876543210')).toBe(phoneToEmail('+919876543210'))
  })
})
