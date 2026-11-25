import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ImagePlus, Mail, Send, Trash2 } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Select } from '../../components/ui/Select'
import { Spinner } from '../../components/ui/Spinner'
import { Textarea } from '../../components/ui/Textarea'
import { useToast } from '../../components/ui/Toast'
import { buttonClasses } from '../../components/ui/styles'
import { useProfile } from '../../hooks/useAuth'
import { formatDateTime } from '../../lib/dates'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { RUNNING_VERSION } from '../pwa/appUpdate'
import { isInstalled } from '../pwa/update'
import { useUnsavedWork } from '../pwa/unsavedWork'
import { attachScreenshot, sendReport } from './api'
import { compressImage } from './compressImage'
import { lastPage } from './lastPage'
import {
  MAX_DESCRIPTION,
  MIN_DESCRIPTION,
  REPORT_CATEGORIES,
  SCREENSHOT_MAX_INPUT_BYTES,
  describeDevice,
  entryIdFromPath,
  reportMailto,
  type ReportCategory,
  type ReportInfo,
} from './reportInfo'

/** Help → Report a problem: send in the app (with an optional screenshot) or by email. */
export default function ReportPage() {
  const profile = useProfile()
  const toast = useToast()
  const navigate = useNavigate()
  const [category, setCategory] = useState<ReportCategory>('bug')
  const [description, setDescription] = useState('')
  const [shot, setShot] = useState<Blob | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [shotError, setShotError] = useState<string | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  // Taken when the form opens: what is attached is exactly what the user sees.
  const [info] = useState<ReportInfo>(() => ({
    appVersion: RUNNING_VERSION,
    page: lastPage() || '/',
    device: describeDevice(navigator.userAgent, isInstalled(), window.screen?.width ?? window.innerWidth, window.screen?.height ?? window.innerHeight),
    when: formatDateTime(new Date()),
    user: `${profile.full_name} (${S.roles[profile.role]})`,
  }))

  const preview = useMemo(() => (shot ? URL.createObjectURL(shot) : null), [shot])
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  const text = description.trim()
  const tooShort = text.length < MIN_DESCRIPTION
  useUnsavedWork(!sent && (description.trim() !== '' || !!shot), { hasDraft: false })

  const pick = async (file: File | undefined) => {
    setShotError(null)
    if (!file) return
    if (!file.type.startsWith('image/') || file.size > SCREENSHOT_MAX_INPUT_BYTES) {
      setShotError(file.type.startsWith('image/') ? S.help.screenshotTooBig : S.help.screenshotBad)
      return
    }
    setPreparing(true)
    try {
      setShot(await compressImage(file))
    } catch (e) {
      setShotError(e instanceof Error && e.message === 'too-big' ? S.help.screenshotTooBig : S.help.screenshotBad)
    } finally {
      setPreparing(false)
    }
  }

  const send = async () => {
    setShowErrors(true)
    if (tooShort || busy) return
    setBusy(true)
    try {
      const r = await sendReport({
        category,
        description: text,
        appVersion: info.appVersion,
        page: info.page,
        device: info.device,
        entryId: entryIdFromPath(info.page),
      })
      let shotFailed = false
      if (shot) {
        try {
          await attachScreenshot(profile.id, r.id, shot)
        } catch {
          shotFailed = true
        }
      }
      setSent(true)
      if (shotFailed) toast.error(S.help.sentNoShot)
      else toast.success(S.help.sent)
      navigate('/help/reports', { replace: true })
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  const mailto = reportMailto(category, text, info)

  return (
    <Page title={S.help.reportTitle} back="/help">
      <div className="mx-auto flex max-w-xl flex-col gap-4">
        <Card>
          <div className="flex flex-col gap-4">
            <Select
              id="report-category"
              label={S.help.category}
              value={category}
              onChange={(e) => setCategory(e.target.value as ReportCategory)}
              options={REPORT_CATEGORIES}
            />
            <Textarea
              id="report-description"
              label={S.help.description}
              hint={`${S.help.descriptionHint} ${S.help.descriptionCount(text.length, MAX_DESCRIPTION)}`}
              rows={5}
              maxLength={MAX_DESCRIPTION}
              value={description}
              required
              error={showErrors && tooShort ? S.help.descriptionShort : null}
              onChange={(e) => setDescription(e.target.value)}
            />

            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">{S.help.screenshot}</p>
              <p id="report-shot-hint" className="text-sm text-muted">
                {S.help.screenshotHint}
              </p>
              {preview ? (
                <div className="flex items-start gap-3">
                  <img src={preview} alt={S.help.screenshotAlt} className="max-h-48 rounded-lg border border-border object-contain" />
                  <Button variant="secondary" icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => setShot(null)}>
                    {S.help.removeScreenshot}
                  </Button>
                </div>
              ) : (
                <label className={buttonClasses('secondary', 'md', false) + ' cursor-pointer self-start focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary'}>
                  {preparing ? <Spinner /> : <ImagePlus className="size-4" aria-hidden="true" />}
                  {preparing ? S.help.preparing : S.help.addScreenshot}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    aria-describedby="report-shot-hint"
                    disabled={preparing}
                    onChange={(e) => {
                      void pick(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                </label>
              )}
              {shotError && (
                <p role="alert" className="text-sm font-medium text-danger">
                  {shotError}
                </p>
              )}
            </div>
          </div>
        </Card>

        <Card title={S.help.attached}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-muted">{S.help.infoVersion}</dt>
            <dd className="tabular font-medium">{info.appVersion}</dd>
            <dt className="text-muted">{S.help.infoPage}</dt>
            <dd className="font-medium break-all">{info.page}</dd>
            <dt className="text-muted">{S.help.infoDevice}</dt>
            <dd className="font-medium">{info.device}</dd>
            <dt className="text-muted">{S.help.infoWhen}</dt>
            <dd className="font-medium">{info.when}</dd>
            <dt className="text-muted">{S.help.infoUser}</dt>
            <dd className="font-medium">{info.user}</dd>
          </dl>
          <p className="mt-3 text-sm text-muted">{S.help.attachedNote}</p>
        </Card>

        <div className="flex flex-col gap-2">
          <Button size="lg" block loading={busy} icon={<Send className="size-5" aria-hidden="true" />} onClick={() => void send()}>
            {busy ? S.help.sending : S.help.sendInApp}
          </Button>
          <a
            href={tooShort ? undefined : mailto}
            role={tooShort ? 'button' : undefined}
            tabIndex={0}
            aria-disabled={tooShort || undefined}
            onClick={(e) => {
              if (!tooShort) return
              e.preventDefault()
              setShowErrors(true)
            }}
            onKeyDown={(e) => {
              if (tooShort && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault()
                setShowErrors(true)
              }
            }}
            className={buttonClasses('secondary', 'lg', true) + ' cursor-pointer'}
          >
            <Mail className="size-5" aria-hidden="true" />
            {S.help.sendByEmail}
          </a>
          <p className="text-sm text-muted">{S.help.emailNote}</p>
        </div>
      </div>
    </Page>
  )
}
