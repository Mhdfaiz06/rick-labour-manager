import { Minus, Plus } from 'lucide-react'
import { cn } from '../../lib/cn'

interface Props {
  id: string
  label: string
  value: number
  min?: number
  max: number
  onChange: (v: number) => void
  className?: string
}

/** − value + control. Value is clamped to [min, max]. */
export function NumberStepper({ id, label, value, min = 0, max, onChange, className }: Props) {
  const set = (v: number) => onChange(Math.max(min, Math.min(max, v)))
  const btn =
    'inline-flex size-11 items-center justify-center rounded-[var(--radius-ctl)] border border-border bg-surface ' +
    'text-text hover:bg-surface-2 disabled:opacity-40'
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span id={`${id}-label`} className="text-sm font-medium">
        {label}
      </span>
      <div role="group" aria-labelledby={`${id}-label`} className="flex items-center gap-2">
        <button type="button" className={btn} onClick={() => set(value - 1)} disabled={value <= min} aria-label={`${label}: less`}>
          <Minus className="size-5" aria-hidden="true" />
        </button>
        <output
          id={id}
          aria-live="polite"
          className="tabular min-w-10 text-center text-lg font-semibold"
        >
          {value}
        </output>
        <button type="button" className={btn} onClick={() => set(value + 1)} disabled={value >= max} aria-label={`${label}: more`}>
          <Plus className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
