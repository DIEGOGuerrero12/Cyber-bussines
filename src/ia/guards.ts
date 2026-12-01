// Guardas de la IA: todo lo que devuelve el modelo se valida aquí antes de mostrarse. La IA sugiere; la persona decide.
import { reportKinds, supportKinds, topics, urgencyLabel } from '../lib/needs.ts'
import type { ReportKind, SupportKind, Topic, Urgency } from '../lib/needs.ts'
import { coveragePct, survivalPct } from '../lib/reports.ts'
import type { Snapshot } from '../lib/reports.ts'

/* ───────────── Reporte: sugerencia para llenar el formulario ───────────── */
export type RawReportSuggestion = { titulo?: unknown; tema?: unknown; tipo?: unknown; urgencia?: unknown; apoyos?: unknown }
export type ReportSuggestion = { title: string; topic: Topic; kind: ReportKind; urgency: Urgency; items: { kind: SupportKind; qty: number | null; label: string }[] }

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => allowed.includes(value as T) ? value as T : fallback

export function cleanReportSuggestion(raw: RawReportSuggestion): ReportSuggestion {
  const seen = new Set<SupportKind>()
  const items = (Array.isArray(raw.apoyos) ? raw.apoyos : []).flatMap((item: any) => {
    const kind = oneOf<SupportKind>(item?.tipo, supportKinds, 'orientacion')
    if (seen.has(kind)) return []                                  // un solo renglón por tipo de apoyo
    seen.add(kind)
    const qty = Number.isInteger(item?.cantidad) && item.cantidad >= 1 && item.cantidad <= 100000 ? item.cantidad : null
    return [{ kind, qty, label: String(item?.detalle ?? '').trim().slice(0, 60) }]
  }).slice(0, 5)
  return {
    title: String(raw.titulo ?? '').trim().slice(0, 80),
    topic: oneOf<Topic>(raw.tema, topics.map(([value]) => value), 'otro'),
    kind: oneOf<ReportKind>(raw.tipo, reportKinds.map(([value]) => value), 'aviso'),
    urgency: oneOf<Urgency>(raw.urgencia, Object.keys(urgencyLabel) as Urgency[], 'media'),
    items,
  }
}

/* ───────────── Resumen del reporte: solo cifras verificadas ───────────── */
export function impactData(snapshot: Snapshot) {
  const t = snapshot.totals
  return {
    proyecto: snapshot.project.title, municipio: snapshot.project.town, organizacion: snapshot.org.name ?? 'Organización',
    meta: { ejemplares: snapshot.project.goal_plants, superficie_m2: snapshot.project.goal_area_m2 },
    verificado: { ejemplares_plantados: t.planted, superficie_m2: t.area_m2, revisados: t.reviewed, vivos: t.alive, supervivencia_pct: survivalPct(t), cobertura_pct: coveragePct({ reviewed: t.reviewed, planted: t.planted }), residuos_kg: t.waste_kg },
    jornadas: snapshot.events.length, asistencias_confirmadas: snapshot.events.reduce((sum, event) => sum + event.confirmed, 0),
    mediciones_verificadas: snapshot.measurements.length,
    pendientes: { mediciones_por_verificar: snapshot.pending.reported, tareas_abiertas: snapshot.pending.open_tasks },
  }
}

/** Todos los números que aparecen en los datos (y los años de sus fechas). */
export function allowedNumbers(data: unknown): Set<number> {
  const out = new Set<number>()
  const walk = (value: unknown) => {
    if (typeof value === 'number' && Number.isFinite(value)) out.add(value)
    else if (Array.isArray(value)) value.forEach(walk)
    else if (value && typeof value === 'object') Object.values(value).forEach(walk)
  }
  walk(data)
  return out
}
/** Números escritos en un texto («1,200», «84%», «12.5»). */
export function numbersIn(text: string): number[] {
  return (text.match(/\d[\d.,]*/g) ?? []).map(token => token.replace(/[.,]+$/, '')).map(token => /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(token) ? Number(token.replace(/,/g, '')) : Number(token.replace(',', '.'))).filter(Number.isFinite)
}
/** La IA solo puede mencionar cifras que estén en los datos (o años). Si inventa una, el texto se descarta. */
export function onlyAllowedNumbers(text: string, allowed: Set<number>) {
  return numbersIn(text).every(n => allowed.has(n) || (Number.isInteger(n) && n >= 2000 && n <= 2100))
}

/** Resumen sin IA, con las mismas cifras: respaldo cuando la IA falla o inventa algo. */
export function fallbackSummary(snapshot: Snapshot): string {
  const t = snapshot.totals, survival = survivalPct(t)
  const parts = [`En «${snapshot.project.title}» (${snapshot.project.town}) se han verificado ${t.planted.toLocaleString('es-MX')} ejemplares plantados y ${t.area_m2.toLocaleString('es-MX')} m² intervenidos.`]
  if (survival != null) parts.push(`Entre los ${t.reviewed.toLocaleString('es-MX')} ejemplares revisados, ${t.alive.toLocaleString('es-MX')} estaban vivos (${survival}%).`)
  else parts.push('Todavía no hay una revisión de supervivencia verificada.')
  if (Number(t.waste_kg) > 0) parts.push(`Se verificaron ${Number(t.waste_kg).toLocaleString('es-MX')} kg de residuos recolectados.`)
  if (snapshot.pending.reported > 0) parts.push(snapshot.pending.reported === 1 ? 'Hay 1 medición pendiente de verificar que no se incluye en estas cifras.' : `Hay ${snapshot.pending.reported} mediciones pendientes de verificar que no se incluyen en estas cifras.`)
  return parts.join(' ')
}

/* ───────────── Moderación y bandeja ───────────── */
export type Risk = 'bajo' | 'medio' | 'alto'
export function cleanFlags(raw: { resultados?: unknown }, ids: string[]): Record<string, { risk: Risk; reason: string }> {
  const allowed = new Set(ids)
  const out: Record<string, { risk: Risk; reason: string }> = {}
  for (const item of (Array.isArray(raw.resultados) ? raw.resultados : []) as { id?: unknown; riesgo?: unknown; motivo?: unknown }[]) {
    const id = String(item.id ?? '')
    if (!allowed.has(id)) continue
    out[id] = { risk: oneOf<Risk>(item.riesgo, ['bajo', 'medio', 'alto'], 'bajo'), reason: String(item.motivo ?? '').trim().slice(0, 90) }
  }
  return out
}

/* ───────────── Parecidos por texto ───────────── */
const STOP = new Set('para como pero porque cuando donde desde hasta sobre entre este esta estos estas esos esas ese eso una unos unas del los las que con por sus muy mas hay son fue ser está están tiene tienen cerca junto'.split(' '))
const norm = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
export const tokens = (text: string) => new Set(norm(text).split(/[^a-z0-9ñ]+/).filter(word => word.length >= 3 && !STOP.has(word)).map(word => word.replace(/(es|s)$/, '')))
/** Parecido entre dos textos (0 a 1): palabras en común sobre palabras totales. */
export function similarity(a: string, b: string) {
  const x = tokens(a), y = tokens(b)
  if (!x.size || !y.size) return 0
  let shared = 0
  for (const word of x) if (y.has(word)) shared++
  return shared / (x.size + y.size - shared)
}
export function similarNeeds<T extends { id: string; title: string; description: string; status: string; town: string }>(text: string, needs: T[], town: string, limit = 3, minimum = 0.22): { need: T; score: number }[] {
  return needs.filter(need => !['pendiente', 'rechazada', 'atendido'].includes(need.status) && (!town || need.town === town))
    .map(need => ({ need, score: similarity(text, need.title + ' ' + need.description) })).filter(item => item.score >= minimum).sort((a, b) => b.score - a.score).slice(0, limit)
}
