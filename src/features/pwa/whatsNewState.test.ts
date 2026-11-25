import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shouldShowWhatsNew } from './whatsNewState'

describe('shouldShowWhatsNew', () => {
  it('shows after an upgrade, never on a brand-new phone', () => {
    expect(shouldShowWhatsNew('2.4.0', null, true)).toBe(true) // came from 2.3.x (old build stamp present)
    expect(shouldShowWhatsNew('2.4.0', null, false)).toBe(false) // first install
    expect(shouldShowWhatsNew('2.4.1', '2.4.0', false)).toBe(true)
    expect(shouldShowWhatsNew('2.4.1', '2.4.1', true)).toBe(false)
    expect(shouldShowWhatsNew('2.4.0', '2.4.1', true)).toBe(false) // rolled back
  })
})

describe('takeWhatsNew', () => {
  const store = new Map<string, string>()
  beforeEach(() => {
    store.clear()
    vi.resetModules()
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows exactly once per version', async () => {
    store.set('rick.build', '2026-11-25T08:00:00')
    const a = await import('./whatsNewState')
    expect(a.takeWhatsNew('2.4.0')).toBe(true)
    expect(a.takeWhatsNew('2.4.0')).toBe(true) // same app start (React may render twice): same answer
    vi.resetModules()
    const b = await import('./whatsNewState') // next app start
    expect(b.takeWhatsNew('2.4.0')).toBe(false)
    vi.resetModules()
    const c = await import('./whatsNewState') // updated again
    expect(c.takeWhatsNew('2.4.1')).toBe(true)
    expect(store.get('rick.version.seen')).toBe('2.4.1')
  })

  it('a new phone only remembers the version', async () => {
    const a = await import('./whatsNewState')
    expect(a.takeWhatsNew('2.4.0')).toBe(false)
    expect(store.get('rick.version.seen')).toBe('2.4.0')
  })
})
