// Cobertura de un reporte: qué apoyo ya está confirmado y qué falta (sin tocar la red).
export type SupportKind = 'voluntarios' | 'herramientas' | 'transporte' | 'materiales' | 'asesoria' | 'orientacion'
export const supportKinds: SupportKind[] = ['voluntarios', 'herramientas', 'transporte', 'materiales', 'asesoria', 'orientacion']
export const kindLabel: Record<SupportKind, string> = { voluntarios: 'Voluntarios', herramientas: 'Herramientas', transporte: 'Transporte', materiales: 'Materiales', asesoria: 'Asesoría', orientacion: 'Necesito orientación' }

// Género y número para frases como «Transporte confirmado» o «Aún se necesitan 6 voluntarios».
const grammar: Record<SupportKind, { word: string; plural: boolean; done: string }> = {
  voluntarios: { word: 'voluntarios', plural: true, done: 'Voluntarios confirmados' },
  herramientas: { word: 'herramientas', plural: true, done: 'Herramientas confirmadas' },
  transporte: { word: 'transporte', plural: false, done: 'Transporte confirmado' },
  materiales: { word: 'materiales', plural: true, done: 'Materiales confirmados' },
  asesoria: { word: 'asesoría', plural: false, done: 'Asesoría confirmada' },
  orientacion: { word: 'orientación', plural: false, done: 'Orientación confirmada' },
}

export type Item = { kind: SupportKind; qty: number | null; label?: string | null }
export type Offer = { kind: SupportKind; quantity: number | null; status: 'propuesta' | 'aceptada' | 'rechazada'; mode: 'coordinar' | 'aportar' }
export type Cover = { kind: SupportKind; qty: number | null; accepted: number; proposed: number; remaining: number | null; done: boolean }

export function coverage(items: Item[], offers: Offer[]): Cover[] {
  return items.map(item => {
    const mine = offers.filter(offer => offer.kind === item.kind && offer.mode === 'aportar')
    const sum = (status: Offer['status']) => mine.filter(offer => offer.status === status).reduce((total, offer) => total + (offer.quantity ?? 0), 0)
    const accepted = sum('aceptada'), proposed = sum('propuesta')
    const acceptedAny = mine.some(offer => offer.status === 'aceptada')
    const done = item.qty == null ? acceptedAny : accepted >= item.qty
    return { kind: item.kind, qty: item.qty, accepted, proposed, remaining: item.qty == null ? null : Math.max(0, item.qty - accepted), done }
  })
}

/** «Transporte confirmado · Aún se necesitan 6 voluntarios» (lo confirmado primero, lo pendiente después). */
export function headline(items: Item[], offers: Offer[]): string {
  const covers = coverage(items, offers)
  const text = (cover: Cover) => {
    const g = grammar[cover.kind]
    if (cover.done) return g.done
    const verb = g.plural ? 'Aún se necesitan' : 'Aún se necesita'
    return cover.remaining ? `${verb} ${cover.remaining} ${g.word}` : `${verb} ${g.word}`
  }
  return [...covers.filter(cover => cover.done), ...covers.filter(cover => !cover.done)].map(text).join(' · ')
}

export type ReportKind = 'aviso' | 'denuncia' | 'sugerencia'
export const reportKinds: [ReportKind, string][] = [['aviso', 'Aviso'], ['denuncia', 'Denuncia'], ['sugerencia', 'Sugerencia']]
export type Topic = 'residuos' | 'agua' | 'bosque' | 'fauna' | 'suelo' | 'otro'
export const topics: [Topic, string][] = [['residuos', 'Residuos'], ['agua', 'Agua'], ['bosque', 'Bosque y árboles'], ['fauna', 'Fauna'], ['suelo', 'Suelo y erosión'], ['otro', 'Otro']]
export const topicLabel = (topic: string) => topics.find(([value]) => value === topic)?.[1] ?? 'Otro'
export type Urgency = 'baja' | 'media' | 'alta'
export const urgencyLabel: Record<Urgency, string> = { baja: 'Sin prisa', media: 'Esta temporada', alta: 'Urgente' }
const urgencyRank: Record<Urgency, number> = { alta: 0, media: 1, baja: 2 }
/** Orden del tablero: lo urgente primero y, a igual urgencia, lo que tiene fecha más cercana. */
export function byUrgency(a: { urgency: Urgency; neededBy: string }, b: { urgency: Urgency; neededBy: string }) {
  return urgencyRank[a.urgency] - urgencyRank[b.urgency] || (a.neededBy || '9999').localeCompare(b.neededBy || '9999')
}

export type NeedStatus = 'pendiente' | 'buscando' | 'ofrecido' | 'programada' | 'resultado' | 'atendido' | 'rechazada'
export const statusLabel: Record<NeedStatus, string> = { pendiente: 'En revisión', buscando: 'Buscando apoyo', ofrecido: 'Apoyo ofrecido', programada: 'Atención programada', resultado: 'Resultado en revisión', atendido: 'Atendido', rechazada: 'No publicado' }
export const statusHelp: Record<NeedStatus, string> = {
  pendiente: 'Un administrador revisará el reporte antes de publicarlo.',
  buscando: 'El reporte ya es público y acepta propuestas.',
  ofrecido: 'Una empresa o colectivo envió una propuesta. Falta confirmar lo pendiente.',
  programada: 'Hay responsable y fecha acordada.',
  resultado: 'El responsable documentó lo realizado. Puedes comentar si el problema persiste.',
  atendido: 'Se revisó la evidencia y quedó publicado el resultado.',
  rechazada: 'El reporte no cumplió los criterios de publicación.',
}

/** Acción principal de la tarjeta: cambia según lo que todavía hace falta. */
export function primaryAction(status: NeedStatus, items: Item[], offers: Offer[], hasEvent: boolean): { label: string; kind: 'offer' | 'enroll' | 'result' | 'wait' } {
  if (status === 'atendido' || status === 'resultado') return { label: 'Ver resultado', kind: 'result' }
  if (status === 'programada' && hasEvent) return { label: 'Inscribirme', kind: 'enroll' }
  if (status === 'pendiente' || status === 'rechazada') return { label: 'Ver seguimiento', kind: 'wait' }
  const pending = coverage(items, offers).find(cover => !cover.done)
  if (!pending) return { label: 'Ver seguimiento', kind: 'wait' }
  return { label: pending.kind === 'transporte' ? 'Ofrecer transporte' : pending.kind === 'voluntarios' ? 'Sumarme como voluntario' : 'Ofrecer apoyo', kind: 'offer' }
}

/** Distancia en km entre dos puntos (para sugerir reportes parecidos cercanos). */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (value: number) => value * Math.PI / 180
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

/* ───────────── Recomendaciones para organizaciones (reglas, sin IA: cada razón se puede explicar) ───────────── */
export type RecoNeed = { id: string; status: string; town: string; urgency: Urgency; neededBy: string; supports: number; coordinatorId: string | null; items: Item[]; offers: (Offer & { orgId: string | null })[] }
export type Reco = { id: string; score: number; reasons: string[] }

/** Ordena las necesidades abiertas según zona, tipos de apoyo que la organización ya ofreció, urgencia y fecha. */
export function recommendNeeds(needs: RecoNeed[], org: { id: string; towns: string[]; pastKinds: SupportKind[] }, today: string, limit = 3): Reco[] {
  const soon = new Date(today + 'T12:00:00'); soon.setDate(soon.getDate() + 14)
  const limitDate = soon.toISOString().slice(0, 10)
  return needs.flatMap(need => {
    if (!['buscando', 'ofrecido'].includes(need.status)) return []
    if (need.offers.some(offer => offer.orgId === org.id && offer.status !== 'rechazada')) return []   // ya ofreció
    const reasons: string[] = []
    let score = 0
    if (org.towns.includes(need.town)) { score += 3; reasons.push(`Está en tu zona (${need.town})`) }
    const pending = coverage(need.items, need.offers).filter(cover => !cover.done)
    const matching = pending.filter(cover => org.pastKinds.includes(cover.kind))
    if (matching.length) { score += Math.min(4, matching.length * 2); reasons.push(`Falta ${matching.map(cover => kindLabel[cover.kind].toLowerCase()).join(' y ')}, como lo que ya has ofrecido`) }
    else if (pending.length) { score += 1; reasons.push(`Aún falta ${pending.map(cover => kindLabel[cover.kind].toLowerCase()).join(', ')}`) }
    if (need.urgency === 'alta') { score += 2; reasons.push('Es urgente') } else if (need.urgency === 'media') score += 1
    if (need.neededBy && need.neededBy >= today && need.neededBy <= limitDate) { score += 2; reasons.push('Hace falta en las próximas dos semanas') }
    if (need.supports >= 3) { score += 1; reasons.push(`${need.supports} personas lo observaron`) }
    if (!need.coordinatorId && need.offers.every(offer => offer.mode !== 'coordinar')) { score += 1; reasons.push('Nadie se ha ofrecido a coordinar') }
    return score > 0 && pending.length > 0 ? [{ id: need.id, score, reasons }] : []
  }).sort((a, b) => b.score - a.score).slice(0, limit)
}
