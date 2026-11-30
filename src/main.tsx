import { PushSettings } from './PushSettings'
import { disablePush, pushConfigured, registerWorker } from './lib/push'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BarChart3, Bell, CalendarDays, FolderKanban, House, Leaf, LogOut, Map, Menu, MessageSquare, Plus, ShieldCheck, X } from 'lucide-react'
import { AuthProvider, useAuth } from './auth'
import { AuthScreen } from './AuthScreens'
import { AdminPanel, IndicatorPage, VerifyCertificate } from './Admin'
import { CreateProject, ProjectPage, ProjectsList } from './Projects'
import { blankFilters, Community, CreateEvent, Dashboard, Detail, Explore, Landing, MyEvents } from './Screens'
import type { Filters, LoadState } from './Screens'
import { Brand, ErrorState, Loading, Toasts, go, linkToEvent } from './ui'
import type { Toast } from './ui'
import { today } from './data'
import type { Event } from './data'
import { configured } from './lib/supabase'
import * as api from './lib/api'
import type { CertificateRow, Measurement, Post, Project, Stats, Task } from './lib/api'
import { dueDate } from './eco/plan'
import type { Plan } from './eco/plan'
import './styles.css'

const navItems = [
  ['resumen', 'Resumen', House], ['eventos', 'Explorar jornadas', CalendarDays], ['mapa', 'Mapa ambiental', Map], ['proyectos', 'Proyectos', FolderKanban],
  ['crear', 'Crear jornada', Plus], ['mis-eventos', 'Mis jornadas', Leaf], ['seguimiento', 'Seguimiento', BarChart3], ['comunidad', 'Comunidad', MessageSquare], ['admin', 'Revisión', ShieldCheck],
] as const
const protectedPages = ['resumen', 'crear', 'mis-eventos', 'seguimiento', 'admin']
const authPages = ['acceso', 'registro', 'recuperar']
const titles: Record<string, string> = { evento: 'Detalle de la jornada', proyecto: 'Proyecto', indicadores: 'Indicador', verificar: 'Verificación' }

function Redirect({ to }: { to: string }) {
  useEffect(() => { go(to) }, [to])
  return <Loading text="Redirigiendo…" />
}

function Shell({ page, me, reminders, onExit, children }: { page: string; me: api.Profile | null; reminders: Event[]; onExit: () => void; children: ReactNode }) {
  const [menu, setMenu] = useState(false)
  const [notifications, setNotifications] = useState(false)
  const canCreate = api.isOrg(me)
  const create = me ? '#/crear' : '#/acceso/crear'
  const title = titles[page] ?? navItems.find(([id]) => id === page)?.[1] ?? 'Yoltlalli'
  const visible = navItems.filter(([id]) => {
    if (id === 'crear') return canCreate || !me
    if (id === 'admin') return api.isAdmin(me)
    if (['resumen', 'mis-eventos', 'seguimiento'].includes(id)) return Boolean(me) && !api.isAdmin(me)
    return true
  })
  return <div className="app-shell"><aside className={'sidebar ' + (menu ? 'open' : '')}><Brand /><nav aria-label="Navegación del panel">{visible.map(([id, label, Icon]) =>
    <a key={id} href={id === 'crear' ? create : '#/' + id} aria-current={id === page ? 'page' : undefined} onClick={() => setMenu(false)}><Icon size={18} />{label}</a>
  )}</nav><div className="sidebar-bottom">{me && <div className="icon-line"><span className="avatar">{me.name.slice(0, 1).toUpperCase()}</span><div><strong>{me.name}</strong><small>{me.role}</small></div></div>}<a href="#/">Volver al sitio público</a>{me && <button className="icon-line" onClick={onExit}><LogOut size={15} />Cerrar sesión</button>}</div></aside>
    {menu && <button className="scrim" aria-label="Cerrar menú" onClick={() => setMenu(false)} />}
    <div className="app-main"><header className="app-header"><div className="flex items-center gap-3"><button className="button outline menu-button" aria-label={menu ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X size={20} /> : <Menu size={20} />}</button><div><small>Yoltlalli Hidalgo</small><strong>{title}</strong></div></div>
      <div className="header-actions">{me ? <span className="profile-label">{me.role}</span> : <><a className="login-link" href="#/acceso">Iniciar sesión</a><a className="button outline" href="#/registro">Registrarme</a></>}
        {me && <button className="button outline bell" aria-label={'Notificaciones' + (reminders.length ? ` (${reminders.length})` : '')} aria-expanded={notifications} onClick={() => setNotifications(!notifications)}><Bell size={18} />{reminders.length > 0 && <i className="bell-dot" />}</button>}
        {(canCreate || !me) && <a className="button primary header-create" href={create}><Plus size={17} />Crear jornada</a>}
        {notifications && <div className="card notification" aria-label="Notificaciones">{reminders.length ? <><strong>Próximos 7 días</strong>{reminders.map(item => <a key={item.id} href={linkToEvent(item)} onClick={() => setNotifications(false)}>{item.title} · {item.date}</a>)}</> : 'No tienes notificaciones nuevas.'}{me && <PushSettings key={me.id} userId={me.id} />}</div>}</div></header>
      <main className="app-content">{children}</main></div>
  </div>
}

function App() {
  const auth = useAuth()
  const me = auth.profile
  const [path, setPath] = useState(() => location.hash.slice(1) || '/')
  const [events, setEvents] = useState<Event[] | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [load, setLoad] = useState<LoadState>('loading')
  const [lists, setLists] = useState<{ enrolled: string[]; favorites: string[] }>({ enrolled: [], favorites: [] })
  const [posts, setPosts] = useState<Post[] | null>(null)
  const [returned, setReturned] = useState<Measurement[]>([])
  const [certificates, setCertificates] = useState<CertificateRow[]>([])
  const [adminPending, setAdminPending] = useState(0)
  const [filters, setFilters] = useState<Filters>(blankFilters)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [, page, id, subpage] = path.split('/')
  const canCreate = api.isOrg(me)

  const notify = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    const toastId = Date.now() + Math.random()
    setToasts(previous => [...previous.slice(-2), { id: toastId, text, kind }])
    setTimeout(() => setToasts(previous => previous.filter(item => item.id !== toastId)), kind === 'error' ? 7000 : 3500)
  }, [])
  const dismiss = (toastId: number) => setToasts(previous => previous.filter(item => item.id !== toastId))
  const problem = (error: unknown) => notify(error instanceof Error ? error.message : 'Ocurrió un error inesperado.', 'error')

  const refresh = useCallback(async () => {
    try {
      const [list, summary, projectList, openTasks] = await Promise.all([api.loadEvents(), api.loadStats(), api.loadProjects(), api.loadOpenTasks()])
      setEvents(list); setStats(summary); setProjects(projectList); setTasks(openTasks); setLoad('ok')
    } catch (error) { setLoad(previous => events === null || previous !== 'ok' ? 'error' : previous); notify(error instanceof Error ? error.message : 'No se pudieron cargar los datos.', 'error') }
  }, [notify]) // eslint-disable-line react-hooks/exhaustive-deps
  const retry = useCallback(() => { setLoad('loading'); void refresh() }, [refresh])
  const refreshLists = useCallback(async (userId?: string) => {
    if (!userId) { setLists({ enrolled: [], favorites: [] }); return }
    try { setLists(await api.loadMyLists(userId)) } catch (error) { notify(error instanceof Error ? error.message : 'No se pudieron cargar tus inscripciones.', 'error') }
  }, [notify])
  const refreshPosts = useCallback(async () => {
    try { setPosts(await api.loadPosts(me?.id)) } catch (error) { setPosts(previous => previous ?? []); notify(error instanceof Error ? error.message : 'No se pudo cargar la comunidad.', 'error') }
  }, [me?.id, notify])
  const refreshExtras = useCallback(async () => {
    if (!me) { setReturned([]); setCertificates([]); setAdminPending(0); return }
    try {
      if (api.isOrg(me)) setReturned(await api.loadReturnedMeasurements())
      else if (api.isAdmin(me)) { const queue = await api.loadAdminQueue(); setAdminPending(queue.orgs.length + queue.measurements.length) }
      else setCertificates(await api.loadMyCertificates(me.id))
    } catch { /* paneles opcionales: no bloquean la app */ }
  }, [me])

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
  const favorites = useMemo(() => published.filter(event => lists.favorites.includes(event.id)), [published, lists.favorites])
  const myProjects = useMemo(() => projects.filter(project => project.ownerId === me?.id), [projects, me?.id])
  const reminders = useMemo(() => {
    const limit = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)
    return published.filter(event => lists.enrolled.includes(event.id) && event.status === 'Activo' && event.date >= today() && event.date <= limit)
  }, [published, lists.enrolled])

  const withToasts = (view: ReactNode) => <>{view}<Toasts items={toasts} dismiss={dismiss} /></>

  if (auth.recovery) return withToasts(<AuthScreen mode="reset" next="" creating={false} />)
  if (!page || page === 'inicio') return withToasts(<Landing events={upcoming} stats={stats} state={load} retry={retry} signedIn={Boolean(me)} canCreate={canCreate} />)

  if (authPages.includes(page)) {
    if (me) {
      const destination = published.find(item => item.id === id)
      return <Redirect to={destination ? '/evento/' + destination.id : id === 'crear' && canCreate ? '/crear' : '/resumen'} />
    }
    if (auth.loading) return <Loading />
    return withToasts(<AuthScreen key={path} mode={page === 'registro' ? 'signup' : page === 'recuperar' ? 'forgot' : 'login'} next={id ?? ''} creating={id === 'crear'} />)
  }

  if (protectedPages.includes(page) || (page === 'proyecto' && id === 'nuevo')) {
    if (auth.loading) return <Loading />
    if (!me) return <Redirect to={page === 'crear' ? '/acceso/crear' : '/acceso'} />
  }

  const dataPages = ['resumen', 'eventos', 'mapa', 'mis-eventos', 'seguimiento', 'evento', 'crear', 'proyectos', 'proyecto']
  const loadingData = events === null && load !== 'error'
  const event = (events ?? []).find(item => item.id === id)
  const forbidden = (text: string) => <div className="card panel"><h1>{text}</h1><a className="button outline mt-4" href="#/resumen">Ir a mi espacio</a></div>
  let view: ReactNode
  if (dataPages.includes(page) && load === 'error' && events === null) view = <ErrorState text="No pudimos cargar los datos. Revisa tu conexión e inténtalo de nuevo." retry={retry} />
  else if (dataPages.includes(page) && loadingData) view = <Loading text="Cargando…" />
  else switch (page) {
    case 'resumen': view = me && <Dashboard me={me} mine={mine} published={published} projects={projects} tasks={tasks} returned={returned} certificates={certificates} adminPending={adminPending} />; break
    case 'eventos':
    case 'mapa': view = <Explore key={page} events={published} projects={projects} map={page === 'mapa'} filters={filters} setFilters={setFilters} enrolled={lists.enrolled} />; break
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
        await refresh()
        notify(input.status === 'Borrador' ? 'Borrador guardado.' : eventId ? 'Cambios guardados.' : 'Jornada publicada.')
        go(input.status === 'Borrador' ? '/mis-eventos/borradores' : '/evento/' + savedId)
      }} />
      break
    }
    case 'mis-eventos':
    case 'seguimiento': view = <MyEvents key={path} events={mine} favorites={favorites} tracking={page === 'seguimiento'} canCreate={canCreate} initialTab={id === 'borradores' && canCreate ? 'Borrador' : 'Activo'} onDelete={async item => {
      if (!window.confirm(`¿Eliminar el borrador «${item.title}»? No se puede deshacer.`)) return
      try { await api.deleteEvent(item.id); await refresh(); notify('Borrador eliminado.') } catch (error) { problem(error) }
    }} />; break
    case 'comunidad': view = <Community posts={posts} me={me} stats={stats} projects={projects} reload={refreshPosts} notify={notify} />; break
    case 'admin': view = api.isAdmin(me) ? <AdminPanel notify={notify} onChanged={() => { void refresh(); void refreshExtras() }} /> : forbidden('Esta sección es solo para administradores'); break
    case 'indicadores': view = <IndicatorPage keyName={id ?? ''} stats={stats} />; break
    case 'verificar': view = <VerifyCertificate folio={id ?? ''} />; break
    case 'evento': if (event) {
      const enrolled = lists.enrolled.includes(event.id)
      view = <Detail key={path} event={event} events={published} project={projects.find(item => item.id === event.projectId)} me={me} enrolled={enrolled} impact={subpage === 'impacto'} favorite={lists.favorites.includes(event.id)} notify={notify}
        onFavorite={async () => {
          if (!me) { go('/acceso/' + event.id); return }
          try { await api.setFavorite(event.id, me.id, !lists.favorites.includes(event.id)); await refreshLists(me.id) } catch (error) { problem(error) }
        }}
        onEnroll={async () => {
          if (!me) { go('/acceso/' + event.id); return }
          try { await api.setEnrollment(event.id, me.id, !enrolled); await Promise.all([refresh(), refreshLists(me.id)]); notify(enrolled ? 'Cancelaste tu inscripción. Tu lugar quedó libre.' : '¡Listo! Tu lugar está confirmado.') } catch (error) { problem(error); void refresh() }
        }}
        onFinish={async () => { try { await api.finishEvent(event.id); await refresh(); notify('Jornada finalizada.') } catch (error) { problem(error) } }} />
      break
    }
    // eslint-disable-next-line no-fallthrough
    default: view = <div className="card panel"><h1>Página no disponible</h1><a className="button outline mt-4" href="#/eventos">Explorar jornadas</a></div>
  }
  if (page === 'evento' && !event && !loadingData && load !== 'error') view = <div className="card panel"><h1>Jornada no encontrada</h1><p className="my-3">Puede que se haya eliminado o que aún no esté publicada.</p><a className="button outline" href="#/eventos">Explorar jornadas</a></div>

  return <><Shell page={page} me={me} reminders={reminders} onExit={async () => { if (me && pushConfigured) await disablePush(me.id).catch(problem); await auth.signOut(); go('/') }}>
    {!configured && <p className="notice error" role="alert">Falta configurar Supabase: define NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en el archivo .env.</p>}
    {view}
  </Shell><Toasts items={toasts} dismiss={dismiss} /></>
}

void registerWorker()?.catch(error => console.warn('No se pudo registrar la PWA.', error))

createRoot(document.getElementById('root')!).render(<AuthProvider><App /></AuthProvider>)
