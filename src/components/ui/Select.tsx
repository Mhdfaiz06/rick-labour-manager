import type { ReactNode, SelectHTMLAttributes } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/cn'
import { Field } from './Field'
import { controlClasses, describedBy } from './styles'

interface Props extends SelectHTMLAttributes<HTMLSelectElement> {
  id: string
  label: ReactNode
  hint?: ReactNode
  error?: string | null
  options: { value: string; label: string }[]
}

export function Select({ id, label, hint, error, options, className, ...rest }: Props) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <div className="relative">
        <select
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          className={cn(controlClasses, 'appearance-none pr-10', className)}
          {...rest}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-muted"
        />
      </div>
    </Field>
  )
}
