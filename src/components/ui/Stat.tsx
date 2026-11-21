import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '../../lib/cn'

interface Props {
  label: string
  value: ReactNode
  icon: LucideIcon
  tone?: 'primary' | 'accent' | 'warning' | 'neutral'
  to?: string
}

const TONE: Record<NonNullable<Props['tone']>, string> = {
  primary: 'text-primary bg-primary/[var(--badge-alpha)]',
  accent: 'text-accent bg-accent/[var(--badge-alpha)]',
  warning: 'text-warning bg-warning/[var(--badge-alpha)]',
  neutral: 'text-muted bg-surface-2',
}

/** KPI card. Becomes a link when `to` is given. */
export function Stat({ label, value, icon: Icon, tone = 'primary', to }: Props) {
  const body = (
    <>
      <span className={cn('inline-flex size-9 items-center justify-center rounded-lg', TONE[tone])}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="text-sm text-muted">{label}</span>
      <span className="tabular text-xl font-bold">{value}</span>
    </>
  )
  const cls =
    'flex flex-col gap-1 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow)]'
  return to ? (
    <Link to={to} className={cn(cls, 'hover:border-primary')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}
