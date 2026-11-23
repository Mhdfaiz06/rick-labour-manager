import type { ReactNode } from 'react'
import { Archive, CheckCircle2, Clock, UserX, XCircle, type LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'
import { S } from '../../lib/strings'

type Tone = 'neutral' | 'primary' | 'accent' | 'warning' | 'danger'

const TONES: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-muted',
  primary: 'bg-primary/[var(--badge-alpha)] text-primary',
  accent: 'bg-accent/[var(--badge-alpha)] text-accent',
  warning: 'bg-warning/[var(--badge-alpha)] text-warning',
  danger: 'bg-danger/[var(--badge-alpha)] text-danger',
}

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

const STATUS: Record<string, [Tone, LucideIcon]> = {
  pending: ['warning', Clock],
  approved: ['accent', CheckCircle2],
  rejected: ['danger', XCircle],
  labour_rejected: ['danger', UserX],
  superseded: ['neutral', Archive],
}

/** Status badge with icon + word (never colour alone). */
export function StatusBadge({ status }: { status: string }) {
  const [tone, Icon] = STATUS[status] ?? STATUS.pending
  return (
    <Badge tone={tone}>
      <Icon className="size-3.5" aria-hidden="true" />
      {S.status[status] ?? status}
    </Badge>
  )
}
