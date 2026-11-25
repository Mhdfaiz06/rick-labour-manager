import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compareVersions, isNewer, parseVersionInfo, releaseNoteFor, updateStatus, type VersionInfo } from './version'

const info = (v: Partial<VersionInfo>): VersionInfo => ({
  version: '2.4.1',
  released_at: '',
  required: false,
  min_supported_version: null,
  notes: [],
  ...v,
})

describe('compareVersions', () => {
  it('compares each part as a number', () => {
    expect(compareVersions('2.4.10', '2.4.9')).toBe(1)
    expect(compareVersions('2.4.9', '2.4.10')).toBe(-1)
    expect(compareVersions('2.10.0', '2.9.9')).toBe(1)
    expect(compareVersions('3.0.0', '2.99.99')).toBe(1)
    expect(compareVersions('2.4.0', '2.4.0')).toBe(0)
    expect(compareVersions(' 2.4.0 ', '2.4.0')).toBe(0)
  })
  it('treats invalid versions as the lowest', () => {
    expect(compareVersions('abc', '0.0.1')).toBe(-1)
    expect(compareVersions('2.4', '2.3.9')).toBe(-1)
    expect(isNewer('garbage', '2.4.0')).toBe(false)
    expect(isNewer('2.4.1', '2.4.0')).toBe(true)
  })
})

describe('updateStatus', () => {
  it('needs a newer server version', () => {
    expect(updateStatus('2.4.1', info({ version: '2.4.1' }))).toEqual({ available: false, required: false })
    expect(updateStatus('2.4.2', info({ version: '2.4.1' }))).toEqual({ available: false, required: false })
    expect(updateStatus('2.4.0', null)).toEqual({ available: false, required: false })
    expect(updateStatus('2.4.0', info({}))).toEqual({ available: true, required: false })
  })
  it('is required when flagged or when the app is below the minimum', () => {
    expect(updateStatus('2.4.0', info({ required: true }))).toEqual({ available: true, required: true })
    expect(updateStatus('2.3.9', info({ min_supported_version: '2.4.0' }))).toEqual({ available: true, required: true })
    expect(updateStatus('2.4.0', info({ min_supported_version: '2.4.0' }))).toEqual({ available: true, required: false })
  })
})

describe('parseVersionInfo', () => {
  it('accepts the manifest and rejects junk', () => {
    expect(parseVersionInfo({ version: '2.4.0', notes: ['A', '', 3], required: 'yes', min_supported_version: 'x' })).toEqual(
      info({ version: '2.4.0', notes: ['A'], required: false, min_supported_version: null }),
    )
    expect(parseVersionInfo('<!doctype html>')).toBeNull()
    expect(parseVersionInfo({ version: 'latest' })).toBeNull()
    expect(parseVersionInfo(null)).toBeNull()
  })
})

describe('releaseNoteFor (build check)', () => {
  const file = { '2.4.0': { notes: ['One', 'Two'], min_supported_version: '2.3.0' } }
  it('returns the notes of the version', () => {
    expect(releaseNoteFor(file, '2.4.0')).toEqual({ notes: ['One', 'Two'], required: false, min_supported_version: '2.3.0' })
  })
  it('fails the build without notes or with bad ones', () => {
    expect(() => releaseNoteFor(file, '2.4.1')).toThrow(/no notes for 2.4.1/)
    expect(() => releaseNoteFor({ '2.4.1': { notes: [] } }, '2.4.1')).toThrow(/list of 1-5/)
    expect(() => releaseNoteFor({ '2.4.1': { notes: ['1', '2', '3', '4', '5', '6'] } }, '2.4.1')).toThrow(/5 or fewer/)
    expect(() => releaseNoteFor({ '2.4.1': { notes: ['x'.repeat(141)] } }, '2.4.1')).toThrow(/longer than/)
    expect(() => releaseNoteFor({ '2.4.1': { notes: ['ok'], required: 'yes' } }, '2.4.1')).toThrow(/true or false/)
    expect(() => releaseNoteFor({ '2.4.1': { notes: ['ok'], min_supported_version: '2.5.0' } }, '2.4.1')).toThrow(/newer than/)
  })
  it('the real release-notes.json covers package.json', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
    expect(() => releaseNoteFor(JSON.parse(readFileSync('release-notes.json', 'utf8')), pkg.version)).not.toThrow()
  })
})
