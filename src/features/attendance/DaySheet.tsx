import { useNavigate } from 'react-router-dom'
import { Pencil } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { SkeletonList } from '../../components/ui/Skeleton'
import { buttonClasses } from '../../components/ui/styles'
import { useAsync } from '../../hooks/useAsync'
import { addDays, formatDateTime, formatDay } from '../../lib/dates'
import { S } from '../../lib/strings'
import { getAttendance } from './api'
import { AttCard } from './AttCard'

/** One day's labourers, read-only, in a bottom sheet. "Edit" while the day can still be changed. */
export function DaySheet({ road, date, onClose }: { road: string; date: string | null; onClose: () => void }) {
  const navigate = useNavigate()
  const q = useAsync(() => (date ? getAttendance(road, date) : Promise.resolve(null)), [road, date])
  const d = q.data && q.data.date === date ? q.data : null
  const works = (d?.plan?.components ?? []).filter((c) => c.kind === 'work')
  const rows = [...(d?.sheet?.rows ?? [])].sort((a, b) => Number(b.present) - Number(a.present) || a.labourer_name.localeCompare(b.labourer_name))

  return (
    <Modal
      open={!!date}
      onClose={onClose}
      variant="sheet"
      title={date ? formatDay(date) : ''}
      footer={
        d?.editable ? (
          <button
            type="button"
            className={`${buttonClasses('primary', 'lg')} w-full`}
            // Replace the sheet's history entry, so Back from the form returns to Live attendance.
            onClick={() => navigate(`/attendance/mark?road=${road}&date=${date}`, { replace: true })}
          >
            <Pencil className="size-5" aria-hidden="true" />
            {S.att.edit}
          </button>
        ) : undefined
      }
    >
      {q.status === 'error' && !d ? (
        <ErrorCard message={q.error} onRetry={q.reload} />
      ) : !d ? (
        <SkeletonList rows={3} />
      ) : !d.sheet ? (
        <p className="text-muted">{S.att.notMarked}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted">
            {S.att.lastEdited(d.sheet.edited_by_name ?? d.sheet.marked_by_name, formatDateTime(d.sheet.edited_at ?? d.sheet.marked_at))}
            {' · '}
            {d.bill
              ? S.att.lockedBill(d.bill.entry_no)
              : d.editable
                ? S.att.editableUntil(formatDay(addDays(d.date, 1)))
                : S.att.lockedDeadline(formatDay(addDays(d.date, 1)))}
          </p>
          <ul className="flex flex-col gap-2">
            {rows.map((r) => (
              <AttCard key={r.labourer_id} row={r} works={works} readOnly />
            ))}
          </ul>
        </div>
      )}
    </Modal>
  )
}
