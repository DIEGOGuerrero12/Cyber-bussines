import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BarChart3, Bell, CalendarDays, FolderKanban, House, Leaf, LogOut, Map, Megaphone, Menu, MessageSquare, Pin, Plus, ShieldCheck, UserRound, X } from 'lucide-react'
import { AuthProvider, useAuth } from './auth'
import { AuthScreen } from './AuthScreens'
import { CreateProject, ProjectPage, ProjectsList } from './Projects'
import { NeedPage, NeedsBoard, ReportNeed, ReviewPage, reviewTasks } from './Needs'
import { PlansPage } from './Plans'
import * as extras from './lib/extrasApi'
import { volunteerHours } from './lib/reports'
import type { NeedsState } from './Needs'
import { blankFilters, Community, CreateEvent, Dashboard, Detail, Explore, Landing, MyEvents } from './Screens'
import type { Filters, LoadState } from './Screens'
import { Brand, ErrorState, InlineMessages, Loading, go, linkToEvent, logoUrl, timeAgo } from './ui'
import type { PageMessage } from './ui'
import { today } from './data'
import type { Event } from './data'
import { configured } from './lib/supabase'
import { municipalities } from './lib/hidalgo'
import * as api from './lib/api'
import * as needsApi from './lib/needsApi'
import type { Need } from './lib/needsApi'
import type { CertificateRow, CommunityActivity, Measurement, Post, Project, Stats, Task } from './lib/api'
import { dueDate } from './eco/plan'
import type { Plan } from './eco/plan'
import './styles.css'

const AdminPanel = lazy(() => import('./Admin').then(module => ({ default: module.AdminPanel })))
const IndicatorPage = lazy(() => import('./Admin').then(module => ({ default: module.IndicatorPage })))
const VerifyCertificate = lazy(() => import('./Admin').then(module => ({ default: module.VerifyCertificate })))
const CertificatesPage = lazy(() => import('./Reports').then(module => ({ default: module.CertificatesPage })))
const CheckInPage = lazy(() => import('./Reports').then(module => ({ default: module.CheckInPage })))
const OrgPage = lazy(() => import('./Reports').then(module => ({ default: module.OrgPage })))
const ReportPage = lazy(() => import('./Reports').then(module => ({ default: module.ReportPage })))

const navItems = [
  ['resumen', 'Resumen', House], ['eventos', 'Explorar jornadas', CalendarDays], ['mapa', 'Mapa ambiental', Map], ['necesidades', 'Necesidades', Megaphone], ['reportar', 'Reportar necesidad', Pin], ['proyectos', 'Proyectos', FolderKanban], ['mis-proyectos', 'Mis proyectos', FolderKanban],
  ['crear', 'Crear jornada', Plus], ['mis-eventos', 'Mis jornadas', Leaf], ['seguimiento', 'Seguimiento', BarChart3], ['comunidad', 'Comunidad', MessageSquare], ['admin', 'Revisión', ShieldCheck], ['revision', 'Reportes de mi zona', ShieldCheck],
] as const
const protectedPages = ['resumen', 'mis-proyectos', 'crear', 'mis-eventos', 'seguimiento', 'admin', 'revision', 'avisos', 'cuenta', 'reportar', 'constancias']
const authPages = ['acceso', 'registro', 'recuperar']
const titles: Record<string, string> = { evento: 'Detalle de la jornada', proyecto: 'Proyecto', indicadores: 'Indicador', verificar: 'Verificación', avisos: 'Avisos', cuenta: 'Mi cuenta', necesidad: 'Seguimiento del reporte', reportar: 'Reportar una necesidad', reporte: 'Reporte de impacto', constancias: 'Constancias', checkin: 'Registro de asistencia', organizacion: 'Perfil de la organización', planes: 'Planes' }

function Redirect({ to }: { to: string }) {
  useEffect(() => { go(to) }, [to])
  return <Loading text="Redirigiendo…" />
}

function Shell({ page, me, noticeCount, onExit, children }: { page: string; me: api.Profile | null; noticeCount: number; onExit: () => void; children: ReactNode }) {
  const [menuPinned, setMenuPinned] = useState(false)
  const [suppressMenuHover, setSuppressMenuHover] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const mobileMenuButton = useRef<HTMLButtonElement>(null)
  const canCreate = api.isOrg(me)
  const create = me ? '#/crear' : '#/acceso/crear'
  const title = titles[page] ?? navItems.find(([id]) => id === page)?.[1] ?? 'Yoltlalli'
  const visible = navItems.filter(([id]) => {
    if (id === 'crear') return canCreate || !me
    if (id === 'mis-proyectos') return canCreate
    if (id === 'proyectos') return !canCreate
    if (id === 'admin') return api.isAdmin(me)
    if (id === 'revision') return api.isOrg(me)
    if (id === 'reportar') return api.canReportNeed(me)
    if (['resumen', 'mis-eventos', 'seguimiento'].includes(id)) return Boolean(me) && !api.isAdmin(me)
    return true
  })
  const closeMobileMenu = () => setMobileMenuOpen(false)
  const priorities: readonly string[] = canCreate ? ['revision', 'mis-proyectos', 'crear', 'resumen']
    : me?.role === 'Ciudadano' ? ['reportar', 'eventos', 'mis-eventos', 'resumen'] : api.isAdmin(me) ? ['admin'] : []
  const priority = (id: string) => {
    const index = priorities.indexOf(id)
    return index < 0 ? priorities.length : index
  }
  const sectionLinks = visible.sort(([left], [right]) => priority(left) - priority(right)).map(([id, label, Icon]) => {
    const text = id === 'eventos' && me?.role === 'Ciudadano' ? 'Buscar jornadas' : label
    return <a key={id} href={id === 'crear' ? create : '#/' + id} title={text}
      aria-current={id === page ? 'page' : undefined} onClick={closeMobileMenu}>
      <Icon size={18} aria-hidden="true" /><span className="sidebar-label">{text}</span>
    </a>
  })
  return <div className="app-shell" data-menu-pinned={menuPinned}>
    <aside className="sidebar" data-suppress-hover={suppressMenuHover} onPointerLeave={() => setSuppressMenuHover(false)}>
      <Brand compact />
      <button type="button" className="sidebar-toggle" aria-label="Fijar menú lateral" aria-pressed={menuPinned}
        title={menuPinned ? 'Desfijar menú lateral' : 'Fijar menú lateral'} onClick={() => {
          setSuppressMenuHover(menuPinned)
          setMenuPinned(!menuPinned)
        }}>
        {menuPinned ? <Pin size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
        <span className="sidebar-label">Menú</span>
      </button>
      <nav aria-label="Navegación del panel">{sectionLinks}</nav>
      <div className="sidebar-bottom">
        {me && <div className="sidebar-profile">
          <span className="avatar" aria-hidden="true">{me.name.slice(0, 1).toUpperCase()}</span>
          <div className="sidebar-label"><strong title={me.name}>{me.name}</strong><small>{me.role}</small></div>
        </div>}
        <a href="#/" title="Volver al sitio público"><House size={18} aria-hidden="true" /><span className="sidebar-label">Volver al sitio público</span></a>
        {me && <button type="button" title="Cerrar sesión" onClick={onExit}><LogOut size={18} aria-hidden="true" /><span className="sidebar-label">Cerrar sesión</span></button>}
      </div>
    </aside>
    <div className="app-main"><header className="app-header">
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" className="button outline mobile-menu-toggle" ref={mobileMenuButton} aria-label={mobileMenuOpen ? 'Cerrar menú de navegación' : noticeCount ? `Abrir menú (${noticeCount} avisos)` : 'Abrir menú'}
          aria-expanded={mobileMenuOpen} aria-controls="mobile-menu" onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>
          <Menu size={20} aria-hidden="true" />
          {noticeCount > 0 && <i className="bell-dot" aria-hidden="true" />}
        </button>
        <div><small>Yoltlalli Hidalgo</small><strong>{title}</strong></div>
      </div>
      <div className="header-actions">{me ? <span className="profile-label">{me.role}</span> : <><a className="login-link" href="#/acceso">Iniciar sesión</a><a className="button outline" href="#/registro">Registrarme</a></>}
        {me && <a className="button outline bell desktop-bell" href="#/avisos" aria-label={'Avisos' + (noticeCount ? ` (${noticeCount})` : '')} aria-current={page === 'avisos' ? 'page' : undefined}><Bell size={18} />{noticeCount > 0 && <i className="bell-dot" />}</a>}
        {(canCreate || !me) && <a className="button primary header-create" href={create}><Plus size={17} />Crear jornada</a>}
      </div>
    </header>
    <section id="mobile-menu" hidden={!mobileMenuOpen} className="mobile-menu" aria-labelledby="mobile-menu-title">
      <div className="flex items-center justify-between gap-3">
        <strong id="mobile-menu-title" className="icon-line"><img className="brand-wordmark" src={logoUrl} alt="" width={440} height={223} />Menú</strong>
        <button type="button" className="sidebar-toggle" aria-label="Cerrar menú" onClick={() => { closeMobileMenu(); mobileMenuButton.current?.focus() }}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <nav aria-label="Secciones del panel">{sectionLinks}</nav>
      <nav aria-label="Sitio y cuenta">
        {me && <a href="#/avisos" onClick={closeMobileMenu} aria-current={page === 'avisos' ? 'page' : undefined}>
          <Bell size={18} aria-hidden="true" />Avisos{noticeCount > 0 && ` (${noticeCount})`}
        </a>}
        <a href={me ? '#/cuenta' : '#/acceso'} onClick={closeMobileMenu} aria-current={page === 'cuenta' ? 'page' : undefined}>
          <UserRound size={18} aria-hidden="true" />{me ? 'Mi cuenta' : 'Iniciar sesión'}
        </a>
        <a href="#/" onClick={closeMobileMenu}><House size={18} aria-hidden="true" />Volver al sitio público</a>
        {me && <button type="button" onClick={() => { closeMobileMenu(); onExit() }}>
          <LogOut size={18} aria-hidden="true" />Cerrar sesión
        </button>}
      </nav>
    </section>
    <main className="app-content">{children}</main></div>
  </div>
}

const activityLabels = { post: 'Hay una publicación nueva en Comunidad.', comment: 'Alguien comentó tu publicación.', comment_like: 'A alguien le gustó tu comentario.' }

type NeedNotice = { id: string; note: string; createdAt: string; title: string; folio: string }

function Notices({ reminders, activity, activityError, needNotices }: { reminders: Event[]; activity: CommunityActivity[] | null; activityError: boolean; needNotices: NeedNotice[] }) {
  return <section className="notice-page">
    <div className="section-heading"><div><h1>Avisos</h1><p>Consulta tus próximas jornadas y la actividad de la comunidad.</p></div></div>
    <div className="card panel"><h2>Próximos 7 días</h2>
      {reminders.length ? <ul className="notice-list">{reminders.map(event => <li key={event.id}><a href={linkToEvent(event)} className="icon-line"><CalendarDays size={18} /><span><strong>{event.title}</strong><small>{event.date} · {event.time} h</small></span></a></li>)}</ul> : <p className="mt-3">No tienes inscripciones para los próximos siete días.</p>}
    </div>
    {needNotices.length > 0 && <div className="card panel mt-4"><h2>Novedades de tus reportes</h2><ul className="notice-list">{needNotices.map(item => <li key={item.id}><a className="icon-line" href={'#/necesidad/' + item.folio}><Megaphone size={18} /><span><strong>{item.title}</strong><small>{item.note} · {timeAgo(item.createdAt)}</small></span></a></li>)}</ul></div>}
    <div className="card panel mt-4"><h2>Actividad de la comunidad</h2>
      {activityError && <p className="mt-3" role="status">No se pudo cargar la actividad comunitaria.</p>}
      {!activityError && !activity && <Loading text="Cargando actividad…" />}
      {activity?.length ? <ul className="notice-list">{activity.map(item => <li key={item.id}><a className="icon-line" href={'#/comunidad/' + item.post_id + (item.comment_id ? '/' + item.comment_id : '')}><MessageSquare size={18} /><span><strong>{activityLabels[item.kind]}</strong><small>{timeAgo(item.created_at)}</small></span></a></li>)}</ul> : activity && !activityError && <p className="mt-3">Aún no hay actividad nueva.</p>}
    </div>
  </section>
}

function OrgSettings({ me, notify, onSaved }: { me: api.Profile; notify: (text: string, kind?: 'ok' | 'error') => void; onSaved: () => void }) {
  const [towns, setTowns] = useState<string[]>(me.towns)
  const [busy, setBusy] = useState(false)
  const toggle = (town: string) => setTowns(previous => previous.includes(town) ? previous.filter(item => item !== town) : [...previous, town])
  async function logo(file: File | undefined) {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) { notify('El logotipo debe ser JPG, PNG o WebP menor de 2 MB.', 'error'); return }
    setBusy(true)
    try { await extras.saveOrgProfile(me.id, { logoUrl: await api.uploadImage(file, me.id) }); notify('Logotipo actualizado.'); onSaved() } catch (error) { notify(error instanceof Error ? error.message : 'No se pudo guardar.', 'error') } finally { setBusy(false) }
  }
  async function save() { setBusy(true); try { await extras.saveOrgProfile(me.id, { towns }); notify('Zona de atención guardada.'); onSaved() } catch (error) { notify(error instanceof Error ? error.message : 'No se pudo guardar.', 'error') } finally { setBusy(false) } }
  return <div className="org-settings"><h2>Perfil público de tu organización</h2>
    <div className="flex flex-wrap items-center gap-3">{me.logoUrl ? <img className="org-logo" src={me.logoUrl} alt="Tu logotipo" /> : <span className="avatar org-logo-fallback">{(me.organization || me.name).slice(0, 1).toUpperCase()}</span>}
      <label className="grid gap-1 text-sm font-semibold">Logotipo (aparece en tu perfil y en tu pin del mapa)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => void logo(e.target.files?.[0])} /></label></div>
    <fieldset className="zone-box"><legend className="text-sm font-semibold">Municipios que atiendes (tu «zona»)</legend><div className="zone-list">{municipalities.map(town => <label key={town} className="check"><input type="checkbox" checked={towns.includes(town)} onChange={() => toggle(town)} />{town}</label>)}</div></fieldset>
    <div className="flex flex-wrap gap-2"><button className="button primary" disabled={busy} onClick={() => void save()}>Guardar zona</button><a className="button outline" href={'#/organizacion/' + me.id}>Ver mi perfil público</a></div></div>
}

function Account({ me, canCreate, onExit, notify, onSaved }: { me: api.Profile; canCreate: boolean; onExit: () => void; notify: (text: string, kind?: 'ok' | 'error') => void; onSaved: () => void }) {
  return <section className="card panel notice-page">
    <div className="icon-line"><span className="avatar">{me.name.slice(0, 1).toUpperCase()}</span><div><h1>{me.name}</h1><p>{me.role}</p></div></div>
    {api.isOrg(me) && <OrgSettings me={me} notify={notify} onSaved={onSaved} />}
    <nav className="account-links" aria-label="Opciones de cuenta">
      {!api.isAdmin(me) && <a className="button outline" href="#/mis-eventos"><Leaf size={18} />Mis jornadas</a>}
      {!api.isAdmin(me) && <a className="button outline" href="#/seguimiento"><BarChart3 size={18} />Seguimiento</a>}
      <a className="button outline" href="#/proyectos"><FolderKanban size={18} />Proyectos</a>
      {canCreate && <a className="button outline" href="#/crear"><Plus size={18} />Crear jornada</a>}
      {api.isAdmin(me) && <a className="button outline" href="#/admin"><ShieldCheck size={18} />Revisión</a>}
      <a className="button outline" href="#/comunidad"><MessageSquare size={18} />Comunidad</a>
      <a className="button outline" href="#/"><House size={18} />Sitio público</a>
      <button className="button outline" type="button" onClick={onExit}><LogOut size={18} />Cerrar sesión</button>
    </nav>
  </section>
}

function App() {
  const auth = useAuth()
  const me = auth.profile
  const [path, setPath] = useState(() => location.hash.slice(1) || '/')
  const [events, setEvents] = useState<Event[] | null>(null)
  const [needs, setNeeds] = useState<Need[]>([])
  const [needsState, setNeedsState] = useState<NeedsState>('loading')
  const [verifiedProjects, setVerifiedProjects] = useState<string[]>([])
  const [needNotices, setNeedNotices] = useState<NeedNotice[]>([])
  const [hours, setHours] = useState(0)
  const [projects, setProjects] = useState<Project[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [load, setLoad] = useState<LoadState>('loading')
  const [lists, setLists] = useState<{ enrolled: string[]; favorites: string[] }>({ enrolled: [], favorites: [] })
  const pendingEnrollments = useRef(new Set<string>())
  const currentPath = useRef(path)
  currentPath.current = path
  const [activity, setActivity] = useState<CommunityActivity[] | null>(null)
  const [activityError, setActivityError] = useState(false)
  const [seenActivity, setSeenActivity] = useState('')
  const [communityFeed, setCommunityFeed] = useState<{ path: string; posts: Post[] } | null>(null)
  const [returned, setReturned] = useState<Measurement[]>([])
  const [certificates, setCertificates] = useState<CertificateRow[]>([])
  const [adminPending, setAdminPending] = useState(0)
  const [filters, setFilters] = useState<Filters>(blankFilters)
  const [messages, setMessages] = useState<PageMessage[]>([])
  const [, page, id, subpage] = path.split('/')
  const canCreate = api.isOrg(me)

  const notify = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    const messageId = Date.now() + Math.random()
    setMessages(previous => [...previous.slice(-2), { id: messageId, text, kind }])
    setTimeout(() => setMessages(previous => previous.filter(item => item.id !== messageId)), 4_000)
  }, [])
  const dismiss = (messageId: number) => setMessages(previous => previous.filter(item => item.id !== messageId))
  const problem = (error: unknown) => notify(error instanceof Error ? error.message : 'Ocurrió un error inesperado.', 'error')

  const refresh = useCallback(async () => {
    try {
      const [list, summary, projectList, openTasks] = await Promise.all([api.loadEvents(), api.loadStats(), api.loadProjects(), api.loadOpenTasks()])
      setEvents(list); setStats(summary); setProjects(projectList); setTasks(openTasks); setLoad('ok')
      needsApi.loadNeeds(me?.id).then(found => { setNeeds(found); setNeedsState('ok') }).catch(() => setNeedsState('error'))
      api.loadBreakdown().then(rows => setVerifiedProjects(Array.from(new Set(rows.map(row => row.projectId))))).catch(() => undefined)
    } catch (error) { setLoad(previous => events === null || previous !== 'ok' ? 'error' : previous); notify(error instanceof Error ? error.message : 'No se pudieron cargar los datos.', 'error') }
  }, [notify, me?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const retry = useCallback(() => { setLoad('loading'); setNeedsState('loading'); void refresh() }, [refresh])
  const refreshLists = useCallback(async (userId?: string) => {
    if (!userId) { setLists({ enrolled: [], favorites: [] }); return }
    try { setLists(await api.loadMyLists(userId)) } catch (error) { notify(error instanceof Error ? error.message : 'No se pudieron cargar tus inscripciones.', 'error') }
  }, [notify])
  const refreshPosts = useCallback(async () => {
    try {
      const list = await api.loadPosts(me?.id, id)
      if (currentPath.current === path) setCommunityFeed({ path, posts: list })
    } catch (error) {
      if (currentPath.current !== path) return
      setCommunityFeed(previous => previous?.path === path ? previous : { path, posts: [] })
      notify(error instanceof Error ? error.message : 'No se pudo cargar la comunidad.', 'error')
    }
  }, [me?.id, id, path, notify])
  const refreshExtras = useCallback(async () => {
    if (!me) { setReturned([]); setCertificates([]); setAdminPending(0); setNeedNotices([]); setHours(0); return }
    try {
      if (api.isOrg(me)) setReturned(await api.loadReturnedMeasurements())
      else if (api.isAdmin(me)) { const queue = await api.loadAdminQueue(); setAdminPending(queue.orgs.length + queue.measurements.length) }
      else { setCertificates(await api.loadMyCertificates(me.id)); setNeedNotices(await needsApi.loadMyNeedUpdates(me.id)); setHours(volunteerHours(await extras.loadMyConfirmed(me.id))) }
    } catch { /* paneles opcionales: no bloquean la app */ }
  }, [me])

  useEffect(() => {
    setActivity(null)
    setActivityError(false)
    setSeenActivity('')
    if (!me?.id) return
    const seenKey = 'yoltlalli-seen-activity-' + me.id
    try { setSeenActivity(localStorage.getItem(seenKey) ?? '') } catch { /* Storage may be unavailable. */ }
    let current = true
    async function loadActivity() {
      try {
        const items = await api.loadCommunityActivity()
        if (current) { setActivity(items); setActivityError(false) }
      } catch { if (current) setActivityError(true) }
    }
    void loadActivity()
    const timer = window.setInterval(() => { if (!document.hidden) void loadActivity() }, 30_000)
    window.addEventListener('focus', loadActivity)
    return () => { current = false; window.clearInterval(timer); window.removeEventListener('focus', loadActivity) }
  }, [me?.id])
  useEffect(() => {
    if (page !== 'avisos' || !me?.id || !activity?.[0]) return
    setSeenActivity(activity[0].created_at)
    try { localStorage.setItem('yoltlalli-seen-activity-' + me.id, activity[0].created_at) } catch { /* Badge still updates in memory. */ }
  }, [page, me?.id, activity])
  useEffect(() => { if (configured) { void refresh() } else { setEvents([]); setLoad('ok') } }, [refresh, me?.id])
  useEffect(() => { void refreshLists(me?.id) }, [refreshLists, me?.id])
  useEffect(() => { void refreshExtras() }, [refreshExtras, page])
  useEffect(() => { if (page === 'comunidad' && configured) void refreshPosts() }, [page, refreshPosts])
  useEffect(() => {
    const onHash = () => setPath(location.hash.slice(1) || '/')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    if (page === 'inicio' && id) document.getElementById(id)?.scrollIntoView()
    else if (subpage !== 'impacto') window.scrollTo(0, 0)
  }, [page, id, subpage])

  const published = useMemo(() => (events ?? []).filter(event => event.status !== 'Borrador'), [events])
  const active = useMemo(() => published.filter(event => event.status === 'Activo'), [published])
  const upcoming = useMemo(() => active.filter(event => event.date >= today()), [active])
  const mine = useMemo(() => (events ?? []).filter(event => canCreate ? event.organizerId === me?.id : lists.enrolled.includes(event.id)), [events, canCreate, me?.id, lists.enrolled])
  const enrolledEvents = useMemo(() => published.filter(event => lists.enrolled.includes(event.id)), [published, lists.enrolled])
  const favorites = useMemo(() => published.filter(event => lists.favorites.includes(event.id)), [published, lists.favorites])
  const myProjects = useMemo(() => projects.filter(project => project.ownerId === me?.id), [projects, me?.id])
  const reminders = useMemo(() => {
    const limit = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)
    return published.filter(event => lists.enrolled.includes(event.id) && event.status === 'Activo' && event.date >= today() && event.date <= limit)
  }, [published, lists.enrolled])

  const needsToReview = (t => t.pending.length + t.coordination.length + t.results.length)(reviewTasks(needs, me))
  const inlineMessages = <InlineMessages items={messages} dismiss={dismiss} />
  const withMessages = (view: ReactNode) => <>{messages.length > 0 && <div className="wrap public-messages">{inlineMessages}</div>}{view}</>

  if (auth.recovery) return withMessages(<AuthScreen mode="reset" next="" creating={false} />)
  if (page === 'planes') return withMessages(<PlansPage signedIn={Boolean(me)} />)
  if (!page || page === 'inicio') return withMessages(<Landing events={upcoming} needs={needs} stats={stats} state={load === 'ok' ? needsState : load} retry={retry} signedIn={Boolean(me)} canCreate={canCreate} />)

  if (authPages.includes(page)) {
    if (me) {
      const pending = sessionStorage.getItem('yoltlalli-checkin')
      if (pending) { try { const { eventId, code } = JSON.parse(pending); sessionStorage.removeItem('yoltlalli-checkin'); return <Redirect to={`/checkin/${eventId}/${code}`} /> } catch { sessionStorage.removeItem('yoltlalli-checkin') } }
      const destination = published.find(item => item.id === id)
      return <Redirect to={destination ? '/evento/' + destination.id : id === 'crear' && canCreate ? '/crear' : '/resumen'} />
    }
    if (auth.loading) return <Loading />
    return withMessages(<AuthScreen key={path} mode={page === 'registro' ? 'signup' : page === 'recuperar' ? 'forgot' : 'login'} next={id ?? ''} creating={id === 'crear'} />)
  }

  if (protectedPages.includes(page) || (page === 'proyecto' && id === 'nuevo')) {
    if (auth.loading) return <Loading />
    if (!me) return <Redirect to={page === 'crear' ? '/acceso/crear' : '/acceso'} />
  }

  const dataPages = ['revision', 'constancias', 'necesidades', 'necesidad', 'reportar', 'avisos', 'resumen', 'eventos', 'mapa', 'mis-eventos', 'seguimiento', 'evento', 'crear', 'proyectos', 'mis-proyectos', 'proyecto']
  const loadingData = events === null && load !== 'error'
  const event = (events ?? []).find(item => item.id === id)
  async function signOut() {
    await auth.signOut()
    go('/')
  }
  async function changeEnrollment(event: Event, join: boolean, extra?: Parameters<typeof api.setEnrollment>[3]) {
    if (!me) { go('/acceso/' + event.id); return }
    if (pendingEnrollments.current.has(event.id)) return
    pendingEnrollments.current.add(event.id)
    try {
      await api.setEnrollment(event.id, me.id, join, extra)
      setLists(previous => ({
        ...previous,
        enrolled: join ? [...new Set([...previous.enrolled, event.id])] : previous.enrolled.filter(id => id !== event.id),
      }))
      notify(join ? '¡Listo! Tu lugar está confirmado.' : 'Cancelaste tu inscripción. Tu lugar quedó libre.')
      await Promise.all([refresh(), refreshLists(me.id)])
    } catch (error) {
      problem(error)
      void refresh()
    } finally { pendingEnrollments.current.delete(event.id) }
  }
  const forbidden = (text: string) => <div className="card panel"><h1>{text}</h1><a className="button outline mt-4" href="#/resumen">Ir a mi espacio</a></div>
  let view: ReactNode
  if (dataPages.includes(page) && load === 'error' && events === null) view = <ErrorState text="No pudimos cargar los datos. Revisa tu conexión e inténtalo de nuevo." retry={retry} />
  else if (dataPages.includes(page) && loadingData) view = <Loading text="Cargando…" />
  else switch (page) {
    case 'avisos': view = me && <Notices reminders={reminders} activity={activity} activityError={activityError} needNotices={needNotices} />; break
    case 'necesidades': view = <NeedsBoard needs={needs} events={published} me={me} state={needsState} retry={retry} />; break
    case 'necesidad': view = <NeedPage key={id} folio={id ?? ''} me={me} events={events ?? []} notify={notify} reload={refresh} />; break
    case 'reportar': { const [la, lo] = (id ?? '').split(',').map(Number); view = me && !api.canReportNeed(me) ? <Redirect to="/necesidades" /> : me && <ReportNeed key={id ?? 'nuevo'} me={me} needs={needs} start={Number.isFinite(la) && Number.isFinite(lo) && id ? { lat: la, lng: lo } : undefined} notify={notify} onCreated={refresh} />; break }
    case 'cuenta': view = me && <Account me={me} canCreate={canCreate} onExit={signOut} notify={notify} onSaved={() => void auth.reloadProfile()} />; break
    case 'resumen': view = me && <Dashboard me={me} mine={mine} published={published} projects={projects} tasks={tasks} returned={returned} hours={hours} certificates={certificates} adminPending={adminPending + needsToReview} needs={needs} />; break
    case 'eventos':
    case 'mapa': view = <Explore key={page} events={published} projects={projects} needs={needs} verifiedProjects={verifiedProjects} map={page === 'mapa'} filters={filters} setFilters={setFilters} enrolled={lists.enrolled} />; break
    case 'mis-proyectos': view = canCreate
      ? <ProjectsList projects={myProjects} events={published} me={me} state={load} retry={retry} ownOnly />
      : <Redirect to="/proyectos" />; break
    case 'proyectos': view = <ProjectsList projects={projects} events={published} me={me} state={load} retry={retry} />; break
    case 'proyecto': {
      if (id === 'nuevo') { view = canCreate ? <CreateProject me={me!} notify={notify} onCreated={refresh} /> : forbidden('Solo empresas e instituciones pueden crear proyectos'); break }
      const project = projects.find(item => item.id === id)
      view = project ? <ProjectPage key={project.id} project={project} events={events ?? []} me={me} notify={notify} reload={refresh} /> : <div className="card panel"><h1>Proyecto no encontrado</h1><a className="button outline mt-4" href="#/proyectos">Ver proyectos</a></div>
      break
    }
    case 'crear': {
      const preProject = id === 'nuevo' ? subpage : undefined
      const editing = id && id !== 'nuevo' ? (events ?? []).find(item => item.id === id && item.organizerId === me?.id && item.status !== 'Finalizado') : undefined
      if (!canCreate) { view = <div className="card panel"><h1>Solo empresas e instituciones</h1><p className="my-3">Tu cuenta es de tipo {me?.role.toLowerCase()}. Para convocar jornadas, crea una cuenta de empresa o institución.</p><a className="button outline" href="#/eventos">Explorar jornadas</a></div>; break }
      if (id && id !== 'nuevo' && !editing) { view = <div className="card panel"><h1>No puedes editar esta jornada</h1><a className="button outline mt-4" href="#/mis-eventos">Ir a mis jornadas</a></div>; break }
      view = <CreateEvent key={(id ?? 'nuevo') + (subpage ?? '')} existing={editing} organization={me?.organization ?? ''} projects={myProjects} preProject={preProject} onSave={async (input, cover, eventId) => {
        const image = cover ? await api.uploadImage(cover, me!.id) : input.image
        const plan = input.plan as Plan | undefined
        const createTasks = Boolean(plan && !plan.tasksCreated && input.projectId && input.status === 'Activo')
        const savedId = await api.saveEvent({ ...input, image, plan: plan ? { ...plan, tasksCreated: plan.tasksCreated || createTasks } : undefined }, me!.id, eventId)
        if (createTasks && plan && input.projectId) {
          try { for (const task of plan.tasks.filter(item => item.selected)) await api.addTask({ projectId: input.projectId, eventId: savedId, title: task.title, kind: task.kind, dueOn: dueDate(input.date, task.offsetDays), responsible: input.organization ?? '' }, me!.id) }
          catch (error) { problem(error) }
        }
        notify(input.status === 'Borrador' ? 'Borrador guardado.' : eventId ? 'Cambios guardados.' : 'Jornada publicada.')
        await refresh()
        go(input.status === 'Borrador' ? '/mis-eventos/borradores' : '/evento/' + savedId)
      }} />
      break
    }
    case 'mis-eventos':
    case 'seguimiento': view = <MyEvents key={path} events={mine} enrolled={enrolledEvents} favorites={favorites} tracking={page === 'seguimiento'} canCreate={canCreate} initialTab={id === 'borradores' && canCreate ? 'Borrador' : 'Activo'} onCancel={item => changeEnrollment(item, false)} onDelete={async item => {
      try { await api.deleteEvent(item.id); await refresh(); notify('Borrador eliminado.') } catch (error) { problem(error) }
    }} />; break
    case 'comunidad': view = <Community key={path} targetPost={id} targetComment={subpage} posts={communityFeed?.path === path ? communityFeed.posts : null} me={me} stats={stats} projects={projects} reload={refreshPosts} notify={notify} />; break
    case 'revision': view = api.isOrg(me) ? <ReviewPage needs={needs} me={me} /> : forbidden('Esta sección es para instituciones y empresas'); break
    case 'admin': view = api.isAdmin(me) ? <AdminPanel notify={notify} needs={needs} onChanged={() => { void refresh(); void refreshExtras() }} /> : forbidden('Esta sección es solo para administradores'); break
    case 'reporte': view = <ReportPage key={id} folio={id ?? ''} signedIn={Boolean(me)} />; break
    case 'organizacion': view = <OrgPage key={id} orgId={id ?? ''} />; break
    case 'checkin': view = <CheckInPage eventId={id ?? ''} code={subpage ?? ''} me={me} />; break
    case 'constancias': { const target = (events ?? []).find(item => item.id === id); view = me && target ? <CertificatesPage event={target} me={me} notify={notify} /> : <div className="card panel"><h1>Jornada no encontrada</h1><a className="button outline mt-3" href="#/mis-eventos">Mis jornadas</a></div>; break }
    case 'indicadores': view = <IndicatorPage keyName={id ?? ''} stats={stats} />; break
    case 'verificar': view = <VerifyCertificate folio={id ?? ''} />; break
    case 'evento': if (event) {
      const enrolled = lists.enrolled.includes(event.id)
      view = <Detail key={path} event={event} events={published} project={projects.find(item => item.id === event.projectId)} me={me} enrolled={enrolled} impact={subpage === 'impacto'} favorite={lists.favorites.includes(event.id)} notify={notify}
        onFavorite={async () => {
          if (!me) { go('/acceso/' + event.id); return }
          try { await api.setFavorite(event.id, me.id, !lists.favorites.includes(event.id)); await refreshLists(me.id) } catch (error) { problem(error) }
        }}
        onEnroll={extra => changeEnrollment(event, !enrolled, extra)}
        onFinish={async () => { try { await api.finishEvent(event.id); await refresh(); notify('Jornada finalizada.') } catch (error) { problem(error) } }} />
      break
    }
    // eslint-disable-next-line no-fallthrough
    default: view = <div className="card panel"><h1>Página no disponible</h1><a className="button outline mt-4" href="#/eventos">Explorar jornadas</a></div>
  }
  if (page === 'evento' && !event && !loadingData && load !== 'error') view = <div className="card panel"><h1>Jornada no encontrada</h1><p className="my-3">Puede que se haya eliminado o que aún no esté publicada.</p><a className="button outline" href="#/eventos">Explorar jornadas</a></div>

  return <><Shell page={page} me={me} noticeCount={reminders.length + (activity?.filter(item => item.created_at > seenActivity).length ?? 0)} onExit={signOut}>
    {!configured && <p className="notice error" role="alert">Falta configurar Supabase: define NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en el archivo .env.</p>}
    {inlineMessages}
    <Suspense fallback={<Loading />}>{view}</Suspense>
  </Shell></>
}

if (import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js')
    .catch(error => console.warn('No se pudo registrar la PWA.', error))
}

createRoot(document.getElementById('root')!).render(<AuthProvider><App /></AuthProvider>)
