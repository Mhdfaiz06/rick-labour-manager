import { CalendarDays, CalendarRange } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { S } from '../../lib/strings'

/** "Daily" / "Weekly" badge on entry cards. */
export function TypeBadge({ type }: { type: string }) {
  const daily = type === 'daily'
  const Icon = daily ? CalendarDays : CalendarRange
  return (
    <Badge tone={daily ? 'accent' : 'neutral'}>
      <Icon className="size-3.5" aria-hidden="true" />
      {daily ? S.statements.typeDaily : S.statements.typeWeekly}
    </Badge>
  )
}
