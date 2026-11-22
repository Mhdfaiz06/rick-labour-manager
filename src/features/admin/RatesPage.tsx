import { useState, type FormEvent } from 'react'
import { Plus, Wallet } from 'lucide-react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Banner } from '../../components/ui/Banner'
import { Modal } from '../../components/ui/Modal'
import { Input } from '../../components/ui/Input'
import { SkeletonList } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorCard } from '../../components/ui/ErrorCard'
import { useToast } from '../../components/ui/Toast'
import { useAsync } from '../../hooks/useAsync'
import { formatDate, formatDateTime, isValidDate, todayIST } from '../../lib/dates'
import { formatRupees, parseRupees } from '../../lib/money'
import { friendlyError } from '../../lib/errors'
import { S } from '../../lib/strings'
import { Info } from 'lucide-react'
import { addRate, listRates } from './api'

function AddRateSheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(todayIST())
  const [basic, setBasic] = useState('')
  const [grass, setGrass] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const b = parseRupees(basic)
    const g = parseRupees(grass)
    if (!isValidDate(date)) return setError('Please choose the date the new rate starts.')
    if (!b || b <= 0) return setError('Basic wage must be more than ₹0.')
    if (g === null) return setError("Grass-cutting allowance can't be negative.")
    setBusy(true)
    setError(null)
    try {
      await addRate(date, b, g)
      onSaved()
    } catch (err) {
      setError(friendlyError(err))
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={S.admin.addRate} variant="sheet" locked={busy}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input
          id="r-date"
          type="date"
          label={S.admin.effectiveFrom}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <Input
          id="r-basic"
          label={S.admin.basicRate}
          prefix="₹"
          inputMode="numeric"
          value={basic}
          placeholder="850"
          onChange={(e) => setBasic(e.target.value)}
        />
        <Input
          id="r-grass"
          label={S.admin.grassRate}
          prefix="₹"
          inputMode="numeric"
          value={grass}
          placeholder="150"
          onChange={(e) => setGrass(e.target.value)}
        />
        <p className="text-sm text-muted">{S.admin.rateNote}</p>
        {error && (
          <p role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" block loading={busy}>
          {S.common.save}
        </Button>
      </form>
    </Modal>
  )
}

export default function RatesPage() {
  const toast = useToast()
  const rates = useAsync(listRates, [])
  const [adding, setAdding] = useState(false)
  const today = todayIST()
  const current = rates.data?.find((r) => r.effective_from <= today)

  return (
    <Page
      title={S.admin.ratesTitle}
      actions={
        <Button icon={<Plus className="size-5" aria-hidden="true" />} onClick={() => setAdding(true)}>
          {S.admin.addRate}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Banner icon={Info}>{S.admin.rateNote}</Banner>
        {rates.status === 'error' && !rates.data ? (
          <ErrorCard message={rates.error} onRetry={rates.reload} />
        ) : !rates.data ? (
          <SkeletonList rows={2} />
        ) : rates.data.length === 0 ? (
          <EmptyState icon={Wallet} message="No wage rate yet." />
        ) : (
          <ul className="flex flex-col gap-2">
            {rates.data.map((r) => {
              const tone = r.effective_from > today ? 'warning' : r.id === current?.id ? 'accent' : 'neutral'
              const label =
                r.effective_from > today
                  ? S.admin.rateFuture
                  : r.id === current?.id
                    ? S.admin.rateCurrent
                    : S.admin.ratePast
              return (
                <li
                  key={r.id}
                  className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">
                      {S.admin.effectiveFrom} {formatDate(r.effective_from)}
                    </p>
                    <Badge tone={tone}>{label}</Badge>
                  </div>
                  <p className="tabular mt-1">
                    {formatRupees(r.basic_rate)} {S.statements.perDay} · {formatRupees(r.grass_rate)}{' '}
                    {S.statements.grassPerDay}
                  </p>
                  <p className="mt-1 text-xs text-muted">Added {formatDateTime(r.created_at)}</p>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      {adding && (
        <AddRateSheet
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false)
            toast.success(S.admin.rateAdded)
            rates.reload()
          }}
        />
      )}
    </Page>
  )
}
