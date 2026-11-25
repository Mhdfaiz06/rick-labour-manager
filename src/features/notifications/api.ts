// In-app notifications (read and mark read; rows are created by the database) and phone push setup.
import { supabase } from '../../lib/supabase'

export interface AppNotification {
  id: number
  type: string
  title: string
  body: string
  entry_id: string | null
  /** Problem reports (v2.4.1+): a new report (developer) or a reply to mine. */
  report_id: string | null
  created_at: string
  read_at: string | null
}

/** DGM notifications open the entry for review; supervisor ones to view it. */
export const isReviewType = (t: string) =>
  t === 'entry.submitted' || t === 'entry.resubmitted' || t === 'entry.revised' || t === 'entry.edited'

/** Where a notification leads: its entry, a report, or Live attendance for attendance reminders. */
export function notificationLink(n: Pick<AppNotification, 'type' | 'entry_id' | 'report_id'>): string | null {
  if (n.entry_id) return `/statements/${n.entry_id}`
  if (n.type === 'report.new' && n.report_id) return `/developer/reports/${n.report_id}`
  if (n.type === 'report.reply' && n.report_id) return `/help/reports?r=${n.report_id}`
  return n.type.startsWith('attendance.') ? '/attendance/live?tab=week' : null
}

export async function listNotifications(limit = 60): Promise<AppNotification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('id, type, title, body, entry_id, report_id, created_at, read_at')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data
}

export async function unreadCount(): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null)
  if (error) throw error
  return count ?? 0
}

/** null = all of mine. */
export async function markRead(ids: number[] | null): Promise<void> {
  const { error } = await supabase.rpc('mark_notifications_read', { p_ids: ids ?? undefined })
  if (error) throw error
}

// ------------------------------------------------------------------ phone push
export const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

export type PushState =
  | 'unsupported' // browser can't do push
  | 'ios-install' // iPhone/iPad: only works once added to the Home Screen
  | 'not-configured' // the app has no push key yet
  | 'denied' // the user blocked notifications for this site
  | 'off'
  | 'on'

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}
function isStandalone(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
}

export async function pushState(): Promise<PushState> {
  if (isIos() && !isStandalone()) return 'ios-install'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  if (!VAPID_PUBLIC_KEY) return 'not-configured'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'on' : 'off'
}

function keyBytes(b64u: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4))
  const out = new Uint8Array(new ArrayBuffer(s.length))
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

/** Ask permission, subscribe this phone and register it. Returns the resulting state. */
export async function enablePush(): Promise<PushState> {
  if (!VAPID_PUBLIC_KEY) return 'not-configured'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  const reg = await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }))
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: json.endpoint,
    p_p256dh: json.keys.p256dh,
    p_auth: json.keys.auth,
    p_user_agent: navigator.userAgent,
  })
  if (error) throw error
  return 'on'
}

export async function disablePush(): Promise<PushState> {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (sub) {
    await supabase.rpc('delete_push_subscription', { p_endpoint: sub.endpoint })
    await sub.unsubscribe()
  }
  return 'off'
}
