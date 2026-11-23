import { Link } from 'react-router-dom'
import { Link2 } from 'lucide-react'
import { S } from '../../lib/strings'

/** Small link badge to a related entry, e.g. "Resubmitted from #12 · Rejected". */
export function EntryLink({ to, label, status }: { to: string; label: string; status: string }) {
  return (
    <Link
      to={`/statements/${to}`}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/[var(--badge-alpha)] px-3 text-sm font-semibold text-primary hover:underline"
    >
      <Link2 className="size-4" aria-hidden="true" />
      {label}
      <span className="font-normal opacity-80">· {S.status[status] ?? status}</span>
    </Link>
  )
}
