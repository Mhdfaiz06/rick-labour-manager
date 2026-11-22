import { useState } from 'react'
import { Check, Copy, MessageCircle } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { buttonClasses } from '../../components/ui/styles'
import { formatPhone } from '../../lib/phone'
import { S } from '../../lib/strings'

interface Props {
  name: string
  phone: string // E.164
  pin: string
  onClose: () => void
}

/** Shows a temporary PIN once, with Copy and WhatsApp share. */
export function TempPinSheet({ name, phone, pin, onClose }: Props) {
  const [copied, setCopied] = useState(false)
  const url = window.location.origin
  const text = S.admin.whatsappText(name, url, formatPhone(phone), pin)
  const wa = `https://wa.me/${phone.replace('+', '')}?text=${encodeURIComponent(text)}`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={S.admin.tempPinTitle} variant="sheet">
      <div className="flex flex-col gap-4">
        <p>{S.admin.tempPinIntro(name)}</p>
        <p
          className="tabular rounded-2xl border-2 border-dashed border-primary bg-surface-2 py-4 text-center text-4xl font-bold tracking-[0.3em] select-all"
          aria-label={`Temporary PIN ${pin.split('').join(' ')}`}
        >
          {pin}
        </p>
        <p className="text-center text-sm text-muted">{formatPhone(phone)}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            icon={
              copied ? (
                <Check className="size-5" aria-hidden="true" />
              ) : (
                <Copy className="size-5" aria-hidden="true" />
              )
            }
            onClick={() => void copy()}
          >
            {copied ? S.common.copied : S.common.copy}
          </Button>
          <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClasses('success')}>
            <MessageCircle className="size-5" aria-hidden="true" />
            {S.admin.shareWhatsApp}
          </a>
        </div>
        <Button block onClick={onClose}>
          {S.common.close}
        </Button>
      </div>
    </Modal>
  )
}
