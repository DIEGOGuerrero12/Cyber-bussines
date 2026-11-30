import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, ArrowRight, BarChart3, Bell, CalendarDays, Check, Heart, House, Leaf, Map, MapPin, Menu, MessageSquare, Plus, Search, Sparkles, Sprout, Trash2, Users, X } from 'lucide-react'
import { categories, dateParts, initialEvents, photo } from './data'
import type { Event } from './data'
import './styles.css'

type Role = 'Ciudadano' | 'Empresa' | 'Institución'
type Post = { id: string; name: string; meta: string; text: string; image?: string; likes: number; liked?: boolean; replies: string[] }
const roles: Role[] = ['Ciudadano', 'Empresa', 'Institución']
const demoPosts: Post[] = [
  { id: 'carlos', name: 'Carlos Mendoza', meta: 'Coordinador · Bosques de Hidalgo', text: 'Hoy concluimos el primer monitoreo en Napateco: 89% de supervivencia. Gracias a las 94 personas que hicieron posible esta jornada.', image: 'bosque', likes: 48, replies: [] },
  { id: 'ana', name: 'Ana Sofía Ramírez', meta: 'Voluntaria', text: '¿Alguien conoce viveros de la región que tengan aile mexicano disponible para esta temporada?', likes: 6, replies: [] },
]
const linkToEvent = (event: Event) => '#/evento/' + event.id

function useStored<T,>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try { return JSON.parse(localStorage.getItem('yoltlalli-' + key) ?? 'null') ?? initial }
    catch { return initial }
  })
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    try { localStorage.setItem('yoltlalli-' + key, JSON.stringify(value)); setFailed(false) }
    catch { setFailed(true) }
  }, [key, value])
  return [value, setValue, failed] as const
}

function Brand() {
  return <a href="#/" className="brand"><span><Leaf size={19} /></span><strong>Yoltlalli<small>HIDALGO</small></strong></a>
}

function Category({ name }: { name: string }) {
  return <span className={'badge category category-' + categories.indexOf(name)}>{name}</span>
}

function EventCard({ event, compact = false }: { event: Event; compact?: boolean }) {
  const [day, month] = dateParts(event.date)
  if (compact) return <a href={linkToEvent(event)} className="compact card">
    <img src={photo(event.image)} alt="" />
    <div><Category name={event.category} /><strong>{event.title}</strong><small>{event.town} · {day} {month}</small></div>
  </a>
  return <article className="event-card card">
    <div className="event-photo"><img src={photo(event.image)} alt="" /><Category name={event.category} /><time dateTime={event.date}><strong>{day}</strong>{month}</time></div>
    <div className="event-content">
      <h3>{event.title}</h3>
      <p className="icon-line muted"><MapPin size={15} />{event.town}</p>
      <div className="event-bottom"><span className="icon-line"><Users size={15} />{event.joined} inscritos</span><a href={linkToEvent(event)} className="icon-line">Ver detalles <ArrowRight size={15} /></a></div>
    </div>
  </article>
}

function Metrics({ items }: { items: { label: string; value: ReactNode; icon: typeof Leaf; note?: string }[] }) {
  return <div className="metrics">{items.map(({ label, value, icon: Icon, note }) =>
    <div className="metric card" key={label}><span className="tile-icon"><Icon size={19} /></span><div><small>{label}</small><strong>{value}</strong>{note && <small>{note}</small>}</div></div>
  )}</div>
}

function Landing({ events, canCreate }: { events: Event[]; canCreate: boolean }) {
  const create = canCreate ? '#/crear' : '#/acceso/crear'
  return <>
    <header className="public-header"><div className="wrap public-nav"><Brand /><nav aria-label="Navegación pública"><a href="#/eventos">Eventos</a><a href="#/inicio/impacto">Nuestro impacto</a><a href="#/inicio/como">Cómo funciona</a><a href="#/mapa">Mapa ambiental</a></nav><div className="flex items-center gap-3"><a href="#/acceso" className="login-link">Iniciar sesión</a><a className="button light" href={create}>Crear evento</a></div></div></header>
    <section className="hero"><div className="wrap"><span className="hero-tag"><span />Acciones locales, impacto que perdura</span><h1>Conectamos<br />personas que<br /><em>transforman</em><br />Hidalgo.</h1><p>Encuentra, organiza y mide acciones colectivas para recuperar nuestros bosques, ríos y espacios naturales.</p><div className="flex flex-wrap gap-3"><a className="button light" href="#/eventos"><Search size={17} />Explorar eventos</a><a className="button on-dark" href={create}><Plus size={17} />Crear evento</a></div></div></section>
    <div id="impacto" className="public-metrics"><div className="wrap"><Metrics items={[{ label: 'Árboles plantados', value: '12,480', icon: Sprout }, { label: 'Eventos realizados', value: '186', icon: CalendarDays }, { label: 'Voluntarios activos', value: '4,320', icon: Users }, { label: 'Áreas recuperadas', value: '38.5 ha', icon: Map }]} /></div></div>
    <section className="wrap landing-section"><div className="section-heading"><div><span className="eyebrow">Próximas acciones</span><h2>Participa cerca de ti</h2><p>Actividades que necesitan manos, ideas y compromiso.</p></div><a className="button outline" href="#/eventos">Ver todos los eventos <ArrowRight size={16} /></a></div><div className="event-grid">{events.slice(0, 3).map(event => <EventCard key={event.id} event={event} />)}</div></section>
    <section className="process" id="como"><div className="wrap landing-section"><div className="text-center"><span className="eyebrow">Un proceso simple</span><h2>Del interés a la acción</h2></div><div className="event-grid mt-9">{[
      { title: 'Descubre', icon: Map, text: 'Explora el mapa y encuentra causas ambientales en tu municipio.' },
      { title: 'Participa', icon: Users, text: 'Inscríbete, conoce las recomendaciones y coordina tu asistencia.' },
      { title: 'Genera impacto', icon: BarChart3, text: 'Documenta resultados y construye un historial ambiental verificable.' },
    ].map(({ title, icon: Icon, text }) => <article className="card process-card" key={title}><span className="tile-icon solid"><Icon size={20} /></span><h3>{title}</h3><p>{text}</p></article>)}</div></div></section>
    <footer><div className="wrap footer-grid"><div><Brand /><p>Una red de colaboración para conservar la riqueza natural de Hidalgo.</p></div><div><strong>Plataforma</strong><a href="#/eventos">Explorar eventos</a><a href="#/mapa">Mapa ambiental</a><a href="#/comunidad">Comunidad</a></div><div><strong>Contacto</strong><p>Tulancingo de Bravo, Hidalgo</p></div><small>© {new Date().getFullYear()} Yoltlalli Hidalgo.</small></div></footer>
  </>
}

function Access({ onEnter, creating }: { onEnter: (role: Role) => void; creating: boolean }) {
  const [role, setRole] = useState<Role>(creating ? 'Empresa' : 'Ciudadano')
  return <main className="access"><aside><Brand /><div><h2>Cada acción deja una huella.<br />Hagamos que sea verde.</h2><p>Únete a las personas y organizaciones que recuperan la riqueza natural de Hidalgo.</p></div><small>Yoltlalli Hidalgo · Red de acción ambiental</small></aside>
    <div className="access-main"><div className="access-form">
      <span className="eyebrow">Vista de demostración</span><h1>Inicia sesión</h1><p>Accede a tus eventos, avances y comunidad.</p>
      <div className="card p-4 my-6"><h3>Tipo de perfil</h3><p className="my-2">Las empresas e instituciones pueden crear eventos. Selecciona un perfil para probar el flujo.</p><div className="flex flex-wrap gap-2">{roles.map(item => <button key={item} type="button" className={'button flex-1 ' + (item === role ? 'selected' : 'outline')} aria-pressed={item === role} onClick={() => setRole(item)}>{item}</button>)}</div></div>
      <button type="button" className="button primary w-full" onClick={() => onEnter(role)}>Continuar como {role.toLowerCase()}</button>
      <a className="back-home icon-line" href="#/"><ArrowLeft size={16} />Volver al inicio</a>
    </div></div>
  </main>
}

const navItems = [
  ['resumen', 'Resumen', House], ['eventos', 'Explorar eventos', CalendarDays], ['mapa', 'Mapa ambiental', Map],
  ['crear', 'Crear evento', Plus], ['mis-eventos', 'Mis eventos', Leaf], ['seguimiento', 'Seguimiento', BarChart3], ['comunidad', 'Comunidad', MessageSquare],
] as const

function Shell({ page, role, onExit, children }: { page: string; role: Role | null; onExit: () => void; children: ReactNode }) {
  const [menu, setMenu] = useState(false)
  const [notifications, setNotifications] = useState(false)
  const create = role && role !== 'Ciudadano' ? '#/crear' : '#/acceso/crear'
  const title = page === 'evento' ? 'Detalle del evento' : navItems.find(([id]) => id === page)?.[1] ?? 'Yoltlalli'
  return <div className="app-shell"><aside className={'sidebar ' + (menu ? 'open' : '')}><Brand /><nav aria-label="Navegación del panel">{navItems.filter(([id]) => id !== 'crear' || role !== 'Ciudadano').map(([id, label, Icon]) =>
    <a key={id} href={id === 'crear' ? create : '#/' + id} aria-current={id === page ? 'page' : undefined} onClick={() => setMenu(false)}><Icon size={18} />{label}</a>
  )}</nav><div className="sidebar-bottom">{role && <div className="icon-line"><span className="avatar">{role.slice(0, 1)}</span><div><strong>Perfil de demostración</strong><small>{role}</small></div></div>}<a href="#/">Volver al sitio público</a>{role && <button onClick={onExit}>Cerrar sesión</button>}</div></aside>
    <div className="app-main"><header className="app-header"><div className="flex items-center gap-3"><button className="button outline menu-button" aria-label={menu ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X size={20} /> : <Menu size={20} />}</button><div><small>Yoltlalli Hidalgo</small><strong>{title}</strong></div></div><div className="header-actions">{role ? <span className="profile-label">{role}</span> : <a href="#/acceso">Iniciar sesión</a>}<button className="button outline bell" aria-label="Notificaciones" aria-expanded={notifications} onClick={() => setNotifications(!notifications)}><Bell size={18} /></button>{role !== 'Ciudadano' && <a className="button primary header-create" href={create}><Plus size={17} />Crear evento</a>}{notifications && <div className="card notification" role="status">No tienes notificaciones nuevas.</div>}</div></header>
    <main className="app-content">{children}</main></div>
  </div>
}

function Dashboard({ events, visible, role }: { events: Event[]; visible: Event[]; role: Role | null }) {
  const total = (field: 'plants' | 'area' | 'waste') => events.reduce((sum, event) => sum + event[field], 0)
  return <><div className="section-heading"><div><h1>Bienvenido a tu espacio ambiental</h1><p>Consulta tus eventos y los resultados ambientales registrados.</p></div><span className="badge">{role ?? 'Visitante'}</span></div>
    <Metrics items={[{ label: 'Plantas registradas', value: total('plants'), icon: Sprout, note: 'Datos de demostración' }, { label: 'Superficie registrada', value: total('area') + ' m²', icon: Map }, { label: 'Residuos registrados', value: total('waste') + ' kg', icon: Trash2 }, { label: 'Eventos activos', value: visible.length, icon: CalendarDays }]} />
    <div className="dashboard-grid mt-6"><section className="card panel"><div className="section-heading"><div><span className="eyebrow">Agenda</span><h2>Próximos eventos</h2></div><a href="#/eventos">Ver todos</a></div><div className="grid gap-3">{visible.slice(0, 2).map(event => <EventCard key={event.id} event={event} compact />)}</div></section>
    <section className="card panel community-callout"><span className="tile-icon"><Users size={19} /></span><h2>Conecta con tu comunidad</h2><p>Comparte experiencias y encuentra personas que cuidan el entorno de tu municipio.</p><a className="button light mt-6 w-full" href="#/comunidad">Explorar comunidad</a></section></div>
    <div className="event-grid mt-6">{[[Search, 'Explorar eventos', 'eventos'], [Map, 'Consultar el mapa', 'mapa'], [MessageSquare, 'Comunidad', 'comunidad']].map(([icon, title, url]) => { const Icon = icon as typeof Leaf; return <a className="card panel icon-line" href={'#/' + url} key={String(url)}><span className="tile-icon"><Icon size={18} /></span>{String(title)}<ArrowRight className="ml-auto" size={16} /></a> })}</div>
  </>
}

function Explore({ events, map }: { events: Event[]; map: boolean }) {
  const [query, setQuery] = useState('')
  const [town, setTown] = useState('')
  const [category, setCategory] = useState('')
  const [month, setMonth] = useState('')
  const [status, setStatus] = useState('')
  const [selected, setSelected] = useState('')
  const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  const filtered = events.filter(event => normalize(event.title + ' ' + event.town).includes(normalize(query.trim())) && (!town || town === event.town) && (!category || category === event.category) && (!month || month === event.date.slice(0, 7)) && (!status || status === event.status))
  const current = filtered.find(event => event.id === selected) ?? filtered[0]
  const towns = Array.from(new Set(events.map(event => event.town))).sort()
  const months = Array.from(new Set(events.map(event => event.date.slice(0, 7)))).sort()
  const filters = <div className="card filters"><label className="search"><Search size={17} /><input aria-label="Buscar eventos" placeholder="Buscar por nombre o ubicación…" value={query} onChange={e => setQuery(e.target.value)} /></label>
    <select aria-label="Municipio" value={town} onChange={e => setTown(e.target.value)}><option value="">Municipio</option>{towns.map(item => <option key={item}>{item}</option>)}</select>
    <select aria-label="Categoría" value={category} onChange={e => setCategory(e.target.value)}><option value="">Categoría</option>{categories.map(item => <option key={item}>{item}</option>)}</select>
    {!map && <><select aria-label="Fecha" value={month} onChange={e => setMonth(e.target.value)}><option value="">Fecha</option>{months.map(item => <option key={item} value={item}>{dateParts(item + '-01')[1]} {item.slice(0, 4)}</option>)}</select><select aria-label="Estado" value={status} onChange={e => setStatus(e.target.value)}><option value="">Estado</option><option>Activo</option><option>Finalizado</option></select></>}
    {(query || town || category || month || status) && <button className="button outline" onClick={() => { setQuery(''); setTown(''); setCategory(''); setMonth(''); setStatus('') }}>Limpiar</button>}
  </div>
  if (map) return <div className="map-layout"><section>{filters}<p className="results">{filtered.length} eventos en esta zona</p><div className="grid gap-3">{filtered.map(event => <EventCard key={event.id} event={event} compact />)}</div></section>
    <section className="map-board" aria-label="Mapa ilustrativo de Hidalgo"><div className="map-shape" /><span className="map-label">Hidalgo · Ubicaciones ilustrativas</span>{filtered.map((event, index) => <button key={event.id} type="button" className="map-pin" style={{ left: (24 + (index * 23) % 54) + '%', top: (30 + (index * 27) % 40) + '%' }} aria-label={event.title} aria-pressed={current?.id === event.id} onClick={() => setSelected(event.id)}>{event.category === 'Reforestación' ? <Sprout size={20} /> : event.category === 'Limpieza' ? <Trash2 size={19} /> : <Leaf size={19} />}</button>)}{current && <div className="map-popup card"><EventCard event={current} compact /><a className="button primary w-full" href={linkToEvent(current)}>Consultar detalles</a></div>}</section>
  </div>
  return <><div className="section-heading"><div><h1>Haz que tu tiempo cuente</h1><p>Encuentra acciones en Hidalgo y consulta sus resultados individuales.</p></div></div>{filters}<p className="results">{filtered.length} eventos disponibles</p><div className="event-grid">{filtered.map(event => <EventCard key={event.id} event={event} />)}</div>{!filtered.length && <p className="card panel">No encontramos eventos con esos filtros.</p>}</>
}

const steps = ['Información', 'Ubicación y fecha', 'Recursos y metas', 'Fotografías']
const blankDraft = { title: '', category: categories[0], organization: '', description: '', goal: '', town: '', location: '', date: '', time: '', capacity: '30', materials: '', image: '' }

function CreateEvent({ existing, onSave }: { existing?: Event; onSave: (event: Event) => void }) {
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState(() => existing ? { ...blankDraft, title: existing.title, category: existing.category, organization: existing.organization ?? '', description: existing.description ?? '', goal: existing.goal ?? '', town: existing.town, location: existing.location ?? '', date: existing.date, time: existing.time, capacity: String(existing.capacity), materials: existing.materials ?? '', image: existing.image } : blankDraft)
  const [error, setError] = useState('')
  const set = (key: keyof typeof blankDraft, value: string) => setDraft(previous => ({ ...previous, [key]: value }))
  function save(status: Event['status']) {
    if (!draft.title.trim() || status === 'Activo' && (!draft.town.trim() || !draft.date || !draft.time)) {
      setError('Completa el nombre, municipio, fecha y hora antes de publicar.')
      return
    }
    const image = draft.image || ['bosque', 'rio', 'humedal'][categories.indexOf(draft.category)]
    onSave({ ...draft, title: draft.title.trim(), town: draft.town.trim(), id: existing?.id ?? crypto.randomUUID(), capacity: Number(draft.capacity) || 30, image, status, area: 0, joined: 0, plants: 0, survivors: 0, waste: 0 })
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (step === steps.length - 1) save('Activo')
    else setStep(step + 1)
  }
  return <div className="wizard"><div className="section-heading"><div><span className="eyebrow">Nuevo proyecto</span><h1>Crear evento ambiental</h1><p>Comparte la información necesaria para convocar una acción segura y medible.</p></div></div>
    <ol className="steps card">{steps.map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined}><span>{index < step ? <Check size={14} /> : index + 1}</span>{label}</li>)}</ol>
    <form className="card wizard-form" onSubmit={submit}><h2>{steps[step]}</h2>
      {step === 0 && <div className="fields"><label className="wide">Nombre del evento<input value={draft.title} onChange={e => set('title', e.target.value)} required placeholder="Ej. Reforestación comunitaria La Lagunilla" /></label><label>Tipo de actividad<select value={draft.category} onChange={e => set('category', e.target.value)}>{categories.map(item => <option key={item}>{item}</option>)}</select></label><label>Organización responsable<input value={draft.organization} onChange={e => set('organization', e.target.value)} placeholder="Nombre de la organización" /></label><label className="wide">Descripción<textarea value={draft.description} onChange={e => set('description', e.target.value)} placeholder="Describe el propósito y las actividades del evento…" /></label><label className="wide">Objetivo ambiental<input value={draft.goal} onChange={e => set('goal', e.target.value)} placeholder="Ej. Recuperar una hectárea con árboles nativos" /></label></div>}
      {step === 1 && <div className="fields"><label>Municipio<input value={draft.town} onChange={e => set('town', e.target.value)} required /></label><label>Punto de reunión<input value={draft.location} onChange={e => set('location', e.target.value)} /></label><label>Fecha<input type="date" value={draft.date} onChange={e => set('date', e.target.value)} required /></label><label>Hora<input type="time" value={draft.time} onChange={e => set('time', e.target.value)} required /></label></div>}
      {step === 2 && <div className="fields"><label>Cupo máximo<input type="number" min="1" max="100000" value={draft.capacity} onChange={e => set('capacity', e.target.value)} required /></label><label className="wide">Materiales necesarios<textarea value={draft.materials} onChange={e => set('materials', e.target.value)} /></label></div>}
      {step === 3 && <div className="fields"><label className="wide">Foto de portada (opcional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => {
        const file = e.target.files?.[0]
        setError('')
        if (!file) return
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 750000) { setError('Elige un archivo JPG, PNG o WebP menor de 750 KB.'); e.target.value = ''; return }
        const reader = new FileReader()
        reader.onload = () => set('image', String(reader.result))
        reader.onerror = () => setError('No se pudo leer la imagen.')
        reader.readAsDataURL(file)
      }} /></label>{draft.image && <img className="upload-preview" src={photo(draft.image)} alt="Vista previa de la portada" />}</div>}
      {error && <p className="notice" role="alert">{error}</p>}
      <div className="wizard-actions"><button type="button" className="button outline" onClick={() => save('Borrador')}>Guardar borrador</button><div className="flex flex-wrap gap-2">{step > 0 && <button type="button" className="button outline" onClick={() => { setError(''); setStep(step - 1) }}>Atrás</button>}<button type="submit" className="button primary">{step === steps.length - 1 ? 'Publicar evento' : 'Continuar'}</button></div></div>
    </form>
  </div>
}

function MyEvents({ events, tracking, canCreate, initialStatus }: { events: Event[]; tracking: boolean; canCreate: boolean; initialStatus: Event['status'] }) {
  const [status, setStatus] = useState<Event['status']>(initialStatus)
  const filtered = events.filter(event => event.status === status)
  return <>{tracking && <div className="section-heading"><div><h1>Seguimiento por evento</h1><p>Consulta las revisiones y las evidencias ambientales desde el detalle de cada evento.</p></div></div>}
    <div className="flex flex-wrap gap-3 mb-6">{([['Activo', 'Eventos activos'], ['Finalizado', 'Historial de finalizados'], ...(canCreate && !tracking ? [['Borrador', 'Borradores']] : [])] as [Event['status'], string][]).map(([value, label]) => <button className={'button ' + (status === value ? 'primary' : 'outline')} key={value} onClick={() => setStatus(value)} aria-pressed={status === value}>{label}</button>)}</div>
    <div className="grid gap-4">{filtered.map(event => <article className="card event-row" key={event.id}><img src={photo(event.image)} alt="" /><div><h3>{event.title}</h3>{status !== 'Borrador' && <><p>{event.plants} plantas · {event.survivors} sobrevivientes · {event.area} m² · {event.waste} kg de residuos</p><small>Datos registrados · Verificación pendiente</small></>}</div><a href={status === 'Borrador' ? '#/crear/' + event.id : linkToEvent(event) + '/impacto'} className="button outline">{status === 'Borrador' ? 'Editar borrador' : 'Ver impacto e informes'}</a></article>)}{!filtered.length && <p className="card panel">No hay eventos en esta sección.</p>}</div>
  </>
}

function Detail({ event, events, enrolled, onEnroll, favorite, onFavorite, impact }: { event: Event; events: Event[]; enrolled: boolean; onEnroll: () => void; favorite: boolean; onFavorite: () => void; impact: boolean }) {
  const [tab, setTab] = useState('Resultados')
  const [copyStatus, setCopyStatus] = useState('')
  const [day, month] = dateParts(event.date)
  const capacity = Math.max(0, event.capacity - event.joined)
  useEffect(() => { if (impact) document.getElementById('impacto-evento')?.scrollIntoView() }, [impact])
  const data = [
    ['Plantas establecidas', event.plants, 'Dato registrado'],
    ['Superficie recuperada', event.area + ' m²', 'Dato registrado'],
    ['Residuos recolectados', event.waste + ' kg', 'Dato registrado'],
    ['Supervivencia', event.plants ? Math.round(event.survivors / event.plants * 100) + '%' : 'No aplica', event.survivors + ' sobrevivientes'],
    ['CO₂ potencial anual', 'Sin estimación', 'Requiere datos de especie y crecimiento'],
    ['Infiltración modelada', 'Sin estimación', 'Requiere datos del suelo y precipitación'],
  ]
  return <><div className="detail-nav"><a href="#/eventos" className="icon-line"><ArrowLeft size={16} />Volver a eventos</a><select aria-label="Cambiar evento" value={event.id} onChange={e => { location.hash = '/evento/' + e.target.value }}>{events.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></div>
    <div className="detail-hero" style={{ backgroundImage: 'linear-gradient(0deg,#092a20 0%,#092a2020 78%), url(' + photo(event.image) + ')' }}><Category name={event.category} /><h1>{event.title}</h1><div className="detail-meta"><span className="icon-line"><MapPin size={16} />{event.town}</span><span className="icon-line"><CalendarDays size={16} />{day} {month} · {event.time} h</span><span>{event.joined} participantes</span></div></div>
    <div className="detail-layout"><div className="grid gap-6">
      <section className="card panel"><h2>Sobre esta actividad</h2><p className="my-4">{event.description || 'Jornada comunitaria de ' + event.category.toLowerCase() + ' en ' + event.town + '. Consulta las recomendaciones y documenta los resultados con el equipo organizador.'}</p><div className="detail-tiles">{[
        ['Objetivo ambiental', event.goal || 'Recuperar espacios naturales mediante ' + event.category.toLowerCase() + '.'],
        ['Organiza', event.organization || 'Red ambiental comunitaria de Hidalgo'],
        ['Materiales necesarios', event.materials || 'Guantes, gorra, agua y calzado de campo.'],
        ['Recomendaciones', 'Usa protector solar y lleva un recipiente reutilizable.'],
      ].map(([label, content]) => <div className="soft-tile" key={label}><Leaf size={17} /><strong>{label}</strong><p>{content}</p></div>)}</div></section>
      <section className="card panel" id="impacto-evento"><h2>Impacto ambiental</h2><div className="flex flex-wrap gap-2 my-4">{['Resultados', 'Bitácora'].map(item => <button key={item} className={'button ' + (tab === item ? 'selected' : 'outline')} onClick={() => setTab(item)} aria-pressed={tab === item}>{item}</button>)}</div>
        {tab === 'Resultados' ? <><p className="notice">Datos registrados · Verificación pendiente.</p><div className="detail-tiles">{data.map(([label, value, note]) => <div className="soft-tile" key={label}><p>{label}</p><strong className="tile-value">{value}</strong><small>{note}</small></div>)}</div><details className="card p-4 mt-4"><summary>Metodología y límites de las estimaciones</summary><p className="mt-2">La supervivencia se calcula dividiendo el número de plantas sobrevivientes entre las plantas establecidas. El CO₂ y la infiltración requieren datos adicionales antes de mostrar una estimación.</p></details></> :
          <div className="detail-tiles">{[30, 90, 180].map(days => <div className="soft-tile" key={days}><strong>Revisión de {days} días</strong><p>Pendiente de evidencia</p></div>)}</div>}
      </section>
      <section className="card panel"><h2>Ubicación</h2><div className="map-board location-board my-4"><span className="tile-icon solid"><MapPin size={22} /></span></div><p>{event.town}, Hidalgo · {event.location || 'Ubicación ilustrativa'}</p></section>
      <section className="card panel"><h2>Avances y fotografías</h2><img className="evidence-photo mt-4" alt="Imagen de referencia de la actividad" src={photo(event.image)} /></section>
    </div>
    <aside className="card panel capacity"><small>Cupo disponible</small><div className="flex items-end justify-between gap-2"><strong>{capacity}</strong><small>de {event.capacity} personas</small></div><progress aria-label="Cupo ocupado" max={event.capacity} value={event.joined} /><button className="button primary w-full mt-4" onClick={onEnroll} disabled={!enrolled && (!capacity || event.status !== 'Activo')}>{enrolled ? 'Cancelar inscripción' : event.status !== 'Activo' ? 'Inscripción cerrada' : capacity ? 'Inscribirme al evento' : 'Sin cupo'}</button>
    <div className="share"><strong>Comparte esta actividad</strong><div className="flex flex-wrap gap-2"><button className="button outline" onClick={async () => { try { await navigator.clipboard.writeText(new URL(linkToEvent(event), location.href).href); setCopyStatus('Enlace copiado') } catch { setCopyStatus('No se pudo copiar. Usa la dirección del navegador.') } }}>Copiar enlace</button><button className="button outline" aria-label="Guardar como favorito" aria-pressed={favorite} onClick={onFavorite}><Heart size={17} fill={favorite ? 'currentColor' : 'none'} /></button></div><small aria-live="polite">{copyStatus}</small></div></aside></div>
  </>
}

function Community({ posts, update, role }: { posts: Post[]; update: (posts: Post[]) => void; role: Role | null }) {
  const [message, setMessage] = useState('')
  const [open, setOpen] = useState('')
  const [reply, setReply] = useState('')
  const replace = (post: Post) => update(posts.map(item => item.id === post.id ? post : item))
  return <div className="community-layout"><div className="grid gap-4">
    {role ? <form className="card panel composer" onSubmit={e => {
      e.preventDefault()
      if (!message.trim()) return
      update([{ id: crypto.randomUUID(), name: 'Perfil de demostración', meta: role, text: message.trim(), likes: 0, replies: [] }, ...posts])
      setMessage('')
    }}><span className="avatar">{role[0]}</span><input required maxLength={1000} aria-label="Nueva publicación" placeholder="Comparte una experiencia o pregunta…" value={message} onChange={e => setMessage(e.target.value)} /><button className="button primary"><Plus size={16} />Publicar</button></form> : <div className="card panel"><a href="#/acceso">Inicia sesión para compartir una publicación</a></div>}
    {posts.map(post => <article className="card panel post" key={post.id}><div className="icon-line"><span className="avatar">{post.name.split(' ').slice(0, 2).map(part => part[0]).join('')}</span><div><strong>{post.name}</strong><small>{post.meta}</small></div></div><p className="my-4">{post.text}</p>
      {post.image && <img src={photo(post.image)} alt="Planta sostenida entre dos manos" />}
      <div className="post-actions"><button className="icon-line" aria-pressed={Boolean(post.liked)} onClick={() => replace({ ...post, liked: !post.liked, likes: post.likes + (post.liked ? -1 : 1) })}><Heart size={17} fill={post.liked ? 'currentColor' : 'none'} />{post.likes}</button><button className="icon-line" aria-expanded={open === post.id} onClick={() => { setOpen(open === post.id ? '' : post.id); setReply('') }}><MessageSquare size={16} />{post.replies.length} comentarios</button></div>
      {open === post.id && <div className="grid gap-3 mt-4">{post.replies.map((item, index) => <p className="soft-tile" key={index}>{item}</p>)}{role ? <form className="composer" onSubmit={e => { e.preventDefault(); if (reply.trim()) { replace({ ...post, replies: [...post.replies, reply.trim()] }); setReply('') } }}><input required maxLength={500} aria-label="Comentario" placeholder="Escribe un comentario…" value={reply} onChange={e => setReply(e.target.value)} /><button className="button outline">Comentar</button></form> : <a href="#/acceso">Inicia sesión para comentar</a>}</div>}
    </article>)}
  </div><aside className="grid gap-4 content-start"><section className="card panel"><h2>Temas populares</h2><ul className="topics">{['#ReforestaciónHidalgo', '#CuidemosElAgua', '#TulancingoVerde', '#EspeciesNativas'].map(topic => <li key={topic}>{topic}</li>)}</ul></section><section className="soft-tile panel"><Users size={20} /><h2>4,320 personas</h2><p>Forman parte de la comunidad ambiental de Hidalgo.</p></section></aside></div>
}

function App() {
  const [path, setPath] = useState(() => location.hash.slice(1) || '/')
  const [role, setRole] = useStored<Role | null>('role', null)
  const [events, setEvents, eventsFailed] = useStored('events', initialEvents)
  const [enrollment, setEnrollment, enrollmentFailed] = useStored<string[]>('enrollment', [])
  const [favorites, setFavorites, favoritesFailed] = useStored<string[]>('favorites', [])
  const [posts, setPosts, postsFailed] = useStored('posts', demoPosts)
  const [, page, id, subpage] = path.split('/')
  const canCreate = role === 'Empresa' || role === 'Institución'
  const published = events.filter(event => event.status !== 'Borrador').map(event => ({ ...event, joined: event.joined + Number(enrollment.includes(event.id)) }))
  const active = published.filter(event => event.status === 'Activo')
  const event = published.find(item => item.id === id)
  useEffect(() => {
    const onHash = () => setPath(location.hash.slice(1) || '/')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    if (page === 'inicio' && id) document.getElementById(id)?.scrollIntoView()
    else if (subpage !== 'impacto') window.scrollTo(0, 0)
  }, [page, id, subpage])
  if (!page || page === 'inicio') return <Landing events={active} canCreate={canCreate} />
  if (page === 'acceso' || page === 'crear' && !canCreate) return <Access key={path} creating={id === 'crear' || page === 'crear'} onEnter={newRole => {
    setRole(newRole)
    const destination = published.find(item => item.id === id)
    if (destination) location.hash = linkToEvent(destination)
    else location.hash = (id === 'crear' || page === 'crear') && newRole !== 'Ciudadano' ? '/crear' : '/resumen'
  }} />
  const myEvents = canCreate ? events : published.filter(item => enrollment.includes(item.id))
  let view: ReactNode
  switch (page) {
    case 'resumen': view = <Dashboard events={published} visible={active} role={role} />; break
    case 'eventos':
    case 'mapa': view = <Explore key={page} events={published} map={page === 'mapa'} />; break
    case 'crear': view = <CreateEvent key={id ?? 'nuevo'} existing={events.find(item => item.id === id && item.status === 'Borrador')} onSave={updated => {
      setEvents(previous => [updated, ...previous.filter(item => item.id !== updated.id)])
      location.hash = updated.status === 'Borrador' ? '/mis-eventos/borradores' : linkToEvent(updated)
    }} />; break
    case 'mis-eventos':
    case 'seguimiento': view = <MyEvents key={path} events={page === 'seguimiento' && canCreate ? published : myEvents} tracking={page === 'seguimiento'} canCreate={canCreate} initialStatus={id === 'borradores' && canCreate ? 'Borrador' : 'Activo'} />; break
    case 'comunidad': view = <Community posts={posts} update={setPosts} role={role} />; break
    case 'evento': if (event) {
      const enrolled = enrollment.includes(event.id)
      view = <Detail key={path} event={event} events={published} enrolled={enrolled} impact={subpage === 'impacto'} favorite={favorites.includes(event.id)} onFavorite={() => setFavorites(previous => previous.includes(event.id) ? previous.filter(item => item !== event.id) : [...previous, event.id])} onEnroll={() => {
        if (!role) { location.hash = '/acceso/' + event.id; return }
        if (!enrolled && (event.status !== 'Activo' || event.joined >= event.capacity)) return
        setEnrollment(previous => previous.includes(event.id) ? previous.filter(item => item !== event.id) : [...previous, event.id])
      }} />
      break
    }
    default: view = <div className="card panel"><h1>Página no disponible</h1><a className="button outline mt-4" href="#/eventos">Explorar eventos</a></div>
  }
  return <Shell page={page} role={role} onExit={() => { setRole(null); location.hash = '/' }}>
    {(eventsFailed || enrollmentFailed || favoritesFailed || postsFailed) && <p className="notice" role="alert">El navegador no pudo guardar los últimos cambios. Seguirán disponibles mientras mantengas abierta esta página.</p>}
    {view}
  </Shell>
}

createRoot(document.getElementById('root')!).render(<App />)


