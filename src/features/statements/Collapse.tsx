import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

/**
 * Smooth height animation for open / close (grid-rows 0fr ↔ 1fr), no measuring needed.
 * No animation when the phone asks for reduced motion. Closed content is hidden from
 * screen readers and can't be tabbed into.
 */
export function Collapse({ open, id, children }: { open: boolean; id: string; children: ReactNode }) {
  return (
    <div
      id={id}
      className={cn(
        'grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none',
        open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
      )}
      inert={!open}
      aria-hidden={!open}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}
