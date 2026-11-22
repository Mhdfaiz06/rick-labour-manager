// Developer PIN hashing (PBKDF2-SHA256, Web Crypto — works in Deno, Node and browsers).
// Stored as: pbkdf2-sha256$<iterations>$<salt base64>$<hash base64>
// The PIN itself is never stored or logged.

const ITERATIONS = 200_000

function toB64(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

function fromB64(b64: string): Uint8Array {
  const s = atob(b64)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    256,
  )
  return new Uint8Array(bits)
}

export async function hashPin(pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await derive(pin, salt, ITERATIONS)
  return `pbkdf2-sha256$${ITERATIONS}$${toB64(salt)}$${toB64(hash)}`
}

export async function verifyPin(pin: string, stored: string | null | undefined): Promise<boolean> {
  const m = /^pbkdf2-sha256\$(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/.exec(stored ?? '')
  if (!m) return false
  const expected = fromB64(m[3])
  const actual = await derive(pin, fromB64(m[2]), Number(m[1]))
  if (actual.length !== expected.length) return false
  let diff = 0 // constant-time compare
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i]
  return diff === 0
}

/** A long random password nobody knows (the developer never signs in with a password). */
export function randomPassword(): string {
  return toB64(crypto.getRandomValues(new Uint8Array(32)))
}
