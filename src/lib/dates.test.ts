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
