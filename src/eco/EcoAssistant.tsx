import { useEffect, useState } from 'react'
import { CalendarDays, Check, ClipboardList, MapPin, Shovel, ShieldAlert, Sparkles, TriangleAlert } from 'lucide-react'
import { buildPlan, CATALOG_SOURCE, defaultParams, inferEcosystem } from './plan'
import type { Answers, Ecosystem, Params, Plan, Terrain, Vegetation, WaterAccess } from './plan'
import { fetchElevation } from './site'
import { explainPlan } from './client'
import type { EcoExplanation } from './client'

type Props = {
  category: string
  projectArea: number | null
  eventDate: string
  /** Ubicación de la jornada (punto del mapa o del proyecto) y municipio. */
  lat?: number | null
  lng?: number | null
  town?: string
  /** Plan ya aplicado a este evento (para conservar la versión que utilizó). */
  applied?: Plan | null
  onApply: (plan: Plan) => void
}

const terrains: Terrain[] = ['ladera', 'plano', 'ribera']
const vegetations: Vegetation[] = ['sin cobertura', 'pastizal', 'matorral', 'arbolado parcial']
const waters: WaterAccess[] = ['en el sitio', 'a menos de 500 m', 'sin acceso']
const paramLabels: Record<keyof Params, string> = {
  spacingM: 'Separación entre plantas (m)', reservePct: 'Reserva para reposición (%)', plantsPerVolunteer: 'Plantas por persona', volunteersPerTool: 'Personas por pala',
  waterLitersPerPlant: 'Agua por planta (L)', metersPerVolunteer: 'Metros de tramo por persona', bagsPerVolunteer: 'Bolsas por persona',
}
const paramsFor = (category: string): (keyof Params)[] => category === 'Reforestación' ? ['spacingM', 'reservePct', 'plantsPerVolunteer', 'volunteersPerTool', 'waterLitersPerPlant'] : category === 'Limpieza' ? ['metersPerVolunteer', 'bagsPerVolunteer'] : []

const ecosystems: Ecosystem[] = ['bosque templado', 'semiárido', 'cálido húmedo']

export function EcoAssistant({ category, projectArea, eventDate, lat = null, lng = null, town = '', applied, onApply }: Props) {
  const [area, setArea] = useState(String(projectArea ?? ''))
  const [terrain, setTerrain] = useState<Terrain>('ladera')
  const [vegetation, setVegetation] = useState<Vegetation>('pastizal')
  const [water, setWater] = useState<WaterAccess>('a menos de 500 m')
  const [maintainer, setMaintainer] = useState('')
  const [problem, setProblem] = useState('')
  const [length, setLength] = useState('')
  const [waste, setWaste] = useState('')
  const [destination, setDestination] = useState('')
  const [focus, setFocus] = useState('')
  const [params, setParams] = useState<Params>(applied?.params ?? defaultParams)
  const [plan, setPlan] = useState<Plan | null>(applied ?? null)
  const [ai, setAi] = useState<{ state: 'idle' | 'loading' | 'ok' | 'error'; data?: EcoExplanation; message?: string }>({ state: 'idle' })
  const [done, setDone] = useState(Boolean(applied))
  const prior = applied?.answers.kind === 'Reforestación' ? applied.answers : null
  const [altitude, setAltitude] = useState(prior?.altitudeM != null ? String(prior.altitudeM) : '')
  const [altitudeState, setAltitudeState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle')
  const [ecosystem, setEcosystem] = useState<Ecosystem | ''>(prior?.ecosystem ?? '')
  const inferred = inferEcosystem(altitude === '' ? null : Number(altitude), town)

  // La altitud se obtiene sola del punto de la jornada; la persona puede corregirla.
  useEffect(() => {
    if (category !== 'Reforestación' || lat == null || lng == null) return
    const controller = new AbortController()
    setAltitudeState('loading')
    fetchElevation(lat, lng, controller.signal)
      .then(value => { if (value != null) { setAltitude(String(value)); setAltitudeState('ok') } else setAltitudeState('error') })
      .catch(() => { if (!controller.signal.aborted) setAltitudeState('error') })
    return () => controller.abort()
  }, [category, lat, lng])

  const answers = (): Answers => category === 'Reforestación'
    ? { kind: 'Reforestación', areaM2: Number(area) || 0, terrain, vegetation, water, maintainer, problem, town, lat, lng, altitudeM: altitude === '' || !Number.isFinite(Number(altitude)) ? null : Number(altitude), ecosystem, eventDate }
    : category === 'Limpieza' ? { kind: 'Limpieza', lengthM: Number(length) || 0, waste, destination, problem }
    : { kind: 'Conservación', areaM2: Number(area) || 0, focus, problem }

  async function calculate() {
    const next = buildPlan(answers(), params, (applied?.version ?? 0) + 1)
    setPlan(next); setDone(false); setAi({ state: 'loading' })
    try { setAi({ state: 'ok', data: await explainPlan(next) }) }
    catch (error) { setAi({ state: 'error', message: error instanceof Error ? error.message : 'No se pudo obtener la explicación.' }) }
  }
  const editPlan = (change: (draft: Plan) => Plan) => { setPlan(current => current && change(current)); setDone(false) }

  const field = (label: string, control: React.ReactNode, wide = false) => <label className={wide ? 'wide' : ''}>{label}{control}</label>
  return <div className="eco card"><div className="eco-head"><span className="tile-icon solid"><Sparkles size={19} /></span><div><h3>EcoAsistente</h3><p>Responde unas preguntas y recibe una propuesta con sus cálculos visibles. Tú decides qué aplicar.</p></div></div>
    <p className="notice">{CATALOG_SOURCE}. Las cantidades se calculan con las fórmulas que verás abajo; la IA solo las explica.</p>
    <div className="fields">
      {category === 'Reforestación' && <>
        {field('Superficie disponible (m²)', <input type="number" min="1" value={area} onChange={e => setArea(e.target.value)} placeholder="Ej. 500" />)}
        {field('Terreno', <select value={terrain} onChange={e => setTerrain(e.target.value as Terrain)}>{terrains.map(item => <option key={item}>{item}</option>)}</select>)}
        {field('Vegetación existente', <select value={vegetation} onChange={e => setVegetation(e.target.value as Vegetation)}>{vegetations.map(item => <option key={item}>{item}</option>)}</select>)}
        {field('Acceso al agua', <select value={water} onChange={e => setWater(e.target.value as WaterAccess)}>{waters.map(item => <option key={item}>{item}</option>)}</select>)}
        {field('Altitud del sitio (msnm)', <input type="number" min="0" max="4000" value={altitude} onChange={e => { setAltitude(e.target.value); setAltitudeState('idle') }} placeholder={lat == null ? 'Ej. 2100' : 'Se calcula con el punto del mapa'} />)}
        {field('Ecosistema de la zona', <select value={ecosystem} onChange={e => setEcosystem(e.target.value as Ecosystem | '')}><option value="">Automático: {inferred.ecosystem}</option>{ecosystems.map(item => <option key={item}>{item}</option>)}</select>)}
        <p className="muted wide" aria-live="polite"><MapPin size={14} className="inline" /> {lat == null ? 'Marca el punto de la jornada en el paso anterior para calcular la altitud automáticamente.' : altitudeState === 'loading' ? 'Calculando la altitud del punto…' : altitudeState === 'error' ? 'No se pudo calcular la altitud: escríbela a mano.' : `${inferred.reason} Las especies se filtran por ecosistema y altitud.`}</p>
        {field('¿Quién dará mantenimiento?', <input value={maintainer} onChange={e => setMaintainer(e.target.value)} maxLength={120} placeholder="Persona, comité u organización" />, true)}
      </>}
      {category === 'Limpieza' && <>
        {field('Longitud del tramo (m)', <input type="number" min="1" value={length} onChange={e => setLength(e.target.value)} placeholder="Ej. 300" />)}
        {field('Residuos observados', <input value={waste} onChange={e => setWaste(e.target.value)} maxLength={160} placeholder="Plástico, llantas, escombro…" />)}
        {field('Destino de recolección', <input value={destination} onChange={e => setDestination(e.target.value)} maxLength={160} placeholder="Centro de acopio o servicio municipal" />, true)}
      </>}
      {category === 'Conservación' && <>
        {field('Superficie del área (m², opcional)', <input type="number" min="0" value={area} onChange={e => setArea(e.target.value)} />)}
        {field('¿Qué quieres monitorear?', <input value={focus} onChange={e => setFocus(e.target.value)} maxLength={160} placeholder="Aves, nivel de agua, residuos…" />)}
      </>}
      {field('¿Qué problema observaste?', <textarea value={problem} onChange={e => setProblem(e.target.value)} maxLength={500} placeholder="Describe lo que viste en el sitio…" />, true)}
    </div>
    {paramsFor(category).length > 0 && <details className="params"><summary>Parámetros del cálculo</summary><div className="fields">{paramsFor(category).map(key => <label key={key}>{paramLabels[key]}<input type="number" min="0.5" step="any" value={params[key]} onChange={e => setParams({ ...params, [key]: Number(e.target.value) || defaultParams[key] })} /></label>)}</div></details>}
    <div className="flex flex-wrap gap-2"><button type="button" className="button primary" onClick={() => void calculate()} disabled={ai.state === 'loading'}><Sparkles size={16} />{plan ? 'Recalcular propuesta' : 'Calcular propuesta'}</button></div>

    {plan && <div className="eco-plan">
      <h4>{plan.summary}</h4>
      {plan.diagnosticVisit.needed && <div className="notice"><strong><TriangleAlert size={15} className="inline" /> Visita diagnóstica recomendada.</strong><ul className="plain">{plan.diagnosticVisit.checklist.map(item => <li key={item}>{item}</li>)}</ul></div>}
      {plan.site && <div className="eco-site"><strong><MapPin size={15} className="inline" /> Análisis del sitio</strong><ul className="plain"><li>{plan.site.town ? plan.site.town + ' · ' : ''}{plan.site.altitude != null ? `${plan.site.altitude.toLocaleString('es-MX')} msnm` : 'altitud sin confirmar'}{plan.site.lat != null && plan.site.lng != null ? ` · ${plan.site.lat.toFixed(4)}, ${plan.site.lng.toFixed(4)}` : ''}</li><li>Ecosistema: <strong>{plan.site.ecosystem}</strong>. {plan.site.reason}</li></ul></div>}
      {plan.season && <div className={plan.season.inWindow === false ? 'notice' : 'eco-site'}><strong><CalendarDays size={15} className="inline" /> Temporada ideal de plantación: {plan.season.label}</strong>
        {plan.season.mixed && <p className="muted">Las especies elegidas tienen temporadas distintas: planta cada una dentro de su ventana (abajo).</p>}
        {plan.season.inWindow === true && <p>La fecha de la jornada cae dentro de la temporada.</p>}
        {plan.season.inWindow === false && <p><TriangleAlert size={15} className="inline" /> La fecha de la jornada queda fuera de la temporada. {plan.season.suggestion}</p>}
        {plan.season.inWindow === null && <p className="muted">Elige la fecha de la jornada para verificar la temporada.</p>}</div>}
      {plan.risks && plan.risks.length > 0 && <div className="notice"><strong><ShieldAlert size={15} className="inline" /> Riesgos antes de empezar</strong><ul className="plain">{plan.risks.map(item => <li key={item.text}><strong>{item.level === 'alto' ? 'Alto' : item.level === 'medio' ? 'Medio' : 'Bajo'}.</strong> {item.text}</li>)}</ul></div>}
      {plan.quantities.length > 0 && <div className="table-wrap"><table className="calc"><thead><tr><th>Cálculo</th><th>Resultado</th><th>Fórmula</th></tr></thead><tbody>{plan.quantities.map(item => <tr key={item.label}><td>{item.label}</td><td><strong>{item.value.toLocaleString('es-MX')}</strong> {item.unit}</td><td>{item.formula}</td></tr>)}</tbody></table></div>}
      {plan.species.length > 0 && <div><strong>Especies del catálogo</strong><ul className="plain">{plan.species.map(item => <li key={item.id}>{item.plants} × {item.common} <em>({item.scientific})</em> · {Math.round(item.share * 100)}% — {item.note}{item.planting && <><br /><small>Plantar en {item.planting}. {item.stock ? 'Conseguir: ' + item.stock.charAt(0).toLowerCase() + item.stock.slice(1) + '. ' : ''}{item.technique}</small></>}</li>)}</ul></div>}
      {plan.techniques && plan.techniques.length > 0 && <div><strong><Shovel size={15} className="inline" /> Técnicas de plantación</strong><ul className="plain">{plan.techniques.map(item => <li key={item}>{item}</li>)}</ul></div>}
      {plan.pending.length > 0 && <div className="notice"><strong>Datos pendientes</strong><ul className="plain">{plan.pending.map(item => <li key={item}>{item}</li>)}</ul></div>}

      <div className="eco-ai" aria-live="polite">
        <strong><Sparkles size={15} className="inline" /> Explicación de la IA</strong>
        {ai.state === 'loading' && <p className="muted">Preparando la explicación…</p>}
        {ai.state === 'error' && <p className="notice">{ai.message} Puedes aplicar la propuesta igualmente: los cálculos no dependen de la IA.</p>}
        {ai.state === 'ok' && ai.data && <><p>{ai.data.resumen}</p><ul className="plain">{ai.data.fundamentos.map(item => <li key={item.tema}><strong>{item.tema}.</strong> {item.explicacion}</li>)}</ul>
          {ai.data.preguntas.length > 0 && <><strong>Preguntas para mejorar el plan</strong><ul className="plain">{ai.data.preguntas.map(item => <li key={item}>{item}</li>)}</ul></>}</>}
      </div>

      <div className="eco-lists">
        <div><strong>Tareas y revisiones</strong>{plan.tasks.map(item => <label key={item.id} className="check-row"><input type="checkbox" checked={item.selected} onChange={e => editPlan(current => ({ ...current, tasks: current.tasks.map(t => t.id === item.id ? { ...t, selected: e.target.checked } : t) }))} /><input value={item.title} aria-label="Nombre de la tarea" onChange={e => editPlan(current => ({ ...current, tasks: current.tasks.map(t => t.id === item.id ? { ...t, title: e.target.value } : t) }))} /><small>{item.offsetDays === 0 ? 'el día' : item.offsetDays > 0 ? `+${item.offsetDays} d` : `${item.offsetDays} d`}</small></label>)}</div>
        <div><strong>Materiales</strong>{plan.materials.map(item => <label key={item.id} className="check-row"><input type="checkbox" checked={item.selected} onChange={e => editPlan(current => ({ ...current, materials: current.materials.map(m => m.id === item.id ? { ...m, selected: e.target.checked } : m) }))} /><input value={item.text} aria-label="Material" onChange={e => editPlan(current => ({ ...current, materials: current.materials.map(m => m.id === item.id ? { ...m, text: e.target.value } : m) }))} /></label>)}</div>
      </div>
      <div className="flex flex-wrap items-center gap-3"><button type="button" className="button primary" onClick={() => { onApply(plan); setDone(true) }}><ClipboardList size={16} />Aplicar al plan</button>{done && <span className="icon-line"><Check size={16} />Aplicado (versión {plan.version}). Puedes seguir editando el evento.</span>}</div>
    </div>}
  </div>
}
