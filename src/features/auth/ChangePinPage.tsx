import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { KeyRound, LogOut } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { PinInput } from '../../components/ui/PinInput'
import { useToast } from '../../components/ui/Toast'
import { useAuth, useProfile } from '../../hooks/useAuth'
import { checkPin } from '../../lib/phone'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { changePin } from './api'
import { PinRules } from './PinRules'

/** Forced after a temporary PIN (no way around it), or voluntary from Settings. */
export default function ChangePinPage() {
  const profile = useProfile()
  const { refreshProfile, signOut } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const forced = profile.must_change_pin
  const [pin, setPin] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const c = checkPin(pin)
  const rules = [
    { label: S.auth.ruleSix, ok: c.sixDigits },
    { label: S.auth.ruleSame, ok: c.notAllSame },
    { label: S.auth.ruleSeq, ok: c.notSequence },
    { label: S.auth.ruleMatch, ok: c.sixDigits && pin === confirm },
  ]
  const valid = rules.every((r) => r.ok)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid) {
      setError(S.errors.weakPin)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await changePin(pin)
      await refreshProfile()
      toast.success(S.auth.pinSaved)
      navigate(forced ? '/' : '/settings', { replace: true })
    } catch (err) {
      setError(friendlyError(err))
      setBusy(false)
    }
  }

  return (
    <Page title={forced ? S.auth.setPinTitle : S.auth.changePinTitle} back={forced ? undefined : '/settings'}>
      <form onSubmit={submit} noValidate className="mx-auto flex max-w-sm flex-col gap-5">
        {forced && <p className="text-muted">{S.auth.setPinIntro}</p>}
        <PinInput id="new-pin" label={S.auth.newPin} value={pin} onChange={setPin} autoFocus />
        <PinInput id="confirm-pin" label={S.auth.confirmPin} value={confirm} onChange={setConfirm} />
        <PinRules rules={rules} />
        {error && (
          <p role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" block loading={busy} disabled={!valid} icon={<KeyRound className="size-5" aria-hidden="true" />}>
          {S.auth.savePin}
        </Button>
        {forced && (
          <Button variant="ghost" block icon={<LogOut className="size-5" aria-hidden="true" />} onClick={() => void signOut()}>
            {S.nav.signOut}
          </Button>
        )}
      </form>
    </Page>
  )
}
