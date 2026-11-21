import { useCallback, useEffect, useState } from 'react'
import { friendlyError } from '../lib/errors'

export type AsyncState<T> =
  | { status: 'loading'; data?: T }
  | { status: 'ok'; data: T }
  | { status: 'error'; error: string; data?: T }

interface Result<T> {
  key: string
  data?: T
  error?: string
}

/**
 * Load data when `deps` change (deps must be plain values: strings, numbers…).
 * Keeps the previous data while reloading. `reload()` refetches; `setData()`
 * replaces the data locally (e.g. after a successful save). Errors become plain English.
 */
export function useAsync<T>(
  fn: () => Promise<T>,
  deps: unknown[],
): AsyncState<T> & { reload: () => void; setData: (d: T) => void } {
  const [tick, setTick] = useState(0)
  const key = JSON.stringify([deps, tick])
  const [res, setRes] = useState<Result<T> | null>(null)

  useEffect(() => {
    let cancelled = false
    fn().then(
      (data) => !cancelled && setRes({ key, data }),
      (e) => !cancelled && setRes((r) => ({ key, error: friendlyError(e), data: r?.data })),
    )
    return () => {
      cancelled = true
    }
    // `fn` is re-created every render; `key` captures everything it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  const setData = useCallback((d: T) => setRes((r) => ({ key: r?.key ?? '', data: d })), [])

  let state: AsyncState<T>
  if (!res || res.key !== key) state = { status: 'loading', data: res?.data }
  else if (res.error !== undefined) state = { status: 'error', error: res.error, data: res.data }
  else state = { status: 'ok', data: res.data as T }
  return { ...state, reload, setData }
}
