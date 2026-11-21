import { describe, expect, it } from 'vitest'
import { allProblems, labourerProblems, weekSiteProblems } from './validation'
import { newDraft, newLine, type Draft } from './draft'
import { allDays } from '../../lib/wages'

const rates = { basic_rate: 850, grass_rate: 150 }

function draft(over: Partial<Draft> = {}): Draft {
  return { ...newDraft('KK', '2026-12-12'), section: 'Ch 1+000', ...over }
}

describe('week & site', () => {
  it('ok', () => expect(weekSiteProblems(draft(), '2026-12-19')).toEqual([]))
  it('needs road, Saturday and section', () => {
    expect(weekSiteProblems(draft({ road: '', week: '2026-12-11', section: ' ' }), '2026-12-19')).toHaveLength(3)
  })
  it('blocks future weeks', () => {
    expect(weekSiteProblems(draft({ week: '2026-12-26' }), '2026-12-19')).toEqual([
      "You can't enter a week that hasn't started yet.",
    ])
  })
})

describe('labourers', () => {
  it('needs at least one', () => {
    expect(labourerProblems(draft(), rates)).toEqual(['Add at least one labourer.'])
  })
  it('valid line passes', () => {
    const l = { ...newLine('a', 'Ravi'), days: allDays(), grass_days: 2, deduction: 500 }
    expect(allProblems(draft({ lines: [l] }), rates, '2026-12-19')).toEqual([])
  })
  it('max 10 and duplicates', () => {
    const lines = Array.from({ length: 11 }, (_, i) => ({ ...newLine(i === 10 ? '0' : String(i), `L${i}`), days: allDays() }))
    const p = labourerProblems(draft({ lines }), rates)
    expect(p).toContain('A statement can have at most 10 labourers. Start another statement for the rest.')
    expect(p).toContain('L10 is added twice.')
  })
  it('no rate for the week', () => {
    const l = { ...newLine('a', 'Ravi'), days: allDays() }
    expect(labourerProblems(draft({ lines: [l] }), null)).toEqual([
      'No wage rate is set for this week. Please contact the DGM.',
    ])
  })
})
