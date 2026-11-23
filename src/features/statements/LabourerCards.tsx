import { useState } from 'react'
import { Card } from '../../components/ui/Card'
import { S } from '../../lib/strings'
import type { StatementLine } from '../../lib/database.types'
import { LabourerCard } from './LabourerCard'

/**
 * The labourers of a statement as expandable cards. Only one card is open at a time:
 * opening another closes the previous one (and its wage breakdown).
 */
export function LabourerCards({ lines, week }: { lines: StatementLine[]; week: string }) {
  const [openId, setOpenId] = useState<string | null>(null)
  // The wage breakdown inside a card starts closed and closes again with its card.
  const [breakdownOpen, setBreakdownOpen] = useState(false)
  const toggle = (id: string) => {
    setOpenId((cur) => (cur === id ? null : id))
    setBreakdownOpen(false)
  }
  return (
    <Card title={`${S.statements.labourers} (${lines.length})`} padded={false}>
      <p className="-mt-1 px-4 pb-2 text-xs text-muted">{S.statements.tapToExpand}</p>
      <ul className="divide-y divide-border">
        {lines.map((l) => (
          <LabourerCard
            key={l.id}
            line={l}
            week={week}
            open={openId === l.id}
            onToggle={() => toggle(l.id)}
            breakdownOpen={openId === l.id && breakdownOpen}
            onToggleBreakdown={() => setBreakdownOpen((b) => !b)}
          />
        ))}
      </ul>
    </Card>
  )
}
