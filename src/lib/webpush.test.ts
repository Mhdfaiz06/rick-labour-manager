// The send-push Edge Function's encryption, checked against the worked example in RFC 8291 (Appendix A),
// and its VAPID signature checked with the public key.
import { describe, expect, it } from 'vitest'
import {
  b64uDecode,
  b64uEncode,
  encryptPayload,
  sendPush,
  vapidAuthorization,
} from '../../supabase/functions/_shared/webpush'

const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
}

describe('web push (send-push)', () => {
  it('base64url round trip', () => {
    const b = new Uint8Array([0, 255, 62, 63, 1, 2, 3])
    expect(b64uDecode(b64uEncode(b))).toEqual(b)
  })

  it('encryption matches the RFC 8291 example exactly', async () => {
    const out = await encryptPayload(new TextEncoder().encode(RFC.plaintext), { p256dh: RFC.uaPublic, auth: RFC.auth }, {
      salt: b64uDecode(RFC.salt),
      asPublic: b64uDecode(RFC.asPublic),
      asPrivate: b64uDecode(RFC.asPrivate),
    })
    expect(b64uEncode(out)).toBe(RFC.body)
  })

  it('VAPID token is signed by the private key and verifies with the public key', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
    const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
    const d = (await crypto.subtle.exportKey('jwk', pair.privateKey)).d as string
    const vapid = { publicKey: b64uEncode(pub), privateKey: d, subject: 'https://rick-labour.pages.dev' }
    const h = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', vapid, 1_800_000_000)
    const [, token, k] = /^vapid t=([^,]+), k=(.+)$/.exec(h) ?? []
    expect(k).toBe(vapid.publicKey)
    const [hd, cl, sig] = token.split('.')
    expect(JSON.parse(new TextDecoder().decode(b64uDecode(cl)))).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: 1_800_000_000 + 12 * 3600,
      sub: 'https://rick-labour.pages.dev',
    })
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.publicKey,
      b64uDecode(sig) as unknown as BufferSource,
      new TextEncoder().encode(`${hd}.${cl}`),
    )
    expect(ok).toBe(true)
  })

  it('a gone subscription (410) is reported as expired; the request is encrypted', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair
    const vapid = {
      publicKey: b64uEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
      privateKey: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d as string,
      subject: 'https://rick-labour.pages.dev',
    }
    let seen: RequestInit | undefined
    const fake = (async (_url: string, init?: RequestInit) => {
      seen = init
      return new Response(null, { status: 410 })
    }) as unknown as typeof fetch
    const r = await sendPush({ endpoint: 'https://push.example/x', p256dh: RFC.uaPublic, auth: RFC.auth }, { title: 'Hi' }, vapid, fake)
    expect(r).toEqual({ endpoint: 'https://push.example/x', status: 410, expired: true })
    expect((seen?.headers as Record<string, string>)['Content-Encoding']).toBe('aes128gcm')
    expect((seen?.body as Uint8Array).length).toBeGreaterThan(86 + 16)
  })
})
