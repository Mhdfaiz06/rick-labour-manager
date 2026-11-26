import type { ReactNode } from 'react'
import { AlertTriangle, Lightbulb } from 'lucide-react'
import { Button } from './Button'
import { Modal } from './Modal'
import { S } from '../../lib/strings'
import type { Refusal } from '../../lib/refusal'

interface Props {
  refusal: Refusal | null
  open: boolean
  /** e.g. "Not sent" / "Not saved". */
  title: string
  onClose: () => void
  /** Buttons that fix it (e.g. "Untick these days", "Go to Live attendance"); shown above "OK". */
  actions?: ReactNode
}

/** Pop-up right after the server refused something: what is wrong, how to fix it, and buttons that do it. */
export function RefusalDialog({ refusal, open, title, onClose, actions }: Props) {
  return (
    <Modal
      open={open && !!refusal}
      onClose={onClose}
      title={title}
      titleId="refusal-title"
      footer={
        <div className="flex w-full flex-col gap-2">
          {actions}
          <Button variant={actions ? 'secondary' : 'primary'} block onClick={onClose} autoFocus={!actions}>
            {S.refusal.ok}
          </Button>
        </div>
      }
    >
      {refusal && <RefusalBody refusal={refusal} />}
    </Modal>
  )
}

/** The message and the fix; used in the pop-up and in the note that stays on the page. */
export function RefusalBody({ refusal, extra }: { refusal: Refusal; extra?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-start gap-2 font-semibold text-danger">
        <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <span className="break-words">{refusal.message}</span>
      </p>
      <div className="flex items-start gap-2 text-sm">
        <Lightbulb className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
        <p className="break-words">
          <span className="font-semibold">{S.refusal.howToFix} </span>
          {refusal.fix}
        </p>
      </div>
      {extra}
    </div>
  )
}
