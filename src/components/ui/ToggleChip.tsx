import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { cn } from '../../lib/cn'

interface Props {
  pressed: boolean
  onToggle: () => void
  children: ReactNode
  label?: string
  showCheck?: boolean
  className?: string
}

/** A pill that toggles on/off (aria-pressed). Used for day chips and filters. */
export function ToggleChip({ pressed, onToggle, children, label, showCheck = false, className }: Props) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onToggle}
      className={cn(
        'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full border px-3 text-sm font-semibold',
        'transition-colors duration-150',
        pressed
          ? 'border-primary bg-primary text-primary-fg'
          : 'border-border bg-surface-2 text-text hover:border-primary',
        className,
      )}
    >
      {showCheck && pressed && <Check className="size-4" aria-hidden="true" />}
      {children}
    </button>
  )
}
