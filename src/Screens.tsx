import { InstallApp } from './InstallApp'
import { isUnreadableText, readableTextHint } from './lib/textQuality'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertTriangle, ArrowLeft, ArrowRight, Award, BarChart3, CalendarDays, Check, Eye, Heart, Leaf, Lock, Map as MapIcon, MapPin, Megaphone, MessageSquare, Navigation, Plus, Search, ShieldCheck, Sprout, Trash2, Trophy, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { activities, categories, dateParts, isMaintenance, isThisWeekend, longDate, photo, schedule, spotsLeft, supportTypes, today } from './data'
import type { Event } from './data'
import { MapView } from './lazyMap'
import { PlacePicker } from './PlacePicker'
import { MeasureSummary, VerifiedBadge } from './Projects'
import { EcoAssistant } from './eco/EcoAssistant'
import { NeedCard, StatusPill } from './Needs'
import type { Need } from './lib/needsApi'
import { headline, primaryAction, statusLabel } from './lib/needs'
import type { Plan } from './eco/plan'
import { selectedMaterials } from './eco/plan'
import { inHidalgo, municipalities, streetViewUrl } from './lib/hidalgo'
import { useAuth } from './auth'
import * as api from './lib/api'
import type { AttendeeRow, CertificateRow, EventInput, LogEntry, Measurement, Post, PostKind, Profile, Project, Stats, Task } from './lib/api'
import { Brand, Category, ConfirmAction, DemoBadge, download, ErrorState, EventCard, Loading, Metrics, ModerationBar, StatusBadge, go, linkToEvent, timeAgo } from './ui'
import * as mod from './lib/moderation'
import * as extras from './lib/extrasApi'
import { AiReviewButton, FlagBadge, HelpAssistant } from './ia/Widgets'
import type { Flags } from './ia/Widgets'
import { attendanceCsv, groupSummary } from './lib/reports'
import type { EventComment } from './lib/moderation'

const CheckinPanel = lazy(() => import('./Reports').then(module => ({ default: module.CheckinPanel })))

type Notify = (text: string, kind?: 'ok' | 'error') => void
const num = (value: number) => value.toLocaleString('es-MX')
const failure = (problem: unknown) => problem instanceof Error ? problem.message : 'Ocurrió un error inesperado.'
export type LoadState = 'loading' | 'error' | 'ok'

/* ───────────── Portada ───────────── */
export function Landing({ events, needs, stats, state, retry, signedIn, canCreate }: { events: Event[]; needs: Need[]; stats: Stats | null; state: LoadState; retry: () => void; signedIn: boolean; canCreate: boolean }) {
  const viewer = useAuth().profile
  const create = canCreate ? '#/crear' : signedIn ? '#/resumen' : '#/acceso/crear'
  const v = (n: number | undefined, suffix = '') => n === undefined ? '—' : num(n) + suffix
  const survival = stats && stats.reviewed > 0 ? Math.round(stats.alive / stats.reviewed * 100) + '%' : 'Sin datos'
  return <>
    <header className="public-header"><div className="wrap public-nav"><Brand /><nav aria-label="Navegación pública"><a href="#/necesidades">Necesidades</a><a href="#/eventos">Jornadas</a><a href="#/planes">Planes</a><a href="#/proyectos">Proyectos</a><a href="#/inicio/impacto">Nuestro impacto</a><a href="#/mapa">Mapa ambiental</a></nav><div className="flex items-center gap-3">{signedIn ? <a href="#/resumen" className="login-link">Mi espacio</a> : <a href="#/acceso" className="login-link">Iniciar sesión</a>}{(canCreate || !signedIn) && <a className="button light" href={create}>Crear jornada</a>}</div></div></header>
    <section className="hero"><div className="wrap hero-grid"><div className="hero-copy"><span className="hero-tag"><span />Acciones locales, impacto que perdura</span><h1>¿Qué necesita<br />tu <em>comunidad</em>?</h1><p>Reporta lo que observas en tu colonia, ofrece apoyo y sigue cada caso hasta que se resuelva.</p><div className="flex flex-wrap gap-3">{api.canReportNeed(viewer) && <a className="button light" href="#/reportar"><Megaphone size={17} />Reportar una necesidad</a>}<a className="button on-dark" href="#/necesidades"><Search size={17} />Ver dónde apoyar</a></div><p className="hero-sub"><a href="#/eventos">¿Buscas una jornada este fin de semana? Explora las jornadas</a>{(canCreate || !signedIn) && <> · <a href={create}>Crear jornada</a></>}</p><InstallApp /></div></div></section>
    <div id="impacto" className="public-metrics"><div className="wrap"><Metrics items={[
      { label: 'Ejemplares plantados', value: v(stats?.planted), icon: Sprout, note: 'Verificados', href: '#/indicadores/plantacion' },
      { label: 'Supervivencia (revisados)', value: stats ? survival : '—', icon: Leaf, note: stats && stats.reviewed ? `${num(stats.alive)} de ${num(stats.reviewed)} revisados` : 'Verificada', href: '#/indicadores/supervivencia' },
      { label: 'Personas únicas inscritas', value: v(stats?.people), icon: Users, note: stats ? `${num(stats.enrollments)} inscripciones · ${num(stats.confirmed)} asistencias` : undefined, href: '#/indicadores/voluntariado' },
      { label: 'Superficie intervenida', value: v(stats?.area, ' m²'), icon: MapIcon, note: 'Verificada', href: '#/indicadores/superficie' },
    ]} /><p className="indicator-note">Solo cuentan mediciones verificadas de proyectos reales; los proyectos de demostración se identifican y se excluyen. Toca una cifra para ver de dónde sale.</p></div></div>
    <section className="wrap landing-section needs-section"><div className="section-heading"><div><span className="eyebrow">Necesidades cercanas</span><h2>Lo que la comunidad está pidiendo</h2><p>Cada tarjeta dice qué falta y cómo puedes ayudar.</p></div><a className="button outline" href="#/necesidades">Ver todas <ArrowRight size={16} /></a></div>
      {state === 'loading' ? <Loading text="Cargando reportes…" /> : state === 'error' ? <ErrorState text="No pudimos cargar los reportes." retry={retry} /> : (() => { const open = needs.filter(need => !['pendiente', 'rechazada'].includes(need.status)).slice(0, 3); return open.length ? <div className="needs-grid">{open.map((need, index) => <NeedCard key={need.id} need={need} events={events} featured={index === 0} />)}</div> : <p className="card panel">Aún no hay reportes públicos. <a className="link" href="#/reportar">Sé la primera persona en reportar una necesidad</a>.</p> })()}</section>
    <section className="wrap landing-section"><div className="section-heading"><div><span className="eyebrow">Próximas jornadas</span><h2>Participa cerca de ti</h2><p>Actividades que necesitan manos, ideas y compromiso.</p></div><a className="button outline" href="#/eventos">Ver todas las jornadas <ArrowRight size={16} /></a></div>
      {state === 'loading' ? <Loading text="Cargando jornadas…" /> : state === 'error' ? <ErrorState text="No pudimos cargar las jornadas." retry={retry} /> : events.length ? <div className="event-grid">{events.slice(0, 3).map(event => <EventCard key={event.id} event={event} />)}</div> : <p className="card panel">No hay jornadas próximas por ahora. {canCreate ? <a className="link" href="#/crear">Convoca una</a> : 'Vuelve pronto.'}</p>}</section>
    <section className="process" id="como"><div className="wrap landing-section"><div className="text-center"><h2>De una necesidad a un resultado</h2><p className="mt-2">Así se puede organizar la limpieza de un parque.</p></div><div className="event-grid mt-9">{[
      { title: 'Necesidad', icon: Megaphone, text: 'Una vecina reporta basura acumulada en el parque y recibe un folio para seguir el caso.' },
      { title: 'Proyecto', icon: Leaf, text: 'Una organización coordina la recuperación del parque y reúne en el proyecto las actividades y sus resultados.' },
      { title: 'Jornada', icon: CalendarDays, text: 'Se convoca una limpieza con fecha y punto de encuentro. Después, se registra cuánto se recolectó para verificar el resultado.' },
    ].map(({ title, icon: Icon, text }) => <article className="card process-card" key={title}><span className="tile-icon solid"><Icon size={20} /></span><h3>{title}</h3><p>{text}</p></article>)}</div></div></section>
    <footer><div className="wrap footer-grid"><div><Brand /><p>Una red de colaboración para conservar la riqueza natural de Hidalgo.</p></div><div><strong>Plataforma</strong><a href="#/eventos">Explorar jornadas</a><a href="#/proyectos">Proyectos</a><a href="#/mapa">Mapa ambiental</a><a href="#/comunidad">Comunidad</a><a href="#/planes">Planes</a></div><div><strong>Contacto</strong><p>Hidalgo, México</p></div><small>© {new Date().getFullYear()} Yoltlalli Hidalgo.</small></div></footer>
  </>
}

/* ───────────── Resumen por perfil ───────────── */
type DashProps = { hours: number; me: Profile; mine: Event[]; published: Event[]; projects: Project[]; tasks: Task[]; returned: Measurement[]; certificates: CertificateRow[]; adminPending: number; needs: Need[] }

export function Dashboard({ hours, me, mine, published, projects, tasks, returned, certificates, adminPending, needs }: DashProps) {
  const first = me.name.split(' ')[0]
  const upcoming = (list: Event[]) => list.filter(e => e.status === 'Activo' && e.date >= today()).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  if (api.isAdmin(me)) return <><div className="section-heading"><div><h1>Hola, {first}</h1><p>Tu bandeja de revisión.</p></div><span className="badge">Administrador</span></div>
    <div className="card panel"><h2>Pendientes de revisión</h2><p className="my-2">{adminPending} {adminPending === 1 ? 'elemento espera' : 'elementos esperan'} tu decisión (organizaciones, mediciones y reportes).</p><a className="button primary" href="#/admin">Abrir bandeja</a></div></>

  if (api.isOrg(me)) {
    const own = new Set(projects.filter(p => p.ownerId === me.id).map(p => p.id))
    const myTasks = tasks.filter(t => own.has(t.projectId))
    const unassigned = myTasks.filter(t => !t.responsible), overdue = myTasks.filter(t => t.dueOn && t.dueOn < today())
    const next = upcoming(mine), titleOf = (id: string) => projects.find(p => p.id === id)?.title ?? ''
    const mineReturned = returned.filter(m => own.has(m.projectId))
    return <><div className="section-heading"><div><h1>Hola, {first}</h1><p>Lo que necesita tu atención hoy.</p></div><span className="badge">{me.role}</span></div>
      {me.orgStatus !== 'aprobada' && <p className={'notice ' + (me.orgStatus === 'rechazada' ? 'error' : '')}>{me.orgStatus === 'pendiente' ? 'Tu organización está en verificación. Puedes trabajar normalmente; mientras tanto se mostrará como «en verificación» y tus mediciones no cuentan en los indicadores hasta que se verifiquen.' : 'Tu organización no fue verificada.' + (me.orgNote ? ' Motivo: ' + me.orgNote : '')}</p>}
      <Metrics items={[{ label: 'Jornadas próximas', value: next.length, icon: CalendarDays }, { label: 'Tareas sin responsable', value: unassigned.length, icon: AlertTriangle }, { label: 'Tareas vencidas', value: overdue.length, icon: AlertTriangle }, { label: 'Mediciones devueltas', value: mineReturned.length, icon: ShieldCheck }]} />
      <div className="dashboard-grid mt-6"><section className="card panel"><div className="section-heading"><div><span className="eyebrow">Agenda</span><h2>Próximas jornadas y cupos</h2></div><a href="#/mis-eventos">Ver todas</a></div>
        <div className="grid gap-3">{next.slice(0, 3).map(e => <a key={e.id} className="card agenda" href={linkToEvent(e)}><strong>{e.title}</strong><small>{longDate(e.date)} · {schedule(e)}</small><progress max={e.capacity} value={e.joined} aria-label="Cupo ocupado" /><small>{e.joined} de {e.capacity} lugares ocupados</small></a>)}{!next.length && <p>No tienes jornadas próximas. <a className="link" href="#/crear">Crea una</a>.</p>}</div></section>
        <section className="card panel"><h2>Pendientes</h2><div className="grid gap-2 mt-3">
          {mineReturned.map(m => <a key={m.id} className="pending-row" href={'#/proyecto/' + m.projectId}><StatusBadge status="devuelta" /><span>{titleOf(m.projectId)} · {m.reviewNote || 'Revisa y reenvía'}</span></a>)}
          {overdue.map(t => <a key={t.id} className="pending-row" href={'#/proyecto/' + t.projectId}><span className="badge">Vencida</span><span>{t.title} · {titleOf(t.projectId)}</span></a>)}
          {unassigned.filter(t => !overdue.includes(t)).map(t => <a key={t.id} className="pending-row" href={'#/proyecto/' + t.projectId}><span className="badge">Sin responsable</span><span>{t.title} · {titleOf(t.projectId)}</span></a>)}
          {!mineReturned.length && !overdue.length && !unassigned.length && <p className="muted">Todo al día.</p>}</div></section></div>
      <section className="card panel mt-6"><div className="section-heading"><div><span className="eyebrow">Comunidad</span><h2>Necesidades de la comunidad</h2></div><a href="#/necesidades">Ver todas</a></div><div className="grid gap-2">{needs.filter(need => ['buscando', 'ofrecido'].includes(need.status)).slice(0, 3).map(need => <a key={need.id} className="pending-row" href={'#/necesidad/' + need.folio}><StatusPill status={need.status} /><span>{need.title} · {need.town} · {headline(need.items, need.offers)}</span></a>)}{!needs.some(need => ['buscando', 'ofrecido'].includes(need.status)) && <p className="muted">No hay reportes esperando apoyo.</p>}</div></section>
      <div className="event-grid mt-6">{([[Plus, 'Nueva jornada', 'crear'], [Leaf, 'Mis proyectos', 'proyectos'], [MessageSquare, 'Comunidad', 'comunidad']] as const).map(([Icon, title, url]) => <a className="card panel icon-line" href={'#/' + url} key={url}><span className="tile-icon"><Icon size={18} /></span>{title}<ArrowRight className="ml-auto" size={16} /></a>)}</div></>
  }

  const next = upcoming(mine)[0]
  const followed = Array.from(new Set(mine.map(e => e.projectId).filter(Boolean))).map(id => projects.find(p => p.id === id)).filter(Boolean) as Project[]
  const opportunities = published.filter(e => e.status === 'Activo' && e.date >= today() && isMaintenance(e) && spotsLeft(e) > 0 && !mine.some(m => m.id === e.id)).slice(0, 3)
  const openTasks = tasks.filter(t => t.status !== 'atendida').slice(0, 3)
  const titleOf = (id: string) => projects.find(p => p.id === id)?.title ?? ''
  return <><div className="section-heading"><div><h1>Hola, {first}</h1><p>Tu próxima jornada y cómo seguir ayudando.</p></div><span className="badge">{me.role}</span></div>
    <p className="hours-chip"><Award size={16} /> Horas de voluntariado verificadas: <strong>{hours}</strong></p>
    <div className="mb-5"><HelpAssistant events={published} /></div>
    <section className="card panel next-card">{next ? <><span className="eyebrow">Tu próxima jornada</span><h2>{next.title}</h2><p className="my-2"><strong>{longDate(next.date)}</strong> · {schedule(next)}</p>
      <ul className="plain"><li><MapPin size={15} className="inline" /> Punto de encuentro: {next.location || next.town}</li>{next.materials && <li>Lleva: {next.materials.replace(/\n/g, ', ')}</li>}{next.instructions && <li>Indicaciones: {next.instructions}</li>}</ul>
      <div className="flex flex-wrap gap-2 mt-3"><a className="button primary" href={linkToEvent(next)}>Ver indicaciones</a><a className="button outline" href={linkToEvent(next)}>Cancelar mi lugar</a></div></> : <><h2>Aún no tienes jornadas</h2><p className="my-2">Elige una jornada y apártate un lugar.</p><a className="button primary" href="#/eventos">Explorar jornadas</a></>}</section>
    <section className="card panel mt-6"><div className="section-heading"><div><span className="eyebrow">Tus reportes</span><h2>Qué pasó con lo que reportaste</h2></div><a className="button primary" href="#/reportar"><Megaphone size={16} />Reportar una necesidad</a></div><div className="grid gap-2">{needs.filter(need => need.reporterId === me.id).map(need => <a key={need.id} className="pending-row" href={'#/necesidad/' + need.folio}><StatusPill status={need.status} /><span>{need.title} · folio {need.folio}</span></a>)}{!needs.some(need => need.reporterId === me.id) && <p className="muted">Aún no has reportado nada. Si ves un problema en tu colonia, cuéntalo.</p>}</div></section>
    <Achievements mine={mine} certificates={certificates} />
    <div className="dashboard-grid mt-6"><section className="card panel"><h2>Oportunidades de mantenimiento</h2><div className="grid gap-3 mt-3">{opportunities.map(e => <EventCard key={e.id} event={e} compact />)}
      {openTasks.map(t => <a className="pending-row" key={t.id} href={'#/proyecto/' + t.projectId}><span className="badge">{t.kind}</span><span>{t.title} · {titleOf(t.projectId)}</span></a>)}
      {!opportunities.length && !openTasks.length && <p className="muted">No hay necesidades de mantenimiento abiertas por ahora.</p>}</div></section>
      <section className="card panel"><h2>Proyectos que sigues</h2><div className="grid gap-2 mt-3">{followed.map(p => <a key={p.id} className="pending-row" href={'#/proyecto/' + p.id}><Category name={p.category} /><span>{p.title}</span></a>)}{!followed.length && <p className="muted">Se agregan al inscribirte a una jornada.</p>}</div>
        {certificates.length > 0 && <><h2 className="mt-5">Mis constancias</h2><div className="grid gap-2 mt-3">{certificates.map(c => <a key={c.folio} className="pending-row" href={'#/verificar/' + c.folio}><Award size={16} /><span>{c.folio} · {published.find(e => e.id === c.eventId)?.title ?? 'Jornada'}</span></a>)}</div></>}</section></div></>
}

/* ───────────── Explorar y mapa ───────────── */
export type Filters = { query: string; town: string; category: string; month: string; status: string; intent: '' | 'weekend' | 'spots' | 'maintenance' }
export const blankFilters: Filters = { query: '', town: '', category: '', month: '', status: '', intent: '' }

export type MapMode = 'necesidades' | 'jornadas' | 'resultados'

export function Explore({ events, projects, needs, verifiedProjects, map, filters, setFilters, enrolled }: { events: Event[]; projects: Project[]; needs: Need[]; verifiedProjects: string[]; map: boolean; filters: Filters; setFilters: (filters: Filters) => void; enrolled: string[] }) {
  const viewer = useAuth().profile
  const [selected, setSelected] = useState('')
  const [mode, setMode] = useState<MapMode>('jornadas')
  const { query, town, category, month, status, intent } = filters
  const set = (patch: Partial<Filters>) => setFilters({ ...filters, ...patch })
  const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  const filtered = events.filter(event => normalize(event.title + ' ' + event.town + ' ' + (event.location ?? '')).includes(normalize(query.trim())) && (!town || town === event.town) && (!category || category === event.category) && (!month || month === event.date.slice(0, 7)) && (!status || status === event.status)
    && (!map || (event.status === 'Activo' && event.date >= today()))
    && (intent !== 'weekend' || (event.status === 'Activo' && isThisWeekend(event.date)))
    && (intent !== 'spots' || (event.status === 'Activo' && event.date >= today() && spotsLeft(event) > 0))
    && (intent !== 'maintenance' || (event.status === 'Activo' && event.date >= today() && isMaintenance(event))))
  const current = filtered.find(event => event.id === selected)
  const towns = Array.from(new Set([...municipalities, ...events.map(event => event.town)])).sort((a, b) => a.localeCompare(b, 'es'))
  const months = Array.from(new Set(events.map(event => event.date.slice(0, 7)).filter(Boolean))).sort()
  const intents: [Filters['intent'], string][] = [['weekend', 'Este fin de semana'], ['spots', 'Con lugares disponibles'], ['maintenance', 'Necesita apoyo de mantenimiento']]
  const sites = useMemo(() => mode !== 'jornadas' ? [] : Array.from(new Set(filtered.map(e => e.projectId).filter(Boolean))).map(id => projects.find(p => p.id === id)).filter((p): p is Project => Boolean(p)).map(p => ({ lat: p.lat, lng: p.lng, title: p.title })), [filtered, projects, mode])
  const dirty = Boolean(query || town || category || month || status || intent)
  // Organizaciones verificadas: su pin se destaca y muestra su logotipo.
  const featured = useMemo(() => Object.fromEntries(filtered.flatMap(event => { const project = projects.find(item => item.id === event.projectId); return project?.ownerStatus === 'aprobada' && !project.isDemo ? [[event.id, project.ownerLogo]] : [] })) as Record<string, string>, [filtered, projects])

  // Marcadores de necesidades y de resultados (globo y marca de verificación).
  const openNeeds = useMemo(() => needs.filter(need => !['pendiente', 'rechazada'].includes(need.status) && (!town || need.town === town)), [needs, town])
  const resultNeeds = useMemo(() => needs.filter(need => ['resultado', 'atendido'].includes(need.status) && (!town || need.town === town)), [needs, town])
  const resultProjects = useMemo(() => projects.filter(project => verifiedProjects.includes(project.id) && (!town || project.town === town)), [projects, verifiedProjects, town])
  const markers = useMemo(() => mode === 'necesidades'
    ? openNeeds.map(need => ({ id: need.id, lat: need.lat, lng: need.lng, kind: 'need' as const, title: need.title }))
    : mode === 'resultados'
      ? [...resultNeeds.map(need => ({ id: need.id, lat: need.lat, lng: need.lng, kind: 'result' as const, title: need.title })), ...resultProjects.map(project => ({ id: project.id, lat: project.lat, lng: project.lng, kind: 'result' as const, title: project.title }))]
      : [], [mode, openNeeds, resultNeeds, resultProjects])
  const pickedNeed = needs.find(need => need.id === selected)
  const pickedProject = projects.find(project => project.id === selected)
  const switchMode = (next: MapMode) => { setMode(next); setSelected('') }
  const modes: [MapMode, string][] = [['necesidades', 'Necesidades'], ['jornadas', 'Jornadas'], ['resultados', 'Resultados']]

  const filterBar = <div className="grid gap-3"><div className="intent-chips" role="group" aria-label="Buscar por intención">{intents.map(([value, label]) => <button key={value} type="button" className={'chip-button ' + (intent === value ? 'on' : '')} aria-pressed={intent === value} onClick={() => set({ intent: intent === value ? '' : value })}>{label}</button>)}</div>
    <div className="card filters"><label className="search"><Search size={17} /><input aria-label="Buscar jornadas" placeholder="Buscar por nombre o ubicación…" value={query} onChange={e => set({ query: e.target.value })} /></label>
      <select aria-label="Municipio" value={town} onChange={e => set({ town: e.target.value })}><option value="">Municipio</option>{towns.map(item => <option key={item}>{item}</option>)}</select>
      <select aria-label="Categoría" value={category} onChange={e => set({ category: e.target.value })}><option value="">Categoría</option>{categories.map(item => <option key={item}>{item}</option>)}</select>
      {!map && <><select aria-label="Fecha" value={month} onChange={e => set({ month: e.target.value })}><option value="">Fecha</option>{months.map(item => <option key={item} value={item}>{dateParts(item + '-01')[1]} {item.slice(0, 4)}</option>)}</select><select aria-label="Estado" value={status} onChange={e => set({ status: e.target.value })}><option value="">Estado</option><option>Activo</option><option>Finalizado</option></select></>}
      {dirty && <button className="button outline" onClick={() => setFilters(blankFilters)}>Limpiar</button>}</div></div>
  if (map) {
    const listCount = mode === 'jornadas' ? filtered.length : markers.length
    return <div className="map-layout"><section className="grid gap-3 content-start">
      <div className="mode-switch" role="tablist" aria-label="Qué mostrar en el mapa">{modes.map(([value, label]) => <button key={value} role="tab" aria-selected={mode === value} className={mode === value ? 'on' : ''} onClick={() => switchMode(value)}>{label}</button>)}</div>
      {mode === 'jornadas' && filterBar}
      {mode !== 'jornadas' && <div className="card filters"><select aria-label="Municipio" value={town} onChange={e => set({ town: e.target.value })}><option value="">Todos los municipios</option>{towns.map(item => <option key={item}>{item}</option>)}</select>{mode === 'necesidades' && api.canReportNeed(viewer) && <a className="button primary" href="#/reportar"><Megaphone size={16} />Reportar una necesidad</a>}</div>}
      <p className="results">{listCount} {mode === 'necesidades' ? (listCount === 1 ? 'reporte' : 'reportes') : mode === 'resultados' ? (listCount === 1 ? 'resultado' : 'resultados') : (listCount === 1 ? 'jornada' : 'jornadas')} en Hidalgo</p>
      <div className="grid gap-3">
        {mode === 'jornadas' && filtered.map(event => <button type="button" key={event.id} className={'map-item ' + (event.id === current?.id ? 'on' : '')} onClick={() => setSelected(event.id)}><EventCard event={event} compact /></button>)}
        {mode === 'necesidades' && openNeeds.map(need => <button type="button" key={need.id} className={'card map-need ' + (need.id === selected ? 'on' : '')} onClick={() => setSelected(need.id)}><strong>{need.title}</strong><small>{need.town} · {statusLabel[need.status]}</small></button>)}
        {mode === 'resultados' && markers.map(item => <button type="button" key={item.id} className={'card map-need ' + (item.id === selected ? 'on' : '')} onClick={() => setSelected(item.id)}><strong>{item.title}</strong><small>Resultado documentado</small></button>)}
        {!listCount && <p className="card panel">{mode === 'necesidades' ? 'No hay reportes públicos en esta zona.' : mode === 'resultados' ? 'Todavía no hay resultados verificados para mostrar.' : 'No hay jornadas con esos filtros.'}</p>}</div></section>
      <section className="map-wrap"><MapView className="map-board" label="Mapa ambiental de Hidalgo" events={mode === 'jornadas' ? filtered : undefined} featured={featured} sites={sites} markers={markers} selectedId={mode === 'jornadas' ? current?.id : undefined} onSelect={setSelected} selectedMarker={selected} onMarker={setSelected} />
        <div className="map-legend card">{mode === 'jornadas' && <>{categories.map((item, index) => <span key={item}><i className={'dot pin-' + index} />{item}</span>)}<span><i className="dot site" />Proyecto</span></>}{mode === 'necesidades' && <span><i className="dot glyph-need" />Reporte ciudadano</span>}{mode === 'resultados' && <span><i className="dot glyph-result" />Resultado verificado</span>}</div>
        {mode === 'jornadas' && current && <div className="map-popup card"><EventCard event={current} compact />
          {(() => { const owner = projects.find(item => item.id === current.projectId); return owner && owner.ownerStatus === 'aprobada' && owner.ownerId ? <a className="org-line" href={'#/organizacion/' + owner.ownerId}>{owner.ownerLogo && <img src={owner.ownerLogo} alt="" />}<span><ShieldCheck size={13} className="inline" /> {owner.ownerName} · organización verificada</span></a> : null })()}
          <ul className="plain mt-2"><li><CalendarDays size={14} className="inline" /> {longDate(current.date)} · {schedule(current)}</li><li><MapPin size={14} className="inline" /> {current.location || 'Punto de reunión por confirmar'}</li><li><Users size={14} className="inline" /> {spotsLeft(current) ? `Quedan ${spotsLeft(current)} lugares` : 'Sin lugares'}</li></ul>
          <div className="flex gap-2 mt-2"><a className="button primary flex-1" href={linkToEvent(current)}>{enrolled.includes(current.id) ? 'Ver mi inscripción' : spotsLeft(current) ? 'Inscribirme' : 'Ver detalles'}</a>{current.lat != null && current.lng != null && <a className="button outline" target="_blank" rel="noopener noreferrer" href={streetViewUrl(current.lat, current.lng)} aria-label="Abrir Street View en una pestaña nueva"><Eye size={16} />Street View</a>}</div></div>}
        {mode !== 'jornadas' && pickedNeed && <div className="map-popup card"><strong>{pickedNeed.title}</strong><p className="muted">{pickedNeed.town} · {statusLabel[pickedNeed.status]}</p><p className="coverage-line my-2">{headline(pickedNeed.items, pickedNeed.offers)}</p>
          <a className="button primary w-full" href={'#/necesidad/' + pickedNeed.folio}>{primaryAction(pickedNeed.status, pickedNeed.items, pickedNeed.offers, events.some(e => e.needId === pickedNeed.id && e.status === 'Activo')).label}</a></div>}
        {mode === 'resultados' && pickedProject && <div className="map-popup card"><strong>{pickedProject.title}</strong><p className="muted">{pickedProject.town}</p><a className="button primary w-full mt-2" href={'#/proyecto/' + pickedProject.id}>Ver resultado</a></div>}</section>
    </div>
  }
  return <><div className="section-heading"><div><h1>Haz que tu tiempo cuente</h1><p>Encuentra jornadas en Hidalgo y consulta sus resultados.</p></div></div><div className="mb-5"><HelpAssistant events={events} /></div>{filterBar}<p className="results">{filtered.length} {filtered.length === 1 ? 'jornada disponible' : 'jornadas disponibles'}</p><div className="event-grid">{filtered.map(event => <EventCard key={event.id} event={event} />)}</div>{!filtered.length && <p className="card panel">No encontramos jornadas con esos filtros.</p>}</>
}

/* ───────────── Crear / editar jornada ───────────── */
const steps = ['Proyecto y actividad', 'Ubicación y fecha', 'EcoAsistente', 'Recursos y metas', 'Fotografías']
const MAX_IMAGE = 2 * 1024 * 1024

export type SaveEvent = (input: EventInput, cover: File | null, id?: string) => Promise<void>

export function CreateEvent({ existing, organization, projects, preProject, onSave }: { existing?: Event; organization: string; projects: Project[]; preProject?: string; onSave: SaveEvent }) {
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState(() => ({ projectId: existing?.projectId ?? preProject ?? (projects.length === 1 ? projects[0].id : ''), title: existing?.title ?? '', activity: existing?.activity ?? activities[1], support: existing?.support ?? supportTypes[0], organization: existing?.organization ?? organization, description: existing?.description ?? '', goal: existing?.goal ?? '', town: existing?.town ?? '', location: existing?.location ?? '', date: existing?.date ?? '', time: existing?.time ?? '', endTime: existing?.endTime ?? '', capacity: String(existing?.capacity ?? 30), materials: existing?.materials ?? '', instructions: existing?.instructions ?? '' }))
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(existing?.lat != null && existing.lng != null ? { lat: existing.lat, lng: existing.lng } : null)
  const [plan, setPlan] = useState<Plan | null>((existing?.plan as Plan | undefined) ?? null)
  const [cover, setCover] = useState<File | null>(null)
  const [preview, setPreview] = useState(existing?.image && /^https?:/.test(existing.image) ? existing.image : '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const project = projects.find(p => p.id === draft.projectId)
  const set = (key: keyof typeof draft, value: string) => setDraft(previous => ({ ...previous, [key]: value }))
  useEffect(() => () => { if (preview.startsWith('blob:')) URL.revokeObjectURL(preview) }, [preview])
  useEffect(() => { if (project && !draft.town) set('town', project.town) }, [project]) // eslint-disable-line react-hooks/exhaustive-deps

  function validate(status: Event['status'], draftOnly = false) {
    if (draft.title.trim().length < 3) return 'Escribe un nombre de al menos 3 caracteres.'
    if ([draft.title, draft.description, draft.goal, draft.instructions].some(isUnreadableText)) return readableTextHint
    if (draftOnly && status === 'Borrador') return ''
    if (!project) return 'Elige el proyecto al que pertenece la jornada.'
    if (!draft.town) return 'Selecciona el municipio.'
    if (!draft.date || !draft.time) return 'Indica la fecha y la hora de inicio.'
    if (!existing && draft.date < today()) return 'La fecha no puede estar en el pasado.'
    if (draft.endTime && draft.endTime <= draft.time) return 'La hora de término debe ser posterior a la de inicio.'
    if (!point) return 'Marca el punto de reunión en el mapa (dentro de Hidalgo).'
    if (!Number.isInteger(Number(draft.capacity)) || Number(draft.capacity) < 1) return 'El cupo debe ser un número entero mayor a 0.'
    return ''
  }
  async function save(status: Event['status']) {
    const problem = validate(status, true)
    if (problem) { setError(problem); return }
    setBusy(true); setError('')
    try {
      await onSave({ ...draft, title: draft.title.trim(), category: project?.category ?? categories[0], capacity: Math.max(1, Math.floor(Number(draft.capacity)) || 30), status, lat: point?.lat ?? null, lng: point?.lng ?? null, image: existing?.image, projectId: draft.projectId || null, plan: plan ?? undefined, planVersion: plan?.version, sourcePostId: existing?.sourcePostId }, cover, existing?.id)
    } catch (issue) { setError(failure(issue)); setBusy(false) }
  }
  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (step === 0 && !project) { setError('Elige el proyecto de la jornada.'); return }
    if (step === 0 && [draft.title, draft.description].some(isUnreadableText)) { setError(readableTextHint); return }
    if (step === 1 && (!draft.town || !draft.date || !draft.time || !point)) { setError(validate('Activo')); return }
    if (step === steps.length - 1) void save('Activo')
    else setStep(step + 1)
  }
  const apply = (applied: Plan) => {
    setPlan(applied)
    setDraft(previous => ({ ...previous, materials: selectedMaterials(applied).join('\n') || previous.materials, goal: previous.goal || applied.summary, capacity: String(applied.suggestedCapacity) }))
  }
  if (!projects.length && !existing) return <div className="card panel"><h1>Primero crea un proyecto</h1><p className="my-3">Cada jornada pertenece a un proyecto: el lugar y objetivo que se mantienen en el tiempo.</p><a className="button primary" href="#/proyecto/nuevo">Crear proyecto</a></div>
  return <div className="wizard"><div className="section-heading"><div><span className="eyebrow">{existing ? 'Edición' : 'Nueva jornada'}</span><h1>{existing ? 'Editar jornada' : 'Crear jornada'}</h1><p>Define cuándo y dónde se reúne el grupo. El proyecto conserva el historial del sitio.</p></div></div>
    <ol className="steps card steps5">{steps.map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined}><span>{index < step ? <Check size={14} /> : index + 1}</span>{label}</li>)}</ol>
    <form className="card wizard-form" onSubmit={next}><h2>{steps[step]}</h2>
      {step === 0 && <div className="fields"><label className="wide">Proyecto<select value={draft.projectId} onChange={e => set('projectId', e.target.value)} required><option value="">Selecciona…</option>{projects.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select>{project && <small className="muted">{project.title}</small>}</label>
        <label className="wide">Nombre de la jornada<textarea rows={2} className="compact-field" value={draft.title} onChange={e => set('title', e.target.value.replace(/\n/g, ' '))} required minLength={3} maxLength={140} placeholder="Ej. Plantación inicial · La Lagunilla" /></label>
        <label>Actividad<select value={draft.activity} onChange={e => set('activity', e.target.value)}>{activities.map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Tipo de apoyo que necesitas<select value={draft.support} onChange={e => set('support', e.target.value)}>{supportTypes.map(item => <option key={item}>{item}</option>)}</select></label>
        <label className="wide">Organización responsable<textarea rows={2} className="compact-field" value={draft.organization} onChange={e => set('organization', e.target.value)} maxLength={160} placeholder="Nombre de la organización" /></label>
        <label className="wide">Descripción<textarea value={draft.description} onChange={e => set('description', e.target.value)} placeholder="Describe el propósito y las actividades de la jornada…" /></label></div>}
      {step === 1 && <div className="fields"><label>Municipio<select value={draft.town} onChange={e => set('town', e.target.value)} required><option value="">Selecciona…</option>{municipalities.map(item => <option key={item}>{item}</option>)}</select></label><label>Punto de reunión (referencia)<textarea rows={2} className="compact-field" value={draft.location} onChange={e => set('location', e.target.value.replace(/\n/g, ' '))} maxLength={160} placeholder="Ej. Entrada principal del bosque" /></label>
        <label>Fecha<input type="date" min={existing ? undefined : today()} value={draft.date} onChange={e => set('date', e.target.value)} required /></label><label>Hora de inicio<input type="time" value={draft.time} onChange={e => set('time', e.target.value)} required /></label><label>Hora de término<input type="time" value={draft.endTime} onChange={e => set('endTime', e.target.value)} /></label>
        <PlacePicker point={point} onChange={(next, place) => { setPoint(next); setError(''); if (place?.town) set('town', place.town); if (place && !draft.location) set('location', place.label.split(',').slice(0, 2).join(',').trim()) }} onError={setError} title="Punto de reunión en el mapa" help="Marca donde se junta el grupo (por ejemplo, la entrada o el acceso acordado). El círculo verde es el sitio del proyecto." label="Selector del punto de reunión" sites={project ? [{ lat: project.lat, lng: project.lng, title: project.title }] : undefined} /></div>}
      {step === 2 && <div className="grid gap-3"><EcoAssistant category={project?.category ?? categories[0]} projectArea={project?.goalArea ?? null} eventDate={draft.date} town={draft.town} lat={point?.lat ?? project?.lat ?? null} lng={point?.lng ?? project?.lng ?? null} applied={plan} onApply={apply} /><p className="muted">Este paso es opcional: puedes continuar sin usar el asistente.</p></div>}
      {step === 3 && <div className="fields"><label>Cupo máximo<input type="number" min="1" max="100000" value={draft.capacity} onChange={e => set('capacity', e.target.value)} required /></label><label className="wide">Materiales necesarios<textarea value={draft.materials} onChange={e => set('materials', e.target.value)} placeholder="Guantes, palas, bolsas…" /></label><label className="wide">Indicaciones para quienes se inscriban<textarea value={draft.instructions} onChange={e => set('instructions', e.target.value)} placeholder="Qué llevar, cómo llegar, a quién buscar…" /></label><label className="wide">Objetivo de la jornada<textarea rows={2} className="compact-field" value={draft.goal} onChange={e => set('goal', e.target.value.replace(/\n/g, ' '))} placeholder="Ej. Plantar 65 ejemplares en el lote A" /></label></div>}
      {step === 4 && <div className="fields"><label className="wide">Foto de portada (opcional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => {
        const file = e.target.files?.[0]
        setError('')
        if (!file) return
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > MAX_IMAGE) { setError('Elige un archivo JPG, PNG o WebP menor de 2 MB.'); e.target.value = ''; return }
        setCover(file); setPreview(URL.createObjectURL(file))
      }} /></label>{preview && <img className="upload-preview wide" src={preview} alt="Vista previa de la portada" />}
        {plan && !plan.tasksCreated && <p className="notice wide">Al publicar se crearán {plan.tasks.filter(t => t.selected).length} tareas del plan en el proyecto.</p>}</div>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="wizard-actions"><button type="button" className="button outline" disabled={busy} onClick={() => void save('Borrador')}>{existing?.status === 'Activo' ? 'Guardar como borrador' : 'Guardar borrador'}</button><div className="flex flex-wrap gap-2">{step > 0 && <button type="button" className="button outline" onClick={() => { setError(''); setStep(step - 1) }}>Atrás</button>}<button type="submit" className="button primary" disabled={busy}>{busy ? 'Guardando…' : step === steps.length - 1 ? (existing?.status === 'Activo' ? 'Guardar cambios' : 'Publicar jornada') : 'Continuar'}</button></div></div>
    </form>
  </div>
}

/* ───────────── Mis jornadas / seguimiento ───────────── */
function EnrollmentDetails({ event }: { event: Event }) {
  const time = event.time ? event.time + (event.endTime ? ' a ' + event.endTime : '') + ' h' : 'Hora por confirmar'
  return <dl className="enrollment-details">
    <div><dt><CalendarDays size={16} aria-hidden="true" />Fecha y hora</dt><dd>{longDate(event.date)} · {time}</dd></div>
    <div><dt><MapPin size={16} aria-hidden="true" />Punto de encuentro</dt><dd>{event.location ? `${event.location}, ${event.town}` : `${event.town} · punto exacto por confirmar`}</dd></div>
    <div><dt><Leaf size={16} aria-hidden="true" />Qué llevar</dt><dd>{event.materials?.trim() || 'La organización aún no indicó qué llevar.'}</dd></div>
    {event.instructions && <div><dt>Indicaciones de la organización</dt><dd>{event.instructions}</dd></div>}
  </dl>
}

function directionsUrl(event: Event) {
  return `https://www.openstreetmap.org/directions?to=${event.lat}%2C${event.lng}`
}

function UpcomingEnrollment({ event, onCancel }: { event: Event; onCancel: (event: Event) => Promise<void> }) {
  const located = event.lat != null && event.lng != null && inHidalgo(event.lat, event.lng)

  return <section className="card panel confirm-card next-enrollment mb-6" aria-labelledby="next-enrollment-title">
    <div className="flex flex-wrap items-center gap-2"><span className="badge verified"><Check size={13} />Inscripción confirmada</span>{event.isDemo && <DemoBadge />}</div>
    <div><p className="eyebrow">Tu próxima jornada</p><h2 id="next-enrollment-title">{event.title}</h2></div>
    <EnrollmentDetails event={event} />
    <div className="flex flex-wrap gap-2">
      {located && <a className="button primary" href={directionsUrl(event)} target="_blank" rel="noopener noreferrer"><Navigation size={16} />Cómo llegar</a>}
      <a className="button outline" href={linkToEvent(event)}>Ver jornada</a>
      <ConfirmAction message="Tu lugar quedará disponible para otra persona." onConfirm={() => onCancel(event)}>Cancelar inscripción</ConfirmAction>
    </div>
  </section>
}

export function MyEvents({ events, enrolled, favorites, tracking, canCreate, initialTab, onDelete, onCancel }: {
  events: Event[]; enrolled: Event[]; favorites: Event[]; tracking: boolean; canCreate: boolean; initialTab: string
  onDelete: (event: Event) => void; onCancel: (event: Event) => Promise<void>
}) {
  const [tab, setTab] = useState(initialTab)
  const tabs: [string, string][] = [['Activo', 'Jornadas activas'], ['Finalizado', 'Historial'], ...(canCreate && !tracking ? [['Borrador', 'Borradores'] as [string, string]] : []), ...(!tracking ? [['Favoritos', 'Favoritos'] as [string, string]] : [])]
  const date = today()
  const next = !tracking && tab === 'Activo' ? enrolled
    .filter(event => event.status === 'Activo' && event.date >= date)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))[0] : undefined
  const list = tab === 'Favoritos' ? favorites : events.filter(event => event.status === tab && event.id !== next?.id)
  return <>{tracking && <div className="section-heading"><div><h1>Seguimiento por jornada</h1><p>Consulta mediciones, revisiones y evidencias desde cada jornada y su proyecto.</p></div></div>}
    <div className="flex flex-wrap gap-3 mb-6">{tabs.map(([value, label]) => <button className={'button ' + (tab === value ? 'primary' : 'outline')} key={value} onClick={() => setTab(value)} aria-pressed={tab === value}>{label}</button>)}</div>
    {next && <UpcomingEnrollment key={next.id} event={next} onCancel={onCancel} />}
    <div className="grid gap-4">{list.map(event => <article className="card event-row" key={event.id}><img src={photo(event.image)} alt="" loading="lazy" /><div><h3>{event.title}{event.isDemo && <> <DemoBadge /></>}</h3><small>{event.town} · {event.date ? longDate(event.date) : 'Sin fecha'} · {event.joined} inscritos</small></div>
      <div className="flex flex-wrap gap-2">{event.status === 'Borrador' ? <><a href={'#/crear/' + event.id} className="button outline">Editar borrador</a><ConfirmAction className="button outline danger" label={'Eliminar borrador de ' + event.title} message="Se eliminará este borrador." onConfirm={() => onDelete(event)}><Trash2 size={16} aria-hidden="true" /></ConfirmAction></> : <>{canCreate && event.status === 'Activo' && <a href={'#/crear/' + event.id} className="button outline">Editar</a>}{event.projectId && <a href={'#/proyecto/' + event.projectId} className="button outline">Proyecto</a>}<a href={linkToEvent(event)} className="button outline">Ver jornada</a></>}</div></article>)}
      {!next && !list.length && <p className="card panel">{tab === 'Favoritos' ? 'Aún no guardas jornadas favoritas.' : canCreate ? 'No hay jornadas en esta sección. ' : 'No hay jornadas en esta sección. Inscríbete a una para verla aquí.'}{canCreate && tab !== 'Favoritos' && <a className="link" href="#/crear">Crear una jornada</a>}</p>}</div>
  </>
}

/** Botón de inscripción: pide, de forma opcional, el grupo o equipo y la matrícula (útil para escuelas y empresas). */
function EnrollBox({ label, disabled, signedIn, onEnroll }: { label: string; disabled: boolean; signedIn: boolean; onEnroll: (extra?: { group?: string; memberCode?: string }) => void }) {
  const [open, setOpen] = useState(false)
  const [group, setGroup] = useState('')
  const [code, setCode] = useState('')
  if (!open) return <button className="button primary w-full mt-4" disabled={disabled} onClick={() => signedIn ? setOpen(true) : onEnroll()}>{label}</button>
  return <form className="grid gap-2 mt-4" onSubmit={e => { e.preventDefault(); onEnroll({ group, memberCode: code }); setOpen(false) }}>
    <label className="grid gap-1 text-sm font-semibold">Grupo, equipo o sucursal (opcional)<input value={group} onChange={e => setGroup(e.target.value)} maxLength={80} placeholder="Ej. Ecología 3A" /></label>
    <label className="grid gap-1 text-sm font-semibold">Matrícula o ID (opcional)<input value={code} onChange={e => setCode(e.target.value)} maxLength={40} placeholder="Ej. 1723110020" /></label>
    <button className="button primary">Confirmar inscripción</button><button type="button" className="button outline" onClick={() => setOpen(false)}>Cancelar</button></form>
}

/* ───────────── Detalle de la jornada ───────────── */
type DetailProps = {
  event: Event; events: Event[]; project?: Project; me: Profile | null; enrolled: boolean; favorite: boolean; impact: boolean; notify: Notify
  onEnroll: (extra?: { group?: string; memberCode?: string }) => void; onFavorite: () => void; onFinish: () => Promise<void>
}

export function Detail({ event, events, project, me, enrolled, favorite, impact, notify, onEnroll, onFavorite, onFinish }: DetailProps) {
  const [tab, setTab] = useState('Resultados')
  const [copyStatus, setCopyStatus] = useState('')
  const [logs, setLogs] = useState<LogEntry[] | null>(null)
  const [note, setNote] = useState('')
  const [measurements, setMeasurements] = useState<Measurement[] | null>(null)
  const [attendees, setAttendees] = useState<AttendeeRow[] | null>(null)
  const [certificate, setCertificate] = useState<CertificateRow | null>(null)
  const [day, month] = dateParts(event.date)
  const left = spotsLeft(event)
  const owner = Boolean(me && event.organizerId === me.id)
  const past = Boolean(event.date) && event.date < today()
  useEffect(() => { if (impact) document.getElementById('impacto-evento')?.scrollIntoView() }, [impact])
  useEffect(() => { if (tab === 'Bitácora' && logs === null) api.loadLogs(event.id).then(setLogs).catch(problem => { setLogs([]); notify(failure(problem), 'error') }) }, [tab, logs, event.id, notify])
  useEffect(() => { if (event.projectId) api.loadProjectData(event.projectId).then(data => setMeasurements(data.measurements)).catch(() => setMeasurements([])); else setMeasurements([]) }, [event.projectId])
  useEffect(() => { if (owner) api.loadAttendees(event.id).then(setAttendees).catch(problem => notify(failure(problem), 'error')) }, [owner, event.id, notify])
  useEffect(() => { if (me && enrolled) api.loadMyCertificates(me.id).then(list => setCertificate(list.find(c => c.eventId === event.id) ?? null)).catch(() => undefined) }, [me, enrolled, event.id])
  const eventMeasures = (measurements ?? []).filter(m => m.eventId === event.id)
  async function addNote(e: FormEvent) {
    e.preventDefault()
    if (!me || !note.trim()) return
    try { await api.addLog(event.id, me.id, note.trim()); setNote(''); setLogs(await api.loadLogs(event.id)) } catch (problem) { notify(failure(problem), 'error') }
  }
  async function remove(row: AttendeeRow) {
    try { await mod.removeAttendee(event.id, row.userId); setAttendees(await api.loadAttendees(event.id)); notify('Persona quitada de la jornada.') } catch (problem) { notify(failure(problem), 'error') }
  }
  async function confirmAll() {
    try { const count = await extras.confirmAllRegistered(event.id); setAttendees(await api.loadAttendees(event.id)); notify(count ? `Se confirmaron ${count} asistencias.` : 'No había asistencias registradas por confirmar.') } catch (problem) { notify(failure(problem), 'error') }
  }
  async function mark(row: AttendeeRow, attendance: api.Attendance) {
    try { await api.setAttendance(event.id, row.userId, attendance); setAttendees(await api.loadAttendees(event.id)); if (attendance === 'confirmada') notify('Asistencia confirmada. Se emitió la constancia.') } catch (problem) { notify(failure(problem), 'error') }
  }
  const located = event.lat != null && event.lng != null && inHidalgo(event.lat, event.lng)
  const enrollLabel = !me ? 'Inicia sesión para inscribirte' : event.status !== 'Activo' ? 'Inscripción cerrada' : past ? 'La jornada ya ocurrió' : left ? 'Inscribirme a la jornada' : 'Sin cupo'
  return <><div className="detail-nav"><a href={project ? '#/proyecto/' + project.id : '#/eventos'} className="icon-line"><ArrowLeft size={16} />{project ? 'Volver al proyecto' : 'Volver a jornadas'}</a><select aria-label="Ir a otra jornada" value="" onChange={e => { if (e.target.value) go('/evento/' + e.target.value) }}><option value="">Ir a otra jornada…</option>{events.filter(item => item.id !== event.id).map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></div>
    <div className="detail-hero" style={{ backgroundImage: 'linear-gradient(0deg,#0A161E 0%,#0A161E20 78%), url(' + photo(event.image) + ')' }}><div className="flex flex-wrap gap-2"><Category name={event.category} /><span className="badge">{event.activity}</span>{event.status !== 'Activo' && <span className="badge">{event.status}</span>}{event.isDemo && <DemoBadge />}</div><h1>{event.title}</h1><div className="detail-meta"><span className="icon-line"><MapPin size={16} />{event.town}</span><span className="icon-line"><CalendarDays size={16} />{day} {month} {event.date.slice(0, 4)} · {schedule(event)}</span><span>{event.joined} participantes</span></div></div>
    <div className="detail-layout"><div className="grid gap-6">
      {enrolled && <section className="card panel confirm-card" aria-live="polite"><span className="badge verified"><Check size={13} />Tu lugar está confirmado</span><h2>Lo que necesitas saber</h2>
        <EnrollmentDetails event={event} />
        {certificate && <p><Award size={15} className="inline" /> Tu constancia: <a className="link" href={'#/verificar/' + certificate.folio}>{certificate.folio}</a></p>}
        <p className="muted">¿No puedes asistir? Cancela tu lugar para liberarlo a otra persona.</p><ConfirmAction message="Tu lugar quedará disponible para otra persona." onConfirm={() => onEnroll()}>Cancelar mi inscripción</ConfirmAction></section>}
      <section className="card panel"><h2>Sobre esta jornada</h2><p className="my-4">{event.description || 'Jornada comunitaria de ' + event.activity.toLowerCase() + ' en ' + event.town + '. Consulta las indicaciones y documenta los resultados con el equipo organizador.'}</p><div className="detail-tiles">{[
        ['Objetivo', event.goal || 'Cuidar y recuperar espacios naturales.'],
        ['Organiza', event.organization || 'Red ambiental comunitaria de Hidalgo'],
        ['Materiales necesarios', event.materials || 'Guantes, gorra, agua y calzado de campo.'],
        ['Tipo de apoyo', event.support],
      ].map(([label, content]) => <div className="soft-tile" key={label}><Leaf size={17} /><strong>{label}</strong><p>{content}</p></div>)}</div>
        {project && <p className="mt-4">Esta jornada es parte del proyecto <a className="link" href={'#/proyecto/' + project.id}>{project.title}</a> <VerifiedBadge status={project.ownerStatus} /></p>}</section>
      <section className="card panel" id="impacto-evento"><h2>Impacto ambiental</h2><div className="flex flex-wrap gap-2 my-4">{['Resultados', 'Bitácora'].map(item => <button key={item} className={'button ' + (tab === item ? 'selected' : 'outline')} onClick={() => setTab(item)} aria-pressed={tab === item}>{item}</button>)}</div>
        {tab === 'Resultados' ? <>{measurements === null ? <Loading /> : <><p className="notice">Metas, resultados reportados y verificados del proyecto{eventMeasures.length ? '' : '. Esta jornada aún no tiene mediciones propias'}.</p><MeasureSummary project={project} measurements={measurements} />
          {eventMeasures.length > 0 && <div className="grid gap-2 mt-4"><strong>Mediciones de esta jornada</strong>{eventMeasures.map(m => <div key={m.id} className="soft-tile"><div className="flex items-center justify-between gap-2"><strong>{m.plotName || m.kind} · {longDate(m.measuredOn)}</strong><StatusBadge status={m.status} /></div><small>{m.method}</small></div>)}</div>}</>}
          {owner && project && <p className="mt-4"><a className="button primary" href={'#/proyecto/' + project.id}><BarChart3 size={16} />Registrar medición en el proyecto</a></p>}
          <details className="card p-4 mt-4"><summary>Metodología y límites</summary><p className="mt-2">Una cifra «verificada» fue aprobada por un administrador. La supervivencia se calcula entre los ejemplares revisados (vivos ÷ revisados) y se indica qué parte de lo plantado se revisó. CO₂ e infiltración no se estiman hasta contar con datos de especie, suelo y precipitación.</p></details></> :
          <div className="grid gap-3">{owner && <form className="composer" onSubmit={addNote}><textarea rows={2} className="compact-field" required maxLength={1000} aria-label="Nueva nota de bitácora" placeholder="Registra un avance o una observación…" value={note} onChange={e => setNote(e.target.value)} /><button className="button primary">Agregar</button></form>}
            {logs === null ? <Loading /> : logs.length ? <ul className="log-list">{logs.map(log => <li key={log.id}><p>{log.note}</p><small>{log.author} · {timeAgo(log.createdAt)}</small></li>)}</ul> : <p className="muted">Todavía no hay notas en la bitácora.</p>}</div>}
      </section>
      {event.status !== 'Borrador' && <EventComments event={event} me={me} owner={owner} enrolled={enrolled} notify={notify} />}
      {owner && event.status === 'Activo' && <Suspense fallback={<Loading text="Cargando asistencia…" />}><CheckinPanel event={event} notify={notify} /></Suspense>}
      {owner && attendees && <section className="card panel"><h2>Asistencia</h2><p className="muted my-2">Inscripción, asistencia registrada y asistencia confirmada son cosas distintas. La constancia se emite al confirmar.</p>
        <div className="flex flex-wrap gap-2 mb-3"><ConfirmAction message="Se confirmarán las asistencias registradas y se emitirán las constancias." onConfirm={confirmAll}><Check size={16} />Confirmar a todas las registradas</ConfirmAction><button className="button outline" onClick={() => download(`asistencia-${event.id.slice(0, 8)}.csv`, attendanceCsv(attendees, event))}>Exportar asistencia (CSV)</button><a className="button outline" href={'#/constancias/' + event.id}><Award size={16} />Constancias en lote</a></div>
        {attendees.some(row => row.group) && <div className="group-chips">{groupSummary(attendees).map(item => <span className="chip" key={item.group}>{item.group}: {item.confirmed} de {item.enrolled} confirmadas</span>)}</div>}
        <div className="grid gap-2">{attendees.map(row => <div className="queue-item" key={row.userId}><div><strong>{row.name}</strong><small>{row.attendance === 'inscrito' ? 'Inscrito' : row.attendance === 'registrada' ? 'Asistencia registrada' : 'Asistencia confirmada'}</small>{(row.group || row.memberCode) && <small>{row.group ? 'Grupo: ' + row.group : ''}{row.group && row.memberCode ? ' · ' : ''}{row.memberCode ? 'Matrícula: ' + row.memberCode : ''}</small>}</div>
          <div className="flex flex-wrap gap-2">{row.attendance === 'inscrito' && <button className="button outline" onClick={() => void mark(row, 'registrada')}>Registrar asistencia</button>}{row.attendance === 'registrada' && <><button className="button primary" onClick={() => void mark(row, 'confirmada')}>Confirmar asistencia</button><button className="button outline" onClick={() => void mark(row, 'inscrito')}>Deshacer</button></>}<ConfirmAction className="button outline danger" message={'Se liberará el lugar de ' + row.name + '.'} onConfirm={() => remove(row)}>Quitar de la jornada</ConfirmAction></div></div>)}{!attendees.length && <p className="muted">Todavía no hay inscripciones.</p>}</div>
        {event.status === 'Activo' && <ConfirmAction className="button outline mt-4" message="Al finalizar, se cerrarán las inscripciones." onConfirm={onFinish}>Finalizar jornada</ConfirmAction>}</section>}
      <section className="card panel"><div className="section-heading"><h2>Ubicación</h2>{located && <div className="flex flex-wrap gap-2"><a className="button outline" target="_blank" rel="noopener noreferrer" href={streetViewUrl(event.lat!, event.lng!)}><Eye size={16} />Street View</a><a className="button outline" target="_blank" rel="noopener noreferrer" href={directionsUrl(event)}><Navigation size={16} />Cómo llegar</a></div>}</div>
        {located ? <MapView className="map-board location-board" label={'Punto de reunión de ' + event.title} point={{ lat: event.lat!, lng: event.lng! }} sites={project ? [{ lat: project.lat, lng: project.lng, title: project.title }] : undefined} /> : <p className="muted">La organización aún no marcó el punto de reunión.</p>}<p className="mt-3"><strong>Punto de reunión:</strong> {event.location || event.town}, Hidalgo{project ? <span className="muted"> · El círculo marca el sitio del proyecto.</span> : null}</p></section>
    </div>
    <aside className="card panel capacity"><small>Lugares disponibles</small><div className="flex items-end justify-between gap-2"><strong>{left}</strong><small>de {event.capacity} personas</small></div><progress aria-label="Cupo ocupado" max={event.capacity} value={event.joined} />
      {owner ? <p className="notice mt-4">Eres la persona organizadora de esta jornada.</p> : !enrolled && <EnrollBox label={enrollLabel} signedIn={Boolean(me)} onEnroll={onEnroll} disabled={Boolean(me) && (!left || event.status !== 'Activo' || past)} />}
      <div className="share"><strong>Comparte esta jornada</strong><div className="flex flex-wrap gap-2"><button className="button outline" onClick={async () => { try { await navigator.clipboard.writeText(new URL(linkToEvent(event), location.href).href); setCopyStatus('Enlace copiado') } catch { setCopyStatus('No se pudo copiar. Usa la dirección del navegador.') } }}>Copiar enlace</button><button className="button outline" aria-label={favorite ? 'Quitar de favoritos' : 'Guardar como favorito'} aria-pressed={favorite} onClick={onFavorite}><Heart size={17} fill={favorite ? 'currentColor' : 'none'} /></button></div><small aria-live="polite">{copyStatus}</small></div></aside></div>
  </>
}


/* ───────────── Comentarios y fotos de la jornada (modera la organización) ───────────── */
function EventComments({ event, me, owner, enrolled, notify }: { event: Event; me: Profile | null; owner: boolean; enrolled: boolean; notify: Notify }) {
  const [list, setList] = useState<EventComment[] | null>(null)
  const [text, setText] = useState('')
  const [caption, setCaption] = useState('')
  const [commentError, setCommentError] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const moderator = owner || api.isAdmin(me)
  const [flags, setFlags] = useState<Flags>({})
  const canPost = Boolean(me) && (owner || enrolled)
  const reload = () => mod.loadEventComments(event.id).then(setList).catch(problem => { setList(previous => previous ?? []); notify(failure(problem), 'error') })
  useEffect(() => { void reload() }, [event.id]) // eslint-disable-line react-hooks/exhaustive-deps
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!me || !text.trim()) return
    if (isUnreadableText(text)) { setCommentError(readableTextHint); return }
    if (file && !caption.trim()) { notify('Describe brevemente qué muestra la fotografía.', 'error'); return }
    if (file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024)) { notify('La fotografía debe ser JPG, PNG o WebP menor de 2 MB.', 'error'); return }
    setBusy(true)
    try { const url = file ? await api.uploadImage(file, me.id) : ''; await mod.addEventComment(event.id, me.id, text.trim(), url, caption.trim()); setText(''); setCaption(''); setFile(null); await reload() }
    catch (problem) { notify(failure(problem), 'error') } finally { setBusy(false) }
  }
  const remove = async (comment: EventComment) => { try { await mod.deleteEventComment(comment.id); await reload() } catch (problem) { notify(failure(problem), 'error') } }
  return <section className="card panel"><h2>Comentarios y fotos</h2>
    <p className="muted my-2">Quienes participan comparten lo que vivieron. {moderator ? 'Como organización puedes ocultar o eliminar lo que no corresponda.' : 'La organización puede ocultar contenido inapropiado.'}</p>
    {moderator && list && <AiReviewButton items={list.filter(item => !item.hidden).map(item => ({ id: item.id, text: item.body }))} onFlags={setFlags} />}
    {canPost ? <form className="grid gap-2 my-3" onSubmit={submit}><textarea aria-label="Comentario" aria-invalid={Boolean(commentError)} aria-describedby={commentError ? 'event-comment-error' : undefined} value={text} onChange={e => { setText(e.target.value); setCommentError('') }} maxLength={500} placeholder="Cuenta cómo te fue o comparte un dato útil…" required />{commentError && <p id="event-comment-error" className="notice error" role="alert">{commentError}</p>}
      <div className="grid gap-2 sm:grid-cols-2"><label className="grid gap-1 text-sm font-semibold">Fotografía (opcional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>{file && <label className="grid gap-1 text-sm font-semibold">¿Qué muestra la foto?<input value={caption} onChange={e => setCaption(e.target.value)} maxLength={200} placeholder="Qué se ve y dónde" /></label>}</div>
      <button className="button primary w-fit" disabled={busy}>{busy ? 'Publicando…' : 'Publicar'}</button></form>
      : <p className="notice my-3">{me ? 'Inscríbete a la jornada para comentar o compartir fotos.' : 'Inicia sesión e inscríbete para comentar.'}</p>}
    {list === null ? <Loading /> : <ul className="comment-list">{list.map(item => <li key={item.id} className={'comment-item ' + (item.hidden ? 'is-hidden' : '')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2"><strong>{item.authorName}</strong><small>{timeAgo(item.createdAt)}</small></div>
      {item.hidden && !moderator && <p className="notice">Tu comentario fue ocultado por la organización: {item.hiddenReason}</p>}
      <p className="break-words">{item.body}</p><FlagBadge flag={flags[item.id]} />
      {item.photoUrl && <figure><img src={item.photoUrl} alt={item.photoCaption || 'Fotografía de la jornada'} loading="lazy" /><figcaption>{item.photoCaption}</figcaption></figure>}
      {moderator ? <div className="mod-row"><ModerationBar hidden={item.hidden} reason={item.hiddenReason} onHide={reason => mod.setHidden('event_comments', item.id, true, reason).then(reload)} onShow={() => mod.setHidden('event_comments', item.id, false).then(reload)} /><ConfirmAction className="mod-open danger" message="Se eliminará este comentario." onConfirm={() => remove(item)}>Eliminar</ConfirmAction></div>
        : me?.id === item.authorId && <ConfirmAction className="mod-open danger" message="Se eliminará tu comentario." onConfirm={() => remove(item)}>Eliminar mi comentario</ConfirmAction>}</li>)}
      {!list.length && <li className="muted">Todavía no hay comentarios.</li>}</ul>}</section>
}

/* ───────────── Comunidad ───────────── */
const kindLabels: Record<PostKind, string> = { pregunta: 'Hacer una pregunta', propuesta: 'Proponer una jornada', apoyo: 'Solicitar apoyo' }
const kindBadge: Record<PostKind, string> = { pregunta: 'Pregunta', propuesta: 'Propuesta', apoyo: 'Apoyo' }

export function Community({ posts, me, stats, projects, reload, notify, targetPost, targetComment }: { targetPost?: string; targetComment?: string; posts: Post[] | null; me: Profile | null; stats: Stats | null; projects: Project[]; reload: () => Promise<void>; notify: Notify }) {
  const [message, setMessage] = useState('')
  const [kind, setKind] = useState<PostKind>('pregunta')
  const [town, setTown] = useState('')
  const [postProject, setPostProject] = useState('')
  const [filterKind, setFilterKind] = useState('')
  const [filterTown, setFilterTown] = useState('')
  const [open, setOpen] = useState(targetComment ? targetPost ?? '' : '')
  const [reply, setReply] = useState('')
  const [postError, setPostError] = useState('')
  const [replyError, setReplyError] = useState('')
  const [flags, setFlags] = useState<Flags>({})
  useEffect(() => {
    if (targetComment && posts?.length) document.getElementById('comment-' + targetComment)?.scrollIntoView({ block: 'center' })
  }, [posts?.length, targetComment])
  const run = async (action: () => Promise<unknown>, ok?: string) => { try { await action(); if (ok) notify(ok); await reload() } catch (problem) { notify(failure(problem), 'error') } }
  const initials = (name: string) => name.split(' ').filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || '?'
  const canMod = (post: Post) => api.isAdmin(me) || Boolean(me && post.projectId && projects.find(item => item.id === post.projectId)?.ownerId === me.id)
  const shown = (posts ?? []).filter(post => (!filterKind || post.kind === filterKind) && (!filterTown || post.town === filterTown))
  const placeholder = kind === 'pregunta' ? 'Escribe tu pregunta…' : kind === 'propuesta' ? 'Describe tu propuesta…' : '¿Qué apoyo necesitas?'
  return <div className="community-layout"><div className="grid gap-4">
    {me ? <form className="card panel grid gap-3" onSubmit={e => { e.preventDefault(); const text = message.trim(); if (!text) return; if (isUnreadableText(text)) { setPostError(readableTextHint); return }; setMessage(''); void run(() => api.addPost(me.id, { body: text, kind, town, projectId: postProject }), 'Publicación creada.') }}>
      <div className="intent-chips" role="radiogroup" aria-label="Tipo de publicación">{(Object.keys(kindLabels) as PostKind[]).map(item => <button type="button" role="radio" aria-checked={kind === item} key={item} className={'chip-button ' + (kind === item ? 'on' : '')} onClick={() => setKind(item)}>{kindLabels[item]}</button>)}</div>
      <div className="composer"><span className="avatar">{initials(me.name)}</span><textarea rows={2} required maxLength={1000} aria-label="Nueva publicación" aria-invalid={Boolean(postError)} aria-describedby={postError ? 'community-post-error' : undefined} placeholder={placeholder} value={message} onChange={e => { setMessage(e.target.value); setPostError('') }} /></div>
      {postError && <p id="community-post-error" className="notice error" role="alert">{postError}</p>}
      <div className="community-form-fields">
        <div>
          <label htmlFor="community-project">Proyecto relacionado</label>
          <select id="community-project" value={postProject} onChange={e => setPostProject(e.target.value)} aria-describedby={postProject ? 'community-project-name' : undefined}>
            <option value="">Sin proyecto</option>
            {projects.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
          {postProject && <small id="community-project-name" className="muted">{projects.find(item => item.id === postProject)?.title}</small>}
        </div>
        <div>
          <label htmlFor="community-town">Municipio</label>
          <select id="community-town" value={town} onChange={e => setTown(e.target.value)}>
            <option value="">Sin municipio</option>
            {municipalities.map(item => <option key={item}>{item}</option>)}
          </select>
        </div>
        <button className="button primary"><Plus size={16} />Publicar</button>
      </div>
    </form> : <div className="card panel"><a className="link" href="#/acceso">Inicia sesión</a> para participar en la comunidad.</div>}
    <div className="flex flex-wrap gap-2"><select aria-label="Filtrar por tipo" value={filterKind} onChange={e => setFilterKind(e.target.value)}><option value="">Todos los tipos</option>{(Object.keys(kindLabels) as PostKind[]).map(item => <option key={item} value={item}>{kindBadge[item]}</option>)}</select><select aria-label="Filtrar por municipio" value={filterTown} onChange={e => setFilterTown(e.target.value)}><option value="">Todos los municipios</option>{Array.from(new Set((posts ?? []).map(p => p.town).filter(Boolean))).sort().map(item => <option key={item}>{item}</option>)}</select></div>
    {targetPost && <a className="button outline w-fit" href="#/comunidad">Ver toda la comunidad</a>}
    {posts === null && <Loading />}
    {shown.map(post => <article className={'card panel post ' + (post.status === 'cerrada' ? 'closed' : '')} key={post.id}><div className="flex items-start justify-between gap-3"><div className="icon-line"><span className="avatar">{initials(post.name)}</span><div><strong>{post.name}</strong><small>{post.meta} · {timeAgo(post.createdAt)}</small></div></div><div className="flex flex-wrap items-center gap-2"><span className={'badge kind-' + post.kind}>{kindBadge[post.kind]}</span>{post.town && <span className="badge">{post.town}</span>}{post.status === 'cerrada' && <span className="badge">Atendida</span>}{(me?.id === post.authorId || api.isAdmin(me)) && <ConfirmAction className="icon-btn" label="Eliminar publicación" message="Se eliminará esta publicación." onConfirm={() => run(() => api.removePost(post.id))}><Trash2 size={16} aria-hidden="true" /></ConfirmAction>}</div></div>
      {post.hidden && <p className="notice">{me?.id === post.authorId ? 'Tu publicación fue ocultada: ' : 'Publicación oculta: '}{post.hiddenReason}</p>}<p className="my-4 break-words">{post.text}</p>{canMod(post) && <ModerationBar hidden={post.hidden} reason={post.hiddenReason} onHide={reason => mod.setHidden('posts', post.id, true, reason).then(reload)} onShow={() => mod.setHidden('posts', post.id, false).then(reload)} />}
      <div className="post-actions"><button className="icon-line" aria-pressed={post.liked} onClick={() => me ? void run(() => api.toggleLike(post.id, me.id, !post.liked)) : go('/acceso')}><Heart size={17} fill={post.liked ? 'currentColor' : 'none'} />{post.likes}</button><button className="icon-line" aria-expanded={open === post.id} onClick={() => { setOpen(open === post.id ? '' : post.id); setReply(''); setReplyError('') }}><MessageSquare size={16} />{post.comments.length} comentarios</button>
        {me?.id === post.authorId && post.kind !== 'pregunta' && <button className="icon-line" onClick={() => void run(() => api.setPostStatus(post.id, post.status === 'abierta' ? 'cerrada' : 'abierta'))}>{post.status === 'abierta' ? 'Marcar como atendida' : 'Reabrir'}</button>}
        {api.isOrg(me) && post.kind === 'propuesta' && post.status === 'abierta' && <button className="icon-line" onClick={() => void run(async () => { const id = await api.draftFromPost(post, me!.id, me!.organization); go('/crear/' + id) }, 'Se creó un borrador a partir de la propuesta.')}>Convertir en borrador de jornada</button>}</div>
      {open === post.id && <div className="grid gap-3 mt-4">{canMod(post) && post.comments.some(item => !item.hidden) && <AiReviewButton label="Revisar comentarios con IA" items={post.comments.filter(item => !item.hidden).map(item => ({ id: item.id, text: item.text }))} onFlags={next => setFlags(previous => ({ ...previous, ...next }))} />}{post.comments.map(item => <div className="soft-tile" key={item.id} id={'comment-' + item.id}><strong>{item.name}</strong>{item.hidden && <p className="notice">{me?.id === item.authorId ? 'Tu comentario fue ocultado: ' : 'Comentario oculto: '}{item.hiddenReason}</p>}<p className="break-words">{item.text}</p><FlagBadge flag={flags[item.id]} />{canMod(post) && <ModerationBar hidden={item.hidden} reason={item.hiddenReason} onHide={reason => mod.setHidden('post_comments', item.id, true, reason).then(reload)} onShow={() => mod.setHidden('post_comments', item.id, false).then(reload)} />}<button type="button" className="icon-line mt-2" aria-label={item.liked ? 'Quitar me gusta del comentario' : 'Me gusta este comentario'} aria-pressed={item.liked} onClick={() => me ? void run(() => api.toggleCommentLike(item.id, me.id, !item.liked)) : go('/acceso')}><Heart size={17} fill={item.liked ? 'currentColor' : 'none'} />{item.likes}</button></div>)}{me ? <form className="composer" onSubmit={e => { e.preventDefault(); const text = reply.trim(); if (!text) return; if (isUnreadableText(text)) { setReplyError(readableTextHint); return }; setReply(''); void run(() => api.addComment(post.id, me.id, text), 'Comentario publicado.') }}><textarea rows={2} required maxLength={500} aria-label="Comentario" aria-invalid={Boolean(replyError)} aria-describedby={replyError ? 'community-reply-error' : undefined} placeholder="Escribe un comentario…" value={reply} onChange={e => { setReply(e.target.value); setReplyError('') }} /><button className="button outline">Comentar</button>{replyError && <p id="community-reply-error" className="notice error w-full" role="alert">{replyError}</p>}</form> : <a className="link" href="#/acceso">Inicia sesión para comentar</a>}</div>}
    </article>)}
    {posts && !shown.length && <p className="card panel">{targetPost ? 'Esta publicación ya no está disponible.' : posts.length ? 'No hay publicaciones con ese filtro.' : 'Aún no hay publicaciones. Haz una pregunta, propón una jornada o pide apoyo.'}</p>}
  </div><aside className="grid gap-4 content-start"><section className="soft-tile panel"><Users size={20} /><h2>{stats ? num(stats.people) : '—'} {stats?.people === 1 ? 'persona' : 'personas'}</h2><p>Se han inscrito a jornadas ambientales en Hidalgo.</p></section>
    <section className="card panel"><h2>¿Para qué sirve?</h2><ul className="plain mt-2"><li><strong>Pregunta:</strong> pide consejo a la comunidad.</li><li><strong>Propuesta:</strong> una organización puede convertirla en borrador de jornada.</li><li><strong>Apoyo:</strong> se cierra cuando alguien atiende la necesidad.</li></ul><small className="muted">{projects.length} proyectos en la plataforma.</small></section></aside></div>
}

type Achievement = { id: string; title: string; text: string; icon: LucideIcon; value: number; goal: number }

function achievementsFor(mine: Event[], certificates: CertificateRow[]): Achievement[] {
  const finished = new Set(certificates.map(certificate => certificate.eventId)).size
  const towns = new Set(mine.map(event => event.town).filter(Boolean)).size
  const kinds = new Set(mine.map(event => event.activity).filter(Boolean)).size
  return [
    { id: 'primero', title: 'Primer paso', text: 'Inscríbete a tu primera jornada.', icon: Sprout, value: mine.length, goal: 1 },
    { id: 'constante', title: 'Constante', text: 'Inscríbete a 3 jornadas.', icon: CalendarDays, value: mine.length, goal: 3 },
    { id: 'comprometido', title: 'Voluntariado comprometido', text: 'Confirma tu asistencia a 5 jornadas.', icon: Check, value: finished, goal: 5 },
    { id: 'explorador', title: 'Explorador', text: 'Inscríbete a jornadas de 3 municipios.', icon: MapIcon, value: towns, goal: 3 },
    { id: 'versatil', title: 'Versátil', text: 'Inscríbete a 3 tipos de actividad distintos.', icon: Leaf, value: kinds, goal: 3 },
    { id: 'guardian', title: 'Guardián de Hidalgo', text: 'Inscríbete a 10 jornadas.', icon: Trophy, value: mine.length, goal: 10 },
  ]
}

function Achievements({ mine, certificates }: { mine: Event[]; certificates: CertificateRow[] }) {
  const list = achievementsFor(mine, certificates)
  const unlocked = list.filter(item => item.value >= item.goal).length
  return <section className="card panel mt-6" aria-labelledby="logros-titulo">
    <div className="section-heading"><div><span className="eyebrow">Tu trayectoria</span><h2 id="logros-titulo">Logros</h2></div><span className="badge">{unlocked} de {list.length}</span></div>
    <div className="achievement-grid">{list.map(({ id, title, text, icon: Icon, value, goal }) => {
      const done = value >= goal
      return <article key={id} className={'achievement ' + (done ? 'done' : 'locked')}>
        <span className="tile-icon">{done ? <Icon size={20} aria-hidden="true" /> : <Lock size={18} aria-hidden="true" />}</span>
        <div><strong>{title}</strong><p>{text}</p>
          <progress aria-label={'Progreso de ' + title} max={goal} value={Math.min(value, goal)} />
          <small>{done ? '¡Conseguido!' : `${value} de ${goal}`}</small></div>
      </article>
    })}</div>
  </section>
}
