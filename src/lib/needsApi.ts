import { supabase } from './supabase'
import { friendly, saveEvent, saveProject } from './api'
import type { Profile } from './api'
import type { Item, NeedStatus, Offer, ReportKind, SupportKind, Topic, Urgency } from './needs'

export type NeedItem = Item & { id: string; label: string }
export type NeedOffer = Offer & { id: string; needId: string; orgId: string | null; orgName: string; description: string; dueOn: string; createdAt: string }
export type Need = {
  id: string; folio: string; reporterId: string | null; reporterName: string; title: string; description: string; town: string; location: string; lat: number; lng: number
  photoUrl: string; photoCaption: string; photoRemovedReason: string; kind: ReportKind; topic: Topic; urgency: Urgency; neededBy: string; status: NeedStatus; coordinatorId: string | null; resultNote: string; resultUrl: string; reviewNote: string; isDemo: boolean; createdAt: string
  items: NeedItem[]; offers: NeedOffer[]; supports: number; supportedByMe: boolean
}
export type NeedUpdate = { id: string; needId: string; kind: 'estado' | 'oferta' | 'comentario' | 'resultado' | 'observacion'; note: string; evidenceUrl: string; createdAt: string; actorName: string; hidden: boolean; hiddenReason: string }

const fail = (error: { message: string } | null) => { if (error) throw new Error(friendly(error.message)) }
const str = (value: unknown) => (value as string | null) ?? ''

const toNeed = (row: any, userId?: string): Need => ({
  id: row.id, folio: row.folio, reporterId: row.reporter_id, reporterName: row.profiles?.full_name ?? 'Vecina o vecino', title: row.title, description: row.description, town: row.town,
  location: str(row.location), lat: row.lat, lng: row.lng, photoUrl: str(row.photo_url), photoCaption: str(row.photo_caption), photoRemovedReason: str(row.photo_removed_reason), kind: row.kind, topic: row.topic, urgency: row.urgency, neededBy: str(row.needed_by), status: row.status, coordinatorId: row.coordinator_id,
  resultNote: str(row.result_note), resultUrl: str(row.result_url), reviewNote: str(row.review_note), isDemo: row.is_demo, createdAt: row.created_at,
  items: (row.need_items ?? []).map((item: any): NeedItem => ({ id: item.id, kind: item.kind, qty: item.qty, label: str(item.label) })),
  offers: (row.need_offers ?? []).map((offer: any): NeedOffer => ({ id: offer.id, needId: offer.need_id, orgId: offer.org_id, orgName: str(offer.org_name) || 'Una organización', mode: offer.mode, kind: offer.kind, quantity: offer.quantity, description: offer.description, dueOn: str(offer.due_on), status: offer.status, createdAt: offer.created_at })),
  supports: (row.need_supports ?? []).length, supportedByMe: Boolean(userId && (row.need_supports ?? []).some((support: any) => support.user_id === userId)),
})
const select = '*, need_items(*), need_offers(*), need_supports(user_id), profiles!needs_reporter_id_fkey(full_name)'

export async function loadNeeds(userId?: string): Promise<Need[]> {
  const { data, error } = await supabase.from('needs').select(select).order('created_at', { ascending: false })
  fail(error)
  return (data ?? []).map(row => toNeed(row, userId))
}
export async function loadNeed(folio: string, userId?: string): Promise<Need | null> {
  const { data, error } = await supabase.from('needs').select(select).eq('folio', folio.trim().toUpperCase()).maybeSingle()
  fail(error)
  return data ? toNeed(data, userId) : null
}
export async function loadNeedUpdates(needId: string): Promise<NeedUpdate[]> {
  const { data, error } = await supabase.from('need_updates').select('id, need_id, kind, note, evidence_url, created_at, hidden, hidden_reason, profiles!need_updates_actor_id_fkey(full_name)').eq('need_id', needId).order('created_at')
  fail(error)
  return (data ?? []).map((row: any) => ({ id: row.id, needId: row.need_id, kind: row.kind, note: row.note, evidenceUrl: str(row.evidence_url), createdAt: row.created_at, actorName: row.profiles?.full_name ?? '', hidden: Boolean(row.hidden), hiddenReason: str(row.hidden_reason) }))
}
/** Novedades de los reportes de una persona (para la página de avisos). */
export async function loadMyNeedUpdates(userId: string) {
  const { data, error } = await supabase.from('need_updates').select('id, need_id, note, created_at, needs!inner(title, folio, reporter_id)').eq('needs.reporter_id', userId).order('created_at', { ascending: false }).limit(20)
  fail(error)
  return (data ?? []).map((row: any) => ({ id: row.id as string, note: row.note as string, createdAt: row.created_at as string, title: row.needs.title as string, folio: row.needs.folio as string }))
}

export type NeedInput = { kind: ReportKind; topic: Topic; urgency: Urgency; neededBy: string; contact: string; title: string; description: string; town: string; location: string; lat: number; lng: number; photoUrl?: string; photoCaption?: string; items: { kind: SupportKind; qty: number | null; label: string }[] }
export async function createNeed(input: NeedInput, userId: string): Promise<string> {
  const { data, error } = await supabase.from('needs').insert({ reporter_id: userId, kind: input.kind, topic: input.topic, urgency: input.urgency, needed_by: input.neededBy || null, title: input.title, description: input.description, town: input.town, location: input.location || null, lat: input.lat, lng: input.lng, photo_url: input.photoUrl || null, photo_caption: input.photoCaption || null }).select('id, folio').single()
  fail(error)
  if (input.contact) fail((await supabase.from('need_contacts').insert({ need_id: data!.id, contact: input.contact })).error)
  if (input.items.length) fail((await supabase.from('need_items').insert(input.items.map(item => ({ need_id: data!.id, kind: item.kind, qty: item.qty, label: item.label || null })))).error)
  return data!.folio
}
/** Contacto de quien reportó: solo lo devuelve la base a esa persona, al administrador y a quien coordina. */
export async function loadNeedContact(needId: string): Promise<string> {
  const { data, error } = await supabase.from('need_contacts').select('contact').eq('need_id', needId).maybeSingle()
  fail(error)
  return data?.contact ?? ''
}
export async function supportNeed(needId: string, userId: string, on: boolean) {
  const table = supabase.from('need_supports')
  fail((on ? await table.insert({ need_id: needId, user_id: userId }) : await table.delete().eq('need_id', needId).eq('user_id', userId)).error)
}
export type OfferInput = { needId: string; mode: 'coordinar' | 'aportar'; kind: SupportKind; quantity: number | null; description: string; dueOn: string }
export async function addOffer(input: OfferInput, userId: string) {
  fail((await supabase.from('need_offers').insert({ need_id: input.needId, org_id: userId, mode: input.mode, kind: input.kind, quantity: input.quantity, description: input.description, due_on: input.dueOn || null })).error)
}
export async function setOfferStatus(id: string, status: 'aceptada' | 'rechazada') { fail((await supabase.from('need_offers').update({ status }).eq('id', id)).error) }
export async function withdrawOffer(id: string) { fail((await supabase.from('need_offers').delete().eq('id', id)).error) }
export async function assignCoordinator(offerId: string) { fail((await supabase.rpc('assign_coordinator', { p_offer: offerId })).error) }

export async function reviewNeed(id: string, status: 'buscando' | 'rechazada' | 'atendido', note = '') {
  fail((await supabase.from('needs').update({ status, ...(note ? { review_note: note } : {}) }).eq('id', id)).error)
}
export async function setNeedResult(needId: string, userId: string, note: string, evidenceUrl: string) {
  fail((await supabase.from('needs').update({ status: 'resultado', result_note: note, result_url: evidenceUrl || null }).eq('id', needId)).error)
  fail((await supabase.from('need_updates').insert({ need_id: needId, actor_id: userId, kind: 'resultado', note, evidence_url: evidenceUrl || null })).error)
}
export async function addNeedComment(needId: string, userId: string, note: string) {
  fail((await supabase.from('need_updates').insert({ need_id: needId, actor_id: userId, kind: 'comentario', note })).error)
}

/** «Crear jornada desde este reporte»: copia descripción y ubicación y conserva el vínculo con la solicitud original. */
export async function createJornadaFromNeed(need: Need, me: Profile): Promise<string> {
  const projectId = await saveProject({ title: need.title, category: 'Limpieza', town: need.town, siteLabel: need.location, description: need.description, goal: 'Atender el reporte ' + need.folio, lat: need.lat, lng: need.lng }, me.id)
  return saveEvent({ title: need.title, category: 'Limpieza', town: need.town, date: '', time: '', capacity: 30, status: 'Borrador', lat: need.lat, lng: need.lng, activity: 'Limpieza', support: 'Brigada general', organization: me.organization, location: need.location, description: `Atención del reporte ${need.folio}: ${need.description}`, projectId, needId: need.id }, me.id)
}
