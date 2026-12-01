import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, BadgeCheck, ShieldCheck } from 'lucide-react'
import { longDate } from './data'
import * as api from './lib/api'
import type { BreakdownRow, CertificateCheck, PendingMeasurement, Profile, Stats } from './lib/api'
import { ErrorState, Loading, StatusBadge } from './ui'
import { StatusPill } from './Needs'
import { AdminPriority } from './ia/Widgets'
import type { Need } from './lib/needsApi'

type Notify = (text: string, kind?: 'ok' | 'error') => void
const failure = (problem: unknown) => problem instanceof Error ? problem.message : 'Ocurrió un error inesperado.'
const num = (value: number | null) => value == null ? '—' : value.toLocaleString('es-MX')

/* ───────────── Bandeja del administrador ───────────── */
export function AdminPanel({ notify, onChanged, needs }: { notify: Notify; onChanged: () => void; needs: Need[] }) {
  const [queue, setQueue] = useState<{ orgs: Profile[]; measurements: PendingMeasurement[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const load = useCallback(() => { setFailed(false); api.loadAdminQueue().then(setQueue).catch(problem => { setFailed(true); notify(failure(problem), 'error') }) }, [notify])
  useEffect(load, [load])
  const run = async (action: () => Promise<void>, ok: string) => { try { await action(); notify(ok); load(); onChanged() } catch (problem) { notify(failure(problem), 'error') } }
  const note = (id: string) => notes[id] ?? ''
  const needNote = (id: string) => { if (!note(id).trim()) { notify('Escribe el motivo para solicitar corrección o rechazar.', 'error'); return false } return true }

  if (failed) return <ErrorState text="No se pudo cargar la bandeja." retry={load} />
  if (!queue) return <Loading />
  const age = (iso: string) => { const days = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5); return days <= 0 ? 'hoy' : `hace ${days} d` }
  return <><div className="section-heading"><div><h1>Revisión administrativa</h1><p>Aprueba organizaciones y verifica mediciones. Al aprobar una medición, el indicador público se actualiza una sola vez.</p></div></div>
    <section className="card panel mb-5"><h2>Reportes ciudadanos por atender <span className="badge">{needs.filter(n => n.status === 'pendiente' || n.status === 'resultado' || (!n.coordinatorId && n.offers.some(o => o.mode === 'coordinar' && o.status === 'propuesta'))).length}</span></h2>
      <div className="mt-3"><AdminPriority needs={needs} /></div>
      <div className="grid gap-2 mt-3">{needs.filter(n => n.status === 'pendiente').map(n => <a key={n.id} className="pending-row" href={'#/necesidad/' + n.folio}><StatusPill status={n.status} /><span>Publicar o rechazar: {n.title} · {n.town}</span></a>)}
        {needs.filter(n => !n.coordinatorId && n.offers.some(o => o.mode === 'coordinar' && o.status === 'propuesta')).map(n => <a key={n.id} className="pending-row" href={'#/necesidad/' + n.folio}><StatusPill status={n.status} /><span>Confirmar quién coordina: {n.title}</span></a>)}
        {needs.filter(n => n.status === 'resultado').map(n => <a key={n.id} className="pending-row" href={'#/necesidad/' + n.folio}><StatusPill status={n.status} /><span>Revisar resultado: {n.title}</span></a>)}
        {!needs.some(n => n.status === 'pendiente' || n.status === 'resultado' || (!n.coordinatorId && n.offers.some(o => o.mode === 'coordinar' && o.status === 'propuesta'))) && <p className="muted">No hay reportes pendientes.</p>}</div></section>
    <section className="card panel mb-5"><h2>Organizaciones pendientes <span className="badge">{queue.orgs.length}</span></h2>
      <div className="grid gap-3 mt-3">{queue.orgs.map(org => <article className="queue-item" key={org.id}><div><strong>{org.organization || 'Sin nombre de organización'}</strong><small>{org.role} · {org.name}</small></div>
        <input aria-label="Motivo" placeholder="Motivo (obligatorio si rechazas)" value={note(org.id)} onChange={e => setNotes({ ...notes, [org.id]: e.target.value })} />
        <div className="flex flex-wrap gap-2"><button className="button primary" onClick={() => void run(() => api.reviewOrg(org.id, 'aprobada', ''), 'Organización verificada.')}><ShieldCheck size={15} />Aprobar</button><button className="button outline danger" onClick={() => needNote(org.id) && void run(() => api.reviewOrg(org.id, 'rechazada', note(org.id)), 'Organización rechazada.')}>Rechazar</button></div></article>)}
        {!queue.orgs.length && <p className="muted">No hay organizaciones por revisar.</p>}</div></section>
    <section className="card panel"><h2>Mediciones por verificar <span className="badge">{queue.measurements.length}</span></h2>
      <div className="grid gap-3 mt-3">{queue.measurements.map(m => <article className="queue-item" key={m.id}><div><strong>{m.projectTitle}</strong><small>{m.plotName ? m.plotName + ' · ' : ''}{m.kind} · {longDate(m.measuredOn)} · enviada {age(m.createdAt)}</small>
        <small>{m.kind === 'plantacion' && `Plantados: ${num(m.planted)}${m.area ? ' · ' + num(m.area) + ' m²' : ''}`}{m.kind === 'revision' && `Revisados: ${num(m.reviewed)} · Vivos: ${num(m.alive)}`}{m.kind === 'residuos' && `Residuos: ${num(m.waste)} kg`}{m.kind === 'superficie' && `Superficie: ${num(m.area)} m²`}</small>
        <small>Método: {m.method || '—'}</small>{m.evidenceUrl && <a className="link" href={m.evidenceUrl} target="_blank" rel="noopener noreferrer">Ver evidencia</a>}</div>
        <input aria-label="Nota de revisión" placeholder="Nota (obligatoria para corrección o rechazo)" value={note(m.id)} onChange={e => setNotes({ ...notes, [m.id]: e.target.value })} />
        <div className="flex flex-wrap gap-2"><button className="button primary" onClick={() => void run(() => api.reviewMeasurement(m.id, 'verificada', note(m.id)), 'Medición verificada.')}><BadgeCheck size={15} />Verificar</button><button className="button outline" onClick={() => needNote(m.id) && void run(() => api.reviewMeasurement(m.id, 'devuelta', note(m.id)), 'Se solicitó corrección.')}>Pedir corrección</button><button className="button outline danger" onClick={() => needNote(m.id) && void run(() => api.reviewMeasurement(m.id, 'rechazada', note(m.id)), 'Medición rechazada.')}>Rechazar</button></div></article>)}
        {!queue.measurements.length && <p className="muted">No hay mediciones pendientes.</p>}</div></section></>
}

/* ───────────── Desglose de cada indicador ───────────── */
const indicators: Record<string, { title: string; unit: string; criterion: string; pick: (r: BreakdownRow) => number | null; kinds: string[] }> = {
  plantacion: { title: 'Ejemplares plantados', unit: 'ejemplares', criterion: 'Suma de las plantaciones verificadas en proyectos reales. Las reposiciones se registran por separado y no se cuentan como plantación nueva.', pick: r => r.planted, kinds: ['plantacion'] },
  supervivencia: { title: 'Supervivencia entre ejemplares revisados', unit: 'revisados', criterion: 'Se usa solo la última revisión verificada de cada lote, para no mezclar visitas. Supervivencia = vivos ÷ revisados; la cobertura indica qué parte de lo plantado se revisó.', pick: r => r.reviewed, kinds: ['revision'] },
  superficie: { title: 'Superficie intervenida', unit: 'm²', criterion: 'Superficie donde se realizó trabajo. Cada lote se cuenta una sola vez (su mayor medida verificada), aunque una brigada regrese a darle mantenimiento. «Recuperada» se reservará para proyectos que cumplan un criterio de recuperación definido.', pick: r => r.area, kinds: ['plantacion', 'superficie'] },
  residuos: { title: 'Residuos recolectados', unit: 'kg', criterion: 'Kilogramos reportados por la organización y verificados por un administrador. Se indica el método de medición.', pick: r => r.waste, kinds: ['residuos', 'plantacion', 'superficie', 'revision'] },
}

export function IndicatorPage({ keyName, stats }: { keyName: string; stats: Stats | null }) {
  const [town, setTown] = useState('')
  const [org, setOrg] = useState('')
  const [rows, setRows] = useState<BreakdownRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => { setFailed(false); api.loadBreakdown().then(setRows).catch(() => setFailed(true)) }, [])
  useEffect(load, [load])
  const back = <a href="#/inicio/impacto" className="icon-line mb-4"><ArrowLeft size={16} />Volver a la portada</a>

  if (keyName === 'voluntariado') return <div className="wrap landing-section">{back}<h1>Voluntariado</h1>
    <p className="my-3">Son tres cifras distintas: una persona puede inscribirse a varias jornadas y no siempre asiste.</p>
    <div className="detail-tiles"><div className="soft-tile"><p>Personas únicas</p><strong className="tile-value">{stats ? stats.people.toLocaleString('es-MX') : '—'}</strong><small>Personas distintas con al menos una inscripción</small></div>
      <div className="soft-tile"><p>Inscripciones</p><strong className="tile-value">{stats ? stats.enrollments.toLocaleString('es-MX') : '—'}</strong><small>Suma de lugares apartados en jornadas reales</small></div>
      <div className="soft-tile"><p>Asistencias confirmadas</p><strong className="tile-value">{stats ? stats.confirmed.toLocaleString('es-MX') : '—'}</strong><small>Confirmadas por la organización después de la jornada</small></div></div>
    <p className="muted mt-4">No se incluyen jornadas de demostración.</p></div>

  const def = indicators[keyName]
  if (!def) return <div className="wrap landing-section">{back}<p>Este indicador no existe.</p></div>
  const all = (rows ?? []).filter(r => def.kinds.includes(r.kind) && def.pick(r) != null && (keyName !== 'residuos' || r.waste != null))
  const towns = Array.from(new Set(all.map(r => r.town).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'))
  const orgs = Array.from(new Set(all.map(r => r.org).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'))
  const list = all.filter(r => (!town || r.town === town) && (!org || r.org === org))
  const total = list.reduce((sum, r) => sum + (def.pick(r) ?? 0), 0)
  return <div className="wrap landing-section">{back}<h1>{def.title}</h1><p className="my-3">{def.criterion}</p>
    {all.length > 0 && <div className="card filters mb-4"><select aria-label="Municipio" value={town} onChange={e => setTown(e.target.value)}><option value="">Todos los municipios</option>{towns.map(item => <option key={item}>{item}</option>)}</select><select aria-label="Organización" value={org} onChange={e => setOrg(e.target.value)}><option value="">Todas las organizaciones</option>{orgs.map(item => <option key={item}>{item}</option>)}</select>{(town || org) && <button className="button outline" onClick={() => { setTown(''); setOrg('') }}>Limpiar</button>}<strong className="filter-total">Total filtrado: {total.toLocaleString('es-MX')} {def.unit}</strong></div>}
    {failed ? <ErrorState text="No se pudo cargar el desglose." retry={load} /> : !rows ? <Loading /> : list.length ? <div className="table-wrap"><table className="calc"><thead><tr><th>Proyecto</th><th>Organización</th><th>Municipio</th><th>Lote</th><th>Fecha</th><th>Valor</th><th>Criterio</th></tr></thead><tbody>
      {list.map(r => <tr key={r.measurementId}><td><a className="link" href={'#/proyecto/' + r.projectId}>{r.project}</a></td><td>{r.org || '—'}</td><td>{r.town || '—'}</td><td>{r.plot || '—'}</td><td>{longDate(r.measuredOn)}</td><td><strong>{num(def.pick(r))}</strong> {def.unit}{keyName === 'supervivencia' && r.alive != null ? ` (${r.alive} vivos)` : ''}</td><td>{r.method || '—'}</td></tr>)}</tbody></table></div>
      : <p className="card panel">Todavía no hay mediciones verificadas para este indicador. Cuando un administrador apruebe la primera, aparecerá aquí con su proyecto, lote y fecha.</p>}</div>
}

/* ───────────── Verificación de constancias ───────────── */
export function VerifyCertificate({ folio }: { folio: string }) {
  const [result, setResult] = useState<CertificateCheck | null | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => { setFailed(false); setResult(undefined); api.verifyCertificate(folio).then(setResult).catch(() => setFailed(true)) }, [folio])
  useEffect(load, [load])
  return <div className="wrap landing-section"><a href="#/" className="icon-line mb-4"><ArrowLeft size={16} />Inicio</a><h1>Verificación de constancia</h1><p className="muted my-2">Folio consultado: <strong>{folio.toUpperCase()}</strong></p>
    {failed ? <ErrorState text="No se pudo consultar la constancia." retry={load} /> : result === undefined ? <Loading /> : result ? <div className="card panel verified-cert"><span className="badge verified"><ShieldCheck size={13} />Constancia válida</span>
      <h2>{result.name}</h2><p>Participó en <strong>{result.event}</strong>{result.town ? ` (${result.town})` : ''}{result.date ? `, ${longDate(result.date)}` : ''}.</p>{result.organization && <p className="muted">Organiza: {result.organization}</p>}<small>Emitida el {new Date(result.issued_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}</small></div>
      : <div className="card panel"><h2>No encontramos esa constancia</h2><p>Revisa que el folio esté completo (por ejemplo YH-2026-AB12CD34).</p></div>}</div>
}
