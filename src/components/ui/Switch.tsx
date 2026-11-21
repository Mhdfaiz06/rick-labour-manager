import { cn } from '../../lib/cn'

interface Props {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
  showLabel?: boolean
}

export function Switch({ checked, onChange, label, disabled, showLabel = false }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={showLabel ? undefined : label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="inline-flex min-h-11 items-center gap-2 disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className={cn(
          'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors',
          checked ? 'border-accent bg-accent' : 'border-border bg-surface-2',
        )}
      >
        <span
          className={cn(
            'inline-block size-5 rounded-full bg-surface shadow transition-transform',
            checked ? 'translate-x-6' : 'translate-x-1',
          )}
        />
      </span>
      {showLabel && <span className="text-sm">{label}</span>}
    </button>
  )
}
