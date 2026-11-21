import { Search, X } from 'lucide-react'
import { cn } from '../../lib/cn'
import { controlClasses } from './styles'

interface Props {
  value: string
  onChange: (v: string) => void
  label: string
  placeholder?: string
  className?: string
  autoFocus?: boolean
}

export function SearchInput({ value, onChange, label, placeholder, className, autoFocus }: Props) {
  return (
    <div className={cn('relative', className)}>
      <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted" />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder ?? label}
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        className={cn(controlClasses, 'pr-11 pl-10 [&::-webkit-search-cancel-button]:hidden')}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange('')}
          className="absolute top-1/2 right-0 inline-flex size-11 -translate-y-1/2 items-center justify-center text-muted"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
