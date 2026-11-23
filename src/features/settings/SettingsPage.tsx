import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Download, KeyRound, LogOut, RefreshCw } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Segmented } from '../../components/ui/Segmented'
import { useToast } from '../../components/ui/Toast'
import { SignOutDialog } from '../../components/layout/SignOutDialog'
import { useProfile } from '../../hooks/useAuth'
import { useTheme } from '../../hooks/useTheme'
import { formatPhone } from '../../lib/phone'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import type { TextSize, ThemeChoice } from '../../lib/theme'
import { checkForUpdate, isInstalled } from '../pwa/update'
import { useRoads } from '../common/useRoads'
import { roadAccessLabel } from '../common/api'
import { WeekEndCard } from './WeekEndCard'
import { PushCard } from '../notifications/PushCard'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  )
}

export default function SettingsPage() {
  const profile = useProfile()
  const roads = useRoads()
  const { theme, setTheme, textSize, setTextSize } = useTheme()
  const toast = useToast()
  const [checking, setChecking] = useState(false)
  const [signOut, setSignOut] = useState(false)

  const update = async () => {
    setChecking(true)
    try {
      const found = await checkForUpdate()
      toast.info(found ? S.settings.updating : S.settings.upToDate)
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setChecking(false)
    }
  }

  return (
    <Page title={S.settings.title}>
      <div className="mx-auto flex max-w-xl flex-col gap-4">
        <Card title={S.settings.profile}>
          <dl className="divide-y divide-border">
            <Row label={S.settings.name}>{profile.full_name}</Row>
            <Row label={S.settings.mobile}>
              <span className="tabular">{formatPhone(profile.phone)}</span>
            </Row>
            <Row label={S.settings.role}>{S.roles[profile.role]}</Row>
            <Row label={S.settings.access}>{roadAccessLabel(profile.road_access, roads.all)}</Row>
          </dl>
        </Card>

        <WeekEndCard />

        <PushCard />

        <Card title={S.settings.security} padded={false}>
          {/* The developer's PIN is not a Supabase password: it is changed in the developer dashboard. */}
          <Link
            to={profile.role === 'developer' ? '/developer/account' : '/change-pin'}
            className="flex min-h-12 items-center gap-3 px-4 pb-3 hover:bg-surface-2"
          >
            <KeyRound className="size-5 text-primary" aria-hidden="true" />
            <span className="flex-1 font-medium">{S.settings.changePin}</span>
            <ChevronRight className="size-5 text-muted" aria-hidden="true" />
          </Link>
        </Card>

        <Card title={S.settings.appearance}>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <span id="theme-label" className="text-sm font-medium">
                {S.settings.theme}
              </span>
              <Segmented<ThemeChoice>
                label={S.settings.theme}
                value={theme}
                onChange={setTheme}
                options={[
                  { value: 'light', label: S.settings.light },
                  { value: 'dark', label: S.settings.dark },
                  { value: 'system', label: S.settings.system },
                ]}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{S.settings.textSize}</span>
              <Segmented<TextSize>
                label={S.settings.textSize}
                value={textSize}
                onChange={setTextSize}
                options={[
                  { value: 'normal', label: S.settings.normal },
                  { value: 'large', label: S.settings.large },
                ]}
              />
            </div>
          </div>
        </Card>

        <Card title={S.settings.app}>
          <dl className="mb-3 divide-y divide-border">
            <Row label={S.settings.version}>{__APP_VERSION__}</Row>
          </dl>
          <Button variant="secondary" block loading={checking} icon={<RefreshCw className="size-4" aria-hidden="true" />} onClick={() => void update()}>
            {checking ? S.settings.checking : S.settings.checkUpdate}
          </Button>
          {!isInstalled() && (
            <div className="mt-4 flex gap-3 rounded-lg bg-surface-2 p-3 text-sm">
              <Download className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <p className="font-semibold">{S.settings.install}</p>
                <p className="text-muted">{S.settings.installHelp}</p>
              </div>
            </div>
          )}
        </Card>

        <Button variant="danger" size="lg" block icon={<LogOut className="size-5" aria-hidden="true" />} onClick={() => setSignOut(true)}>
          {S.settings.signOut}
        </Button>
      </div>
      <SignOutDialog open={signOut} onClose={() => setSignOut(false)} />
    </Page>
  )
}
