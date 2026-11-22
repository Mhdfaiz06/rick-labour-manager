import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { LogIn } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { PinInput } from '../../components/ui/PinInput'
import { Logo } from '../../components/layout/Logo'
import { NotConfigured } from '../../components/layout/Guards'
import { useAuth } from '../../hooks/useAuth'
import { isConfigured } from '../../lib/supabase'
import { DEVELOPER_PHONE, isDeveloperNumber, normalisePhone } from '../../lib/phone'
import { friendlyError } from '../../lib/errors'
import { readStore, writeStore } from '../../lib/storage'
import { S } from '../../lib/strings'
import { devSignIn, signInWithPin } from './api'
import { InstallBanner } from '../pwa/InstallBanner'

const LAST_PHONE = 'rick.lastPhone'

export function LoginPage() {
  const { session, profileState } = useAuth()
  const location = useLocation()
  const [phone, setPhone] = useState(() => readStore(LAST_PHONE) ?? '')
  const [pin, setPin] = useState('')
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [pinError, setPinError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    document.title = `${S.auth.signIn} · ${S.appName}`
  }, [])

  if (!isConfigured) return <NotConfigured />
  if (session && profileState.kind !== 'none') {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from && from !== '/login' ? from : '/'} replace />
  }

  const submit = async (e?: FormEvent, pinValue = pin) => {
    e?.preventDefault()
    if (busy) return
    setFormError(null)
    // The developer (system) account has a fixed, non-mobile number and its own sign-in with lockout.
    const dev = isDeveloperNumber(phone)
    const e164 = dev ? DEVELOPER_PHONE : normalisePhone(phone)
    setPhoneError(e164 ? null : S.auth.badPhone)
    setPinError(/^\d{6}$/.test(pinValue) ? null : S.auth.badPinLength)
    if (!e164 || !/^\d{6}$/.test(pinValue)) return
    setBusy(true)
    try {
      if (dev) await devSignIn(pinValue)
      else await signInWithPin(e164, pinValue)
      writeStore(LAST_PHONE, e164.slice(3))
      // Auth state change re-renders this page and redirects.
    } catch (err) {
      setFormError(friendlyError(err))
      setPin('')
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <Logo className="size-16" />
          <h1 className="text-xl font-bold">{S.appFullName}</h1>
        </div>
        <form
          onSubmit={submit}
          noValidate
          className="flex flex-col gap-5 rounded-2xl border border-border bg-surface p-5 shadow-[var(--shadow)]"
        >
          <Input
            id="phone"
            label={S.auth.mobile}
            prefix="+91"
            type="tel"
            inputMode="numeric"
            autoComplete="username"
            placeholder="98765 43210"
            value={phone}
            maxLength={16}
            error={phoneError}
            onChange={(e) => setPhone(e.target.value)}
          />
          <PinInput
            id="pin"
            label={S.auth.pin}
            value={pin}
            error={pinError}
            onChange={(v) => {
              setPin(v)
              setPinError(null)
            }}
            onComplete={(v) => {
              if (normalisePhone(phone) || isDeveloperNumber(phone)) void submit(undefined, v)
            }}
          />
          {formError && (
            <p
              role="alert"
              className="rounded-lg bg-danger/[var(--badge-alpha)] px-3 py-2 text-sm font-medium text-danger"
            >
              {formError}
            </p>
          )}
          <Button
            type="submit"
            size="lg"
            block
            loading={busy}
            icon={<LogIn className="size-5" aria-hidden="true" />}
          >
            {busy ? S.auth.signingIn : S.auth.signIn}
          </Button>
          <p className="text-center text-sm text-muted">{S.auth.forgot}</p>
        </form>
        <div className="mt-4">
          <InstallBanner />
        </div>
      </div>
    </main>
  )
}
