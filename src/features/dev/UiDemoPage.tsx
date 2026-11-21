// Development-only showcase of the UI kit (route /dev/ui, not in production builds).
import { useEffect, useState } from 'react'
import { ClipboardList, IndianRupee, Inbox, Users, WifiOff } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { NumberStepper } from '../../components/ui/NumberStepper'
import { SearchInput } from '../../components/ui/SearchInput'
import { ToggleChip } from '../../components/ui/ToggleChip'
import { Badge, StatusBadge } from '../../components/ui/Badge'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Modal } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/Toast'
import { Skeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { Segmented } from '../../components/ui/Segmented'
import { Stat } from '../../components/ui/Stat'
import { Banner } from '../../components/ui/Banner'
import { Switch } from '../../components/ui/Switch'
import { PinInput } from '../../components/ui/PinInput'
import { useTheme } from '../../hooks/useTheme'
import type { ThemeChoice } from '../../lib/theme'
import { formatRupees } from '../../lib/money'
import { DAY_KEYS } from '../../lib/wages'

export default function UiDemoPage() {
  const { theme, setTheme, textSize, setTextSize } = useTheme()
  const toast = useToast()
  const [days, setDays] = useState<Record<string, boolean>>({ mon: true, tue: true })
  const [grass, setGrass] = useState(1)
  const [q, setQ] = useState('')
  const [pin, setPin] = useState('')
  const [dialog, setDialog] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [on, setOn] = useState(true)

  // ?theme=light|dark for screenshots
  useEffect(() => {
    const t = new URLSearchParams(location.search).get('theme')
    if (t === 'light' || t === 'dark') setTheme(t)
  }, [setTheme])

  return (
    <Page title="UI kit">
      <div className="grid gap-4">
        <Card title="Theme">
          <div className="grid gap-3">
            <Segmented<ThemeChoice>
              label="Theme"
              value={theme}
              onChange={setTheme}
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
                { value: 'system', label: 'System' },
              ]}
            />
            <Segmented
              label="Text size"
              value={textSize}
              onChange={setTextSize}
              options={[
                { value: 'normal', label: 'Normal' },
                { value: 'large', label: 'Large' },
              ]}
            />
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="This week's total" value={formatRupees(123450)} icon={IndianRupee} tone="accent" />
          <Stat label="Pending approval" value="3" icon={ClipboardList} tone="warning" to="/dev/ui" />
          <Stat label="Approved this month" value={formatRupees(845600)} icon={IndianRupee} />
          <Stat label="Labourers active" value="42" icon={Users} tone="neutral" />
        </div>

        <Card title="Buttons">
          <div className="flex flex-wrap gap-2">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button variant="success">Approve</Button>
            <Button loading>Saving</Button>
            <Button size="lg" block>
              Send for approval
            </Button>
          </div>
        </Card>

        <Card title="Badges & banners">
          <div className="mb-3 flex flex-wrap gap-2">
            <StatusBadge status="pending" />
            <StatusBadge status="approved" />
            <StatusBadge status="rejected" />
            <Badge tone="primary">KK Road</Badge>
            <Badge>All roads</Badge>
          </div>
          <div className="grid gap-2">
            <Banner icon={WifiOff} tone="warning">
              You're offline – changes are saved on this phone.
            </Banner>
            <Banner icon={Inbox} onDismiss={() => {}}>
              Continue draft – KK Road, week ending 14 Dec
            </Banner>
          </div>
        </Card>

        <Card title="Inputs">
          <div className="grid gap-4 md:grid-cols-2">
            <Input id="d-phone" label="Mobile number" prefix="+91" inputMode="numeric" placeholder="98765 43210" />
            <Input id="d-err" label="Section / chainage" error="Please enter the section / chainage." />
            <Select
              id="d-road"
              label="Road"
              options={[
                { value: 'KK', label: 'KK Road' },
                { value: 'VC', label: 'VC Road' },
              ]}
            />
            <SearchInput label="Search labourers" value={q} onChange={setQ} />
            <NumberStepper id="d-grass" label="Grass-cutting days" value={grass} max={6} onChange={setGrass} />
            <Switch checked={on} onChange={setOn} label="Active" showLabel />
            <PinInput id="d-pin" label="6-digit PIN" value={pin} onChange={setPin} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {DAY_KEYS.map((k) => (
              <ToggleChip key={k} pressed={!!days[k]} onToggle={() => setDays({ ...days, [k]: !days[k] })}>
                {k[0].toUpperCase() + k.slice(1)}
              </ToggleChip>
            ))}
          </div>
        </Card>

        <Card title="Feedback">
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => toast.success('Statement approved.')}>
              Toast
            </Button>
            <Button variant="secondary" onClick={() => toast.info('Ravi K removed.', { label: 'Undo', onClick: () => {} })}>
              Toast with undo
            </Button>
            <Button variant="secondary" onClick={() => toast.error("Couldn't reach the server.")}>
              Error toast
            </Button>
            <Button variant="secondary" onClick={() => setDialog(true)}>
              Dialog
            </Button>
            <Button variant="secondary" onClick={() => setSheet(true)}>
              Bottom sheet
            </Button>
          </div>
          <div className="mt-4 grid gap-2">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-16" />
          </div>
        </Card>

        <EmptyState icon={Inbox} message="No statements yet." hint="Start with a new weekly entry." action={<Button>New weekly entry</Button>} />
      </div>

      <ConfirmDialog
        open={dialog}
        title="Send for approval?"
        confirmLabel="Send"
        onConfirm={() => setDialog(false)}
        onCancel={() => setDialog(false)}
      >
        Net payable ₹4,900. After sending you can't change it unless the DGM rejects it.
      </ConfirmDialog>
      <Modal open={sheet} onClose={() => setSheet(false)} title="Add labourer" variant="sheet">
        <SearchInput label="Search labourers" value={q} onChange={setQ} />
        <p className="mt-4 text-muted">List goes here.</p>
      </Modal>
    </Page>
  )
}
