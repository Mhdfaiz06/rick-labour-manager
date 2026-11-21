import { AlertTriangle, RotateCw } from 'lucide-react'
import { Button } from './Button'
import { S } from '../../lib/strings'

/** Full-width load-failure card with a retry button. */
export function ErrorCard({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] border border-border bg-surface px-4 py-8 text-center"
    >
      <AlertTriangle className="size-9 text-danger" aria-hidden="true" />
      <p className="font-medium">{S.common.loadFailed}</p>
      <p className="text-sm text-muted">{message}</p>
      {onRetry && (
        <Button variant="secondary" icon={<RotateCw className="size-4" aria-hidden="true" />} onClick={onRetry}>
          {S.common.retry}
        </Button>
      )}
    </div>
  )
}
