import { supabase } from './supabase'
import { friendly } from './api'

const fail = (error: { message: string } | null) => { if (error) throw new Error(friendly(error.message)) }
const reasonOk = (reason: string) => { if (reason.trim().length < 3) throw new Error('Escribe el motivo (al menos 3 letras): lo verá quien publicó.') }

export type Table = 'posts' | 'post_comments' | 'need_updates' | 'event_comments'
/** Oculta o vuelve a mostrar un contenido. Ocultar siempre lleva motivo. */
export async function setHidden(table: Table, id: string, hidden: boolean, reason = '') {
  if (hidden) reasonOk(reason)
  fail((await supabase.from(table).update({ hidden, hidden_reason: hidden ? reason.trim() : null }).eq('id', id)).error)
}

export async function removeNeedPhoto(needId: string, reason: string) {
  reasonOk(reason)
  fail((await supabase.from('needs').update({ photo_url: null, photo_removed_reason: reason.trim() }).eq('id', needId)).error)
}

export async function removeAttendee(eventId: string, userId: string) {
  fail((await supabase.from('enrollments').delete().eq('event_id', eventId).eq('user_id', userId)).error)
}

export type EventComment = { id: string; eventId: string; authorId: string; authorName: string; body: string; photoUrl: string; photoCaption: string; hidden: boolean; hiddenReason: string; createdAt: string }
export async function loadEventComments(eventId: string): Promise<EventComment[]> {
  const { data, error } = await supabase.from('event_comments').select('id, event_id, author_id, body, photo_url, photo_caption, hidden, hidden_reason, created_at, profiles!event_comments_author_id_fkey(full_name)').eq('event_id', eventId).order('created_at', { ascending: false })
  fail(error)
  return (data ?? []).map((row: any) => ({ id: row.id, eventId: row.event_id, authorId: row.author_id, authorName: row.profiles?.full_name ?? 'Participante', body: row.body, photoUrl: row.photo_url ?? '', photoCaption: row.photo_caption ?? '', hidden: row.hidden, hiddenReason: row.hidden_reason ?? '', createdAt: row.created_at }))
}
export async function addEventComment(eventId: string, userId: string, body: string, photoUrl: string, photoCaption: string) {
  fail((await supabase.from('event_comments').insert({ event_id: eventId, author_id: userId, body, photo_url: photoUrl || null, photo_caption: photoCaption || null })).error)
}
export async function deleteEventComment(id: string) { fail((await supabase.from('event_comments').delete().eq('id', id)).error) }
export async function deletePostComment(id: string) { fail((await supabase.from('post_comments').delete().eq('id', id)).error) }
