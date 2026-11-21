import { CheckCircle2, Circle } from 'lucide-react'
import { cn } from '../../lib/cn'

export function PinRules({ rules }: { rules: { label: string; ok: boolean }[] }) {
  return (
    <ul className="flex flex-col gap-1.5" aria-label="PIN rules">
      {rules.map((r) => (
        <li key={r.label} className={cn('flex items-center gap-2 text-sm', r.ok ? 'text-accent' : 'text-muted')}>
          {r.ok ? (
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <Circle className="size-4 shrink-0" aria-hidden="true" />
          )}
          <span>
            {r.label}
            <span className="sr-only">{r.ok ? ' – done' : ' – not yet'}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
