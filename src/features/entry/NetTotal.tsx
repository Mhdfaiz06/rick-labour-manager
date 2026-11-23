import { formatRupees } from '../../lib/money'
import { S } from '../../lib/strings'

/** Running net total shown in the entry's action bar. */
export function NetTotal({ net }: { net: number | null }) {
  return (
    <div aria-live="polite">
      <p className="text-xs text-muted">{S.entry.netTotal}</p>
      <p className="tabular text-xl font-bold whitespace-nowrap text-accent">{net === null ? '—' : formatRupees(net)}</p>
    </div>
  )
}
