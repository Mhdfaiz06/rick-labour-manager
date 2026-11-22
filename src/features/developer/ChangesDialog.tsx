import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { S } from '../../lib/strings'
import { display, type Change } from './format'

interface Props {
  title: string
  changes: Change[]
  adding?: boolean
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Shown before every save: each changed field with its old and new value. */
export function ChangesDialog({ title, changes, adding = false, busy, onConfirm, onCancel }: Props) {
  return (
    <Modal
      open
      onClose={onCancel}
      title={title}
      locked={busy}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {S.common.cancel}
          </Button>
          <Button onClick={onConfirm} loading={busy} disabled={changes.length === 0}>
            {S.dev.saveChanges}
          </Button>
        </div>
      }
    >
      <p className="mb-3 text-sm font-semibold text-danger">{S.dev.banner}</p>
      {changes.length === 0 ? (
        <p>{S.dev.noChanges}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-muted">
                <th className="py-1.5 pr-3 font-semibold">{S.dev.field}</th>
                {!adding && <th className="py-1.5 pr-3 font-semibold">{S.dev.oldValue}</th>}
                <th className="py-1.5 font-semibold">{S.dev.newValue}</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.field} className="border-b border-border align-top">
                  <th scope="row" className="py-1.5 pr-3 font-medium">
                    {c.field}
                  </th>
                  {!adding && (
                    <td className="py-1.5 pr-3 break-all text-danger line-through">{display(c.old, 200)}</td>
                  )}
                  <td className="py-1.5 font-semibold break-all text-accent">{display(c.next, 200)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}
