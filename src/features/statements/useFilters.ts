import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { monthRange, todayIST } from '../../lib/dates'
import type { Status } from '../../lib/database.types'
import type { StatementFilters } from './api'

export type Period = 'all' | 'this' | 'last' | 'custom'

export interface FilterState {
  road: string
  status: Status | ''
  type: '' | 'daily' | 'weekly'
  period: Period
  from: string
  to: string
  q: string
}

const STATUSES = ['pending', 'approved', 'rejected', 'labour_rejected', 'superseded']

/** Filters live in the URL (?status=pending&road=KK…) so links and Back work. */
export function useFilters(): [FilterState, (patch: Partial<FilterState>) => void, StatementFilters] {
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? ''
  const period = (params.get('period') ?? 'all') as Period
  const state: FilterState = {
    road: params.get('road') ?? '',
    status: (STATUSES.includes(status) ? status : '') as Status | '',
    type: (['daily', 'weekly'].includes(params.get('type') ?? '') ? params.get('type') : '') as FilterState['type'],
    period: ['all', 'this', 'last', 'custom'].includes(period) ? period : 'all',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    q: params.get('q') ?? '',
  }

  const update = useCallback(
    (patch: Partial<FilterState>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(patch)) {
            if (v === '' || v === undefined || (k === 'period' && v === 'all')) next.delete(k)
            else next.set(k, String(v))
          }
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  // Turn the period into a week_ending range [from, to).
  let from = ''
  let to = ''
  if (state.period === 'this' || state.period === 'last') {
    const r = monthRange(todayIST(), state.period === 'this' ? 0 : -1)
    from = r.from
    to = r.to
  } else if (state.period === 'custom') {
    from = state.from
    // `to` from the UI is inclusive; the query is exclusive.
    to = state.to ? nextDay(state.to) : ''
  }
  return [state, update, { road: state.road, status: state.status, type: state.type, from, to, q: state.q }]
}

function nextDay(d: string): string {
  const [y, m, day] = d.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, day + 1))
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`
}
