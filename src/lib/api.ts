import { supabase } from './supabase'
import { defaultImage } from '../data'
import type { Event } from '../data'

export type Role = 'Ciudadano' | 'Empresa' | 'Institución' | 'Administrador'
export const roles: Role[] = ['Ciudadano', 'Empresa', 'Institución']
const toDb: Record<string, string> = { Ciudadano: 'ciudadano', Empresa: 'empresa', 'Institución': 'institucion', Administrador: 'admin' }
const fromDb: Record<string, Role> = { ciudadano: 'Ciudadano', empresa: 'Empresa', institucion: 'Institución', admin: 'Administrador' }
export const roleToDb = (role: Role) => toDb[role]

export type OrgStatus = 'pendiente' | 'aprobada' | 'rechazada'
export type Profile = { id: string; name: string; role: Role; organization: string; orgStatus: OrgStatus; orgNote: string; logoUrl: string; towns: string[] }
/** Solo la ciudadanía (o quien aún no inicia sesión) reporta necesidades. */
export const canReportNeed = (profile: Profile | null) => !profile || profile.role === 'Ciudadano'
/** Quien revisa un reporte: la administración, o una institución/empresa aprobada que atiende el municipio del reporte. */
export const canReviewNeed = (profile: Profile | null, need: { town: string }) => Boolean(profile) && (profile!.role === 'Administrador' || ((profile!.role === 'Empresa' || profile!.role === 'Institución') && profile!.orgStatus === 'aprobada' && profile!.towns.includes(need.town)))
export const isOrg = (profile: Profile | null) => profile?.role === 'Empresa' || profile?.role === 'Institución'
export const isAdmin = (profile: Profile | null) => profile?.role === 'Administrador'

export type LogEntry = { id: string; note: string; createdAt: string; author: string }
export type PostKind = 'pregunta' | 'propuesta' | 'apoyo'
export type Post = { id: string; authorId: string; name: string; meta: string; text: string; createdAt: string; likes: number; liked: boolean; kind: PostKind; town: string; projectId: string | null; status: 'abierta' | 'cerrada'; hidden: boolean; hiddenReason: string; comments: { id: string; name: string; text: string; authorId: string; likes: number; liked: boolean; hidden: boolean; hiddenReason: string }[] }
export type Stats = { planted: number; reviewed: number; alive: number; area: number; waste: number; events: number; people: number; enrollments: number; confirmed: number; projectsCurrent: number }

export type Project = { id: string; ownerId: string | null; title: string; category: string; description: string; goal: string; town: string; siteLabel: string; lat: number; lng: number; goalPlants: number | null; goalArea: number | null; isDemo: boolean; ownerName: string; ownerStatus: OrgStatus | null; ownerLogo: string }
export type Plot = { id: string; projectId: string; name: string; areaM2: number | null }
export type MeasureKind = 'plantacion' | 'revision' | 'residuos' | 'superficie'
export type MeasureStatus = 'reportada' | 'verificada' | 'devuelta' | 'rechazada'
export type ActionNeeded = 'ninguna' | 'riego' | 'reposicion' | 'nueva_visita'
export type Measurement = { id: string; projectId: string; plotId: string | null; plotName: string; eventId: string | null; kind: MeasureKind; measuredOn: string; planted: number | null; reviewed: number | null; alive: number | null; replaced: number | null; area: number | null; waste: number | null; conditionNote: string; actionNeeded: ActionNeeded; method: string; notes: string; evidenceUrl: string; evidenceCaption: string; evidenceStage: '' | 'antes' | 'durante' | 'despues'; status: MeasureStatus; reviewNote: string; createdAt: string }
export type TaskKind = 'revision' | 'riego' | 'reposicion' | 'visita' | 'otra'
export type Task = { id: string; projectId: string; plotId: string | null; measurementId: string | null; eventId: string | null; title: string; kind: TaskKind; dueOn: string; responsible: string; status: 'abierta' | 'asignada' | 'atendida' }
export type Attendance = 'inscrito' | 'registrada' | 'confirmada'

const fail = (error: { message: string } | null) => { if (error) throw new Error(friendly(error.message)) }
export function friendly(message: string) {
  if (/Invalid login credentials/i.test(message)) return 'Correo o contraseña incorrectos.'
  if (/Email not confirmed/i.test(message)) return 'Confirma tu correo antes de iniciar sesión. Revisa tu bandeja de entrada.'
  if (/already registered|already been registered/i.test(message)) return 'Ya existe una cuenta con ese correo.'
  if (/Password should be at least/i.test(message)) return 'La contraseña debe tener al menos 8 caracteres.'
  if (/rate limit|too many/i.test(message)) return 'Demasiados intentos. Espera un momento e inténtalo de nuevo.'
  if (/Failed to fetch|NetworkError/i.test(message)) return 'No hay conexión con el servidor. Revisa tu internet.'
  if (/relation .* does not exist|schema cache|Could not find the .* column/i.test(message)) return 'La base de datos no está actualizada. Ejecuta las migraciones SQL pendientes del proyecto.'
  if (/row-level security/i.test(message)) return 'No tienes permiso para hacer esto con tu cuenta.'
  return message
}
const str = (value: unknown) => (value as string | null) ?? ''
const numOrNull = (value: unknown) => value == null ? null : Number(value)

/* ───────────── Perfil ───────────── */
export async function loadProfile(id: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('id, full_name, role, organization, org_status, org_note, logo_url, towns').eq('id', id).maybeSingle()
  fail(error)
  return data ? { id: data.id, name: data.full_name, role: fromDb[data.role] ?? 'Ciudadano', organization: str(data.organization), orgStatus: data.org_status, orgNote: str(data.org_note), logoUrl: str(data.logo_url), towns: data.towns ?? [] } : null
}

/* ───────────── Jornadas (eventos) ───────────── */
type EventRow = {
  id: string; organizer_id: string | null; title: string; category: string; organization: string | null; description: string | null; goal: string | null
  town: string; location: string | null; lat: number | null; lng: number | null; event_date: string | null; event_time: string | null; end_time: string | null; capacity: number
  materials: string | null; image_url: string | null; status: Event['status']; project_id: string | null; activity: string; support_type: string
  instructions: string | null; is_demo: boolean; plan: unknown; plan_version: number | null; source_post_id: string | null; need_id: string | null
}
const toEvent = (row: EventRow, joined: number): Event => ({
  id: row.id, organizerId: row.organizer_id, title: row.title, category: row.category, town: row.town, date: row.event_date ?? '', time: (row.event_time ?? '').slice(0, 5), endTime: (row.end_time ?? '').slice(0, 5),
  image: row.image_url || defaultImage(row.category), joined, capacity: row.capacity, plants: 0, survivors: 0, area: 0, waste: 0,
  status: row.status, description: row.description ?? undefined, organization: row.organization ?? undefined, goal: row.goal ?? undefined,
  materials: row.materials ?? undefined, location: row.location ?? undefined, lat: row.lat, lng: row.lng, projectId: row.project_id, activity: row.activity,
  support: row.support_type, instructions: row.instructions ?? undefined, isDemo: row.is_demo, plan: row.plan ?? undefined, planVersion: row.plan_version ?? undefined, sourcePostId: row.source_post_id ?? undefined, needId: row.need_id ?? undefined,
})

export async function loadEvents(): Promise<Event[]> {
  const [events, counts] = await Promise.all([
    supabase.from('events').select('*').order('event_date', { ascending: true, nullsFirst: false }),
    supabase.rpc('event_joined_counts'),
  ])
  fail(events.error)
  // Conteo total desde la base (no depende de qué inscripciones puede ver cada cuenta).
  const joined = new Map<string, number>(((counts.data ?? []) as { event_id: string; joined: number }[]).map(row => [row.event_id, Number(row.joined)]))
  return (events.data as EventRow[]).map(row => toEvent(row, joined.get(row.id) ?? 0))
}

export type EventInput = Pick<Event, 'title' | 'category' | 'town' | 'date' | 'time' | 'capacity' | 'status' | 'lat' | 'lng' | 'activity' | 'support'> &
  Partial<Pick<Event, 'organization' | 'description' | 'goal' | 'materials' | 'location' | 'image' | 'endTime' | 'instructions' | 'projectId' | 'plan' | 'planVersion' | 'sourcePostId' | 'needId'>>

export async function saveEvent(input: EventInput, organizerId: string, id?: string): Promise<string> {
  const row = {
    title: input.title, category: input.category, organization: input.organization || null, description: input.description || null, goal: input.goal || null,
    town: input.town, location: input.location || null, lat: input.lat, lng: input.lng, event_date: input.date || null, event_time: input.time || null, end_time: input.endTime || null,
    capacity: input.capacity, materials: input.materials || null, image_url: input.image || null, status: input.status, project_id: input.projectId || null,
    activity: input.activity, support_type: input.support, instructions: input.instructions || null, plan: input.plan ?? null, plan_version: input.planVersion ?? null, source_post_id: input.sourcePostId || null, need_id: input.needId || null,
  }
  if (id) { fail((await supabase.from('events').update(row).eq('id', id)).error); return id }
  const { data, error } = await supabase.from('events').insert({ ...row, organizer_id: organizerId }).select('id').single()
  fail(error)
  return data!.id
}
export async function deleteEvent(id: string) { fail((await supabase.from('events').delete().eq('id', id)).error) }
export async function finishEvent(id: string) { fail((await supabase.from('events').update({ status: 'Finalizado' }).eq('id', id)).error) }

export async function uploadImage(file: File, userId: string): Promise<string> {
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${userId}/${crypto.randomUUID()}.${ext}`
  fail((await supabase.storage.from('event-images').upload(path, file, { contentType: file.type })).error)
  return supabase.storage.from('event-images').getPublicUrl(path).data.publicUrl
}
export const uploadCover = uploadImage

export async function loadMyLists(userId: string) {
  const [enrolled, favs] = await Promise.all([
    supabase.from('enrollments').select('event_id').eq('user_id', userId),
    supabase.from('favorites').select('event_id').eq('user_id', userId),
  ])
  fail(enrolled.error); fail(favs.error)
  return { enrolled: (enrolled.data ?? []).map(row => row.event_id as string), favorites: (favs.data ?? []).map(row => row.event_id as string) }
}
export async function setEnrollment(eventId: string, userId: string, on: boolean, extra: { group?: string; memberCode?: string } = {}) {
  const table = supabase.from('enrollments')
  fail((on ? await table.insert({ event_id: eventId, user_id: userId, group_name: extra.group?.trim() || null, member_code: extra.memberCode?.trim() || null }) : await table.delete().eq('event_id', eventId).eq('user_id', userId)).error)
}
export async function setFavorite(eventId: string, userId: string, on: boolean) {
  const table = supabase.from('favorites')
  fail((on ? await table.insert({ event_id: eventId, user_id: userId }) : await table.delete().eq('event_id', eventId).eq('user_id', userId)).error)
}

/* ───────────── Asistencia y constancias ───────────── */
export type AttendeeRow = { userId: string; name: string; attendance: Attendance; group: string; memberCode: string }
export async function loadAttendees(eventId: string): Promise<AttendeeRow[]> {
  const { data, error } = await supabase.from('enrollments').select('user_id, attendance, group_name, member_code, profiles(full_name)').eq('event_id', eventId).order('created_at')
  fail(error)
  return (data ?? []).map((row: any) => ({ userId: row.user_id, name: row.profiles?.full_name ?? 'Participante', attendance: row.attendance, group: row.group_name ?? '', memberCode: row.member_code ?? '' }))
}
export async function setAttendance(eventId: string, userId: string, attendance: Attendance) {
  fail((await supabase.from('enrollments').update({ attendance }).eq('event_id', eventId).eq('user_id', userId)).error)
}
export type CertificateRow = { folio: string; eventId: string; issuedAt: string }
export async function loadMyCertificates(userId: string): Promise<CertificateRow[]> {
  const { data, error } = await supabase.from('certificates').select('folio, event_id, issued_at').eq('user_id', userId).order('issued_at', { ascending: false })
  fail(error)
  return (data ?? []).map(row => ({ folio: row.folio, eventId: row.event_id, issuedAt: row.issued_at }))
}
export type CertificateCheck = { folio: string; name: string; event: string; date: string | null; town: string; organization: string | null; issued_at: string }
export async function verifyCertificate(folio: string): Promise<CertificateCheck | null> {
  const { data, error } = await supabase.rpc('verify_certificate', { p_folio: folio })
  fail(error)
  return (data as CertificateCheck | null) ?? null
}

/* ───────────── Bitácora ───────────── */
export async function loadLogs(eventId: string): Promise<LogEntry[]> {
  const { data, error } = await supabase.from('event_logs').select('id, note, created_at, profiles(full_name)').eq('event_id', eventId).order('created_at', { ascending: false })
  fail(error)
  return (data ?? []).map((row: any) => ({ id: row.id, note: row.note, createdAt: row.created_at, author: row.profiles?.full_name ?? '' }))
}
export async function addLog(eventId: string, authorId: string, note: string) {
  fail((await supabase.from('event_logs').insert({ event_id: eventId, author_id: authorId, note })).error)
}

/* ───────────── Proyectos, lotes, mediciones y tareas ───────────── */
const toProject = (row: any): Project => ({
  id: row.id, ownerId: row.owner_id, title: row.title, category: row.category, description: str(row.description), goal: str(row.goal), town: row.town, siteLabel: str(row.site_label),
  lat: row.lat, lng: row.lng, goalPlants: numOrNull(row.goal_plants), goalArea: numOrNull(row.goal_area_m2), isDemo: row.is_demo, ownerName: row.profiles?.organization || row.profiles?.full_name || '', ownerStatus: row.profiles?.org_status ?? null, ownerLogo: row.profiles?.logo_url ?? '',
})
export async function loadProjects(): Promise<Project[]> {
  const { data, error } = await supabase.from('projects').select('*, profiles!projects_owner_id_fkey(full_name, organization, org_status, logo_url)').order('created_at', { ascending: false })
  fail(error)
  return (data ?? []).map(toProject)
}
export type ProjectInput = Pick<Project, 'title' | 'category' | 'town' | 'lat' | 'lng'> & Partial<Pick<Project, 'description' | 'goal' | 'siteLabel' | 'goalPlants' | 'goalArea'>>
export async function saveProject(input: ProjectInput, ownerId: string, id?: string): Promise<string> {
  const row = { title: input.title, category: input.category, description: input.description || null, goal: input.goal || null, town: input.town, site_label: input.siteLabel || null, lat: input.lat, lng: input.lng, goal_plants: input.goalPlants ?? null, goal_area_m2: input.goalArea ?? null }
  if (id) { fail((await supabase.from('projects').update(row).eq('id', id)).error); return id }
  const { data, error } = await supabase.from('projects').insert({ ...row, owner_id: ownerId }).select('id').single()
  fail(error)
  return data!.id
}

const toMeasurement = (row: any): Measurement => ({
  id: row.id, projectId: row.project_id, plotId: row.plot_id, plotName: row.plots?.name ?? '', eventId: row.event_id, kind: row.kind, measuredOn: row.measured_on,
  planted: numOrNull(row.planted), reviewed: numOrNull(row.reviewed), alive: numOrNull(row.alive), replaced: numOrNull(row.replaced), area: numOrNull(row.area_m2), waste: numOrNull(row.waste_kg),
  conditionNote: str(row.condition_note), actionNeeded: row.action_needed, method: str(row.method), notes: str(row.notes), evidenceUrl: str(row.evidence_url), evidenceCaption: str(row.evidence_caption), evidenceStage: str(row.evidence_stage) as Measurement['evidenceStage'],
  status: row.status, reviewNote: str(row.review_note), createdAt: row.created_at,
})
const toTask = (row: any): Task => ({ id: row.id, projectId: row.project_id, plotId: row.plot_id, measurementId: row.measurement_id, eventId: row.event_id, title: row.title, kind: row.kind, dueOn: str(row.due_on), responsible: str(row.responsible), status: row.status })

export async function loadProjectData(projectId: string) {
  const [plots, measurements, tasks] = await Promise.all([
    supabase.from('plots').select('*').eq('project_id', projectId).order('name'),
    supabase.from('measurements').select('*, plots(name)').eq('project_id', projectId).order('measured_on', { ascending: false }),
    supabase.from('tasks').select('*').eq('project_id', projectId).order('due_on', { ascending: true, nullsFirst: false }),
  ])
  fail(plots.error); fail(measurements.error); fail(tasks.error)
  return {
    plots: (plots.data ?? []).map((row): Plot => ({ id: row.id, projectId: row.project_id, name: row.name, areaM2: numOrNull(row.area_m2) })),
    measurements: (measurements.data ?? []).map(toMeasurement),
    tasks: (tasks.data ?? []).map(toTask),
  }
}
/** Tareas abiertas de todos los proyectos (oportunidades de mantenimiento). */
export async function loadOpenTasks(): Promise<Task[]> {
  const { data, error } = await supabase.from('tasks').select('*').neq('status', 'atendida').order('due_on', { ascending: true, nullsFirst: false })
  fail(error)
  return (data ?? []).map(toTask)
}

export async function ensurePlot(projectId: string, name: string, areaM2?: number | null): Promise<string> {
  const clean = name.trim()
  const found = await supabase.from('plots').select('id').eq('project_id', projectId).eq('name', clean).maybeSingle()
  fail(found.error)
  if (found.data) return found.data.id
  const { data, error } = await supabase.from('plots').insert({ project_id: projectId, name: clean, area_m2: areaM2 ?? null }).select('id').single()
  fail(error)
  return data!.id
}

export type MeasurementInput = { projectId: string; plotName: string; eventId?: string | null; kind: MeasureKind; measuredOn: string; planted?: number | null; reviewed?: number | null; alive?: number | null; replaced?: number | null; area?: number | null; waste?: number | null; conditionNote?: string; actionNeeded: ActionNeeded; method: string; notes?: string; evidenceUrl?: string; evidenceCaption?: string; evidenceStage?: string }
export async function addMeasurement(input: MeasurementInput, userId: string): Promise<string> {
  const plotId = input.plotName.trim() ? await ensurePlot(input.projectId, input.plotName, input.kind === 'plantacion' ? input.area : null) : null
  const { data, error } = await supabase.from('measurements').insert({
    project_id: input.projectId, plot_id: plotId, event_id: input.eventId || null, kind: input.kind, measured_on: input.measuredOn, planted: input.planted ?? null, reviewed: input.reviewed ?? null, alive: input.alive ?? null,
    replaced: input.replaced ?? null, area_m2: input.area ?? null, waste_kg: input.waste ?? null, condition_note: input.conditionNote || null, action_needed: input.actionNeeded, method: input.method || null,
    notes: input.notes || null, evidence_url: input.evidenceUrl || null, evidence_caption: input.evidenceCaption || null, evidence_stage: input.evidenceStage || null, created_by: userId,
  }).select('id').single()
  fail(error)
  return data!.id
}
export async function deleteMeasurement(id: string) { fail((await supabase.from('measurements').delete().eq('id', id)).error) }
export async function resubmitMeasurement(id: string) { fail((await supabase.from('measurements').update({ status: 'reportada' }).eq('id', id)).error) }

export type TaskInput = { projectId: string; plotId?: string | null; measurementId?: string | null; eventId?: string | null; title: string; kind: TaskKind; dueOn?: string; responsible?: string }
export async function addTask(input: TaskInput, userId: string) {
  fail((await supabase.from('tasks').insert({ project_id: input.projectId, plot_id: input.plotId || null, measurement_id: input.measurementId || null, event_id: input.eventId || null, title: input.title, kind: input.kind, due_on: input.dueOn || null, responsible: input.responsible || null, status: input.responsible ? 'asignada' : 'abierta', created_by: userId })).error)
}
export async function updateTask(id: string, patch: { status?: Task['status']; responsible?: string; eventId?: string | null }) {
  const row: Record<string, unknown> = {}
  if (patch.status) { row.status = patch.status; row.done_at = patch.status === 'atendida' ? new Date().toISOString() : null }
  if (patch.responsible !== undefined) { row.responsible = patch.responsible || null; if (patch.responsible && !patch.status) row.status = 'asignada' }
  if (patch.eventId !== undefined) row.event_id = patch.eventId
  fail((await supabase.from('tasks').update(row).eq('id', id)).error)
}
/** Programa las revisiones de 30, 90 y 180 días a partir de la plantación. */
export async function scheduleReviews(projectId: string, plotId: string | null, plantedOn: string, userId: string, responsible: string) {
  const base = new Date(plantedOn + 'T12:00:00')
  const rows = [30, 90, 180].map(days => { const due = new Date(base); due.setDate(due.getDate() + days); return { project_id: projectId, plot_id: plotId, title: `Revisión de supervivencia a ${days} días`, kind: 'revision', due_on: due.toISOString().slice(0, 10), responsible: responsible || null, status: responsible ? 'asignada' : 'abierta', created_by: userId } })
  fail((await supabase.from('tasks').insert(rows)).error)
}

/* ───────────── Moderación (administrador) ───────────── */
export type PendingMeasurement = Measurement & { projectTitle: string }
export async function loadAdminQueue() {
  const [orgs, measures] = await Promise.all([
    supabase.from('profiles').select('id, full_name, role, organization, org_status, org_note').in('role', ['empresa', 'institucion']).eq('org_status', 'pendiente'),
    supabase.from('measurements').select('*, plots(name), projects!inner(title, is_demo)').eq('status', 'reportada').eq('projects.is_demo', false).order('created_at'),
  ])
  fail(orgs.error); fail(measures.error)
  return {
    orgs: (orgs.data ?? []).map((row: any): Profile => ({ id: row.id, name: row.full_name, role: fromDb[row.role], organization: str(row.organization), orgStatus: row.org_status, orgNote: str(row.org_note), logoUrl: '', towns: [] })),
    measurements: (measures.data ?? []).map((row: any): PendingMeasurement => ({ ...toMeasurement(row), projectTitle: row.projects?.title ?? '' })),
  }
}
export async function reviewOrg(id: string, status: OrgStatus, note: string) { fail((await supabase.from('profiles').update({ org_status: status, org_note: note || null }).eq('id', id)).error) }
export async function reviewMeasurement(id: string, status: MeasureStatus, note: string) { fail((await supabase.from('measurements').update({ status, review_note: note || null }).eq('id', id)).error) }

/* ───────────── Comunidad ───────────── */
export async function loadPosts(userId?: string, postId?: string): Promise<Post[]> {
  const query = supabase.from('posts')
    .select('id, author_id, body, created_at, kind, town, project_id, status, hidden, hidden_reason, profiles!posts_author_id_fkey(full_name, role, organization), post_likes(user_id), post_comments(id, author_id, body, created_at, hidden, hidden_reason, profiles!post_comments_author_id_fkey(full_name), comment_likes(user_id))')
    .order('created_at', { ascending: false }).limit(50)
  const { data, error } = await (postId ? query.eq('id', postId) : query)
  fail(error)
  return (data ?? []).map((row: any) => ({
    id: row.id, authorId: row.author_id, name: row.profiles?.full_name || 'Persona de la comunidad',
    meta: [fromDb[row.profiles?.role] ?? 'Ciudadano', row.profiles?.organization].filter(Boolean).join(' · '), text: row.body, createdAt: row.created_at,
    likes: row.post_likes.length, liked: Boolean(userId && row.post_likes.some((like: any) => like.user_id === userId)),
    kind: row.kind, town: str(row.town), projectId: row.project_id, status: row.status, hidden: Boolean(row.hidden), hiddenReason: str(row.hidden_reason),
    comments: [...row.post_comments].sort((a: any, b: any) => a.created_at.localeCompare(b.created_at)).map((c: any) => ({ id: c.id, authorId: c.author_id, name: c.profiles?.full_name ?? '', text: c.body, likes: c.comment_likes.length, liked: c.comment_likes.some((like: { user_id: string }) => like.user_id === userId), hidden: Boolean(c.hidden), hiddenReason: str(c.hidden_reason) })),
  }))
}
export async function addPost(userId: string, input: { body: string; kind: PostKind; town?: string; projectId?: string }) {
  fail((await supabase.from('posts').insert({ author_id: userId, body: input.body, kind: input.kind, town: input.town || null, project_id: input.projectId || null })).error)
}
export async function setPostStatus(id: string, status: 'abierta' | 'cerrada') { fail((await supabase.from('posts').update({ status }).eq('id', id)).error) }
export async function removePost(id: string) { fail((await supabase.from('posts').delete().eq('id', id)).error) }
export async function toggleLike(postId: string, userId: string, on: boolean) {
  const table = supabase.from('post_likes')
  fail((on ? await table.insert({ post_id: postId, user_id: userId }) : await table.delete().eq('post_id', postId).eq('user_id', userId)).error)
}
export async function addComment(postId: string, userId: string, body: string) { fail((await supabase.from('post_comments').insert({ post_id: postId, author_id: userId, body })).error) }
/** Una propuesta aceptada se vuelve borrador de jornada conservando ubicación, descripción y autoría. */
export async function draftFromPost(post: Post, organizerId: string, organization: string): Promise<string> {
  const title = post.text.split('\n')[0].slice(0, 120).padEnd(3, '.')
  return saveEvent({ title, category: 'Reforestación', town: post.town, date: '', time: '', capacity: 30, status: 'Borrador', lat: null, lng: null, activity: 'Otra', support: 'Brigada general', organization, description: `Propuesta de ${post.name} en la comunidad:\n${post.text}`, projectId: post.projectId, sourcePostId: post.id }, organizerId)
}

/* ───────────── Indicadores públicos ───────────── */
export async function loadStats(): Promise<Stats | null> {
  const { data, error } = await supabase.rpc('public_stats')
  if (error || !data) return null
  return { planted: Number(data.planted), reviewed: Number(data.reviewed), alive: Number(data.alive), area: Number(data.area_m2), waste: Number(data.waste_kg), events: Number(data.events), people: Number(data.people), enrollments: Number(data.enrollments), confirmed: Number(data.confirmed), projectsCurrent: Number(data.projects_current) }
}
export type BreakdownRow = { measurementId: string; projectId: string; project: string; plot: string; measuredOn: string; kind: MeasureKind; planted: number | null; reviewed: number | null; alive: number | null; area: number | null; waste: number | null; method: string; town: string; org: string }
export async function loadBreakdown(): Promise<BreakdownRow[]> {
  const { data, error } = await supabase.rpc('indicator_breakdown')
  fail(error)
  return ((data ?? []) as any[]).map(row => ({ measurementId: row.measurement_id, projectId: row.project_id, project: row.project, plot: str(row.plot), measuredOn: row.measured_on, kind: row.kind, planted: numOrNull(row.planted), reviewed: numOrNull(row.reviewed), alive: numOrNull(row.alive), area: numOrNull(row.area_m2), waste: numOrNull(row.waste_kg), method: str(row.method), town: str(row.town), org: str(row.org) }))
}

/** Mediciones devueltas para corrección (se filtran por proyecto propio en el cliente). */
export async function loadReturnedMeasurements(): Promise<Measurement[]> {
  const { data, error } = await supabase.from('measurements').select('*, plots(name)').eq('status', 'devuelta')
  fail(error)
  return (data ?? []).map(toMeasurement)
}

export type CommunityActivity = {
  id: string
  kind: 'post' | 'comment' | 'comment_like'
  post_id: string
  comment_id: string | null
  created_at: string
}

export async function loadCommunityActivity(): Promise<CommunityActivity[]> {
  const { data, error } = await supabase.from('community_activity').select('id, kind, post_id, comment_id, created_at')
    .order('created_at', { ascending: false }).limit(30)
  fail(error)
  return data as CommunityActivity[]
}

export async function toggleCommentLike(commentId: string, userId: string, on: boolean) {
  const table = supabase.from('comment_likes')
  fail((await (on ? table.upsert({ comment_id: commentId, user_id: userId }, { ignoreDuplicates: true }) :
    table.delete().eq('comment_id', commentId).eq('user_id', userId))).error)
}
