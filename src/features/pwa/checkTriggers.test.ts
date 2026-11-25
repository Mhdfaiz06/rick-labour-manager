import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHECK_INTERVAL_MS, promptMode, startUpdateChecks, type CheckReason } from './checkTriggers'

type FakeDoc = EventTarget & { visibilityState: string }

function fakeEnv() {
  const doc: FakeDoc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  const win = Object.assign(new EventTarget(), {
    setInterval: (fn: () => void, ms: number) => setInterval(fn, ms) as unknown as number,
    clearInterval: (id: number) => clearInterval(id),
  })
  return { doc, env: { doc: doc as unknown as Document, win: win as unknown as Window }, win }
}

describe('startUpdateChecks', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('checks on open, on return to the foreground, every 30 minutes and when back online', () => {
    const { doc, win, env } = fakeEnv()
    const seen: CheckReason[] = []
    const fg = vi.fn()
    const stop = startUpdateChecks((r) => seen.push(r), fg, env)
    expect(seen).toEqual(['open'])

    doc.visibilityState = 'hidden'
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(seen).toEqual(['open'])
    doc.visibilityState = 'visible'
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(seen).toEqual(['open', 'foreground'])
    expect(fg).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(CHECK_INTERVAL_MS - 1)
    expect(seen).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(seen).toEqual(['open', 'foreground', 'interval'])

    win.dispatchEvent(new Event('online'))
    expect(seen.at(-1)).toBe('online')

    stop()
    vi.advanceTimersByTime(CHECK_INTERVAL_MS * 3)
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(seen).toHaveLength(4)
  })

  it('skips the timer check while the app is in the background', () => {
    const { doc, env } = fakeEnv()
    const seen: CheckReason[] = []
    startUpdateChecks((r) => seen.push(r), () => {}, env)
    doc.visibilityState = 'hidden'
    vi.advanceTimersByTime(CHECK_INTERVAL_MS * 2)
    expect(seen).toEqual(['open'])
  })
})

describe('promptMode', () => {
  const base = { available: true, required: false, later: false, unsaved: false, unsavedHasDraft: true }
  it('popup while an update is available, until Later', () => {
    expect(promptMode({ ...base, available: false })).toBe('none')
    expect(promptMode(base)).toBe('popup')
    expect(promptMode({ ...base, later: true })).toBe('none')
  })
  it('never over unsaved work: a banner instead', () => {
    expect(promptMode({ ...base, unsaved: true })).toBe('banner')
    expect(promptMode({ ...base, unsaved: true, later: true })).toBe('banner')
  })
  it('a required update ignores Later; it waits only for forms without a draft', () => {
    expect(promptMode({ ...base, required: true, later: true })).toBe('required')
    expect(promptMode({ ...base, required: true, unsaved: true, unsavedHasDraft: true })).toBe('required')
    expect(promptMode({ ...base, required: true, unsaved: true, unsavedHasDraft: false })).toBe('required-banner')
  })
})
