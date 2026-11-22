// Phone numbers and PINs — server copy for Edge Functions.
// Keep in sync with src/lib/phone.ts (src/lib/phone.test.ts checks they match).

const E164_IN = /^\+91[6-9]\d{9}$/

/**
 * Normalise an Indian mobile number to E.164 (`+91XXXXXXXXXX`).
 * Accepts `9876543210`, `+91 98765 43210`, `09876543210`, `919876543210`.
 * Returns null if it isn't a valid Indian mobile number.
 */
export function normalisePhone(input: string): string | null {
  let digits = input.replace(/[^\d+]/g, '')
  if (digits.startsWith('+')) {
    digits = digits.slice(1)
    if (!digits.startsWith('91')) return null
  }
  digits = digits.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2)
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  const e164 = `+91${digits}`
  return E164_IN.test(e164) ? e164 : null
}

/** The developer (system) account's number. It isn't a real mobile number, so it has its own check. */
export const DEVELOPER_PHONE = '+910000009895'

/** True for 0000009895 (with or without +91 / spaces). */
export function isDeveloperNumber(input: string): boolean {
  const digits = input.replace(/\D/g, '')
  return digits === '0000009895' || digits === '910000009895'
}

/** `+919876543210` → `919876543210@phone.rick.local` (never shown to users). */
export function phoneToEmail(e164: string): string {
  return `${e164.replace('+', '')}@phone.rick.local`
}

/** `+919876543210` → `+91 98765 43210` */
export function formatPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164)
  return m ? `+91 ${m[1]} ${m[2]}` : e164
}

export interface PinCheck {
  sixDigits: boolean
  notAllSame: boolean
  notSequence: boolean
}

export function checkPin(pin: string): PinCheck {
  const sixDigits = /^\d{6}$/.test(pin)
  return {
    sixDigits,
    notAllSame: sixDigits && !/^(\d)\1{5}$/.test(pin),
    notSequence: sixDigits && pin !== '123456' && pin !== '654321',
  }
}

export function isValidPin(pin: string): boolean {
  const c = checkPin(pin)
  return c.sixDigits && c.notAllSame && c.notSequence
}

/** Random valid 6-digit PIN using the platform CSPRNG. */
export function generateTempPin(): string {
  const buf = new Uint32Array(1)
  for (;;) {
    crypto.getRandomValues(buf)
    const pin = String(buf[0] % 1_000_000).padStart(6, '0')
    if (isValidPin(pin)) return pin
  }
}
