import { cn } from '../../lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-primary-fg hover:brightness-110 active:brightness-95',
  secondary: 'bg-surface text-text border border-border hover:bg-surface-2',
  ghost: 'bg-transparent text-primary hover:bg-surface-2',
  danger: 'bg-danger text-primary-fg hover:brightness-110',
  success: 'bg-accent text-primary-fg hover:brightness-110',
}

export function buttonClasses(variant: ButtonVariant = 'primary', size: 'md' | 'lg' = 'md', block = false) {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-[var(--radius-ctl)] font-semibold select-none',
    'transition-[filter,background-color] duration-150 disabled:cursor-not-allowed disabled:opacity-55',
    size === 'lg' ? 'min-h-12 px-5 text-base' : 'min-h-11 px-4 text-[0.95rem]',
    block && 'w-full',
    VARIANTS[variant],
  )
}

export const controlClasses =
  'w-full min-h-11 rounded-[var(--radius-ctl)] border border-border bg-surface-2 px-3 text-base text-text ' +
  'placeholder:text-muted disabled:opacity-60 aria-[invalid=true]:border-danger'

export function describedBy(id: string, hint?: unknown, error?: unknown): string | undefined {
  if (error) return `${id}-error`
  if (hint) return `${id}-hint`
  return undefined
}

/** A send button greyed out because the server refused what is on the form (plainly grey, not faded colour). */
export const blockedClasses =
  'disabled:opacity-100 disabled:bg-surface-2 disabled:text-muted disabled:border disabled:border-border disabled:shadow-none'
