import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { S } from '../../lib/strings'
import { RUNNING_VERSION, applyUpdate, dismissUpdate, useAppUpdate } from './appUpdate'
import { promptMode } from './checkTriggers'
import { NotesList } from './NotesList'
import { ReportLine } from './ReportLine'
import { useUnsavedSnapshot } from './unsavedWork'

/**
 * "Update available" popup. Shows on every open (and return to the foreground) while a newer version
 * exists; "Later" hides it until then. A required update can't be dismissed. Never shown over a form with
 * unsaved changes – UpdateBanner shows instead (a required update goes ahead when the form keeps a draft).
 */
export function UpdatePrompt() {
  const u = useAppUpdate()
  const unsaved = useUnsavedSnapshot()
  const mode = promptMode({ ...u, unsaved: unsaved.unsaved, unsavedHasDraft: unsaved.hasDraft })
  const open = mode === 'popup' || mode === 'required'
  const required = mode === 'required'
  const latest = u.server?.version ?? ''

  return (
    <Modal
      open={open}
      onClose={dismissUpdate}
      title={required ? S.pwa.updateRequiredTitle : S.pwa.updateTitle}
      titleId="update-title"
      locked={required || u.updating}
      hideClose={required}
      footer={
        <>
          <Button className="flex-1" autoFocus loading={u.updating} onClick={() => void applyUpdate()}>
            {u.updating ? S.pwa.updatingNow : S.pwa.updateNow}
          </Button>
          {!required && (
            <Button variant="secondary" className="flex-1" disabled={u.updating} onClick={dismissUpdate}>
              {S.pwa.later}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="font-semibold">{S.pwa.versionLine(latest, RUNNING_VERSION)}</p>
        {required && <p className="text-danger">{S.pwa.requiredBody}</p>}
        <NotesList notes={u.server?.notes ?? []} />
        <p className="text-sm text-muted">{S.pwa.updateHow}</p>
        <ReportLine className="text-sm text-muted" />
        {u.error === 'offline' && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {S.pwa.updateOffline}
          </p>
        )}
        <p aria-live="polite" className="sr-only">
          {u.updating ? S.pwa.updatingNow : ''}
        </p>
      </div>
    </Modal>
  )
}
