// EcoAsistente · catálogo preliminar y cálculo del plan.
// Todas las cantidades se calculan aquí, con parámetros visibles y editables. La IA (Groq) solo
// explica estas opciones; nunca decide especies, cantidades ni superficies.

import { catalog, CATALOG_SOURCE, CATALOG_VERSION, inferEcosystem, monthName, monthsIn, rangeLabel } from './catalog.ts'
import type { Ecosystem, Species, Terrain, Water } from './catalog.ts'
export { catalog, CATALOG_SOURCE, CATALOG_VERSION, inferEcosystem, monthName } from './catalog.ts'
export type { Ecosystem, Species, Terrain, Water } from './catalog.ts'

export type Vegetation = 'sin cobertura' | 'pastizal' | 'matorral' | 'arbolado parcial'
export type WaterAccess = 'en el sitio' | 'a menos de 500 m' | 'sin acceso'

export type ForestryAnswers = {
  kind: 'Reforestación'
  areaM2: number
  terrain: Terrain
  vegetation: Vegetation
  water: WaterAccess
  maintainer: string
  problem: string
  /** Datos del sitio (opcionales: sin ellos se asume clima templado y se pide confirmarlos). */
  town?: string
  lat?: number | null
  lng?: number | null
  altitudeM?: number | null
  ecosystem?: Ecosystem | ''   // si se indica, sustituye al calculado
  eventDate?: string           // fecha de la jornada (AAAA-MM-DD)
}
export type CleanupAnswers = { kind: 'Limpieza'; lengthM: number; waste: string; destination: string; problem: string }
export type ConservationAnswers = { kind: 'Conservación'; areaM2: number; focus: string; problem: string }
export type Answers = ForestryAnswers | CleanupAnswers | ConservationAnswers

/** Parámetros visibles y editables: si cambian, el plan se recalcula con el mismo código. */
export type Params = {
  spacingM: number          // separación entre plantas (m)
  reservePct: number        // % extra por reposición
  plantsPerVolunteer: number
  volunteersPerTool: number // personas que comparten una pala
  waterLitersPerPlant: number
  metersPerVolunteer: number
  bagsPerVolunteer: number
}
export const defaultParams: Params = { spacingM: 3, reservePct: 15, plantsPerVolunteer: 8, volunteersPerTool: 2, waterLitersPerPlant: 5, metersPerVolunteer: 25, bagsPerVolunteer: 4 }

const COVER_FACTOR: Record<Vegetation, number> = { 'sin cobertura': 1, pastizal: 1, matorral: 0.8, 'arbolado parcial': 0.5 }

export type PlanTask = { id: string; title: string; kind: 'revision' | 'riego' | 'reposicion' | 'visita' | 'otra'; offsetDays: number; selected: boolean }
export type PlanMaterial = { id: string; text: string; selected: boolean }
export type Plan = {
  version: number
  catalogVersion: string
  generatedAt: string
  answers: Answers
  params: Params
  summary: string
  species: { id: string; common: string; scientific: string; share: number; plants: number; note: string; planting?: string; stock?: string; technique?: string }[]
  /** Análisis automático del sitio (planes nuevos). */
  site?: { lat: number | null; lng: number | null; altitude: number | null; town: string; ecosystem: Ecosystem; reason: string; manual: boolean }
  season?: { label: string; months: number[]; eventMonth: number | null; inWindow: boolean | null; mixed: boolean; suggestion: string }
  techniques?: string[]
  risks?: { level: 'alto' | 'medio' | 'bajo'; text: string }[]
  quantities: { label: string; value: number; unit: string; formula: string }[]
  tasks: PlanTask[]
  materials: PlanMaterial[]
  assumptions: string[]
  pending: string[]
  diagnosticVisit: { needed: boolean; checklist: string[] }
  suggestedCapacity: number
  tasksCreated?: boolean
}

const WATER_RANK: Record<Water, number> = { bajo: 0, medio: 1, alto: 2 }
const WATER_LIMIT: Record<WaterAccess, number> = { 'sin acceso': 0, 'a menos de 500 m': 1, 'en el sitio': 2 }

/** Especies que sirven para el terreno, el agua, el ecosistema y la altitud del sitio; primero las más centradas en su rango de altitud. */
export function pickSpecies(terrain: Terrain, water: WaterAccess, site: { ecosystem?: Ecosystem; altitude?: number | null } = {}): Species[] {
  const ecosystem = site.ecosystem ?? 'bosque templado', altitude = site.altitude ?? null
  const options = catalog.filter(item => item.terrains.includes(terrain) && WATER_RANK[item.water] <= WATER_LIMIT[water] && item.ecosystems.includes(ecosystem) && (altitude == null || (altitude >= item.altitude[0] && altitude <= item.altitude[1])))
  if (altitude == null) return options
  const centered = (item: Species) => Math.abs(altitude - (item.altitude[0] + item.altitude[1]) / 2) / (item.altitude[1] - item.altitude[0] || 1)
  return [...options].sort((a, b) => centered(a) - centered(b))
}

const RISK_ORDER = { alto: 0, medio: 1, bajo: 2 } as const

/** Meses (1-12) en que todas las especies elegidas pueden plantarse; si no coinciden, la unión y `mixed`. */
function plantingSeason(chosen: Species[]) {
  const lists = chosen.map(item => monthsIn(item.planting))
  const common = lists.reduce<number[]>((acc, list, index) => index === 0 ? list : acc.filter(month => list.includes(month)), [])
  if (common.length > 0) return { months: common, mixed: false }
  return { months: Array.from(new Set(lists.flat())).sort((a, b) => a - b), mixed: true }
}

/** Primer mes de la temporada que sigue a la fecha dada, como «junio de 2027». */
function nextWindow(eventDate: string, months: number[]) {
  const date = new Date(eventDate + 'T12:00:00'), first = months[0]
  const year = date.getMonth() + 1 <= months[months.length - 1] ? date.getFullYear() : date.getFullYear() + 1
  return `${monthName(first)} de ${year}`
}

const SHARES = [0.5, 0.3, 0.2]
const ECO_WINDOW: Record<Ecosystem, [number, number]> = { 'bosque templado': [6, 8], semiárido: [7, 9], 'cálido húmedo': [6, 9] }
const ceil = (value: number) => Math.ceil(value - 1e-9)

export function buildPlan(answers: Answers, params: Params = defaultParams, version = 1, now = new Date()): Plan {
  const base = { version, catalogVersion: CATALOG_VERSION, generatedAt: now.toISOString(), answers, params }
  let id = 0
  const task = (title: string, kind: PlanTask['kind'], offsetDays: number): PlanTask => ({ id: 't' + ++id, title, kind, offsetDays, selected: true })
  const material = (text: string): PlanMaterial => ({ id: 'm' + ++id, text, selected: true })

  if (answers.kind === 'Reforestación') {
    const assumptions = [
      `Separación de ${params.spacingM} m entre plantas (1 planta por ${(params.spacingM ** 2).toFixed(0)} m²).`,
      `Reserva de ${params.reservePct}% de plantas extra para reposición.`,
      `Cobertura actual «${answers.vegetation}»: se planta ${Math.round(COVER_FACTOR[answers.vegetation] * 100)}% de la densidad completa.`,
      `Cada persona planta ${params.plantsPerVolunteer} ejemplares en la jornada y una pala se comparte entre ${params.volunteersPerTool}.`,
    ]
    const pending: string[] = []
    const area = Math.max(0, answers.areaM2)
    if (!(area > 0)) pending.push('Indica la superficie del área de trabajo (m²) para calcular cantidades.')
    if (!answers.maintainer.trim()) pending.push('Define quién dará mantenimiento (riego y reposición) durante los primeros meses.')
    if (answers.water === 'sin acceso') pending.push('No hay acceso al agua: define cómo se regará (pipa, captación o temporada de lluvias).')
    if (answers.vegetation === 'arbolado parcial') pending.push('Hay arbolado: confirma en campo los claros donde conviene plantar.')

    const altitude = answers.altitudeM != null && Number.isFinite(answers.altitudeM) ? answers.altitudeM : null
    const inferred = inferEcosystem(altitude, answers.town)
    const manual = Boolean(answers.ecosystem)
    const ecosystem: Ecosystem = answers.ecosystem || inferred.ecosystem
    const site = { lat: answers.lat ?? null, lng: answers.lng ?? null, altitude, town: answers.town ?? '', ecosystem, reason: manual ? `Ecosistema elegido por la persona organizadora: ${ecosystem}.` : inferred.reason, manual }
    if (altitude == null) pending.push('No se conoce la altitud del sitio: indícala para verificar que las especies se den ahí.')
    const options = pickSpecies(answers.terrain, answers.water, { ecosystem, altitude })
    const diagnostic = options.length < 2 || !(area > 0)
    const baseDensity = area / (params.spacingM ** 2)
    const planted = ceil(baseDensity * COVER_FACTOR[answers.vegetation])
    const total = ceil(planted * (1 + params.reservePct / 100))
    const chosen = options.slice(0, 3)
    const shares = chosen.length === 1 ? [1] : chosen.length === 2 ? [0.6, 0.4] : SHARES
    let left = total
    const species = chosen.map((item, index) => {
      const plants = index === chosen.length - 1 ? left : Math.round(total * shares[index])
      left -= plants
      return { id: item.id, common: item.common, scientific: item.scientific, share: shares[index], plants, note: item.note, planting: rangeLabel(monthsIn(chosen[index].planting)), stock: chosen[index].stock, technique: chosen[index].technique }
    })
    const volunteers = Math.max(1, ceil(total / params.plantsPerVolunteer))
    const tools = Math.max(1, ceil(volunteers / params.volunteersPerTool))
    const liters = ceil(total * params.waterLitersPerPlant)
    const checklist = ['Tipo y profundidad del suelo', 'Pendiente y erosión visibles', 'Fuente de agua más cercana y distancia', 'Especies que ya crecen en el predio', 'Presencia de ganado o fauna que dañe las plantas', 'Permiso del dueño o autoridad del predio']
    if (diagnostic) pending.push(options.length < 2 ? 'Con el tipo de terreno y el agua disponibles el catálogo no alcanza para recomendar especies: haz una visita diagnóstica antes de comprar plantas.' : 'Sin superficie no se pueden recomendar cantidades.')

    // Temporada ideal y riesgos antes de empezar
    const season = chosen.length > 0 ? plantingSeason(chosen) : { months: monthsIn(ECO_WINDOW[ecosystem]), mixed: false }
    const label = rangeLabel(season.months)
    const eventMonth = answers.eventDate ? new Date(answers.eventDate + 'T12:00:00').getMonth() + 1 : null
    const inWindow = eventMonth == null ? null : season.months.includes(eventMonth)
    const suggestion = inWindow === false && answers.eventDate ? `Conviene mover la jornada a ${nextWindow(answers.eventDate, season.months)}, o asegurar riego frecuente y protección.` : ''
    if (eventMonth == null) pending.push('Elige la fecha de la jornada para verificar que caiga en la temporada de plantación.')
    const risks: NonNullable<Plan['risks']> = []
    if (inWindow === false) risks.push({ level: 'alto', text: `La jornada (${monthName(eventMonth!)}) cae fuera de la temporada de plantación (${label}): sin lluvias, muchas plantas mueren en las primeras semanas. ${suggestion}` })
    if (diagnostic) risks.push({ level: 'alto', text: 'Sin visita diagnóstica no hay base para elegir especies: comprar plantas antes de revisar el sitio es la forma más común de perderlas.' })
    if (answers.water === 'sin acceso') risks.push({ level: inWindow === true ? 'medio' : 'alto', text: 'Sin acceso al agua la supervivencia depende solo de la lluvia: planta con el suelo ya húmedo y deja definido el riego de auxilio.' })
    if (!answers.maintainer.trim()) risks.push({ level: 'medio', text: 'Sin responsable de mantenimiento, el riego y la reposición suelen fallar: es una de las causas más comunes de reforestaciones perdidas.' })
    if (altitude == null) risks.push({ level: 'medio', text: 'No se verificó la altitud: las especies recomendadas podrían no darse en el sitio.' })
    if (answers.terrain === 'ladera') risks.push({ level: 'medio', text: 'En ladera la lluvia arrastra el suelo y las plantas jóvenes: haz terrazas o curvas a nivel antes de plantar.' })
    if (answers.vegetation === 'pastizal' || answers.vegetation === 'matorral') risks.push({ level: 'bajo', text: 'La vegetación existente compite por agua con las plantas nuevas: limpia un círculo alrededor de cada punto.' })
    risks.sort((a, b) => RISK_ORDER[a.level] - RISK_ORDER[b.level])
    const techniques = [
      answers.terrain === 'ladera' ? 'Haz terrazas individuales o curvas a nivel y planta al tresbolillo; la cepa va en la parte alta del bordo para captar agua.'
        : answers.terrain === 'ribera' ? 'Planta en la franja de la orilla sin alterar el cauce ni el talud; usa planta con buen cepellón o estacas.'
        : `Marca hileras con estacas y cordel, a ${params.spacingM} m entre plantas.`,
      'Abre cepas de 30 × 30 × 30 cm (más grandes si el suelo está duro) unos días antes, para que el suelo se afloje.',
      'Retira el envase sin romper el cepellón y deja el cuello de la raíz a ras del suelo, sin enterrar el tallo.',
      'Forma un cajete (bordo circular) alrededor de cada planta y riega al plantar para asentar la tierra.',
      'Acolcha con paja, hojarasca o astillas (unos 5 cm) sin tocar el tallo, para conservar la humedad.',
      ...(answers.vegetation === 'pastizal' || answers.vegetation === 'matorral' ? ['Limpia la vegetación en un círculo de 1 m alrededor de cada punto para reducir la competencia por agua.'] : []),
      ...(answers.water === 'sin acceso' ? ['Planta solo cuando el suelo esté húmedo a 20 cm de profundidad, después de las primeras lluvias fuertes.'] : []),
      'Si hay ganado o conejos, protege las plantas con malla o tutores.',
    ]

    return {
      ...base,
      site, season: { label, months: season.months, eventMonth, inWindow, mixed: season.mixed, suggestion }, techniques: diagnostic ? [] : techniques, risks,
      summary: diagnostic ? 'Se recomienda una visita diagnóstica antes de fijar especies y cantidades.' : `Plan de reforestación para ${area} m² con ${total} plantas de ${species.length} especies.`,
      species: diagnostic ? [] : species,
      quantities: diagnostic ? [] : [
        { label: 'Plantas a establecer', value: planted, unit: 'plantas', formula: `${area} m² ÷ ${params.spacingM}² m × cobertura ${COVER_FACTOR[answers.vegetation]}` },
        { label: 'Plantas a conseguir (con reserva)', value: total, unit: 'plantas', formula: `${planted} × (1 + ${params.reservePct}%)` },
        { label: 'Personas necesarias', value: volunteers, unit: 'personas', formula: `${total} ÷ ${params.plantsPerVolunteer} plantas por persona` },
        { label: 'Palas o coas', value: tools, unit: 'piezas', formula: `${volunteers} ÷ ${params.volunteersPerTool} personas por herramienta` },
        { label: 'Agua de plantación', value: liters, unit: 'litros', formula: `${total} × ${params.waterLitersPerPlant} L` },
      ],
      tasks: diagnostic ? [task('Visita diagnóstica del predio', 'visita', -14)] : [
        task('Visita diagnóstica y marcado de puntos de plantación', 'visita', -7),
        task('Abrir las cepas y preparar terrazas o cajetes', 'otra', -3),
        task('Primer riego de apoyo', 'riego', 7),
        task('Revisión de supervivencia a 30 días', 'revision', 30),
        task('Reposición de plantas muertas', 'reposicion', 45),
        task('Revisión de supervivencia a 90 días', 'revision', 90),
        task('Revisión de supervivencia a 180 días', 'revision', 180),
      ],
      materials: diagnostic ? [material('Cinta métrica, GPS o teléfono con mapa y cámara')] : [
        ...species.map(item => material(`${item.plants} plantas de ${item.common.toLowerCase()} (${item.scientific}) — ${item.stock}`)),
        material(`${tools} palas o coas`), material(`${liters} litros de agua para el riego de plantación`), material('Guantes, gorra y calzado cerrado para cada persona'), material('Estacas y cinta para marcar los puntos'),
        material('Paja, hojarasca o astillas para acolchar cada planta'), material('Malla o tutores para proteger las plantas del ganado'),
        ...(answers.terrain === 'ladera' ? [material('Pico o barreta para formar terrazas y abrir cepas')] : []),
      ],
      assumptions, pending,
      diagnosticVisit: { needed: diagnostic, checklist },
      suggestedCapacity: diagnostic ? 10 : Math.min(100000, Math.max(5, volunteers)),
    }
  }

  if (answers.kind === 'Limpieza') {
    const length = Math.max(0, answers.lengthM)
    const volunteers = Math.max(1, ceil(length / params.metersPerVolunteer))
    const bags = volunteers * params.bagsPerVolunteer
    const pending: string[] = []
    if (!(length > 0)) pending.push('Indica la longitud del tramo (m) para calcular cantidades.')
    if (!answers.destination.trim()) pending.push('Define a dónde se llevarán los residuos (centro de acopio o servicio municipal).')
    pending.push('Los kilogramos se miden con báscula el día de la jornada; no se estiman por adelantado.')
    return {
      ...base,
      summary: `Plan de limpieza para un tramo de ${length} m con ${volunteers} personas.`,
      species: [],
      quantities: [
        { label: 'Personas necesarias', value: volunteers, unit: 'personas', formula: `${length} m ÷ ${params.metersPerVolunteer} m por persona` },
        { label: 'Bolsas', value: bags, unit: 'bolsas', formula: `${volunteers} × ${params.bagsPerVolunteer}` },
        { label: 'Guantes', value: volunteers, unit: 'pares', formula: 'Un par por persona' },
      ],
      tasks: [task('Recorrido previo del tramo y fotos del antes', 'visita', -3), task('Pesar y registrar los residuos retirados', 'otra', 0), task('Revisión del tramo a 30 días', 'revision', 30)],
      materials: [material(`${bags} bolsas resistentes`), material(`${volunteers} pares de guantes`), material('Báscula o romana para pesar residuos'), material('Botiquín de primeros auxilios'), material('Agua para las personas voluntarias')],
      assumptions: [`Una persona cubre ${params.metersPerVolunteer} m del tramo.`, `${params.bagsPerVolunteer} bolsas por persona.`],
      pending, diagnosticVisit: { needed: false, checklist: [] }, suggestedCapacity: Math.min(100000, Math.max(5, volunteers)),
    }
  }

  const area = Math.max(0, answers.areaM2)
  return {
    ...base,
    summary: 'Plan de conservación basado en observación y registro.',
    species: [], quantities: area > 0 ? [{ label: 'Superficie de observación', value: area, unit: 'm²', formula: 'Dato indicado por la persona organizadora' }] : [],
    tasks: [task('Recorrido de reconocimiento y registro fotográfico', 'visita', -3), task('Monitoreo de seguimiento a 30 días', 'revision', 30), task('Monitoreo de seguimiento a 90 días', 'revision', 90)],
    materials: [material('Cuaderno o formato de registro'), material('Cámara o teléfono'), material('Guías de campo o aplicación de identificación'), material('Agua y protección solar')],
    assumptions: ['No se calculan cantidades: la conservación depende de lo que se observe en campo.'],
    pending: ['Define qué se va a monitorear (especies, nivel del agua, residuos) y con qué frecuencia.', ...(area > 0 ? [] : ['Indica la superficie del área si quieres registrarla.'])],
    diagnosticVisit: { needed: true, checklist: ['Límites del área y accesos', 'Amenazas visibles (basura, ganado, caza, incendios)', 'Especies o indicadores a monitorear'] },
    suggestedCapacity: 15,
  }
}

/** Fecha de una tarea a partir de la fecha de la jornada y su desfase en días. */
export function dueDate(eventDate: string, offsetDays: number) {
  if (!eventDate) return ''
  const date = new Date(eventDate + 'T12:00:00')
  date.setDate(date.getDate() + offsetDays)
  return date.toISOString().slice(0, 10)
}

export const selectedMaterials = (plan: Plan) => plan.materials.filter(item => item.selected).map(item => item.text)
