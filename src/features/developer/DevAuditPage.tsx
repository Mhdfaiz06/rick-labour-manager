import { Info } from 'lucide-react'
import { Banner } from '../../components/ui/Banner'
import { useProfile } from '../../hooks/useAuth'
import { S } from '../../lib/strings'
import { DevPage } from './DevPage'
import { ActivityLog } from './ActivityLog'

/** Everything done by the developer account (audit_log rows can never be changed or deleted). */
export default function DevAuditPage() {
  const me = useProfile()
  return (
    <DevPage title={S.dev.tabs.audit}>
      <div className="flex flex-col gap-4">
        <Banner icon={Info}>{S.dev.auditIntro}</Banner>
        <ActivityLog actor={me.id} />
      </div>
    </DevPage>
  )
}
