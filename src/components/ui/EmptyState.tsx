import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

interface Props {
  icon: LucideIcon
  message: string
  hint?: string
  action?: ReactNode
}

export function EmptyState({ icon: Icon, message, hint, action }: Props) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-[var(--radius-card)] border border-dashed border-border px-4 py-10 text-center">
      <Icon className="size-10 text-muted" aria-hidden="true" />
      <p className="font-medium">{message}</p>
      {hint && <p className="text-sm text-muted">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
