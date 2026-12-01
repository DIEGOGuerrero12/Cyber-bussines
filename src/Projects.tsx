import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ClipboardCheck, MapPin, Plus, ShieldCheck, Sprout, Trash2 } from 'lucide-react'
import { categories, longDate, today } from './data'
import type { Event } from './data'
import { MapView } from './lazyMap'
import { PlacePicker } from './PlacePicker'
import { municipalities } from './lib/hidalgo'
import * as api from './lib/api'
import type { ActionNeeded, MeasureKind, Measurement, Plot, Profile, Project, Task, TaskKind } from './lib/api'
import { summarize } from './lib/measure'
import { Category, ConfirmAction, DemoBadge, EventCard, Loading, StatusBadge, ErrorState, linkToEvent, go } from './ui'
import * as extras from './lib/extrasApi'
import { isUnreadableText, readableTextHint } from './lib/textQuality'
import { PdfDownloadButton } from './PdfDownloadButton'

type Notify = (text: string, kind?: 'ok' | 'error') => void
const failure = (problem: unknown) => problem instanceof Error ? problem.message : 'Ocurrió un error inesperado.'
const num = (value: number | null) => value == null ? '—' : value.toLocaleString('es-MX')
const kindLabel: Record<MeasureKind, string> = { plantacion: 'Plantación', revision: 'Revisión de supervivencia', residuos: 'Residuos recolectados', superficie: 'Superficie intervenida' }
const actionLabel: Record<ActionNeeded, string> = { ninguna: 'Sin acción pendiente', riego: 'Riego', reposicion: 'Reposición de plantas', nueva_visita: 'Nueva visita' }
const taskLabel: Record<TaskKind, string> = { revision: 'Revisión', riego: 'Riego', reposicion: 'Reposición', visita: 'Visita', otra: 'Otra' }

export const VerifiedBadge = ({ status }: { status: api.OrgStatus | null }) => status === null ? null : status === 'aprobada'
  ? <span className="badge verified"><ShieldCheck size={13} />Organización verificada</span>
  : <span className="badge">{status === 'rechazada' ? 'Organización no verificada' : 'Organización en verificación'}</span>

/* ───────────── Metas · reportado · verificado ───────────── */
export function MeasureSummary({ project, measurements }: { project: Project | undefined; measurements: Measurement[] }) {
  const reported = summarize(measurements.filter(m => m.status === 'reportada'))
  const verified = summarize(measurements.filter(m => m.status === 'verificada'))
  const rows: [string, string, string, string][] = [
    ['Ejemplares plantados', project?.goalPlants != null ? num(project.goalPlants) : '—', num(reported.planted), num(verified.planted)],
    ['Superficie (m²)', project?.goalArea != null ? num(project.goalArea) : '—', num(reported.area), num(verified.area)],
    ['Supervivencia (revisados)', '—', reported.survivalPct != null ? reported.survivalPct + '%' : '—', verified.survivalPct != null ? verified.survivalPct + '%' : '—'],
    ['Residuos (kg)', '—', num(reported.waste), num(verified.waste)],
  ]
  return <div><table className="calc measures"><thead><tr><th>Indicador</th><th>Meta</th><th>Reportado</th><th>Verificado</th></tr></thead><tbody>{rows.map(([label, goal, rep, ver]) => <tr key={label}><td>{label}</td><td>{goal}</td><td>{rep}</td><td><strong>{ver}</strong></td></tr>)}</tbody></table>
    <small className="muted">«Reportado» lo capturó la organización y está pendiente de revisión; «verificado» ya fue aprobado por un administrador y es lo único que cuenta en los indicadores públicos.</small></div>
}

function MeasurementCard({ m, plotPlanted, canEdit, onDelete, onResubmit }: { m: Measurement; plotPlanted: number | null; canEdit: boolean; onDelete: () => void; onResubmit: () => void }) {
  const survival = m.reviewed ? Math.round((m.alive ?? 0) / m.reviewed * 100) : null
  const coverage = m.reviewed && plotPlanted ? Math.round(m.reviewed / plotPlanted * 100) : null
  return <article className="card measurement"><div className="flex flex-wrap items-center justify-between gap-2"><strong>{m.plotName ? m.plotName + ' · ' : ''}{kindLabel[m.kind]}</strong>{m.evidenceStage && <span className="badge">Foto: {m.evidenceStage === 'despues' ? 'después' : m.evidenceStage}</span>}<StatusBadge status={m.status} /></div>
    <small>{longDate(m.measuredOn)}{m.method ? ' · ' + m.method : ''}</small>
    {m.kind === 'plantacion' && <p>Se plantaron <strong>{num(m.planted)}</strong> ejemplares{m.area ? ` en ${num(m.area)} m²` : ''}.{m.replaced ? ` Reposiciones: ${m.replaced}.` : ''}</p>}
    {m.kind === 'revision' && <p>Se revisaron <strong>{num(m.reviewed)}</strong>{plotPlanted ? ` de los ${num(plotPlanted)} ejemplares plantados` : ' ejemplares'}. Se encontraron <strong>{num(m.alive)}</strong> vivos.{survival != null && <><br />Supervivencia entre ejemplares revisados: <strong>{survival}%</strong>{coverage != null && <> · Cobertura de la revisión: <strong>{coverage}%</strong></>}</>}</p>}
    {m.kind === 'residuos' && <p>Se recolectaron <strong>{num(m.waste)} kg</strong> de residuos.</p>}
    {m.kind === 'superficie' && <p>Superficie intervenida: <strong>{num(m.area)} m²</strong>.</p>}
    {m.conditionNote && <p className="muted">Condición observada: {m.conditionNote}</p>}
    {m.actionNeeded !== 'ninguna' && <p className="next-action">Próxima acción: <strong>{actionLabel[m.actionNeeded]}</strong></p>}
    {m.notes && <p className="muted">{m.notes}</p>}
    {m.evidenceUrl && <figure><img src={m.evidenceUrl} alt={m.evidenceCaption || 'Evidencia de la visita'} loading="lazy" /><figcaption>{m.evidenceCaption || 'Evidencia de la visita'}</figcaption></figure>}
    {m.reviewNote && <p className="notice">Nota de revisión: {m.reviewNote}</p>}
    {canEdit && m.status !== 'verificada' && <div className="flex flex-wrap gap-2">{m.status === 'devuelta' && <button className="button outline" onClick={onResubmit}>Reenviar a revisión</button>}<ConfirmAction className="button outline danger" message="Se eliminará esta medición." onConfirm={onDelete}><Trash2 size={15} />Eliminar</ConfirmAction></div>}
  </article>
}

/* ───────────── Lista de proyectos ───────────── */
export function ProjectsList({ projects, events, me, state, retry, ownOnly = false }: { projects: Project[]; events: Event[]; me: Profile | null; state: 'loading' | 'error' | 'ok'; retry: () => void; ownOnly?: boolean }) {
  if (state === 'loading') return <Loading text="Cargando proyectos…" />
  if (state === 'error') return <ErrorState text="No se pudieron cargar los proyectos." retry={retry} />
  return <><div className="section-heading"><div><h1>{ownOnly ? 'Mis proyectos' : 'Proyectos'}</h1><p>Cada proyecto conserva el historial de un sitio: sus jornadas, lotes y mediciones.</p></div>
    {api.isOrg(me) && <div className="flex flex-wrap gap-2"><a className="button outline" href={ownOnly ? '#/proyectos' : '#/mis-proyectos'}>{ownOnly ? 'Todos los proyectos' : 'Mis proyectos'}</a><a className="button primary" href="#/proyecto/nuevo"><Plus size={16} />Nuevo proyecto</a></div>}</div>
    <div className="event-grid">{projects.map(project => { const jornadas = events.filter(e => e.projectId === project.id); const next = jornadas.filter(e => e.status === 'Activo' && e.date >= today()).sort((a, b) => a.date.localeCompare(b.date))[0]
      return <a className="card project-card" key={project.id} href={'#/proyecto/' + project.id}><div className="flex flex-wrap gap-2"><Category name={project.category} />{project.isDemo && <DemoBadge />}</div><h3>{project.title}</h3><p className="icon-line muted"><MapPin size={15} />{project.town}</p><p>{project.goal || project.description}</p><small>{jornadas.length} {jornadas.length === 1 ? 'jornada' : 'jornadas'}{next ? ` · próxima: ${longDate(next.date)}` : ''}</small></a> })}</div>
    {!projects.length && <p className="card panel">{ownOnly ? 'Aún no tienes proyectos. ' : 'Aún no hay proyectos. '}{api.isOrg(me) ? <a className="link" href="#/proyecto/nuevo">Crea el primero</a> : 'Las organizaciones pueden crearlos.'}</p>}</>
}

/* ───────────── Crear proyecto ───────────── */
export function CreateProject({ me, notify, onCreated }: { me: Profile; notify: Notify; onCreated: (id: string) => Promise<void> }) {
  const [draft, setDraft] = useState({ title: '', category: categories[0], town: '', siteLabel: '', description: '', goal: '', goalPlants: '', goalArea: '' })
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key: keyof typeof draft, value: string) => setDraft(previous => ({ ...previous, [key]: value }))
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (draft.title.trim().length < 3) { setError('Escribe un nombre de al menos 3 caracteres.'); return }
    if ([draft.title, draft.description, draft.goal].some(isUnreadableText)) { setError(readableTextHint); return }
    if (!draft.town) { setError('Selecciona el municipio.'); return }
    if (!point) { setError('Marca la ubicación del sitio en el mapa.'); return }
    setBusy(true); setError('')
    try {
      const id = await api.saveProject({ title: draft.title.trim(), category: draft.category, town: draft.town, siteLabel: draft.siteLabel, description: draft.description, goal: draft.goal, lat: point.lat, lng: point.lng, goalPlants: draft.goalPlants ? Math.floor(Number(draft.goalPlants)) : null, goalArea: draft.goalArea ? Number(draft.goalArea) : null }, me.id)
      notify('Proyecto creado.')
      await onCreated(id)
      go('/proyecto/' + id)
    } catch (problem) { setError(failure(problem)); setBusy(false) }
  }
  return <div className="wizard"><a href="#/proyectos" className="icon-line mb-4"><ArrowLeft size={16} />Volver a proyectos</a><div className="section-heading"><div><span className="eyebrow">Nuevo proyecto</span><h1>Crear proyecto</h1><p>El proyecto es el lugar y el objetivo que se mantienen en el tiempo. Después agregarás sus jornadas.</p></div></div>
    <form className="card wizard-form" onSubmit={submit}><div className="fields">
      <label className="wide">Nombre del proyecto<input value={draft.title} onChange={e => set('title', e.target.value)} required minLength={3} maxLength={140} placeholder="Ej. Bosque de La Lagunilla" /></label>
      <label>Tipo de proyecto<select value={draft.category} onChange={e => set('category', e.target.value)}>{categories.map(item => <option key={item}>{item}</option>)}</select></label>
      <label>Municipio<select value={draft.town} onChange={e => set('town', e.target.value)} required><option value="">Selecciona…</option>{municipalities.map(item => <option key={item}>{item}</option>)}</select></label>
      <label className="wide">Nombre del sitio<input value={draft.siteLabel} onChange={e => set('siteLabel', e.target.value)} maxLength={160} placeholder="Ej. Ladera norte" /></label>
      <label className="wide">Objetivo<input value={draft.goal} onChange={e => set('goal', e.target.value)} placeholder="Ej. 200 ejemplares nativos" /></label>
      <label className="wide">Descripción<textarea value={draft.description} onChange={e => set('description', e.target.value)} /></label>
      {draft.category === 'Reforestación' && <label>Meta de ejemplares<input type="number" min="0" value={draft.goalPlants} onChange={e => set('goalPlants', e.target.value)} /></label>}
      <label>Meta de superficie (m²)<input type="number" min="0" value={draft.goalArea} onChange={e => set('goalArea', e.target.value)} /></label>
      <PlacePicker point={point} onChange={(next, place) => { setPoint(next); setError(''); if (place?.town && !draft.town) set('town', place.town) }} onError={setError} title="Ubicación del sitio" help="Este punto representa el proyecto completo. El punto de reunión de cada jornada se marca aparte." label="Selector de ubicación del proyecto" />
    </div>{error && <p className="notice error" role="alert">{error}</p>}<div className="wizard-actions"><span /><button className="button primary" disabled={busy}>{busy ? 'Guardando…' : 'Crear proyecto'}</button></div></form></div>
}

const reportDate = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City',
})

function ImpactReportHistory({ projectId, reporting, onCreate }: {
  projectId: string; reporting: boolean; onCreate: () => Promise<void>
}) {
  const [page, setPage] = useState(0)
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<Awaited<ReturnType<typeof extras.loadImpactReports>> | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    extras.loadImpactReports(projectId, page).then(value => {
      if (current) setResult(value)
    }).catch(() => {
      if (current) setFailed(true)
    })
    return () => { current = false }
  }, [projectId, page, retry])

  function moveTo(next: number) {
    setFailed(false)
    setResult(null)
    setPage(next)
  }

  return <section className="card panel mt-5" aria-labelledby="impact-report-history">
    <div className="section-heading">
      <div><h2 id="impact-report-history">Reportes generados</h2><p>Vuelve a abrir o descargar los reportes de impacto de este proyecto.</p></div>
      <button type="button" className="button outline" disabled={reporting} onClick={() => void onCreate()}>
        <ClipboardCheck size={16} aria-hidden="true" />{reporting ? 'Generando…' : 'Generar reporte de impacto'}
      </button>
    </div>
    {failed ? <ErrorState text="No se pudieron cargar los reportes generados." retry={() => { setFailed(false); setRetry(value => value + 1) }} />
      : !result ? <Loading text="Cargando reportes generados…" />
      : !result.reports.length ? <p className="muted">{page ? 'No hay más reportes en esta página.' : 'Todavía no se han generado reportes de impacto.'}</p>
      : <ul className="grid gap-2">{result.reports.map(item => {
        const href = '#/reporte/' + encodeURIComponent(item.folio)
        return <li key={item.folio} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-mist px-3 py-2">
          <div><strong>{item.folio}</strong><br /><time className="muted text-sm" dateTime={item.created_at}>{reportDate.format(new Date(item.created_at))}</time></div>
          <div className="flex flex-wrap items-start gap-2">
            <a className="button outline" href={href} aria-label={'Abrir reporte ' + item.folio}>Abrir</a>
            <PdfDownloadButton className="button outline" label={'Descargar PDF del reporte ' + item.folio} onDownload={async () => {
              const report = await extras.verifyReport(item.folio)
              if (!report) throw new Error('Reporte no disponible')
              const { downloadImpactPdf } = await import('./lib/reportPdf')
              await downloadImpactPdf(report, new URL(href, window.location.href).href)
            }} />
          </div>
        </li>
      })}</ul>}
    {(page > 0 || result?.hasMore) && <div className="mt-3 flex flex-wrap items-center gap-2">
      {page > 0 && <button type="button" className="button outline" onClick={() => moveTo(page - 1)}>Anterior</button>}
      <small>Página {page + 1}</small>
      {result?.hasMore && <button type="button" className="button outline" onClick={() => moveTo(page + 1)}>Siguiente</button>}
    </div>}
  </section>
}

/* ───────────── Ficha del proyecto ───────────── */
type PageProps = { project: Project; events: Event[]; me: Profile | null; notify: Notify; reload: () => Promise<void> }

export function ProjectPage({ project, events, me, notify, reload }: PageProps) {
  const [data, setData] = useState<{ plots: Plot[]; measurements: Measurement[]; tasks: Task[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const owner = Boolean(me && project.ownerId === me.id)
  const [reporting, setReporting] = useState(false)
  const makeReport = async () => { setReporting(true); try { const folio = await extras.createImpactReport(project.id); notify('Reporte generado y guardado en el proyecto.'); go('/reporte/' + folio) } catch (problem) { notify(failure(problem), 'error') } finally { setReporting(false) } }
  const load = useCallback(() => { setFailed(false); api.loadProjectData(project.id).then(setData).catch(problem => { setFailed(true); notify(failure(problem), 'error') }) }, [project.id, notify])
  useEffect(load, [load])
  const refreshAll = async () => { load(); await reload() }
  const jornadas = events.filter(e => e.projectId === project.id && e.status !== 'Borrador').sort((a, b) => a.date.localeCompare(b.date))
  const upcoming = jornadas.filter(e => e.status === 'Activo' && e.date >= today())
  const maintenance = upcoming.find(e => e.activity === 'Mantenimiento' || e.activity === 'Riego' || e.activity === 'Revisión de supervivencia' || /mantenimiento|riego/i.test(e.support))
  const plantedByPlot = useMemo(() => { const map = new Map<string, number>(); for (const m of data?.measurements ?? []) if (m.kind === 'plantacion' && m.plotId) map.set(m.plotId, (map.get(m.plotId) ?? 0) + (m.planted ?? 0)); return map }, [data])
  const meetingPoints = jornadas.filter(e => e.lat != null && e.lng != null)

  return <><a href="#/proyectos" className="icon-line mb-4"><ArrowLeft size={16} />Todos los proyectos</a>
    <div className="card panel project-head"><div className="flex flex-wrap gap-2"><Category name={project.category} />{project.isDemo && <DemoBadge />}<VerifiedBadge status={project.ownerStatus} /></div>
      <h1>{project.title}</h1><p className="icon-line muted"><MapPin size={15} />{project.siteLabel ? project.siteLabel + ', ' : ''}{project.town}, Hidalgo{project.ownerName ? ' · ' : ''}{project.ownerName && (project.ownerId ? <a className="link" href={'#/organizacion/' + project.ownerId}>{project.ownerName}</a> : project.ownerName)}</p>
      {project.goal && <p><strong>Objetivo:</strong> {project.goal}</p>}{project.description && <p>{project.description}</p>}
      {project.isDemo && <p className="notice">Este es un proyecto de demostración. Sus cifras no se suman a los indicadores reales.</p>}
      {maintenance && <a className="button primary" href={linkToEvent(maintenance)}><Sprout size={16} />Participar en el mantenimiento · {longDate(maintenance.date)}</a>}</div>

    {(owner || api.isAdmin(me)) && <ImpactReportHistory key={project.id} projectId={project.id} reporting={reporting} onCreate={makeReport} />}
    <div className="detail-layout mt-5"><div className="grid gap-5">
      <section className="card panel"><h2>Metas, resultados reportados y verificados</h2><div className="mt-4">{data ? <MeasureSummary project={project} measurements={data.measurements} /> : failed ? <ErrorState text="No se pudieron cargar las mediciones." retry={load} /> : <Loading />}</div></section>
      <section className="card panel"><h2>Mapa del proyecto</h2><p className="muted my-2">El círculo es el sitio del proyecto; los pines son los puntos de reunión de sus jornadas.</p><MapView className="map-board location-board" label={'Mapa de ' + project.title} sites={[{ lat: project.lat, lng: project.lng, title: project.title }]} events={meetingPoints} /></section>
      <section className="card panel"><div className="section-heading"><h2>Historial de mediciones</h2></div>
        {data ? <div className="grid gap-3">{data.measurements.map(m => <MeasurementCard key={m.id} m={m} plotPlanted={m.plotId ? plantedByPlot.get(m.plotId) ?? null : null} canEdit={owner}
          onDelete={async () => { try { await api.deleteMeasurement(m.id); await refreshAll() } catch (problem) { notify(failure(problem), 'error') } }}
          onResubmit={async () => { try { await api.resubmitMeasurement(m.id); await refreshAll(); notify('Enviada de nuevo a revisión.') } catch (problem) { notify(failure(problem), 'error') } }} />)}
          {!data.measurements.length && <p className="muted">Todavía no hay mediciones registradas.</p>}</div> : <Loading />}
        {owner && data && me && <MeasurementForm project={project} plots={data.plots} events={jornadas} me={me} notify={notify} onSaved={refreshAll} />}</section>
    </div>
    <aside className="grid gap-5 content-start">
      <section className="card panel"><h2>Jornadas</h2><div className="grid gap-3 mt-3">{jornadas.slice().reverse().map(e => <EventCard key={e.id} event={e} compact />)}{!jornadas.length && <p className="muted">Aún no hay jornadas.</p>}</div>{owner && <a className="button outline w-full mt-4" href={'#/crear/nuevo/' + project.id}><Plus size={16} />Nueva jornada</a>}</section>
      <section className="card panel"><h2>Lotes y zonas</h2>{data?.plots.length ? <ul className="plain mt-2">{data.plots.map(p => <li key={p.id}><strong>{p.name}</strong>{p.areaM2 ? ` · ${num(p.areaM2)} m²` : ''}{plantedByPlot.get(p.id) ? ` · ${num(plantedByPlot.get(p.id)!)} plantados` : ''}</li>)}</ul> : <p className="muted mt-2">Se crean al registrar una medición.</p>}</section>
      <section className="card panel"><h2>Tareas y próximas acciones</h2>
        {data ? <TaskList tasks={data.tasks} owner={owner} me={me} project={project} notify={notify} onChange={refreshAll} /> : <Loading />}</section>
    </aside></div></>
}

/* ───────────── Tareas ───────────── */
function TaskList({ tasks, owner, me, project, notify, onChange }: { tasks: Task[]; owner: boolean; me: Profile | null; project: Project; notify: Notify; onChange: () => Promise<void> }) {
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<TaskKind>('riego')
  const [due, setDue] = useState('')
  const run = async (action: () => Promise<void>, ok?: string) => { try { await action(); await onChange(); if (ok) notify(ok) } catch (problem) { notify(failure(problem), 'error') } }
  const overdue = (task: Task) => task.status !== 'atendida' && task.dueOn !== '' && task.dueOn < today()
  return <div className="grid gap-3 mt-3">
    {tasks.map(task => <div className={'task ' + (task.status === 'atendida' ? 'done' : '')} key={task.id}><div><strong>{task.title}</strong><small>{taskLabel[task.kind]}{task.dueOn ? ' · ' + longDate(task.dueOn) : ''}{overdue(task) ? ' · vencida' : ''}</small><small>{task.status === 'atendida' ? 'Atendida' : task.responsible ? 'Responsable: ' + task.responsible : 'Sin responsable'}</small></div>
      {owner && task.status !== 'atendida' && <div className="flex flex-wrap gap-2">{!task.responsible && me && <button className="button outline" onClick={() => void run(() => api.updateTask(task.id, { responsible: me.organization || me.name }), 'Tarea asignada.')}>Asignarme</button>}<a className="button outline" href={'#/crear/nuevo/' + project.id}>Convocar jornada</a><button className="button outline" onClick={() => void run(() => api.updateTask(task.id, { status: 'atendida' }), 'Tarea atendida.')}>Marcar atendida</button></div>}</div>)}
    {!tasks.length && <p className="muted">No hay tareas pendientes.</p>}
    {owner && me && <form className="grid gap-2 border-t pt-3" onSubmit={e => { e.preventDefault(); void run(async () => { await api.addTask({ projectId: project.id, title: title.trim(), kind, dueOn: due }, me.id); setTitle(''); setDue('') }, 'Tarea creada.') }}>
      <strong>Nueva tarea</strong><input value={title} onChange={e => setTitle(e.target.value)} required minLength={3} maxLength={160} placeholder="Ej. Riego del lote A" aria-label="Nombre de la tarea" />
      <div className="flex gap-2"><select value={kind} onChange={e => setKind(e.target.value as TaskKind)} aria-label="Tipo de tarea">{Object.entries(taskLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><input type="date" value={due} onChange={e => setDue(e.target.value)} aria-label="Fecha prevista" /></div><button className="button outline">Agregar tarea</button></form>}
  </div>
}

/* ───────────── Registrar medición ───────────── */
function MeasurementForm({ project, plots, events, me, notify, onSaved }: { project: Project; plots: Plot[]; events: Event[]; me: Profile; notify: Notify; onSaved: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ kind: (project.category === 'Limpieza' ? 'residuos' : project.category === 'Reforestación' ? 'plantacion' : 'superficie') as MeasureKind, plot: '', date: today(), eventId: '', planted: '', reviewed: '', alive: '', replaced: '', area: '', waste: '', method: '', action: 'ninguna' as ActionNeeded, condition: '', notes: '', caption: '', stage: '' })
  const [file, setFile] = useState<File | null>(null)
  const [schedule, setSchedule] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key: keyof typeof f, value: string) => setF(previous => ({ ...previous, [key]: value }))
  const int = (value: string) => value === '' ? null : Math.floor(Number(value))
  const dec = (value: string) => value === '' ? null : Number(value)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const planted = int(f.planted), reviewed = int(f.reviewed), alive = int(f.alive), area = dec(f.area), waste = dec(f.waste), replaced = int(f.replaced)
    const numbers = [planted, reviewed, alive, replaced, area, waste].filter(v => v !== null) as number[]
    if (numbers.some(v => !Number.isFinite(v) || v < 0)) { setError('Los valores deben ser números iguales o mayores a 0.'); return }
    if (f.kind === 'plantacion' && !planted) { setError('Indica cuántos ejemplares se plantaron.'); return }
    if (f.kind === 'revision') {
      if (reviewed == null || alive == null) { setError('Indica cuántos ejemplares se revisaron y cuántos estaban vivos.'); return }
      if (alive > reviewed) { setError('Los ejemplares vivos no pueden superar a los revisados.'); return }
      if (!f.plot.trim()) { setError('Indica el lote que se revisó.'); return }
    }
    if (f.kind === 'residuos' && waste == null) { setError('Indica los kilogramos recolectados.'); return }
    if (f.kind === 'superficie' && !area) { setError('Indica la superficie intervenida.'); return }
    if (!f.method.trim()) { setError('Describe cómo se midió (por ejemplo, conteo total o muestra al azar).'); return }
    if (f.date > today()) { setError('La fecha de la medición no puede estar en el futuro.'); return }
    if (file && !f.caption.trim()) { setError('Describe brevemente qué documenta la fotografía.'); return }
    if (file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024)) { setError('La fotografía debe ser JPG, PNG o WebP menor de 2 MB.'); return }
    setBusy(true); setError('')
    try {
      const evidenceUrl = file ? await api.uploadImage(file, me.id) : ''
      await api.addMeasurement({ projectId: project.id, plotName: f.plot, eventId: f.eventId || null, kind: f.kind, measuredOn: f.date, planted, reviewed, alive, replaced, area, waste, conditionNote: f.condition, actionNeeded: f.action, method: f.method.trim(), notes: f.notes, evidenceUrl, evidenceCaption: f.caption.trim(), evidenceStage: file ? f.stage : '' }, me.id)
      if (f.kind === 'plantacion' && schedule) { const plotId = f.plot.trim() ? await api.ensurePlot(project.id, f.plot) : null; await api.scheduleReviews(project.id, plotId, f.date, me.id, me.organization || me.name) }
      notify('Medición enviada a revisión.'); setOpen(false); setFile(null); setF(previous => ({ ...previous, planted: '', reviewed: '', alive: '', replaced: '', area: '', waste: '', method: '', notes: '', caption: '', condition: '', action: 'ninguna' })); await onSaved()
    } catch (problem) { setError(failure(problem)) } finally { setBusy(false) }
  }
  if (!open) return <button className="button primary mt-5" onClick={() => setOpen(true)}><ClipboardCheck size={16} />Registrar medición</button>
  return <form className="results-form" onSubmit={submit}><h3>Registrar medición</h3><p className="muted">Queda como «reportada» hasta que un administrador la verifique.</p>
    <div className="fields">
      <label>Tipo de medición<select value={f.kind} onChange={e => set('kind', e.target.value)}>{Object.entries(kindLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Lote o zona<input list="plots" value={f.plot} onChange={e => set('plot', e.target.value)} maxLength={80} placeholder="Ej. Lote A" /><datalist id="plots">{plots.map(p => <option key={p.id} value={p.name} />)}</datalist></label>
      <label>Fecha de la visita<input type="date" max={today()} value={f.date} onChange={e => set('date', e.target.value)} required /></label>
      <label>Jornada (opcional)<select value={f.eventId} onChange={e => set('eventId', e.target.value)}><option value="">Sin jornada</option>{events.map(e => <option key={e.id} value={e.id}>{e.title} · {e.date}</option>)}</select></label>
      {f.kind === 'plantacion' && <><label>Ejemplares plantados<input type="number" min="0" value={f.planted} onChange={e => set('planted', e.target.value)} /></label><label>Superficie (m²)<input type="number" min="0" step="any" value={f.area} onChange={e => set('area', e.target.value)} /></label></>}
      {f.kind === 'revision' && <><label>Ejemplares revisados<input type="number" min="0" value={f.reviewed} onChange={e => set('reviewed', e.target.value)} /></label><label>Encontrados vivos<input type="number" min="0" value={f.alive} onChange={e => set('alive', e.target.value)} /></label><label>Repuestos en la visita<input type="number" min="0" value={f.replaced} onChange={e => set('replaced', e.target.value)} /></label></>}
      {f.kind === 'residuos' && <label>Residuos (kg)<input type="number" min="0" step="any" value={f.waste} onChange={e => set('waste', e.target.value)} /></label>}
      {f.kind === 'superficie' && <label>Superficie intervenida (m²)<input type="number" min="0" step="any" value={f.area} onChange={e => set('area', e.target.value)} /></label>}
      <label className="wide">Método de medición<input value={f.method} onChange={e => set('method', e.target.value)} maxLength={200} placeholder="Ej. Conteo total o muestra" /></label>
      <label>Acción necesaria<select value={f.action} onChange={e => set('action', e.target.value)}>{Object.entries(actionLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Condición observada<input value={f.condition} onChange={e => set('condition', e.target.value)} maxLength={200} placeholder="Viva, muerta o sin evaluar…" /></label>
      <label className="wide">Notas<textarea value={f.notes} onChange={e => set('notes', e.target.value)} /></label>
      <label>Fotografía de evidencia<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
      <label>Etapa de la foto<select value={f.stage} onChange={e => set('stage', e.target.value)} disabled={!file}><option value="">Sin especificar</option><option value="antes">Antes</option><option value="durante">Durante</option><option value="despues">Después</option></select></label>
      <label>¿Qué documenta la foto?<input value={f.caption} onChange={e => set('caption', e.target.value)} maxLength={200} placeholder="Fecha, lote, etapa y qué se ve" /></label>
      {f.kind === 'plantacion' && <label className="check wide"><input type="checkbox" checked={schedule} onChange={e => setSchedule(e.target.checked)} />Programar las revisiones de 30, 90 y 180 días</label>}
    </div>
    {error && <p className="notice error" role="alert">{error}</p>}
    <div className="flex flex-wrap gap-2"><button className="button primary" disabled={busy}>{busy ? 'Enviando…' : 'Enviar a revisión'}</button><button type="button" className="button outline" onClick={() => setOpen(false)}>Cancelar</button></div></form>
}

