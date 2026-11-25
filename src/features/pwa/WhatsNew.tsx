import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { S } from '../../lib/strings'
import { RUNNING_VERSION, useAppUpdate } from './appUpdate'
import { NotesList } from './NotesList'
import { ReportLine } from './ReportLine'
import { takeWhatsNew } from './whatsNewState'

const NOTES: string[] = __RELEASE_NOTES__

/** "Updated to 2.4.0": once, on the first open of a new version (not on a brand-new phone). */
export function WhatsNew() {
  const [open, setOpen] = useState(() => takeWhatsNew(RUNNING_VERSION))
  const u = useAppUpdate()
  // An even newer version is already waiting: its update popup comes first.
  if (u.available && !u.later) return null
  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title={S.pwa.updatedTo(RUNNING_VERSION)}
      titleId="whats-new-title"
      footer={
        <Button block onClick={() => setOpen(false)}>
          {S.pwa.gotIt}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <NotesList notes={NOTES} />
        <ReportLine className="text-sm text-muted" />
      </div>
    </Modal>
  )
}
