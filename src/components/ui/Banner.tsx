import type { ReactNode } from 'react'
import { X, type LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'
import { S } from '../../lib/strings'

interface Props {
  icon: LucideIcon
  tone?: 'info' | 'warning' | 'danger' | 'success'
  children: ReactNode
  action?: ReactNode
  onDismiss?: () => void
  className?: string
}

const TONES = {
  info: 'border-primary/40 bg-primary/[var(--badge-alpha)] text-text',
  warning: 'border-warning/40 bg-warning/[var(--badge-alpha)] text-text',
  danger: 'border-danger/40 bg-danger/[var(--badge-alpha)] text-text',
  success: 'border-accent/40 bg-accent/[var(--badge-alpha)] text-text',
}
const ICON_TONES = { info: 'text-primary', warning: 'text-warning', danger: 'text-danger', success: 'text-accent' }

export function Banner({ icon: Icon, tone = 'info', children, action, onDismiss, className }: Props) {
  return (
    <div
      role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}
      className={cn('flex items-start gap-3 rounded-[var(--radius-card)] border px-4 py-3', TONES[tone], className)}
    >
      <Icon className={cn('mt-0.5 size-5 shrink-0', ICON_TONES[tone])} aria-hidden="true" />
      <div className="flex-1 text-sm">{children}</div>
      {action}
      {onDismiss && (
        <button
          type="button"
          aria-label={S.common.close}
          onClick={onDismiss}
          className="-m-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-2"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
