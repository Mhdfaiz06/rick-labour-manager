import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/cn'

interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  title?: ReactNode
  action?: ReactNode
  padded?: boolean
}

export function Card({ title, action, padded = true, className, children, ...rest }: Props) {
  return (
    <section
      className={cn(
        'rounded-[var(--radius-card)] border border-border bg-surface shadow-[var(--shadow)]',
        padded && 'p-4',
        className,
      )}
      {...rest}
    >
      {(title || action) && (
        <div className={cn('mb-3 flex items-center justify-between gap-2', !padded && 'px-4 pt-4')}>
          {title && <h2 className="text-base font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
