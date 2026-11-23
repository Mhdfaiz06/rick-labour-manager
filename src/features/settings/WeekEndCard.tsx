import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Select } from '../../components/ui/Select'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Skeleton } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/Toast'
import { useAuth } from '../../hooks/useAuth'
import { useAsync } from '../../hooks/useAsync'
import { formatDate } from '../../lib/dates'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { entryPeriods, setWeekEndDay, WEEKDAY_NAMES } from '../common/api'

/** Week-ending day: the DGM / developer change it (with a confirmation); others see it. */
export function WeekEndCard() {
  const { isAdmin } = useAuth()
  const toast = useToast()
  const q = useAsync(() => entryPeriods(2), [])
  const [ask, setAsk] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const d = q.data

  const save = async (day: number) => {
    setBusy(true)
    try {
      const r = await setWeekEndDay(day)
      toast.success(
        r.effective_from
          ? S.week.changed(WEEKDAY_NAMES[day - 1], formatDate(r.effective_from), r.transition_days ?? 7)
          : S.week.unchanged(WEEKDAY_NAMES[day - 1]),
      )
      q.reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(false)
      setAsk(null)
    }
  }

  return (
    <Card title={S.week.title}>
      {!d ? (
        <Skeleton className="h-11" />
      ) : isAdmin ? (
        <div className="flex flex-col gap-2">
          <Select
            id="week-end-day"
            label={S.week.label}
            value={String(d.week_end_day)}
            disabled={busy}
            hint={S.week.hint}
            onChange={(e) => setAsk(Number(e.target.value))}
            options={WEEKDAY_NAMES.slice(0, 6).map((n, i) => ({ value: String(i + 1), label: n }))}
          />
          {d.pending && (
            <p className="text-sm text-muted">
              {S.week.pending(formatDate(d.pending.effective_from), WEEKDAY_NAMES[d.pending.week_end_day - 1])}
            </p>
          )}
        </div>
      ) : (
        <p className="flex items-start gap-2">
          <CalendarDays className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <span>
            {S.week.readOnly(WEEKDAY_NAMES[d.in_force_day - 1])}
            {d.pending && ` ${S.week.pending(formatDate(d.pending.effective_from), WEEKDAY_NAMES[d.pending.week_end_day - 1])}`}
          </span>
        </p>
      )}
      <ConfirmDialog
        open={ask !== null}
        title={S.week.confirmTitle(ask ? WEEKDAY_NAMES[ask - 1] : '')}
        confirmLabel={S.week.confirm}
        loading={busy}
        onConfirm={() => ask && void save(ask)}
        onCancel={() => setAsk(null)}
      >
        {S.week.confirmBody}
      </ConfirmDialog>
    </Card>
  )
}
