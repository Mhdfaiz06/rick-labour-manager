// Problem reports: send (RPC), screenshot upload (private Storage bucket), my reports.
import { supabase } from '../../lib/supabase'
import type { ReportCategory, ReportStatus } from './reportInfo'

export const SHOT_BUCKET = 'report-shots'

export interface MyReport {
  id: string
  report_no: number
  category: ReportCategory
  description: string
  status: ReportStatus
  app_version: string
  page: string
  screenshot_path: string | null
  created_at: string
  updated_at: string
  /** The developer's replies (v2.4.2), oldest first. */
  replies: { id: number; body: string; created_at: string }[]
}

export async function sendReport(input: {
  category: ReportCategory
  description: string
  appVersion: string
  page: string
  device: string
  entryId: string | null
}): Promise<{ id: string; report_no: number }> {
  const { data, error } = await supabase.rpc('send_report', {
    p_category: input.category,
    p_description: input.description,
    p_app_version: input.appVersion,
    p_page: input.page,
    p_device: input.device,
    p_entry: input.entryId ?? undefined,
  })
  if (error) throw error
  return data as { id: string; report_no: number }
}

/** Uploads the (already compressed) screenshot for my report and links it. */
export async function attachScreenshot(userId: string, reportId: string, jpeg: Blob): Promise<void> {
  const path = `${userId}/${reportId}.jpg`
  const up = await supabase.storage.from(SHOT_BUCKET).upload(path, jpeg, { contentType: 'image/jpeg', upsert: false })
  if (up.error) throw up.error
  const { error } = await supabase.rpc('attach_report_screenshot', { p_report: reportId })
  if (error) throw error
}

/** A link to view a screenshot for 10 minutes (only the sender and the developer get one). */
export async function screenshotUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(SHOT_BUCKET).createSignedUrl(path, 600)
  if (error) throw error
  return data.signedUrl
}

export async function listMyReports(userId: string): Promise<MyReport[]> {
  const { data, error } = await supabase
    .from('reports')
    .select('id, report_no, category, description, status, app_version, page, screenshot_path, created_at, updated_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw error
  const ids = data.map((r) => r.id)
  const msgs = ids.length
    ? await supabase.from('report_messages').select('id, report_id, body, created_at').in('report_id', ids).order('created_at')
    : { data: [], error: null }
  if (msgs.error) throw msgs.error
  return data.map((r) => ({
    ...(r as Omit<MyReport, 'replies'>),
    replies: (msgs.data ?? []).filter((m) => m.report_id === r.id).map(({ id, body, created_at }) => ({ id, body, created_at })),
  }))
}
