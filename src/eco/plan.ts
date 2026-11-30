// EcoAsistente · catálogo preliminar y cálculo del plan.
// Todas las cantidades se calculan aquí, con parámetros visibles y editables. La IA (Groq) solo
// explica estas opciones; nunca decide especies, cantidades ni superficies.

export const CATALOG_VERSION = '2026.12-borrador'
export const CATALOG_SOURCE = 'Catálogo preliminar Yoltlalli para Tulancingo (borrador, pendiente de validación técnica)'

export type Terrain = 'ladera' | 'plano' | 'ribera'
export type Vegetation = 'sin cobertura' | 'pastizal' | 'matorral' | 'arbolado parcial'
export type WaterAccess = 'en el sitio' | 'a menos de 500 m' | 'sin acceso'
export type Water = 'bajo' | 'medio' | 'alto'

export type Species = { id: string; common: string; scientific: string; terrains: Terrain[]; water: Water; note: string }

// Especies nativas o de uso común en clima templado de la zona de Tulancingo (~2,100 msnm).
// Los hábitats son una guía general; una visita diagnóstica confirma suelo, pendiente y humedad.
export const catalog: Species[] = [
  { id: 'pinus-greggii', common: 'Pino prieto', scientific: 'Pinus greggii', terrains: ['ladera'], water: 'bajo', note: 'Tolera suelos pobres y laderas degradadas.' },
  { id: 'quercus-rugosa', common: 'Encino quebracho', scientific: 'Quercus rugosa', terrains: ['ladera', 'plano'], water: 'medio', note: 'Especie nativa de bosque de encino; crecimiento lento y buena cobertura.' },
  { id: 'juniperus-deppeana', common: 'Táscate', scientific: 'Juniperus deppeana', terrains: ['ladera', 'plano'], water: 'bajo', note: 'Resiste sequía y suelos someros.' },
  { id: 'buddleja-cordata', common: 'Tepozán', scientific: 'Buddleja cordata', terrains: ['ladera', 'plano', 'ribera'], water: 'bajo', note: 'Pionera de crecimiento rápido; ayuda a estabilizar el suelo.' },
  { id: 'arbutus-xalapensis', common: 'Madroño', scientific: 'Arbutus xalapensis', terrains: ['ladera'], water: 'medio', note: 'Nativa de bosques templados; requiere sitio con algo de humedad.' },
  { id: 'alnus-acuminata', common: 'Aile', scientific: 'Alnus acuminata', terrains: ['ribera', 'plano'], water: 'alto', note: 'Típica de cauces y sitios húmedos; no apta donde no hay agua.' },
  { id: 'salix-bonplandiana', common: 'Sauce', scientific: 'Salix bonplandiana', terrains: ['ribera'], water: 'alto', note: 'Para orillas de ríos y escurrimientos.' },
]

export type ForestryAnswers = {
  kind: 'Reforestación'
  areaM2: number
  terrain: Terrain
  vegetation: Vegetation
  water: WaterAccess
  maintainer: string
  problem: string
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
  species: { id: string; common: string; scientific: string; share: number; plants: number; note: string }[]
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

export function pickSpecies(terrain: Terrain, water: WaterAccess): Species[] {
  return catalog.filter(item => item.terrains.includes(terrain) && WATER_RANK[item.water] <= WATER_LIMIT[water])
}

const SHARES = [0.5, 0.3, 0.2]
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

    const options = pickSpecies(answers.terrain, answers.water)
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
      return { id: item.id, common: item.common, scientific: item.scientific, share: shares[index], plants, note: item.note }
    })
    const volunteers = Math.max(1, ceil(total / params.plantsPerVolunteer))
    const tools = Math.max(1, ceil(volunteers / params.volunteersPerTool))
    const liters = ceil(total * params.waterLitersPerPlant)
    const checklist = ['Tipo y profundidad del suelo', 'Pendiente y erosión visibles', 'Fuente de agua más cercana y distancia', 'Especies que ya crecen en el predio', 'Presencia de ganado o fauna que dañe las plantas', 'Permiso del dueño o autoridad del predio']
    if (diagnostic) pending.push(options.length < 2 ? 'Con el tipo de terreno y el agua disponibles el catálogo no alcanza para recomendar especies: haz una visita diagnóstica antes de comprar plantas.' : 'Sin superficie no se pueden recomendar cantidades.')

    return {
      ...base,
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
        task('Primer riego de apoyo', 'riego', 7),
        task('Revisión de supervivencia a 30 días', 'revision', 30),
        task('Reposición de plantas muertas', 'reposicion', 45),
        task('Revisión de supervivencia a 90 días', 'revision', 90),
        task('Revisión de supervivencia a 180 días', 'revision', 180),
      ],
      materials: diagnostic ? [material('Cinta métrica, GPS o teléfono con mapa y cámara')] : [
        ...species.map(item => material(`${item.plants} plantas de ${item.common.toLowerCase()} (${item.scientific})`)),
        material(`${tools} palas o coas`), material(`${liters} litros de agua para el riego de plantación`), material('Guantes, gorra y calzado cerrado para cada persona'), material('Estacas y cinta para marcar los puntos'),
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
