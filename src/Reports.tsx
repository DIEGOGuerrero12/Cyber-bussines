import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Check, Download, MapPin, Printer, QrCode, RefreshCw, ShieldCheck, TriangleAlert } from 'lucide-react'
import { longDate, schedule } from './data'
import type { Event } from './data'
import * as api from './lib/api'
import type { Profile } from './lib/api'
import * as extras from './lib/extrasApi'
import type { EventCertificate, OrgImpact, ReportRecord } from './lib/extrasApi'
import { beforeAfter, coveragePct, kindText, reportCsv, survivalPct } from './lib/reports'
import { Category, ErrorState, Loading } from './ui'
import { ImpactSummary } from './ia/Widgets'

type Notify = (text: string, kind?: 'ok' | 'error') => void
const failure = (problem: unknown) => problem instanceof Error ? problem.message : 'Ocurrió un error inesperado.'
const num = (value: number | null | undefined) => value == null ? '—' : value.toLocaleString('es-MX')
/** Enlace absoluto a una ruta de la app (sirve para códigos QR). */
export const appLink = (route: string) => location.origin + location.pathname + '#' + route

export function QrImage({ text, size = 160, label }: { text: string; size?: number; label: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => { let alive = true; import('qrcode').then(module => module.toDataURL(text, { margin: 1, width: size * 2, color: { dark: '#1D3031', light: '#ffffff' } })).then(url => { if (alive) setSrc(url) }).catch(() => undefined); return () => { alive = false } }, [text, size])
  return src ? <img className="qr" src={src} width={size} height={size} alt={label} /> : <span className="qr placeholder" style={{ width: size, height: size }} />
}

function download(name: string, content: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url; link.download = name; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export { download }

/* ───────────── Reporte de impacto con folio ───────────── */
export function ReportPage({ folio, signedIn }: { folio: string; signedIn: boolean }) {
  const [record, setRecord] = useState<ReportRecord | null | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => { setFailed(false); setRecord(undefined); extras.verifyReport(folio).then(setRecord).catch(() => setFailed(true)) }, [folio])
  useEffect(load, [load])
  if (failed) return <ErrorState text="No se pudo consultar el reporte." retry={load} />
  if (record === undefined) return <Loading text="Cargando reporte…" />
  if (record === null) return <div className="card panel"><h1>No encontramos ese reporte</h1><p className="my-3">Revisa que el folio esté completo (por ejemplo RI-2026-AB12CD34).</p><a className="button outline" href="#/proyectos">Ver proyectos</a></div>
  const { snapshot: s } = record
  const survival = survivalPct(s.totals), coverage = coveragePct({ reviewed: s.totals.reviewed, planted: s.totals.planted })
  const pairs = beforeAfter(s.measurements)
  const photos = s.measurements.filter(m => m.evidence_url)
  return <div className="report">
    <div className="no-print flex flex-wrap gap-2 mb-4"><a href={'#/proyecto/' + s.project.id} className="button outline"><ArrowLeft size={16} />Proyecto</a><button className="button primary" onClick={() => window.print()}><Printer size={16} />Imprimir o guardar PDF</button><button className="button outline" onClick={() => download(`reporte-${record.folio}.csv`, reportCsv(record.folio, s))}><Download size={16} />Descargar CSV</button></div>
    <article className="card panel report-sheet">
      <header className="report-head"><div><span className="eyebrow">Reporte de impacto</span><h1>{s.project.title}</h1>
        <p className="icon-line muted"><MapPin size={15} />{s.project.site ? s.project.site + ', ' : ''}{s.project.town}, Hidalgo</p><p>{s.org.name ?? 'Organización'}{s.org.status === 'aprobada' && <> · <span className="badge verified"><ShieldCheck size={13} />Organización verificada</span></>}</p>
        <p className="muted">Folio <strong>{record.folio}</strong> · generado el {longDate(record.created_at.slice(0, 10))}</p></div>
        <figure className="report-qr"><QrImage text={appLink('/reporte/' + record.folio)} label={'Código QR para verificar el reporte ' + record.folio} /><figcaption>Escanea para verificar</figcaption></figure></header>
      {s.project.is_demo && <p className="notice">Proyecto de demostración: sus cifras no cuentan en los indicadores reales.</p>}
      <ImpactSummary snapshot={s} signedIn={signedIn} />
      <h2>Resultados verificados</h2>
      <div className="detail-tiles"><div className="soft-tile"><p>Ejemplares plantados</p><strong className="tile-value">{num(s.totals.planted)}</strong><small>Meta: {num(s.project.goal_plants)}</small></div>
        <div className="soft-tile"><p>Superficie intervenida</p><strong className="tile-value">{num(s.totals.area_m2)} m²</strong><small>Meta: {num(s.project.goal_area_m2)} m²</small></div>
        <div className="soft-tile"><p>Supervivencia entre revisados</p><strong className="tile-value">{survival != null ? survival + '%' : 'Sin revisión verificada'}</strong><small>{survival != null ? `${num(s.totals.alive)} vivos de ${num(s.totals.reviewed)} revisados` : ''}{coverage != null ? ` · cobertura ${coverage}%` : ''}</small></div>
        <div className="soft-tile"><p>Residuos recolectados</p><strong className="tile-value">{num(s.totals.waste_kg)} kg</strong></div></div>
      <p className="muted">Solo se incluyen mediciones <strong>verificadas</strong> por un administrador. La superficie de cada lote se cuenta una vez y la supervivencia usa la última revisión de cada lote. No se estima CO₂.</p>
      {s.pending.reported > 0 || s.pending.open_tasks > 0 ? <p className="notice"><TriangleAlert size={15} className="inline" /> Pendiente: {s.pending.reported} {s.pending.reported === 1 ? 'medición' : 'mediciones'} por verificar y {s.pending.open_tasks} {s.pending.open_tasks === 1 ? 'tarea abierta' : 'tareas abiertas'}.</p> : null}
      {pairs.length > 0 && <><h2>Antes y después</h2><div className="grid gap-4">{pairs.map(pair => <div key={pair.plot}><strong>{pair.plot}</strong><div className="ba-grid"><figure><img src={pair.before.evidence_url!} alt={'Antes: ' + (pair.before.caption ?? pair.plot)} /><figcaption>Antes · {longDate(pair.before.date)}{pair.before.caption ? ' · ' + pair.before.caption : ''}</figcaption></figure><figure><img src={pair.after.evidence_url!} alt={'Después: ' + (pair.after.caption ?? pair.plot)} /><figcaption>Después · {longDate(pair.after.date)}{pair.after.caption ? ' · ' + pair.after.caption : ''}</figcaption></figure></div></div>)}</div></>}
      <h2>Jornadas</h2>
      {s.events.length ? <div className="table-wrap"><table className="calc"><thead><tr><th>Jornada</th><th>Fecha</th><th>Inscritas</th><th>Asistencias confirmadas</th></tr></thead><tbody>{s.events.map((e, index) => <tr key={index}><td>{e.title}</td><td>{e.date ? longDate(e.date) : '—'}</td><td>{e.joined}</td><td>{e.confirmed}</td></tr>)}</tbody></table></div> : <p className="muted">Sin jornadas publicadas.</p>}
      <h2>Mediciones verificadas</h2>
      {s.measurements.length ? <div className="table-wrap"><table className="calc"><thead><tr><th>Fecha</th><th>Tipo</th><th>Lote</th><th>Resultado</th><th>Método</th></tr></thead><tbody>{s.measurements.map((m, index) => <tr key={index}><td>{longDate(m.date)}</td><td>{kindText(m.kind)}</td><td>{m.plot ?? '—'}</td><td>{m.kind === 'plantacion' ? `${num(m.planted)} plantados${m.area_m2 ? ' en ' + num(m.area_m2) + ' m²' : ''}` : m.kind === 'revision' ? `${num(m.alive)} vivos de ${num(m.reviewed)} revisados` : m.kind === 'residuos' ? `${num(m.waste_kg)} kg` : `${num(m.area_m2)} m²`}</td><td>{m.method ?? '—'}</td></tr>)}</tbody></table></div> : <p className="muted">Todavía no hay mediciones verificadas.</p>}
      {photos.length > 0 && <><h2>Evidencias</h2><div className="evidence-grid">{photos.map((m, index) => <figure key={index}><img src={m.evidence_url!} alt={m.caption ?? 'Evidencia'} loading="lazy" /><figcaption>{longDate(m.date)}{m.stage ? ' · ' + m.stage : ''}{m.caption ? ' · ' + m.caption : ''}</figcaption></figure>)}</div></>}
      <footer className="report-foot">Documento generado por Yoltlalli Hidalgo. Verifica su autenticidad con el folio {record.folio} en {appLink('/reporte/' + record.folio)}</footer>
    </article></div>
}

/* ───────────── Constancias de una jornada (en lote, con QR) ───────────── */
export function CertificatesPage({ event, me, notify }: { event: Event; me: Profile; notify: Notify }) {
  const [list, setList] = useState<EventCertificate[] | null>(null)
  const [busy, setBusy] = useState(false)
  const allowed = event.organizerId === me.id || api.isAdmin(me)
  const load = useCallback(() => { extras.loadEventCertificates(event.id).then(setList).catch(problem => { setList([]); notify(failure(problem), 'error') }) }, [event.id, notify])
  useEffect(() => { if (allowed) load() }, [allowed, load])
  if (!allowed) return <div className="card panel"><h1>Solo la organización de la jornada</h1><a className="button outline mt-3" href={'#/evento/' + event.id}>Volver a la jornada</a></div>
  async function confirmAll() {
    if (!window.confirm('Se confirmará la asistencia de todas las personas con asistencia registrada y se emitirán sus constancias. ¿Continuar?')) return
    setBusy(true)
    try { const count = await extras.confirmAllRegistered(event.id); notify(count ? `Se confirmaron ${count} asistencias y se emitieron sus constancias.` : 'No había asistencias registradas por confirmar.'); load() } catch (problem) { notify(failure(problem), 'error') } finally { setBusy(false) }
  }
  return <div><div className="no-print"><a href={'#/evento/' + event.id} className="icon-line mb-4"><ArrowLeft size={16} />Volver a la jornada</a>
    <div className="section-heading"><div><h1>Constancias de la jornada</h1><p>{event.title} · {longDate(event.date)}. Cada constancia lleva un QR que cualquiera puede escanear para verificarla.</p></div>
      <div className="flex flex-wrap gap-2"><button className="button outline" disabled={busy} onClick={() => void confirmAll()}><Check size={16} />Confirmar a todas las registradas</button><button className="button primary" onClick={() => window.print()} disabled={!list?.length}><Printer size={16} />Imprimir o guardar PDF</button></div></div></div>
    {list === null ? <Loading /> : list.length ? <div className="cert-grid">{list.map(item => <article className="cert-card" key={item.folio}>
      <span className="eyebrow">Constancia de participación</span><h2>{item.name}</h2>
      <p>Participó en <strong>{event.title}</strong>{event.town ? ` (${event.town})` : ''}, el {longDate(event.date)} · {schedule(event)}.</p>{event.organization && <p className="muted">Organiza: {event.organization}</p>}
      <div className="cert-foot"><div><small>Folio</small><strong>{item.folio}</strong><small>Emitida el {longDate(item.issuedAt.slice(0, 10))}</small></div><QrImage text={appLink('/verificar/' + item.folio)} size={96} label={'Código QR para verificar la constancia ' + item.folio} /></div></article>)}</div>
      : <p className="card panel">Aún no hay constancias. Se emiten al confirmar la asistencia de cada persona (o con «Confirmar a todas las registradas»).</p>}</div>
}

/* ───────────── Registro de asistencia al escanear el QR ───────────── */
export function CheckInPage({ eventId, code, me }: { eventId: string; code: string; me: Profile | null }) {
  const [state, setState] = useState<'working' | 'ok' | 'error' | 'login'>('working')
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!me) { sessionStorage.setItem('yoltlalli-checkin', JSON.stringify({ eventId, code })); setState('login'); return }
    setState('working')
    extras.checkIn(eventId, code).then(result => { setState('ok'); setMessage(result.status === 'confirmada' ? `Tu asistencia a «${result.title}» ya estaba confirmada.` : `Tu asistencia a «${result.title}» quedó registrada.`) }).catch(problem => { setState('error'); setMessage(failure(problem)) })
  }, [me?.id, eventId, code]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="card panel checkin-card" role="status">
    {state === 'working' && <Loading text="Registrando tu asistencia…" />}
    {state === 'login' && <><span className="tile-icon solid"><QrCode size={22} /></span><h1>Registra tu asistencia</h1><p>Inicia sesión con la cuenta con la que te inscribiste. Al entrar, tu asistencia se registrará sola.</p><a className="button primary" href="#/acceso">Iniciar sesión</a></>}
    {state === 'ok' && <><span className="tile-icon solid"><Check size={22} /></span><h1>¡Asistencia registrada!</h1><p>{message}</p><p className="muted">La organización la confirmará al terminar la jornada y recibirás tu constancia.</p><a className="button outline" href={'#/evento/' + eventId}>Ver la jornada</a></>}
    {state === 'error' && <><span className="tile-icon"><TriangleAlert size={22} /></span><h1>No se pudo registrar</h1><p>{message}</p><a className="button outline" href={'#/evento/' + eventId}>Ver la jornada</a></>}
  </div>
}

/* ───────────── QR de asistencia para quien organiza ───────────── */
export function CheckinPanel({ event, notify }: { event: Event; notify: Notify }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { extras.getCheckinCode(event.id).then(setCode).catch(problem => notify(failure(problem), 'error')) }, [event.id, notify])
  const link = code ? appLink(`/checkin/${event.id}/${code}`) : ''
  return <section className="card panel checkin-print"><h2>Registro de asistencia con QR</h2>
    <p className="muted my-2">Muestra este código el día de la jornada. Cada persona inscrita lo escanea con la cámara de su celular y su asistencia queda «registrada». Solo funciona el día de la jornada.</p>
    <div className="checkin-box">{link ? <QrImage text={link} size={170} label="Código QR para registrar asistencia" /> : <Loading />}
      <div className="grid gap-2"><small className="break-all muted">{link}</small>
        <div className="flex flex-wrap gap-2"><button className="button outline no-print" onClick={() => { document.body.classList.add('print-checkin'); window.print(); setTimeout(() => document.body.classList.remove('print-checkin'), 800) }}><Printer size={16} />Imprimir</button><button className="button outline no-print" disabled={busy} onClick={async () => { if (!window.confirm('El código anterior dejará de funcionar. ¿Generar uno nuevo?')) return; setBusy(true); try { setCode(await extras.regenerateCheckin(event.id)); notify('Código nuevo generado.') } catch (problem) { notify(failure(problem), 'error') } finally { setBusy(false) } }}><RefreshCw size={16} />Generar código nuevo</button></div></div></div></section>
}

/* ───────────── Perfil público de impacto ───────────── */
export function OrgPage({ orgId }: { orgId: string }) {
  const [data, setData] = useState<OrgImpact | null | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => { setFailed(false); extras.loadOrgImpact(orgId).then(setData).catch(() => setFailed(true)) }, [orgId])
  useEffect(load, [load])
  if (failed) return <ErrorState text="No se pudo cargar el perfil." retry={load} />
  if (data === undefined) return <Loading />
  if (data === null) return <div className="card panel"><h1>No encontramos esa organización</h1><a className="button outline mt-3" href="#/proyectos">Ver proyectos</a></div>
  const survival = survivalPct(data.totals)
  return <><div className="card panel org-head">{data.org.logo ? <img className="org-logo" src={data.org.logo} alt={'Logotipo de ' + data.org.name} /> : <span className="avatar org-logo-fallback">{data.org.name.slice(0, 1).toUpperCase()}</span>}
    <div><h1>{data.org.name}</h1><p className="flex flex-wrap items-center gap-2"><span className="badge">{data.org.role === 'empresa' ? 'Empresa' : 'Institución'}</span>{data.org.status === 'aprobada' ? <span className="badge verified"><ShieldCheck size={13} />Organización verificada</span> : <span className="badge">En verificación</span>}</p>
      {data.org.towns.length > 0 && <p className="muted">Atiende: {data.org.towns.join(', ')}</p>}</div></div>
    <h2 className="mt-6 mb-3">Impacto verificado</h2>
    <div className="detail-tiles"><div className="soft-tile"><p>Ejemplares plantados</p><strong className="tile-value">{num(data.totals.planted)}</strong></div><div className="soft-tile"><p>Supervivencia entre revisados</p><strong className="tile-value">{survival != null ? survival + '%' : 'Sin datos'}</strong></div>
      <div className="soft-tile"><p>Superficie intervenida</p><strong className="tile-value">{num(data.totals.area_m2)} m²</strong></div><div className="soft-tile"><p>Residuos recolectados</p><strong className="tile-value">{num(data.totals.waste_kg)} kg</strong></div>
      <div className="soft-tile"><p>Jornadas realizadas</p><strong className="tile-value">{num(data.events)}</strong></div><div className="soft-tile"><p>Asistencias confirmadas</p><strong className="tile-value">{num(data.people)}</strong></div></div>
    <p className="muted mt-2">Solo cuentan mediciones verificadas de proyectos reales (no de demostración).</p>
    <h2 className="mt-6 mb-3">Proyectos</h2>
    <div className="event-grid">{data.projects.map(project => <a className="card project-card" key={project.id} href={'#/proyecto/' + project.id}><Category name={project.category} /><h3>{project.title}</h3><p className="icon-line muted"><MapPin size={15} />{project.town}</p></a>)}{!data.projects.length && <p className="card panel">Todavía no tiene proyectos reales.</p>}</div></>
}

