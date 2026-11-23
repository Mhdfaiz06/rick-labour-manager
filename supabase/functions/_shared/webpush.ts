// Web Push for the send-push Edge Function: VAPID (RFC 8292) + aes128gcm payload encryption (RFC 8291).
// WebCrypto only (no libraries), so it runs the same in Deno (Supabase) and Node (local tests).
//
// Keys are base64url: VAPID public key = uncompressed P-256 point (65 bytes), private key = d (32 bytes).

const enc = new TextEncoder()
/** Bytes as a BufferSource (keeps newer and older TypeScript lib typings happy). */
const buf = (u: Uint8Array) => u as unknown as BufferSource

export function b64uEncode(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function b64uDecode(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))
  const out = new Uint8Array(b.length)
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i)
  return out
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', buf(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, buf(data)))
}

/** P-256 key from base64url raw parts (public point 65 bytes, optional private d 32 bytes). */
function jwk(publicRaw: Uint8Array, d?: Uint8Array): JsonWebKey {
  return {
    kty: 'EC',
    crv: 'P-256',
    x: b64uEncode(publicRaw.slice(1, 33)),
    y: b64uEncode(publicRaw.slice(33, 65)),
    ...(d ? { d: b64uEncode(d) } : {}),
    ext: true,
  }
}

export interface PushSubscriptionKeys {
  endpoint: string
  p256dh: string // base64url
  auth: string // base64url
}

export interface Vapid {
  publicKey: string // base64url, 65 bytes
  privateKey: string // base64url, 32 bytes
  subject: string // mailto: or https:
}

/** "vapid t=<jwt>, k=<public key>" for the push service at `endpoint`. */
export async function vapidAuthorization(endpoint: string, vapid: Vapid, nowSec = Math.floor(Date.now() / 1000)) {
  const header = b64uEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64uEncode(
    enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: nowSec + 12 * 3600, sub: vapid.subject })),
  )
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk(b64uDecode(vapid.publicKey), b64uDecode(vapid.privateKey)),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`)),
  )
  return `vapid t=${header}.${claims}.${b64uEncode(sig)}, k=${vapid.publicKey}`
}

/**
 * Encrypts `plaintext` for one subscription (RFC 8291, aes128gcm, a single record).
 * `fixed` is only for the RFC test vector (salt and the sender's key pair).
 */
export async function encryptPayload(
  plaintext: Uint8Array,
  sub: Pick<PushSubscriptionKeys, 'p256dh' | 'auth'>,
  fixed?: { salt: Uint8Array; asPublic: Uint8Array; asPrivate: Uint8Array },
): Promise<Uint8Array> {
  const uaPublic = b64uDecode(sub.p256dh)
  const authSecret = b64uDecode(sub.auth)
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16))

  // Sender's one-time key pair.
  let asPrivateKey: CryptoKey
  let asPublic: Uint8Array
  if (fixed) {
    asPrivateKey = await crypto.subtle.importKey('jwk', jwk(fixed.asPublic, fixed.asPrivate), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])
    asPublic = fixed.asPublic
  } else {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
    asPrivateKey = pair.privateKey
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  }
  const uaKey = await crypto.subtle.importKey('raw', buf(uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivateKey, 256))

  // IKM = HKDF(auth, ecdh, "WebPush: info\0" || ua_public || as_public, 32)
  const prkKey = await hmac(authSecret, ecdhSecret)
  const ikm = await hmac(prkKey, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])))
  // CEK and NONCE from HKDF(salt, IKM, ...)
  const prk = await hmac(salt, ikm)
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16)
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12)

  const aes = await crypto.subtle.importKey('raw', buf(cek), 'AES-GCM', false, ['encrypt'])
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(nonce) }, aes, buf(concat(plaintext, new Uint8Array([2])))),
  )
  // Header: salt (16) | record size (4) | key id length (1) | key id = as_public (65)
  const rs = new Uint8Array([0, 0, 0x10, 0])
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher)
}

export interface PushResult {
  endpoint: string
  status: number
  /** The subscription is gone (404 / 410): delete it. */
  expired: boolean
}

/** Sends one push. Network errors come back as status 0. */
export async function sendPush(
  sub: PushSubscriptionKeys,
  payload: unknown,
  vapid: Vapid,
  fetchImpl: typeof fetch = fetch,
): Promise<PushResult> {
  try {
    const body = await encryptPayload(enc.encode(JSON.stringify(payload)), sub)
    const res = await fetchImpl(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidAuthorization(sub.endpoint, vapid),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '86400',
        Urgency: 'high',
      },
      body: buf(body),
    })
    return { endpoint: sub.endpoint, status: res.status, expired: res.status === 404 || res.status === 410 }
  } catch {
    return { endpoint: sub.endpoint, status: 0, expired: false }
  }
}
