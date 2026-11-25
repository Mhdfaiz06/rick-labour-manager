// send-push – pushes one notification to the recipient's phones (Web Push).
//
// Called by the database (pg_net) right after a notification row is created: POST { id }.
// No secret is needed: the function only sends a notification that exists and has not been pushed
// yet (claim_push marks it, so each one goes out once), and only to its own recipient's phones.
// Gone subscriptions (404 / 410) are deleted.

import type { createClient as CreateClient } from 'npm:@supabase/supabase-js@2.119.2'
import { HttpError, readBody, serve, type Env } from '../_shared/http.ts'
import { sendPush, type PushResult, type Vapid } from '../_shared/webpush.ts'

export interface PushEnv extends Env {
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
}

interface Claimed {
  notification: { id: number; type: string; title: string; body: string; entry_id: string | null; report_id?: string | null }
  subscriptions: { endpoint: string; p256dh: string; auth: string }[]
}

/** DGM notifications say "Review"; supervisor notifications say "View". */
const REVIEW = new Set(['entry.submitted', 'entry.resubmitted', 'entry.revised', 'entry.edited'])

export function makeHandler(deps: { createClient: typeof CreateClient; env: PushEnv; fetch?: typeof fetch }) {
  const { env } = deps
  return (req: Request) =>
    serve(env, req, async () => {
      if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) throw new HttpError(503, 'Push is not set up.')
      const id = Number((await readBody(req)).id)
      if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Bad notification id.')
      const db = deps.createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const { data, error } = await db.rpc('claim_push', { p_id: id })
      if (error) throw error
      const c = data as Claimed | null
      if (!c) return { sent: 0, note: 'nothing to send' }

      const n = c.notification
      const payload = {
        title: n.title,
        body: n.body,
        url: n.entry_id
          ? `/statements/${n.entry_id}`
          : n.type === 'report.new' && n.report_id
            ? `/developer/reports/${n.report_id}`
            : n.type === 'report.reply' && n.report_id
              ? `/help/reports?r=${n.report_id}`
              : n.type.startsWith('attendance.')
                ? '/attendance/live?tab=week'
                : '/notifications',
        action: REVIEW.has(n.type) ? 'Review' : n.type === 'report.new' ? 'Open' : 'View',
        tag: `rick-${n.id}`,
      }
      const vapid: Vapid = {
        publicKey: env.VAPID_PUBLIC_KEY,
        privateKey: env.VAPID_PRIVATE_KEY,
        subject: env.VAPID_SUBJECT || 'https://rick-labour.pages.dev',
      }
      const results: PushResult[] = await Promise.all(
        c.subscriptions.map((s) => sendPush(s, payload, vapid, deps.fetch)),
      )
      const gone = results.filter((r) => r.expired).map((r) => r.endpoint)
      if (gone.length) await db.from('push_subscriptions').delete().in('endpoint', gone)
      const ok = results.filter((r) => r.status >= 200 && r.status < 300).map((r) => r.endpoint)
      if (ok.length) await db.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).in('endpoint', ok)
      return { sent: ok.length, removed: gone.length, failed: results.length - ok.length - gone.length }
    })
}
