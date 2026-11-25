import { describe, expect, it } from 'vitest'
import { MAILTO_LIMIT, describeDevice, entryIdFromPath, fitWithin, reportMailto, reportSubject, type ReportInfo } from './reportInfo'

const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.81 Mobile Safari/537.36'
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const SAMSUNG =
  'Mozilla/5.0 (Linux; Android 13; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36'

const info: ReportInfo = {
  appVersion: '2.4.1',
  page: '/statements/0f8f2c1e-1111-4222-8333-944455556666',
  device: 'Android 14 · Chrome 131 · installed app · 390×844',
  when: '25 Nov 2026, 3:45 pm',
  user: 'Kiran (Supervisor)',
}

describe('describeDevice', () => {
  it('names the system, browser, app mode and screen', () => {
    expect(describeDevice(ANDROID, true, 390, 844)).toBe('Android 14 · Chrome 131 · installed app · 390×844')
    expect(describeDevice(IPHONE, false, 390.4, 844)).toBe('iPhone iOS 17.5 · Safari 17 · in the browser · 390×844')
    expect(describeDevice(SAMSUNG, false, 360, 800)).toBe('Android 13 · Samsung Internet 25 · in the browser · 360×800')
    expect(describeDevice('curl/8', false, 1, 1)).toBe('Unknown system · Unknown browser · in the browser · 1×1')
  })
})

describe('entryIdFromPath', () => {
  it('finds the entry of an entry screen only', () => {
    expect(entryIdFromPath('/statements/0F8F2C1E-1111-4222-8333-944455556666')).toBe('0f8f2c1e-1111-4222-8333-944455556666')
    expect(entryIdFromPath('/statements/0f8f2c1e-1111-4222-8333-944455556666/print')).toBe('0f8f2c1e-1111-4222-8333-944455556666')
    expect(entryIdFromPath('/statements')).toBeNull()
    expect(entryIdFromPath('/statements/not-an-id')).toBeNull()
  })
})

describe('reportMailto', () => {
  it('fills the subject and body (description + attached info)', () => {
    const url = reportMailto('data', 'Total is ₹100 too high & wrong', info)
    expect(url.startsWith('mailto:faiz6dev@gmail.com?subject=')).toBe(true)
    const q = new URLSearchParams(url.split('?')[1])
    expect(q.get('subject')).toBe(reportSubject('data', '2.4.1'))
    expect(q.get('subject')).toBe('RICK Labour Manager – Wrong amount or data – v2.4.1')
    const body = q.get('body') ?? ''
    expect(body.startsWith('Total is ₹100 too high & wrong\n')).toBe(true)
    for (const line of ['App version: 2.4.1', `Page: ${info.page}`, `Device: ${info.device}`, 'Date/time (IST): 25 Nov 2026, 3:45 pm', 'User: Kiran (Supervisor)'])
      expect(body).toContain(line)
    expect(body).toContain('Attach screenshots to this email yourself.')
  })
  it('shortens a long description so the link stays short enough, keeping the attached info', () => {
    const url = reportMailto('bug', 'Something broke. '.repeat(400), info)
    expect(url.length).toBeLessThanOrEqual(MAILTO_LIMIT)
    const body = new URLSearchParams(url.split('?')[1]).get('body') ?? ''
    expect(body).toContain('…')
    expect(body).toContain('User: Kiran (Supervisor)')
  })
  it('never carries secrets: only the listed fields', () => {
    const body = new URLSearchParams(reportMailto('bug', 'Short description here', info).split('?')[1]).get('body') ?? ''
    expect(body).not.toMatch(/pin|token|key|password/i)
  })
})

describe('fitWithin', () => {
  it('scales down to the longer side, never up', () => {
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 })
    expect(fitWithin(1080, 2400, 1600)).toEqual({ width: 720, height: 1600 })
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 })
  })
})
