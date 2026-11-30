import { supabase } from './supabase'
import { defaultImage } from '../data'
import type { Event } from '../data'

export type Role = 'Ciudadano' | 'Empresa' | 'Institución'
export const roles: Role[] = ['Ciudadano', 'Empresa', 'Institución']
const toDb: Record<Role, string> = { Ciudadano: 'ciudadano', Empresa: 'empresa', 'Institución': 'institucion' }
const fromDb: Record<string, Role> = { ciudadano: 'Ciudadano', empresa: 'Empresa', institucion: 'Institución' }
export const roleToDb = (role: Role) => toDb[role]

export type Profile = { id: string; name: string; role: Role; organization: string }
export type LogEntry = { id: string; note: string; createdAt: string; author: string }
export type Post = { id: string; authorId: string; name: string; meta: string; text: string; createdAt: string; likes: number; liked: boolean; comments: { id: string; name: string; text: string; authorId: string; likes: number; liked: boolean }[] }
export type Stats = { plants: number; events: number; volunteers: number; area: number }

const fail = (error: { message: string } | null) => { if (error) throw new Error(friendly(error.message)) }
export function friendly(message: string) {
  if (/Invalid login credentials/i.test(message)) return 'Correo o contraseña incorrectos.'
  if (/Email not confirmed/i.test(message)) return 'Confirma tu correo antes de iniciar sesión. Revisa tu bandeja de entrada.'
  if (/already registered|already been registered/i.test(message)) return 'Ya existe una cuenta con ese correo.'
  if (/Password should be at least/i.test(message)) return 'La contraseña debe tener al menos 8 caracteres.'
  if (/rate limit|too many/i.test(message)) return 'Demasiados intentos. Espera un momento e inténtalo de nuevo.'
  if (/Failed to fetch|NetworkError/i.test(message)) return 'No hay conexión con el servidor. Revisa tu internet.'
  if (/relation .* does not exist|schema cache/i.test(message)) return 'La base de datos aún no tiene las tablas. Ejecuta la migración SQL del proyecto.'
  return message
}

type EventRow = {
  id: string; organizer_id: string | null; title: string; category: string; organization: string | null; description: string | null; goal: string | null
  town: string; location: string | null; lat: number | null; lng: number | null; event_date: string | null; event_time: string | null; capacity: number
  materials: string | null; image_url: string | null; status: Event['status']; plants: number; survivors: number; area: number; waste: number
  enrollments?: { count: number }[]
}
const toEvent = (row: EventRow): Event => ({
  id: row.id, organizerId: row.organizer_id, title: row.title, category: row.category, town: row.town, date: row.event_date ?? '', time: (row.event_time ?? '').slice(0, 5),
  image: row.image_url || defaultImage(row.category), joined: row.enrollments?.[0]?.count ?? 0, capacity: row.capacity, plants: row.plants, survivors: row.survivors,
  area: Number(row.area), waste: Number(row.waste), status: row.status, description: row.description ?? undefined, organization: row.organization ?? undefined,
  goal: row.goal ?? undefined, materials: row.materials ?? undefined, location: row.location ?? undefined, lat: row.lat, lng: row.lng,
})

export async function loadProfile(id: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('id, full_name, role, organization').eq('id', id).maybeSingle()
  fail(error)
  return data ? { id: data.id, name: data.full_name, role: fromDb[data.role] ?? 'Ciudadano', organization: data.organization ?? '' } : null
}

export async function loadEvents(): Promise<Event[]> {
  const [events, counts] = await Promise.all([
    supabase.from('events').select('*').order('event_date', { ascending: true, nullsFirst: false }),
    supabase.rpc('event_joined_counts'),
  ])
  fail(events.error)
  // Conteo total desde la base (no depende de qué inscripciones puede ver cada cuenta).
  const joined = new Map<string, number>(((counts.data ?? []) as { event_id: string; joined: number }[]).map(row => [row.event_id, Number(row.joined)]))
  return (events.data as EventRow[]).map(row => toEvent({ ...row, enrollments: [{ count: joined.get(row.id) ?? 0 }] }))
}

export type EventInput = Pick<Event, 'title' | 'category' | 'town' | 'date' | 'time' | 'capacity' | 'status' | 'lat' | 'lng'> & Partial<Pick<Event, 'organization' | 'description' | 'goal' | 'materials' | 'location' | 'image'>>

export async function saveEvent(input: EventInput, organizerId: string, id?: string): Promise<string> {
  const row = {
    title: input.title, category: input.category, organization: input.organization || null, description: input.description || null, goal: input.goal || null,
    town: input.town, location: input.location || null, lat: input.lat, lng: input.lng, event_date: input.date || null, event_time: input.time || null,
    capacity: input.capacity, materials: input.materials || null, image_url: input.image || null, status: input.status,
  }
  if (id) {
    const { error } = await supabase.from('events').update(row).eq('id', id)
    fail(error)
    return id
  }
  const { data, error } = await supabase.from('events').insert({ ...row, organizer_id: organizerId }).select('id').single()
  fail(error)
  return data!.id
}

export async function deleteEvent(id: string) { fail((await supabase.from('events').delete().eq('id', id)).error) }

export async function saveResults(id: string, results: { plants: number; survivors: number; area: number; waste: number }, finish: boolean) {
  fail((await supabase.from('events').update({ ...results, ...(finish ? { status: 'Finalizado' } : {}) }).eq('id', id)).error)
}

export async function uploadCover(file: File, userId: string): Promise<string> {
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${userId}/${crypto.randomUUID()}.${ext}`
  fail((await supabase.storage.from('event-images').upload(path, file, { contentType: file.type })).error)
  return supabase.storage.from('event-images').getPublicUrl(path).data.publicUrl
}

export async function loadMyLists(userId: string) {
  const [enrolled, favs] = await Promise.all([
    supabase.from('enrollments').select('event_id').eq('user_id', userId),
    supabase.from('favorites').select('event_id').eq('user_id', userId),
  ])
  fail(enrolled.error); fail(favs.error)
  return { enrolled: (enrolled.data ?? []).map(row => row.event_id as string), favorites: (favs.data ?? []).map(row => row.event_id as string) }
}

export async function setEnrollment(eventId: string, userId: string, on: boolean) {
  const table = supabase.from('enrollments')
  fail((on ? await table.insert({ event_id: eventId, user_id: userId }) : await table.delete().eq('event_id', eventId).eq('user_id', userId)).error)
}
export async function setFavorite(eventId: string, userId: string, on: boolean) {
  const table = supabase.from('favorites')
  fail((on ? await table.insert({ event_id: eventId, user_id: userId }) : await table.delete().eq('event_id', eventId).eq('user_id', userId)).error)
}

export async function loadLogs(eventId: string): Promise<LogEntry[]> {
  const { data, error } = await supabase.from('event_logs').select('id, note, created_at, profiles(full_name)').eq('event_id', eventId).order('created_at', { ascending: false })
  fail(error)
  return (data ?? []).map((row: any) => ({ id: row.id, note: row.note, createdAt: row.created_at, author: row.profiles?.full_name ?? '' }))
}
export async function addLog(eventId: string, authorId: string, note: string) {
  fail((await supabase.from('event_logs').insert({ event_id: eventId, author_id: authorId, note })).error)
}

export async function loadPosts(userId?: string, postId?: string): Promise<Post[]> {
  const query = supabase.from('posts')
    .select('id, author_id, body, created_at, profiles!posts_author_id_fkey(full_name, role, organization), post_likes(user_id), post_comments(id, author_id, body, created_at, profiles!post_comments_author_id_fkey(full_name), comment_likes(user_id))')
    .order('created_at', { ascending: false }).limit(50)
  const { data, error } = await (postId ? query.eq('id', postId) : query)
  fail(error)
  return (data ?? []).map((row: any) => ({
    id: row.id, authorId: row.author_id, name: row.profiles?.full_name || 'Persona de la comunidad',
    meta: [fromDb[row.profiles?.role] ?? 'Ciudadano', row.profiles?.organization].filter(Boolean).join(' · '), text: row.body, createdAt: row.created_at,
    likes: row.post_likes.length, liked: Boolean(userId && row.post_likes.some((like: any) => like.user_id === userId)),
    comments: [...row.post_comments].sort((a: any, b: any) => a.created_at.localeCompare(b.created_at)).map((c: any) => ({ id: c.id, authorId: c.author_id, name: c.profiles?.full_name ?? '', text: c.body, likes: c.comment_likes.length, liked: c.comment_likes.some((like: { user_id: string }) => like.user_id === userId) })),
  }))
}
export async function addPost(userId: string, body: string) { fail((await supabase.from('posts').insert({ author_id: userId, body })).error) }
export async function removePost(id: string) { fail((await supabase.from('posts').delete().eq('id', id)).error) }
export async function toggleLike(postId: string, userId: string, on: boolean) {
  const table = supabase.from('post_likes')
  fail((on ? await table.insert({ post_id: postId, user_id: userId }) : await table.delete().eq('post_id', postId).eq('user_id', userId)).error)
}
export async function addComment(postId: string, userId: string, body: string) { fail((await supabase.from('post_comments').insert({ post_id: postId, author_id: userId, body })).error) }

export async function loadStats(): Promise<Stats | null> {
  const { data, error } = await supabase.rpc('public_stats')
  if (error || !data) return null
  return { plants: Number(data.plants), events: Number(data.events), volunteers: Number(data.volunteers), area: Number(data.area_m2) }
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
