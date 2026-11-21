import type { ReactNode, TextareaHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'
import { Field } from './Field'
import { controlClasses, describedBy } from './styles'

interface Props extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  id: string
  label: ReactNode
  hint?: ReactNode
  error?: string | null
}

export function Textarea({ id, label, hint, error, className, ...rest }: Props) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <textarea
        id={id}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={cn(controlClasses, 'py-2', className)}
        {...rest}
      />
    </Field>
  )
}
