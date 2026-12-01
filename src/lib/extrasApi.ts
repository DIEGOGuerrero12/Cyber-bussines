import { supabase } from './supabase'
import { friendly } from './api'
import type { Snapshot } from './reports'

const fail = (error: { message: string } | null) => { if (error) throw new Error(friendly(error.message)) }
const str = (value: unknown) => (value as string | null) ?? ''

/* ───────────── Asistencia ───────────── */
/** Confirma de una vez a todas las personas con asistencia registrada (emite sus constancias). */
export async function confirmAllRegistered(eventId: string): Promise<number> {
  const { data, error } = await supabase.from('enrollments').update({ attendance: 'confirmada' }).eq('event_id', eventId).eq('attendance', 'registrada').select('user_id')
  fail(error)
  return data?.length ?? 0
}

/** Código del QR de asistencia de una jornada (solo lo ve la organización); se crea la primera vez. */
export async function getCheckinCode(eventId: string): Promise<string> {
  const found = await supabase.from('event_checkin').select('code').eq('event_id', eventId).maybeSingle()
  fail(found.error)
  if (found.data) return found.data.code
  return regenerateCheckin(eventId)
}
export async function regenerateCheckin(eventId: string): Promise<string> {
  const code = crypto.randomUUID().replace(/-/g, '')
  fail((await supabase.from('event_checkin').upsert({ event_id: eventId, code, created_at: new Date().toISOString() })).error)
  return code
}
export async function checkIn(eventId: string, code: string): Promise<{ title: string; status: string }> {
  const { data, error } = await supabase.rpc('check_in', { p_event: eventId, p_code: code })
  fail(error)
  return data as { title: string; status: string }
}

export type EventCertificate = { folio: string; name: string; issuedAt: string }
export async function loadEventCertificates(eventId: string): Promise<EventCertificate[]> {
  const { data, error } = await supabase.from('certificates').select('folio, issued_at, profiles(full_name)').eq('event_id', eventId).order('issued_at')
  fail(error)
  return (data ?? []).map((row: any) => ({ folio: row.folio, issuedAt: row.issued_at, name: row.profiles?.full_name ?? 'Participante' }))
}

/** Asistencias confirmadas de una persona, con la hora de su jornada, para calcular sus horas de voluntariado. */
export async function loadMyConfirmed(userId: string) {
  const { data, error } = await supabase.from('enrollments').select('attendance, events(event_time, end_time)').eq('user_id', userId).eq('attendance', 'confirmada')
  fail(error)
  return (data ?? []).map((row: any) => ({ attendance: row.attendance as string, time: str(row.events?.event_time).slice(0, 5), endTime: str(row.events?.end_time).slice(0, 5) }))
}

/* ───────────── Reportes de impacto ───────────── */
export async function createImpactReport(projectId: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_impact_report', { p_project: projectId })
  fail(error)
  return data as string
}
export type ImpactReportListItem = { folio: string; created_at: string }

export async function loadImpactReports(projectId: string, page: number) {
  const pageSize = 10
  const start = page * pageSize
  const { data, error } = await supabase.from('impact_reports').select('folio, created_at')
    .eq('project_id', projectId).order('created_at', { ascending: false }).order('folio', { ascending: false })
    .range(start, start + pageSize)
  fail(error)
  const reports = (data ?? []) as ImpactReportListItem[]
  return { reports: reports.slice(0, pageSize), hasMore: reports.length > pageSize }
}

export type ReportRecord = { folio: string; created_at: string; snapshot: Snapshot }
export async function verifyReport(folio: string): Promise<ReportRecord | null> {
  const { data, error } = await supabase.rpc('verify_report', { p_folio: folio })
  fail(error)
  return (data as ReportRecord | null) ?? null
}

/* ───────────── Perfil público de la organización ───────────── */
export type OrgImpact = {
  org: { id: string; name: string; role: string; status: string; logo: string | null; towns: string[] }
  totals: { planted: number; reviewed: number; alive: number; area_m2: number; waste_kg: number }
  projects: { id: string; title: string; town: string; category: string }[]
  events: number
  people: number
}
export async function loadOrgImpact(orgId: string): Promise<OrgImpact | null> {
  const { data, error } = await supabase.rpc('org_impact', { p_org: orgId })
  fail(error)
  return (data as OrgImpact | null) ?? null
}
export async function saveOrgProfile(userId: string, patch: { logoUrl?: string; towns?: string[]; organization?: string }) {
  const row: Record<string, unknown> = {}
  if (patch.logoUrl !== undefined) row.logo_url = patch.logoUrl || null
  if (patch.towns) row.towns = patch.towns
  if (patch.organization !== undefined) row.organization = patch.organization
  fail((await supabase.from('profiles').update(row).eq('id', userId)).error)
}
