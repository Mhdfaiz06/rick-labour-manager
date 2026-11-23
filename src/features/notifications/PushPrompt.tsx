import { useState } from 'react'
import { BellRing } from 'lucide-react'
import { Banner } from '../../components/ui/Banner'
import { Button } from '../../components/ui/Button'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { readJson, writeJson } from '../../lib/storage'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { enablePush, pushState } from './api'

const KEY = 'rick.pushPrompt.dismissed'

/** One friendly prompt (on Home, after sign-in) to switch phone notifications on. Shown once per phone. */
export function PushPrompt() {
  const toast = useToast()
  const [hidden, setHidden] = useState(() => readJson<boolean>(KEY) === true)
  const q = useAsync(pushState, [])
  const [busy, setBusy] = useState(false)
  if (hidden || (q.data !== 'off' && q.data !== 'ios-install')) return null
  const dismiss = () => {
    writeJson(KEY, true)
    setHidden(true)
  }
  if (q.data === 'ios-install') {
    return (
      <Banner icon={BellRing} onDismiss={dismiss}>
        {S.notifications.iosHint}
      </Banner>
    )
  }
  return (
    <Banner
      icon={BellRing}
      onDismiss={dismiss}
      action={
        <Button
          loading={busy}
          onClick={async () => {
            setBusy(true)
            try {
              const s = await enablePush()
              toast[s === 'on' ? 'success' : 'info'](s === 'on' ? S.notifications.pushOn : S.notifications.pushLater)
            } catch (e) {
              toast.error(friendlyError(e))
            } finally {
              setBusy(false)
              dismiss()
            }
          }}
        >
          {S.notifications.turnOn}
        </Button>
      }
    >
      <p className="font-semibold">{S.notifications.promptTitle}</p>
      <p>{S.notifications.promptBody}</p>
    </Banner>
  )
}
