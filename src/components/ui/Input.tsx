import type { InputHTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { Field } from './Field'
import { controlClasses, describedBy } from './styles'

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  id: string
  label: ReactNode
  hint?: ReactNode
  error?: string | null
  prefix?: string
}

export function Input({ id, label, hint, error, prefix, className, ...rest }: Props) {
  const input = (
    <input
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(id, hint, error)}
      className={cn(controlClasses, prefix && 'rounded-l-none', className)}
      {...rest}
    />
  )
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      {prefix ? (
        <div className="flex">
          <span className="inline-flex min-h-11 items-center rounded-l-[var(--radius-ctl)] border border-r-0 border-border bg-surface px-3 text-base font-medium text-muted">
            {prefix}
          </span>
          {input}
        </div>
      ) : (
        input
      )}
    </Field>
  )
}
