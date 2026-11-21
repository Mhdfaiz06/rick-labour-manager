import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/cn'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string // required: icon-only buttons need an accessible name
  children: ReactNode
  tone?: 'default' | 'danger' | 'primary'
}

export function IconButton({ label, children, className, tone = 'default', type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-colors',
        'hover:bg-surface-2 disabled:opacity-50',
        tone === 'danger' ? 'text-danger' : tone === 'primary' ? 'text-primary' : 'text-muted',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}
