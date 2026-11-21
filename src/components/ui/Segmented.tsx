import { cn } from '../../lib/cn'

interface Props<T extends string> {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  className?: string
}

/** Segmented control / tabs (radio group semantics). */
export function Segmented<T extends string>({ label, value, options, onChange, className }: Props<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('inline-flex w-full rounded-[var(--radius-ctl)] bg-surface-2 p-1', className)}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'min-h-10 flex-1 rounded-lg px-3 text-sm font-semibold transition-colors',
              active ? 'bg-surface text-text shadow-[var(--shadow)]' : 'text-muted hover:text-text',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
