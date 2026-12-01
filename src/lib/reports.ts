// Lógica sin red de reportes, horas y asistencia por grupos (se prueba con node --test).

/** Horas entre dos horas «HH:MM». Si falta el término se asume 2 h; nunca devuelve negativos. */
export function hoursBetween(start: string, end: string, fallback = 2) {
  const minutes = (value: string) => { const [h, m] = value.split(':').map(Number); return h * 60 + (m || 0) }
  if (!start || !end) return fallback
  const diff = minutes(end) - minutes(start)
  return diff > 0 ? Math.round(diff / 60 * 100) / 100 : fallback
}

const needsQuotes = /[",;\n\r]/
export const csvCell = (value: string | number | null | undefined) => {
  const text = value == null ? '' : String(value)
  // Evita que Excel interprete un texto como fórmula.
  const safe = /^[=+\-@]/.test(text) && Number.isNaN(Number(text)) ? "'" + text : text
  return needsQuotes.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe
}
/** CSV con BOM para que Excel respete los acentos. */
export const toCsv = (rows: (string | number | null | undefined)[][]) => '﻿' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')

export type Attendee = { name: string; group: string; memberCode: string; attendance: 'inscrito' | 'registrada' | 'confirmada' }
export const attendanceLabel = { inscrito: 'Inscrito', registrada: 'Asistencia registrada', confirmada: 'Asistencia confirmada' } as const

export function groupSummary(rows: Attendee[]) {
  const map = new Map<string, { group: string; enrolled: number; registered: number; confirmed: number }>()
  for (const row of rows) {
    const key = row.group.trim() || 'Sin grupo'
    const item = map.get(key) ?? { group: key, enrolled: 0, registered: 0, confirmed: 0 }
    item.enrolled++
    if (row.attendance !== 'inscrito') item.registered++
    if (row.attendance === 'confirmada') item.confirmed++
    map.set(key, item)
  }
  return [...map.values()].sort((a, b) => a.group.localeCompare(b.group, 'es'))
}

export function attendanceCsv(rows: Attendee[], event: { title: string; date: string; time: string; endTime: string }) {
  const hours = hoursBetween(event.time, event.endTime)
  return toCsv([['Jornada', 'Fecha', 'Nombre', 'Grupo o equipo', 'Matrícula o ID', 'Estado', 'Horas confirmadas'],
    ...rows.map(row => [event.title, event.date, row.name, row.group, row.memberCode, attendanceLabel[row.attendance], row.attendance === 'confirmada' ? hours : 0])])
}

/** Horas de voluntariado verificadas: solo cuentan las asistencias confirmadas. */
export function volunteerHours(items: { attendance: string; time: string; endTime: string }[]) {
  return Math.round(items.filter(item => item.attendance === 'confirmada').reduce((sum, item) => sum + hoursBetween(item.time, item.endTime), 0) * 100) / 100
}

export type SnapshotMeasurement = { kind: string; date: string; plot: string | null; planted: number | null; reviewed: number | null; alive: number | null; replaced: number | null; area_m2: number | null; waste_kg: number | null; method: string | null; action_needed: string | null; evidence_url: string | null; caption: string | null; stage: 'antes' | 'durante' | 'despues' | null }
export type Snapshot = {
  generated_at: string
  project: { id: string; title: string; category: string; town: string; site: string | null; lat: number; lng: number; goal: string | null; goal_plants: number | null; goal_area_m2: number | null; is_demo: boolean }
  org: { name: string | null; status: string | null }
  totals: { planted: number; reviewed: number; alive: number; area_m2: number; waste_kg: number }
  events: { title: string; date: string | null; status: string; joined: number; confirmed: number }[]
  measurements: SnapshotMeasurement[]
  pending: { reported: number; open_tasks: number }
}
export const survivalPct = (totals: { reviewed: number; alive: number }) => totals.reviewed > 0 ? Math.round(totals.alive / totals.reviewed * 100) : null
export const coveragePct = (totals: { reviewed: number; planted: number }) => totals.planted > 0 && totals.reviewed > 0 ? Math.round(totals.reviewed / totals.planted * 100) : null

const kindName: Record<string, string> = { plantacion: 'Plantación', revision: 'Revisión de supervivencia', residuos: 'Residuos recolectados', superficie: 'Superficie intervenida' }
export const kindText = (kind: string) => kindName[kind] ?? kind

export function reportCsv(folio: string, snap: Snapshot) {
  const t = snap.totals
  return toCsv([
    ['Reporte de impacto', folio], ['Proyecto', snap.project.title], ['Municipio', snap.project.town], ['Organización', snap.org.name], ['Generado', snap.generated_at.slice(0, 10)], [],
    ['Resumen verificado', 'Valor'], ['Ejemplares plantados', t.planted], ['Ejemplares revisados (última revisión por lote)', t.reviewed], ['Vivos', t.alive], ['Supervivencia (%)', survivalPct(t)], ['Superficie intervenida (m²)', t.area_m2], ['Residuos (kg)', t.waste_kg], [],
    ['Fecha', 'Tipo', 'Lote', 'Plantados', 'Revisados', 'Vivos', 'Superficie m²', 'Residuos kg', 'Método', 'Etapa de la foto', 'Evidencia'],
    ...snap.measurements.map(m => [m.date, kindText(m.kind), m.plot, m.planted, m.reviewed, m.alive, m.area_m2, m.waste_kg, m.method, m.stage, m.evidence_url])])
}

/** Pares «antes y después» por lote: la primera foto «antes» y la última «después». */
export function beforeAfter(measurements: SnapshotMeasurement[]) {
  const byPlot = new Map<string, { plot: string; before?: SnapshotMeasurement; after?: SnapshotMeasurement }>()
  for (const m of [...measurements].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!m.evidence_url || !m.stage) continue
    const key = m.plot ?? 'Sin lote'
    const item = byPlot.get(key) ?? { plot: key }
    if (m.stage === 'antes' && !item.before) item.before = m
    if (m.stage === 'despues') item.after = m
    byPlot.set(key, item)
  }
  return [...byPlot.values()].filter((item): item is { plot: string; before: SnapshotMeasurement; after: SnapshotMeasurement } => Boolean(item.before && item.after))
}
