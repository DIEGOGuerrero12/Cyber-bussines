import { PushSettings } from './PushSettings'
import { disablePush, pushConfigured, registerWorker } from './lib/push'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BarChart3, Bell, CalendarDays, House, Leaf, LogOut, Map, Menu, MessageSquare, Plus, X } from 'lucide-react'
import { AuthProvider, useAuth } from './auth'
import { AuthScreen } from './AuthScreens'
import { Community, CreateEvent, Dashboard, Detail, Explore, Landing, MyEvents } from './Screens'
import { Brand, Loading, Toasts, go, linkToEvent } from './ui'
import type { Toast } from './ui'
import { today } from './data'
import type { Event } from './data'
import { configured } from './lib/supabase'
import * as api from './lib/api'
import type { Post, Profile, Stats } from './lib/api'
import './styles.css'

const navItems = [
  ['resumen', 'Resumen', House], ['eventos', 'Explorar eventos', CalendarDays], ['mapa', 'Mapa ambiental', Map],
  ['crear', 'Crear evento', Plus], ['mis-eventos', 'Mis eventos', Leaf], ['seguimiento', 'Seguimiento', BarChart3], ['comunidad', 'Comunidad', MessageSquare],
] as const
const protectedPages = ['resumen', 'crear', 'mis-eventos', 'seguimiento']
const authPages = ['acceso', 'registro', 'recuperar']

function Redirect({ to }: { to: string }) {
  useEffect(() => { go(to) }, [to])
  return <Loading text="Redirigiendo…" />
}

function Shell({ page, me, reminders, onExit, children }: { page: string; me: Profile | null; reminders: Event[]; onExit: () => void; children: ReactNode }) {
  const [menu, setMenu] = useState(false)
  const [notifications, setNotifications] = useState(false)
  const canCreate = me?.role === 'Empresa' || me?.role === 'Institución'
  const create = me ? '#/crear' : '#/acceso/crear'
  const title = page === 'evento' ? 'Detalle del evento' : navItems.find(([id]) => id === page)?.[1] ?? 'Yoltlalli'
  return <div className="app-shell"><aside className={'sidebar ' + (menu ? 'open' : '')}><Brand /><nav aria-label="Navegación del panel">{navItems.filter(([id]) => (id !== 'crear' || canCreate || !me) && (me || !['resumen', 'mis-eventos', 'seguimiento'].includes(id))).map(([id, label, Icon]) =>
    <a key={id} href={id === 'crear' ? create : '#/' + id} aria-current={id === page ? 'page' : undefined} onClick={() => setMenu(false)}><Icon size={18} />{label}</a>
  )}</nav><div className="sidebar-bottom">{me && <div className="icon-line"><span className="avatar">{me.name.slice(0, 1).toUpperCase()}</span><div><strong>{me.name}</strong><small>{me.role}</small></div></div>}<a href="#/">Volver al sitio público</a>{me && <button className="icon-line" onClick={onExit}><LogOut size={15} />Cerrar sesión</button>}</div></aside>
    {menu && <button className="scrim" aria-label="Cerrar menú" onClick={() => setMenu(false)} />}
    <div className="app-main"><header className="app-header"><div className="flex items-center gap-3"><button className="button outline menu-button" aria-label={menu ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X size={20} /> : <Menu size={20} />}</button><div><small>Yoltlalli Hidalgo</small><strong>{title}</strong></div></div>
      <div className="header-actions">{me ? <span className="profile-label">{me.role}</span> : <><a className="login-link" href="#/acceso">Iniciar sesión</a><a className="button outline" href="#/registro">Registrarme</a></>}
        {me && <button className="button outline bell" aria-label={'Notificaciones' + (reminders.length ? ` (${reminders.length})` : '')} aria-expanded={notifications} onClick={() => setNotifications(!notifications)}><Bell size={18} />{reminders.length > 0 && <i className="bell-dot" />}</button>}
        {(canCreate || !me) && <a className="button primary header-create" href={create}><Plus size={17} />Crear evento</a>}
        {notifications && <div className="card notification" aria-label="Notificaciones">{reminders.length ? <><strong>Próximos 7 días</strong>{reminders.map(item => <a key={item.id} href={linkToEvent(item)} onClick={() => setNotifications(false)}>{item.title} · {item.date}</a>)}</> : 'No tienes notificaciones nuevas.'}{me && <PushSettings key={me.id} userId={me.id} />}</div>}</div></header>
      <main className="app-content">{children}</main></div>
  </div>
}

function App() {
  const auth = useAuth()
  const me = auth.profile
  const [path, setPath] = useState(() => location.hash.slice(1) || '/')
  const [events, setEvents] = useState<Event[] | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [lists, setLists] = useState<{ enrolled: string[]; favorites: string[] }>({ enrolled: [], favorites: [] })
  const [posts, setPosts] = useState<Post[] | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [, page, id, subpage] = path.split('/')
  const canCreate = me?.role === 'Empresa' || me?.role === 'Institución'

  const notify = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    const toastId = Date.now() + Math.random()
    setToasts(previous => [...previous.slice(-2), { id: toastId, text, kind }])
    setTimeout(() => setToasts(previous => previous.filter(item => item.id !== toastId)), kind === 'error' ? 7000 : 3500)
  }, [])
  const dismiss = (toastId: number) => setToasts(previous => previous.filter(item => item.id !== toastId))
  const problem = (error: unknown) => notify(error instanceof Error ? error.message : 'Ocurrió un error inesperado.', 'error')

  const refresh = useCallback(async () => {
    try { const [list, summary] = await Promise.all([api.loadEvents(), api.loadStats()]); setEvents(list); setStats(summary) }
    catch (error) { setEvents(previous => previous ?? []); notify(error instanceof Error ? error.message : 'No se pudieron cargar los eventos.', 'error') }
  }, [notify])
  const refreshLists = useCallback(async (userId?: string) => {
    if (!userId) { setLists({ enrolled: [], favorites: [] }); return }
    try { setLists(await api.loadMyLists(userId)) } catch (error) { notify(error instanceof Error ? error.message : 'No se pudieron cargar tus inscripciones.', 'error') }
  }, [notify])
  const refreshPosts = useCallback(async () => {
    try { setPosts(await api.loadPosts(me?.id)) } catch (error) { setPosts(previous => previous ?? []); notify(error instanceof Error ? error.message : 'No se pudo cargar la comunidad.', 'error') }
  }, [me?.id, notify])

  useEffect(() => { if (configured) void refresh(); else setEvents([]) }, [refresh, me?.id])
  useEffect(() => { void refreshLists(me?.id) }, [refreshLists, me?.id])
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
  const reminders = useMemo(() => {
    const limit = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)
    return published.filter(event => lists.enrolled.includes(event.id) && event.status === 'Activo' && event.date >= today() && event.date <= limit)
  }, [published, lists.enrolled])

  const withToasts = (view: ReactNode) => <>{view}<Toasts items={toasts} dismiss={dismiss} /></>

  if (auth.recovery) return withToasts(<AuthScreen mode="reset" next="" creating={false} />)
  if (!page || page === 'inicio') return withToasts(<Landing events={upcoming} stats={stats} signedIn={Boolean(me)} canCreate={canCreate} />)

  if (authPages.includes(page)) {
    if (me) {
      const destination = published.find(item => item.id === id)
      return <Redirect to={destination ? '/evento/' + destination.id : id === 'crear' && canCreate ? '/crear' : '/resumen'} />
    }
    if (auth.loading) return <Loading />
    return withToasts(<AuthScreen key={path} mode={page === 'registro' ? 'signup' : page === 'recuperar' ? 'forgot' : 'login'} next={id ?? ''} creating={id === 'crear'} />)
  }

  if (protectedPages.includes(page)) {
    if (auth.loading) return <Loading />
    if (!me) return <Redirect to={page === 'crear' ? '/acceso/crear' : '/acceso'} />
  }

  const loadingData = events === null
  const event = (events ?? []).find(item => item.id === id)
  let view: ReactNode
  if (loadingData && ['resumen', 'eventos', 'mapa', 'mis-eventos', 'seguimiento', 'evento', 'crear'].includes(page)) view = <Loading text="Cargando eventos…" />
  else switch (page) {
    case 'resumen': view = me && <Dashboard mine={mine} active={upcoming} me={me} />; break
    case 'eventos':
    case 'mapa': view = <Explore key={page} events={published} map={page === 'mapa'} />; break
    case 'crear': {
      const editing = (events ?? []).find(item => item.id === id && item.organizerId === me?.id && item.status !== 'Finalizado')
      if (!canCreate) { view = <div className="card panel"><h1>Solo empresas e instituciones</h1><p className="my-3">Tu cuenta es de tipo {me?.role.toLowerCase()}. Para convocar eventos, crea una cuenta de empresa o institución.</p><a className="button outline" href="#/eventos">Explorar eventos</a></div>; break }
      if (id && !editing) { view = <div className="card panel"><h1>No puedes editar este evento</h1><a className="button outline mt-4" href="#/mis-eventos">Ir a mis eventos</a></div>; break }
      view = <CreateEvent key={id ?? 'nuevo'} existing={editing} organization={me?.organization ?? ''} onSave={async (input, cover, eventId) => {
        const image = cover ? await api.uploadCover(cover, me!.id) : input.image
        const savedId = await api.saveEvent({ ...input, image }, me!.id, eventId)
        await refresh()
        notify(input.status === 'Borrador' ? 'Borrador guardado.' : eventId ? 'Cambios guardados.' : 'Evento publicado.')
        go(input.status === 'Borrador' ? '/mis-eventos/borradores' : '/evento/' + savedId)
      }} />
      break
    }
    case 'mis-eventos':
    case 'seguimiento': view = <MyEvents key={path} events={mine} favorites={favorites} tracking={page === 'seguimiento'} canCreate={canCreate} initialTab={id === 'borradores' && canCreate ? 'Borrador' : 'Activo'} onDelete={async item => {
      if (!window.confirm(`¿Eliminar el borrador «${item.title}»? No se puede deshacer.`)) return
      try { await api.deleteEvent(item.id); await refresh(); notify('Borrador eliminado.') } catch (error) { problem(error) }
    }} />; break
    case 'comunidad': view = <Community posts={posts} me={me} stats={stats} reload={refreshPosts} notify={notify} />; break
    case 'evento': if (event) {
      const enrolled = lists.enrolled.includes(event.id)
      view = <Detail key={path} event={event} events={published} me={me} enrolled={enrolled} impact={subpage === 'impacto'} favorite={lists.favorites.includes(event.id)} notify={notify}
        onFavorite={async () => {
          if (!me) { go('/acceso/' + event.id); return }
          try { await api.setFavorite(event.id, me.id, !lists.favorites.includes(event.id)); await refreshLists(me.id) } catch (error) { problem(error) }
        }}
        onEnroll={async () => {
          if (!me) { go('/acceso/' + event.id); return }
          try { await api.setEnrollment(event.id, me.id, !enrolled); await Promise.all([refresh(), refreshLists(me.id)]); notify(enrolled ? 'Cancelaste tu inscripción.' : '¡Listo! Quedaste inscrito al evento.') } catch (error) { problem(error); void refresh() }
        }}
        onResults={async (results, finish) => {
          try { await api.saveResults(event.id, results, finish); await refresh(); notify(finish ? 'Evento finalizado.' : 'Resultados guardados.') } catch (error) { problem(error) }
        }} />
      break
    }
    // eslint-disable-next-line no-fallthrough
    default: view = <div className="card panel"><h1>Página no disponible</h1><a className="button outline mt-4" href="#/eventos">Explorar eventos</a></div>
  }
  if (page === 'evento' && !event && !loadingData) view = <div className="card panel"><h1>Evento no encontrado</h1><p className="my-3">Puede que se haya eliminado o que aún no esté publicado.</p><a className="button outline" href="#/eventos">Explorar eventos</a></div>

  return <><Shell page={page} me={me} reminders={reminders} onExit={async () => { if (me && pushConfigured) await disablePush(me.id).catch(problem); await auth.signOut(); go('/') }}>
    {!configured && <p className="notice error" role="alert">Falta configurar Supabase: define NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en el archivo .env.</p>}
    {view}
  </Shell><Toasts items={toasts} dismiss={dismiss} /></>
}

void registerWorker()?.catch(error => console.warn('No se pudo registrar la PWA.', error))

createRoot(document.getElementById('root')!).render(<AuthProvider><App /></AuthProvider>)
