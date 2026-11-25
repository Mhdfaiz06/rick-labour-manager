import { ChevronRight, Lock } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { cn } from '../../lib/cn'
import { dayName, formatShort } from '../../lib/dates'
import { formatRupees } from '../../lib/money'
import { S } from '../../lib/strings'
import type { WeekDay } from './api'

/** Not marked / Marked / Locked / Billed (#entry, status) – always a word, never colour alone. */
export function DayStatus({ day }: { day: WeekDay }) {
  if (day.bill)
    return (
      <Badge tone={day.bill.status === 'approved' ? 'accent' : day.bill.status === 'pending' ? 'warning' : 'danger'}>
        {S.att.billedChip(day.bill.entry_no, S.status[day.bill.status] ?? day.bill.status)}
      </Badge>
    )
  if (day.future) return <Badge>{S.att.upcoming}</Badge>
  if (!day.marked) return <Badge tone={day.editable ? 'warning' : 'neutral'}>{S.att.notMarkedChip}</Badge>
  if (!day.editable)
    return (
      <Badge>
        <Lock className="size-3" aria-hidden="true" />
        {S.att.lockedChip}
      </Badge>
    )
  return <Badge tone="accent">{S.att.markedChip}</Badge>
}

/** One weekday on "This week": date, counts, money, status. Tapping opens the day's details. */
export function WeekDayCard({ day, today, onOpen }: { day: WeekDay; today: string; onOpen: () => void }) {
  const counts = [
    S.att.presentCount(day.present),
    ...Object.entries(day.work).map(([k, n]) => `${k} ${n}`),
    ...(day.extras_total > 0 ? [`${S.att.extrasShort} ${formatRupees(day.extras_total)}`] : []),
  ].join(' · ')
  return (
    <li>
      <button
        type="button"
        disabled={day.future}
        onClick={onOpen}
        aria-label={`${dayName(day.date)} ${formatShort(day.date)}: ${day.marked ? counts : S.att.notMarkedChip}`}
        className={cn(
          'flex w-full items-center gap-3 rounded-[var(--radius-card)] border px-3 py-2.5 text-left',
          day.future ? 'border-dashed border-border bg-transparent text-muted' : 'border-border bg-surface shadow-[var(--shadow)] hover:border-primary',
          day.date === today && 'ring-2 ring-primary/40',
        )}
      >
        <span className="flex w-12 shrink-0 flex-col items-center leading-tight">
          <span className="text-sm font-semibold">{dayName(day.date)}</span>
          <span className="text-xs text-muted">{formatShort(day.date)}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{day.marked ? counts : day.future ? '—' : S.att.notMarkedChip}</span>
          {day.marked && day.amount > 0 && <span className="tabular block text-xs text-muted">{formatRupees(day.amount)}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <DayStatus day={day} />
          {!day.future && <ChevronRight className="size-4 text-muted" aria-hidden="true" />}
        </span>
      </button>
    </li>
  )
}
