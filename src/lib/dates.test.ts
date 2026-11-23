import { describe, expect, it } from 'vitest'
import {
  addDays,
  formatDate,
  formatShort,
  isSaturday,
  isValidDate,
  isoDow,
  latestAllowedWeek,
  monthRange,
  recentSaturdays,
  todayIST,
  upcomingSaturday,
  weekDates,
  hourIST,
  greetingFor,
  msToNextBoundary,
  datesBetween,
} from './dates'

describe('todayIST', () => {
  it('early morning in India is still "today" even though UTC is the previous day', () => {
    // 01:30 IST on Sat 14 Dec 2026 = 20:00 UTC on Fri 13 Dec.
    const t = new Date(Date.UTC(2026, 11, 13, 20, 0))
    expect(todayIST(t)).toBe('2026-12-14')
  })
  it('late evening in India', () => {
    // 23:59 IST on 14 Dec = 18:29 UTC on 14 Dec
    expect(todayIST(new Date(Date.UTC(2026, 11, 14, 18, 29)))).toBe('2026-12-14')
    // 00:00 IST on 15 Dec = 18:30 UTC on 14 Dec
    expect(todayIST(new Date(Date.UTC(2026, 11, 14, 18, 30)))).toBe('2026-12-15')
  })
  it('hourIST', () => {
    expect(hourIST(new Date(Date.UTC(2026, 11, 13, 20, 0)))).toBe(1)
  })
})

describe('Saturday logic', () => {
  it('isoDow', () => {
    expect(isoDow('2026-12-14')).toBe(1) // Monday
    expect(isoDow('2026-12-19')).toBe(6) // Saturday
    expect(isoDow('2026-12-20')).toBe(7) // Sunday
  })
  it('upcomingSaturday from each weekday', () => {
    expect(upcomingSaturday('2026-12-14')).toBe('2026-12-19') // Mon
    expect(upcomingSaturday('2026-12-18')).toBe('2026-12-19') // Fri
    expect(upcomingSaturday('2026-12-19')).toBe('2026-12-19') // Sat
    expect(upcomingSaturday('2026-12-20')).toBe('2026-12-26') // Sun → next week
  })
  it('latest allowed week uses IST, not UTC', () => {
    // Sun 20 Dec 2026, 02:00 IST = Sat 19 Dec 20:30 UTC. In IST it is already Sunday.
    expect(latestAllowedWeek(new Date(Date.UTC(2026, 11, 19, 20, 30)))).toBe('2026-12-26')
  })
  it('isSaturday', () => {
    expect(isSaturday('2026-12-19')).toBe(true)
    expect(isSaturday('2026-12-18')).toBe(false)
    expect(isSaturday('2026-02-30')).toBe(false)
    expect(isSaturday('rubbish')).toBe(false)
  })
  it('recentSaturdays', () => {
    const now = new Date(Date.UTC(2026, 11, 16, 6, 0)) // Wed 16 Dec
    expect(recentSaturdays(3, now)).toEqual(['2026-12-19', '2026-12-12', '2026-12-05'])
  })
  it('weekDates', () => {
    expect(weekDates('2026-12-19')).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
    ])
  })
})

describe('calendar helpers', () => {
  it('addDays across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
  })
  it('isValidDate', () => {
    expect(isValidDate('2026-02-28')).toBe(true)
    expect(isValidDate('2026-02-29')).toBe(false)
  })
  it('monthRange', () => {
    expect(monthRange('2026-12-14')).toEqual({ from: '2026-12-01', to: '2027-01-01' })
    expect(monthRange('2026-01-10', -1)).toEqual({ from: '2025-12-01', to: '2026-01-01' })
  })
  it('formatting', () => {
    expect(formatDate('2026-12-14')).toBe('14 Dec 2026')
    expect(formatShort('2026-12-05')).toBe('5 Dec')
  })
})

describe('live clock helpers (v2.2.11)', () => {
  it('greeting boundaries in IST', () => {
    expect([4, 5, 11, 12, 16, 17, 23, 0].map(greetingFor)).toEqual([
      'evening', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'evening',
    ])
  })
  it('next boundary: 23:59 IST → 1 minute to midnight; 04:00 IST → 1 hour to 05:00', () => {
    // 23:59 IST = 18:29 UTC
    expect(msToNextBoundary(new Date(Date.UTC(2026, 10, 23, 18, 29)))).toBe(60_000)
    // 04:00 IST = 22:30 UTC the day before
    expect(msToNextBoundary(new Date(Date.UTC(2026, 10, 22, 22, 30)))).toBe(3_600_000)
  })
  it('today is the IST date, whatever the phone timezone (just after IST midnight)', () => {
    // 00:10 IST on 24 Nov = 18:40 UTC on 23 Nov
    expect(todayIST(new Date(Date.UTC(2026, 10, 23, 18, 40)))).toBe('2026-11-24')
    expect(todayIST(new Date(Date.UTC(2026, 10, 23, 18, 20)))).toBe('2026-11-23')
  })
  it('datesBetween', () => {
    expect(datesBetween('2026-11-29', '2026-12-02')).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'])
  })
})

describe('entry titles (v2.2.12)', () => {
  it('daily and weekly titles', async () => {
    const { entryTitle, entryFormPath } = await import('./entryTitle')
    expect(entryTitle({ entry_type: 'daily', week_ending: '2026-11-23' })).toBe('Daily · Mon 23 Nov 2026')
    expect(entryTitle({ entry_type: 'weekly', week_ending: '2026-11-28' })).toBe('Week ending 28 Nov 2026')
    expect(entryFormPath({ entry_type: 'daily', week_ending: '2026-11-23' })).toBe('/entry/daily')
  })
})
