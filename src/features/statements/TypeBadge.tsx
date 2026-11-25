import { CalendarDays, CalendarRange, ListChecks } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { S } from '../../lib/strings'

/** "Daily" / "Weekly" badge on entry cards; bills made from attendance say "From attendance". */
export function TypeBadge({ type, source }: { type: string; source?: string | null }) {
  if (source === 'attendance')
    return (
      <Badge tone="primary">
        <ListChecks className="size-3.5" aria-hidden="true" />
        {S.statements.fromAttendance}
      </Badge>
    )
  const daily = type === 'daily'
  const Icon = daily ? CalendarDays : CalendarRange
  return (
    <Badge tone={daily ? 'accent' : 'neutral'}>
      <Icon className="size-3.5" aria-hidden="true" />
      {daily ? S.statements.typeDaily : S.statements.typeWeekly}
    </Badge>
  )
}
