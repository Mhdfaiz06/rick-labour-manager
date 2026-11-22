import { useState, type FormEvent } from 'react'
import { Info } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Banner } from '../../components/ui/Banner'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { PinInput } from '../../components/ui/PinInput'
import { useToast } from '../../components/ui/Toast'
import { useAuth, useProfile } from '../../hooks/useAuth'
import { friendlyError } from '../../lib/errors'
import { isValidPin } from '../../lib/phone'
import { S } from '../../lib/strings'
import { DevPage } from './DevPage'
import { changeOwnName, changeOwnPin } from './api'

function NameForm() {
  const me = useProfile()
  const { refreshProfile } = useAuth()
  const toast = useToast()
  const [name, setName] = useState(me.full_name)
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{6}$/.test(pin)) return setError(S.auth.badPinLength)
    setBusy(true)
    setError(null)
    try {
      await changeOwnName(pin, name)
      await refreshProfile()
      toast.success(S.dev.nameSaved)
      setPin('')
    } catch (err) {
      setError(friendlyError(err))
      setPin('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={S.dev.changeName}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input
          id="me-name"
          label={S.admin.fullName}
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
        />
        <PinInput id="me-name-pin" label={S.dev.currentPin} value={pin} onChange={setPin} />
        {error && (
          <p role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <Button type="submit" loading={busy} disabled={name.trim() === me.full_name}>
          {S.dev.changeName}
        </Button>
      </form>
    </Card>
  )
}

function PinForm() {
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{6}$/.test(current)) return setError(S.auth.badPinLength)
    if (!isValidPin(next)) return setError(S.dev.pinRules)
    if (next !== again) return setError(S.dev.pinMismatch)
    setBusy(true)
    setError(null)
    try {
      await changeOwnPin(current, next, again)
      toast.success(S.dev.pinSaved)
      setCurrent('')
      setNext('')
      setAgain('')
    } catch (err) {
      setError(friendlyError(err))
      setCurrent('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={S.dev.changePin}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <PinInput id="me-pin-current" label={S.dev.currentPin} value={current} onChange={setCurrent} />
        <PinInput id="me-pin-new" label={S.dev.newPin} value={next} onChange={setNext} />
        <PinInput id="me-pin-again" label={S.dev.newPinAgain} value={again} onChange={setAgain} />
        <p className="text-sm text-muted">{S.dev.pinRules}</p>
        {error && (
          <p role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <Button type="submit" loading={busy}>
          {S.dev.changePin}
        </Button>
      </form>
    </Card>
  )
}

export default function AccountPage() {
  return (
    <DevPage title={S.dev.tabs.account}>
      <div className="flex max-w-xl flex-col gap-4">
        <Banner icon={Info}>{S.dev.accountIntro}</Banner>
        <NameForm />
        <PinForm />
      </div>
    </DevPage>
  )
}
