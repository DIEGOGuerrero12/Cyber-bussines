import { PushSettings } from './PushSettings'
import { disablePush, pushConfigured, registerWorker } from './lib/push'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BarChart3, Bell, CalendarDays, House, Leaf, LogOut, Map, MessageSquare, Plus, UserRound } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { AuthProvider, useAuth } from './auth'
import { AuthScreen } from './AuthScreens'
import { Community, CreateEvent, Dashboard, Detail, Explore, Landing, MyEvents } from './Screens'
import { Brand, Loading, Toasts, go, linkToEvent, timeAgo } from './ui'
import type { Toast } from './ui'
import { today } from './data'
import type { Event } from './data'
import { configured } from './lib/supabase'
import * as api from './lib/api'
import type { CommunityActivity, Post, Profile, Stats } from './lib/api'
import './styles.css'

const navItems = [
  ['resumen', 'Resumen', House], ['eventos', 'Explorar eventos', CalendarDays], ['mapa', 'Mapa ambiental', Map],
  ['crear', 'Crear evento', Plus], ['mis-eventos', 'Mis eventos', Leaf], ['seguimiento', 'Seguimiento', BarChart3], ['comunidad', 'Comunidad', MessageSquare],
] as const
const protectedPages = ['resumen', 'crear', 'mis-eventos', 'seguimiento', 'avisos', 'cuenta']
const authPages = ['acceso', 'registro', 'recuperar']

function Redirect({ to }: { to: string }) {
  useEffect(() => { go(to) }, [to])
  return <Loading text="Redirigiendo…" />
}

function Shell({ page, me, noticeCount, onExit, children }: { page: string; me: Profile | null; noticeCount: number; onExit: () => void; children: ReactNode }) {
  const canCreate = me?.role === 'Empresa' || me?.role === 'Institución'
  const create = me ? '#/crear' : '#/acceso/crear'
  const title = page === 'evento' ? 'Detalle del evento' : page === 'avisos' ? 'Avisos' : page === 'cuenta' ? 'Mi cuenta' : navItems.find(([id]) => id === page)?.[1] ?? 'Yoltlalli'
  const mobileItems: [string, LucideIcon, string, boolean][] = [
    ['Inicio', House, me ? '#/resumen' : '#/', page === 'resumen'],
    ['Eventos', CalendarDays, '#/eventos', page === 'eventos' || page === 'evento'],
    ['Mapa', Map, '#/mapa', page === 'mapa'],
    me ? ['Avisos', Bell, '#/avisos', page === 'avisos'] : ['Comunidad', MessageSquare, '#/comunidad', page === 'comunidad'],
    ['Cuenta', UserRound, me ? '#/cuenta' : '#/acceso', ['cuenta', 'crear', 'mis-eventos', 'seguimiento'].includes(page) || Boolean(me && page === 'comunidad')],
  ] as const

  return <div className="app-shell">
    <aside className="sidebar"><Brand /><nav aria-label="Navegación del panel">{navItems.filter(([id]) => (id !== 'crear' || canCreate || !me) && (me || !['resumen', 'mis-eventos', 'seguimiento'].includes(id))).map(([id, label, Icon]) =>
      <a key={id} href={id === 'crear' ? create : '#/' + id} aria-current={id === page ? 'page' : undefined}><Icon size={18} />{label}</a>
    )}</nav><div className="sidebar-bottom">{me && <div className="icon-line"><span className="avatar">{me.name.slice(0, 1).toUpperCase()}</span><div><strong>{me.name}</strong><small>{me.role}</small></div></div>}<a href="#/">Volver al sitio público</a>{me && <button className="icon-line" onClick={onExit}><LogOut size={15} />Cerrar sesión</button>}</div></aside>
    <div className="app-main"><header className="app-header">
      <div><small>Yoltlalli Hidalgo</small><strong>{title}</strong></div>
      <div className="header-actions">{me ? <span className="profile-label">{me.role}</span> : <><a className="login-link" href="#/acceso">Iniciar sesión</a><a className="button outline" href="#/registro">Registrarme</a></>}
        {me && <a className="button outline bell desktop-bell" href="#/avisos" aria-label={'Avisos' + (noticeCount ? ` (${noticeCount})` : '')} aria-current={page === 'avisos' ? 'page' : undefined}><Bell size={18} />{noticeCount > 0 && <i className="bell-dot" />}</a>}
        {(canCreate || !me) && <a className="button primary header-create" href={create}><Plus size={17} />Crear evento</a>}
      </div>
    </header><main className="app-content">{children}</main></div>
    <nav className="mobile-tabs" aria-label="Navegación principal">
      {mobileItems.map(([label, Icon, href, current]) => <a key={label} href={href} aria-current={current ? 'page' : undefined} aria-label={label === 'Avisos' && noticeCount ? `Avisos (${noticeCount})` : undefined}>
        <span className="mobile-tab-icon"><Icon size={22} aria-hidden="true" />{label === 'Avisos' && noticeCount > 0 && <i className="bell-dot" />}</span><span>{label}</span>
      </a>)}
    </nav>
  </div>
}

const activityLabels = { post: 'Hay una publicación nueva en Comunidad.', comment: 'Alguien comentó tu publicación.', comment_like: 'A alguien le gustó tu comentario.' }

function Notices({ reminders, userId, activity, activityError }: { reminders: Event[]; userId: string; activity: CommunityActivity[] | null; activityError: boolean }) {
  return <section className="notice-page">
    <div className="section-heading"><div><h1>Avisos</h1><p>Consulta tus próximos eventos y activa los recordatorios del celular.</p></div></div>
    <div className="card panel"><h2>Próximos 7 días</h2>
      {reminders.length ? <ul className="notice-list">{reminders.map(event => <li key={event.id}><a href={linkToEvent(event)} className="icon-line"><CalendarDays size={18} /><span><strong>{event.title}</strong><small>{event.date} · {event.time} h</small></span></a></li>)}</ul> : <p className="mt-3">No tienes inscripciones para los próximos siete días.</p>}
    </div>
    <div className="card panel mt-4"><h2>Actividad de la comunidad</h2>
      {activityError && <p className="mt-3" role="status">No se pudo cargar la actividad comunitaria.</p>}
      {!activityError && !activity && <Loading text="Cargando actividad…" />}
      {activity?.length ? <ul className="notice-list">{activity.map(item => <li key={item.id}><a className="icon-line" href={'#/comunidad/' + item.post_id + (item.comment_id ? '/' + item.comment_id : '')}><MessageSquare size={18} /><span><strong>{activityLabels[item.kind]}</strong><small>{timeAgo(item.created_at)}</small></span></a></li>)}</ul> : activity && !activityError && <p className="mt-3">Aún no hay actividad nueva.</p>}
    </div>
    <div className="card panel mt-4"><h2>Notificaciones push</h2><p className="mt-2">Los avisos de eventos y comunidad aparecen en las notificaciones del celular, incluso con Yoltlalli cerrada. Toca un aviso para abrir el evento o la publicación.</p><PushSettings key={userId} userId={userId} /></div>
  </section>
}

function Account({ me, canCreate, onExit }: { me: Profile; canCreate: boolean; onExit: () => void }) {
  return <section className="card panel notice-page">
    <div className="icon-line"><span className="avatar">{me.name.slice(0, 1).toUpperCase()}</span><div><h1>{me.name}</h1><p>{me.role}</p></div></div>
    <nav className="account-links" aria-label="Opciones de cuenta">
      <a className="button outline" href="#/mis-eventos"><Leaf size={18} />Mis eventos</a>
      <a className="button outline" href="#/seguimiento"><BarChart3 size={18} />Seguimiento</a>
      {canCreate && <a className="button outline" href="#/crear"><Plus size={18} />Crear evento</a>}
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
  const currentPath = useRef(path)
  currentPath.current = path
  const [events, setEvents] = useState<Event[] | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [lists, setLists] = useState<{ enrolled: string[]; favorites: string[] }>({ enrolled: [], favorites: [] })
  const [activity, setActivity] = useState<CommunityActivity[] | null>(null)
  const [activityError, setActivityError] = useState(false)
  const [seenActivity, setSeenActivity] = useState('')
  const [communityFeed, setCommunityFeed] = useState<{ path: string; posts: Post[] } | null>(null)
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
    try {
      const posts = await api.loadPosts(me?.id, id)
      if (currentPath.current === path) setCommunityFeed({ path, posts })
    } catch (error) {
      if (currentPath.current !== path) return
      setCommunityFeed(previous => previous?.path === path ? previous : { path, posts: [] })
      notify(error instanceof Error ? error.message : 'No se pudo cargar la comunidad.', 'error')
    }
  }, [me?.id, id, path, notify])
  useEffect(() => {
    setActivity(null)
    setActivityError(false)
    setSeenActivity('')
    if (!me?.id) return
    const seenKey = 'yoltlalli-seen-activity-' + me.id
    try { setSeenActivity(localStorage.getItem(seenKey) ?? '') } catch { /* Storage may be unavailable. */ }
    let current = true
    async function load() {
      try {
        const items = await api.loadCommunityActivity()
        if (current) { setActivity(items); setActivityError(false) }
      } catch { if (current) setActivityError(true) }
    }
    void load()
    const timer = window.setInterval(() => { if (!document.hidden) void load() }, 30_000)
    window.addEventListener('focus', load)
    return () => { current = false; window.clearInterval(timer); window.removeEventListener('focus', load) }
  }, [me?.id])

  useEffect(() => {
    if (page !== 'avisos' || !me?.id || !activity?.[0]) return
    setSeenActivity(activity[0].created_at)
    try { localStorage.setItem('yoltlalli-seen-activity-' + me.id, activity[0].created_at) } catch { /* Badge still updates in memory. */ }
  }, [page, me?.id, activity])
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
  async function signOut() {
    if (me && pushConfigured) await disablePush(me.id).catch(problem)
    await auth.signOut()
    go('/')
  }
  let view: ReactNode
  if (loadingData && ['resumen', 'eventos', 'mapa', 'mis-eventos', 'seguimiento', 'evento', 'crear'].includes(page)) view = <Loading text="Cargando eventos…" />
  else switch (page) {
    case 'avisos': view = me && <Notices reminders={reminders} userId={me.id} activity={activity} activityError={activityError} />; break
    case 'cuenta': view = me && <Account me={me} canCreate={canCreate} onExit={signOut} />; break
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
    case 'comunidad': view = <Community key={path} targetPost={id} targetComment={subpage} posts={communityFeed?.path === path ? communityFeed.posts : null} me={me} stats={stats} reload={refreshPosts} notify={notify} />; break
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

  return <><Shell page={page} me={me} noticeCount={reminders.length + (activity?.filter(item => item.created_at > seenActivity).length ?? 0)} onExit={signOut}>
    {!configured && <p className="notice error" role="alert">Falta configurar Supabase: define NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en el archivo .env.</p>}
    {view}
  </Shell><Toasts items={toasts} dismiss={dismiss} /></>
}

void registerWorker()?.catch(error => console.warn('No se pudo registrar la PWA.', error))

createRoot(document.getElementById('root')!).render(<AuthProvider><App /></AuthProvider>)
