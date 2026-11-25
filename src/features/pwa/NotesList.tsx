import { Sparkles } from 'lucide-react'
import { S } from '../../lib/strings'

/** The short "What's new" points of a version. */
export function NotesList({ notes, heading = true }: { notes: string[]; heading?: boolean }) {
  if (notes.length === 0) return null
  return (
    <div>
      {heading && (
        <h3 className="mb-1 flex items-center gap-1.5 font-semibold">
          <Sparkles className="size-4 text-primary" aria-hidden="true" />
          {S.pwa.whatsNewTitle}
        </h3>
      )}
      <ul className="flex list-disc flex-col gap-1 pl-5">
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  )
}
