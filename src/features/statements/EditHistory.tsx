import { PencilLine } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { formatDateTime } from '../../lib/dates'
import { S } from '../../lib/strings'
import type { StatementEdit } from '../../lib/database.types'
import { formatRupees } from '../../lib/money'

/** The database writes amounts as "₹14050"; show them with Indian grouping. */
const money = (v: string | null) => (v && /^₹\d+$/.test(v) ? formatRupees(Number(v.slice(1))) : (v ?? '–'))

interface Change {
  what: string
  old: string | null
  new: string | null
}

function changesOf(e: StatementEdit): Change[] {
  return Array.isArray(e.changes) ? (e.changes as unknown as Change[]) : []
}

/** "Edited by the supervisor 2 times", with who / when / what changed (old → new). */
export function EditHistory({ edits }: { edits: StatementEdit[] }) {
  if (edits.length === 0) return null
  return (
    <Card>
      <h2 className="flex items-center gap-2 font-semibold">
        <PencilLine className="size-5 text-warning" aria-hidden="true" />
        {S.statements.editedTimes(edits.length)}
      </h2>
      <ol className="mt-2 flex flex-col gap-2">
        {edits.map((e) => (
          <li key={e.id} className="border-t border-border pt-2">
            <details>
              <summary className="cursor-pointer text-sm">
                <span className="font-medium">{e.editor_name}</span>{' '}
                <span className="text-muted">· {formatDateTime(e.at)}</span>{' '}
                <span className="text-muted">({S.statements.changesCount(changesOf(e).length)})</span>
              </summary>
              <ul className="mt-1 flex flex-col gap-1 text-sm">
                {changesOf(e).map((c, i) => (
                  <li key={i} className="break-words">
                    <span className="font-medium">{c.what}:</span>{' '}
                    <span className="text-danger line-through decoration-1">{money(c.old)}</span>
                    {' → '}
                    <span className="font-semibold text-accent">{money(c.new)}</span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ol>
    </Card>
  )
}
