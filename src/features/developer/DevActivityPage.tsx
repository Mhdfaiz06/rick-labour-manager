import { S } from '../../lib/strings'
import { DevPage } from './DevPage'
import { ActivityLog } from './ActivityLog'

export default function DevActivityPage() {
  return (
    <DevPage title={S.dev.tabs.activity}>
      <ActivityLog />
    </DevPage>
  )
}
