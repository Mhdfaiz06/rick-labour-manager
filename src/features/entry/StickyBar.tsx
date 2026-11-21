import type { ReactNode } from 'react'
import { formatRupees } from '../../lib/money'
import { S } from '../../lib/strings'

/** Running net total + main action. Sits above the phone bottom nav. */
export function StickyBar({ net, children }: { net: number | null; children: ReactNode }) {
  return (
    <div className="no-print sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 mt-6 border-t border-border bg-surface px-4 py-3 shadow-[0_-4px_12px_rgb(0_0_0/8%)] md:bottom-0 md:mx-0 md:rounded-t-[var(--radius-card)] md:border-x">
      <div className="flex items-center justify-end gap-3 [&>*:last-child]:min-w-0 [&>*:last-child]:flex-1 sm:[&>*:last-child]:flex-none">
        <div className="mr-auto shrink-0" aria-live="polite">
          <p className="text-xs text-muted">{S.entry.netTotal}</p>
          <p className="tabular text-xl font-bold whitespace-nowrap text-accent">{net === null ? '—' : formatRupees(net)}</p>
        </div>
        {children}
      </div>
    </div>
  )
}
