import { InstallApp } from './InstallApp'
import { lazy, Suspense, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowLeft, ArrowRight, BarChart3, CalendarDays, Check, Eye, Heart, Leaf, Lock, Map, MapPin, MessageSquare, Navigation, Plus, Search, Sprout, Trash2, Trophy, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { categories, dateParts, photo, today } from './data'
import type { Event } from './data'
import { inHidalgo, municipalities, searchPlaces, streetViewUrl } from './lib/hidalgo'
import type { Place } from './lib/hidalgo'
import * as api from './lib/api'
import type { EventInput, LogEntry, Post, Profile, Stats } from './lib/api'
import { Brand, Category, EventCard, Loading, Metrics, go, linkToEvent, timeAgo } from './ui'

// Leaflet se carga bajo demanda: solo las pantallas con mapa lo descargan.
const LazyMap = lazy(() => import('./MapView').then(module => ({ default: module.MapView })))
const MapView = (props: React.ComponentProps<typeof LazyMap>) => <Suspense fallback={<div className={'leaflet-host ' + (props.className ?? '')}><Loading text="Cargando mapa…" /></div>}><LazyMap {...props} /></Suspense>
type Notify = (text: string, kind?: 'ok' | 'error') => void
const num = (value: number) => value.toLocaleString('es-MX')
const failure = (problem: unknown) => problem instanceof Error ? problem.message : 'Ocurrió un error inesperado.'

/* ───────────── Portada ───────────── */
export function Landing({ events, stats, signedIn, canCreate }: { events: Event[]; stats: Stats | null; signedIn: boolean; canCreate: boolean }) {
  const create = canCreate ? '#/crear' : signedIn ? '#/resumen' : '#/acceso/crear'
  const value = (n?: number, unit = '') => n === undefined ? '—' : num(n) + unit
  return <>
    <header className="public-header"><div className="wrap public-nav"><Brand /><nav aria-label="Navegación pública"><a href="#/eventos">Eventos</a><a href="#/inicio/impacto">Nuestro impacto</a><a href="#/inicio/como">Cómo funciona</a><a href="#/mapa">Mapa ambiental</a></nav><div className="flex items-center gap-3">{signedIn ? <a href="#/resumen" className="login-link">Mi espacio</a> : <a href="#/acceso" className="login-link">Iniciar sesión</a>}{(canCreate || !signedIn) && <a className="button light" href={create}>Crear evento</a>}</div></div></header>
    <section className="hero"><div className="wrap"><span className="hero-tag"><span />Acciones locales, impacto que perdura</span><h1>Conectamos<br />personas que<br /><em>transforman</em><br />Hidalgo.</h1><p>Encuentra, organiza y mide acciones colectivas para recuperar nuestros bosques, ríos y espacios naturales.</p><div className="flex flex-wrap gap-3"><a className="button light" href="#/eventos"><Search size={17} />Explorar eventos</a>{(canCreate || !signedIn) && <a className="button on-dark" href={create}><Plus size={17} />Crear evento</a>}</div><InstallApp /></div></section>
    <div id="impacto" className="public-metrics"><div className="wrap"><Metrics items={[{ label: 'Plantas registradas', value: value(stats?.plants), icon: Sprout }, { label: 'Eventos publicados', value: value(stats?.events), icon: CalendarDays }, { label: 'Voluntarios inscritos', value: value(stats?.volunteers), icon: Users }, { label: 'Superficie recuperada', value: value(stats?.area, ' m²'), icon: Map }]} /></div></div>
    <section className="wrap landing-section"><div className="section-heading"><div><span className="eyebrow">Próximas acciones</span><h2>Participa cerca de ti</h2><p>Actividades que necesitan manos, ideas y compromiso.</p></div><a className="button outline" href="#/eventos">Ver todos los eventos <ArrowRight size={16} /></a></div>
      {events.length ? <div className="event-grid">{events.slice(0, 3).map(event => <EventCard key={event.id} event={event} />)}</div> : <p className="card panel">Aún no hay eventos próximos. ¡Sé la primera persona en convocar uno!</p>}</section>
    <section className="process" id="como"><div className="wrap landing-section"><div className="text-center"><span className="eyebrow">Un proceso simple</span><h2>Del interés a la acción</h2></div><div className="event-grid mt-9">{[
      { title: 'Descubre', icon: Map, text: 'Explora el mapa y encuentra causas ambientales en tu municipio.' },
      { title: 'Participa', icon: Users, text: 'Inscríbete, conoce las recomendaciones y coordina tu asistencia.' },
      { title: 'Genera impacto', icon: BarChart3, text: 'Documenta resultados y construye un historial ambiental verificable.' },
    ].map(({ title, icon: Icon, text }) => <article className="card process-card" key={title}><span className="tile-icon solid"><Icon size={20} /></span><h3>{title}</h3><p>{text}</p></article>)}</div></div></section>
    <footer><div className="wrap footer-grid"><div><Brand /><p>Una red de colaboración para conservar la riqueza natural de Hidalgo.</p></div><div><strong>Plataforma</strong><a href="#/eventos">Explorar eventos</a><a href="#/mapa">Mapa ambiental</a><a href="#/comunidad">Comunidad</a></div><div><strong>Contacto</strong><p>Hidalgo, México</p></div><small>© {new Date().getFullYear()} Yoltlalli Hidalgo.</small></div></footer>
  </>
}

/* ───────────── Resumen ───────────── */
export function Dashboard({ mine, active, me }: { mine: Event[]; active: Event[]; me: Profile }) {
  const total = (field: 'plants' | 'area' | 'waste') => mine.reduce((sum, event) => sum + event[field], 0)
  const upcoming = [...(me.role === 'Ciudadano' ? mine : active)].filter(event => event.status === 'Activo').slice(0, 2)
  return <><div className="section-heading"><div><h1>Hola, {me.name.split(' ')[0]}</h1><p>{me.role === 'Ciudadano' ? 'Estos son los resultados de los eventos en los que participas.' : 'Consulta tus eventos y los resultados ambientales registrados.'}</p></div><span className="badge">{me.role}</span></div>
    <Metrics items={[{ label: 'Plantas registradas', value: num(total('plants')), icon: Sprout }, { label: 'Superficie registrada', value: num(total('area')) + ' m²', icon: Map }, { label: 'Residuos registrados', value: num(total('waste')) + ' kg', icon: Trash2 }, { label: me.role === 'Ciudadano' ? 'Eventos inscritos' : 'Eventos propios', value: mine.length, icon: CalendarDays }]} />
    {me.role === 'Ciudadano' && <Achievements mine={mine} />}<div className="dashboard-grid mt-6"><section className="card panel"><div className="section-heading"><div><span className="eyebrow">Agenda</span><h2>{me.role === 'Ciudadano' ? 'Tus próximos eventos' : 'Próximos eventos'}</h2></div><a href="#/eventos">Ver todos</a></div>
      <div className="grid gap-3">{upcoming.map(event => <EventCard key={event.id} event={event} compact />)}{!upcoming.length && <p>No tienes eventos próximos. <a className="link" href="#/eventos">Explora los eventos disponibles</a>.</p>}</div></section>
    <section className="card panel community-callout"><span className="tile-icon"><Users size={19} /></span><h2>Conecta con tu comunidad</h2><p>Comparte experiencias y encuentra personas que cuidan el entorno de tu municipio.</p><a className="button light mt-6 w-full" href="#/comunidad">Explorar comunidad</a></section></div>
    <div className="event-grid mt-6">{([[Search, 'Explorar eventos', 'eventos'], [Map, 'Consultar el mapa', 'mapa'], [MessageSquare, 'Comunidad', 'comunidad']] as const).map(([Icon, title, url]) => <a className="card panel icon-line" href={'#/' + url} key={url}><span className="tile-icon"><Icon size={18} /></span>{title}<ArrowRight className="ml-auto" size={16} /></a>)}</div>
  </>
}

/* ───────────── Explorar y mapa ───────────── */
export function Explore({ events, map }: { events: Event[]; map: boolean }) {
  const [query, setQuery] = useState('')
  const [town, setTown] = useState('')
  const [category, setCategory] = useState('')
  const [month, setMonth] = useState('')
  const [status, setStatus] = useState('')
  const [selected, setSelected] = useState('')
  const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  const filtered = events.filter(event => normalize(event.title + ' ' + event.town + ' ' + (event.location ?? '')).includes(normalize(query.trim())) && (!town || town === event.town) && (!category || category === event.category) && (!month || month === event.date.slice(0, 7)) && (!status || status === event.status) && (!map || event.status === 'Activo'))
  const current = filtered.find(event => event.id === selected)
  const towns = Array.from(new Set(events.map(event => event.town))).sort()
  const months = Array.from(new Set(events.map(event => event.date.slice(0, 7)).filter(Boolean))).sort()
  const filters = <div className="card filters"><label className="search"><Search size={17} /><input aria-label="Buscar eventos" placeholder="Buscar por nombre o ubicación…" value={query} onChange={e => setQuery(e.target.value)} /></label>
    <select aria-label="Municipio" value={town} onChange={e => setTown(e.target.value)}><option value="">Municipio</option>{towns.map(item => <option key={item}>{item}</option>)}</select>
    <select aria-label="Categoría" value={category} onChange={e => setCategory(e.target.value)}><option value="">Categoría</option>{categories.map(item => <option key={item}>{item}</option>)}</select>
    {!map && <><select aria-label="Fecha" value={month} onChange={e => setMonth(e.target.value)}><option value="">Fecha</option>{months.map(item => <option key={item} value={item}>{dateParts(item + '-01')[1]} {item.slice(0, 4)}</option>)}</select><select aria-label="Estado" value={status} onChange={e => setStatus(e.target.value)}><option value="">Estado</option><option>Activo</option><option>Finalizado</option></select></>}
    {(query || town || category || month || status) && <button className="button outline" onClick={() => { setQuery(''); setTown(''); setCategory(''); setMonth(''); setStatus('') }}>Limpiar</button>}
  </div>
  if (map) return <div className="map-layout"><section>{filters}<p className="results">{filtered.length} {filtered.length === 1 ? 'evento' : 'eventos'} en Hidalgo</p><div className="grid gap-3">{filtered.map(event => <button type="button" key={event.id} className={'map-item ' + (event.id === current?.id ? 'on' : '')} onClick={() => setSelected(event.id)}><EventCard event={event} compact /></button>)}{!filtered.length && <p className="card panel">No hay eventos con esos filtros.</p>}</div></section>
    <section className="map-wrap"><MapView className="map-board" label="Mapa de eventos ambientales en Hidalgo" events={filtered} selectedId={current?.id} onSelect={setSelected} />
      <div className="map-legend card">{categories.map((item, index) => <span key={item}><i className={'dot pin-' + index} />{item}</span>)}</div>
      {current && <div className="map-popup card"><EventCard event={current} compact />{current.lat != null && current.lng != null && <div className="flex gap-2 mt-2"><a className="button primary flex-1" href={linkToEvent(current)}>Ver detalles</a><a className="button outline" target="_blank" rel="noopener noreferrer" href={streetViewUrl(current.lat, current.lng)} aria-label="Abrir Street View en una pestaña nueva"><Eye size={16} />Street View</a></div>}</div>}</section>
  </div>
  return <><div className="section-heading"><div><h1>Haz que tu tiempo cuente</h1><p>Encuentra acciones en Hidalgo y consulta sus resultados individuales.</p></div></div>{filters}<p className="results">{filtered.length} {filtered.length === 1 ? 'evento disponible' : 'eventos disponibles'}</p><div className="event-grid">{filtered.map(event => <EventCard key={event.id} event={event} />)}</div>{!filtered.length && <p className="card panel">No encontramos eventos con esos filtros.</p>}</>
}

/* ───────────── Crear / editar evento ───────────── */
const steps = ['Información', 'Ubicación y fecha', 'Recursos y metas', 'Fotografías']
const MAX_IMAGE = 2 * 1024 * 1024

export function CreateEvent({ existing, organization, onSave }: { existing?: Event; organization: string; onSave: (input: EventInput, cover: File | null, id?: string) => Promise<void> }) {
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState(() => ({ title: existing?.title ?? '', category: existing?.category ?? categories[0], organization: existing?.organization ?? organization, description: existing?.description ?? '', goal: existing?.goal ?? '', town: existing?.town ?? '', location: existing?.location ?? '', date: existing?.date ?? '', time: existing?.time ?? '', capacity: String(existing?.capacity ?? 30), materials: existing?.materials ?? '' }))
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(existing?.lat != null && existing.lng != null ? { lat: existing.lat, lng: existing.lng } : null)
  const [cover, setCover] = useState<File | null>(null)
  const [preview, setPreview] = useState(existing?.image && /^https?:/.test(existing.image) ? existing.image : '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState('')
  const [places, setPlaces] = useState<Place[] | null>(null)
  const [searching, setSearching] = useState(false)
  const set = (key: keyof typeof draft, value: string) => setDraft(previous => ({ ...previous, [key]: value }))
  useEffect(() => () => { if (preview.startsWith('blob:')) URL.revokeObjectURL(preview) }, [preview])

  async function look() {
    if (!search.trim()) return
    setSearching(true); setError('')
    try { setPlaces(await searchPlaces(search.trim() + ', Hidalgo')) } catch (problem) { setError(failure(problem)) } finally { setSearching(false) }
  }
  function choose(place: Place) {
    setPoint({ lat: place.lat, lng: place.lng }); setPlaces(null)
    if (place.town) set('town', place.town)
    if (!draft.location) set('location', place.label.split(',').slice(0, 2).join(',').trim())
  }

  function validate(status: Event['status'], allowIncomplete = false) {
    if (draft.title.trim().length < 3) return 'Escribe un nombre de al menos 3 caracteres.'
    if (allowIncomplete && status === 'Borrador') return ''
    if (!draft.town) return 'Selecciona el municipio.'
    if (!draft.date || !draft.time) return 'Indica la fecha y la hora.'
    if (!existing && draft.date < today()) return 'La fecha no puede estar en el pasado.'
    if (!point) return 'Marca el punto de reunión en el mapa (dentro de Hidalgo).'
    const capacity = Number(draft.capacity)
    if (!Number.isInteger(capacity) || capacity < 1) return 'El cupo debe ser un número entero mayor a 0.'
    return ''
  }

  async function save(status: Event['status']) {
    const problem = validate(status, true)
    if (problem) { setError(problem); return }
    setBusy(true); setError('')
    try {
      await onSave({ ...draft, title: draft.title.trim(), capacity: Math.max(1, Math.floor(Number(draft.capacity)) || 30), status, lat: point?.lat ?? null, lng: point?.lng ?? null, image: existing?.image }, cover, existing?.id)
    } catch (issue) { setError(failure(issue)); setBusy(false) }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (step === 1 && (!draft.town || !draft.date || !draft.time || !point)) { setError(validate('Activo')); return }
    if (step === steps.length - 1) void save('Activo')
    else setStep(step + 1)
  }
  return <div className="wizard"><div className="section-heading"><div><span className="eyebrow">{existing ? 'Edición' : 'Nuevo proyecto'}</span><h1>{existing ? 'Editar evento' : 'Crear evento ambiental'}</h1><p>Comparte la información necesaria para convocar una acción segura y medible.</p></div></div>
    <ol className="steps card">{steps.map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined}><span>{index < step ? <Check size={14} /> : index + 1}</span>{label}</li>)}</ol>
    <form className="card wizard-form" onSubmit={submit}><h2>{steps[step]}</h2>
      {step === 0 && <div className="fields"><label className="wide">Nombre del evento<input value={draft.title} onChange={e => set('title', e.target.value)} required minLength={3} maxLength={140} placeholder="Ej. Reforestación comunitaria La Lagunilla" /></label><label>Tipo de actividad<select value={draft.category} onChange={e => set('category', e.target.value)}>{categories.map(item => <option key={item}>{item}</option>)}</select></label><label>Organización responsable<input value={draft.organization} onChange={e => set('organization', e.target.value)} placeholder="Nombre de la organización" /></label><label className="wide">Descripción<textarea value={draft.description} onChange={e => set('description', e.target.value)} placeholder="Describe el propósito y las actividades del evento…" /></label><label className="wide">Objetivo ambiental<input value={draft.goal} onChange={e => set('goal', e.target.value)} placeholder="Ej. Recuperar una hectárea con árboles nativos" /></label></div>}
      {step === 1 && <div className="fields"><label>Municipio<select value={draft.town} onChange={e => set('town', e.target.value)} required><option value="">Selecciona…</option>{municipalities.map(item => <option key={item}>{item}</option>)}</select></label><label>Punto de reunión (referencia)<input value={draft.location} onChange={e => set('location', e.target.value)} maxLength={160} placeholder="Ej. Entrada principal del bosque" /></label><label>Fecha<input type="date" min={existing ? undefined : today()} value={draft.date} onChange={e => set('date', e.target.value)} required /></label><label>Hora<input type="time" value={draft.time} onChange={e => set('time', e.target.value)} required /></label>
        <div className="wide place-picker"><strong>Ubicación en el mapa</strong><small>Busca un lugar o haz clic en el mapa. Solo se permiten puntos dentro del estado de Hidalgo.</small>
          <div className="place-search"><input aria-label="Buscar lugar en Hidalgo" placeholder="Buscar lugar, colonia o paraje…" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void look() } }} /><button type="button" className="button outline" onClick={() => void look()} disabled={searching}><Search size={16} />{searching ? 'Buscando…' : 'Buscar'}</button></div>
          {places && <ul className="place-results">{places.map(place => <li key={place.lat + ',' + place.lng}><button type="button" onClick={() => choose(place)}><MapPin size={15} />{place.label}</button></li>)}{!places.length && <li className="muted">Sin resultados en Hidalgo. Marca el punto directamente en el mapa.</li>}</ul>}
          <MapView className="map-board picker" label="Selector de ubicación dentro de Hidalgo" point={point} onPick={(lat, lng) => { setPoint({ lat, lng }); setError('') }} onOutside={() => setError('Ese punto queda fuera de Hidalgo. Elige una ubicación dentro del estado.')} />
          <small aria-live="polite">{point ? `Ubicación marcada: ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : 'Aún no has marcado un punto.'}</small></div></div>}
      {step === 2 && <div className="fields"><label>Cupo máximo<input type="number" min="1" max="100000" value={draft.capacity} onChange={e => set('capacity', e.target.value)} required /></label><label className="wide">Materiales necesarios<textarea value={draft.materials} onChange={e => set('materials', e.target.value)} placeholder="Guantes, palas, bolsas…" /></label></div>}
      {step === 3 && <div className="fields"><label className="wide">Foto de portada (opcional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => {
        const file = e.target.files?.[0]
        setError('')
        if (!file) return
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > MAX_IMAGE) { setError('Elige un archivo JPG, PNG o WebP menor de 2 MB.'); e.target.value = ''; return }
        setCover(file); setPreview(URL.createObjectURL(file))
      }} /></label>{preview && <img className="upload-preview wide" src={preview} alt="Vista previa de la portada" />}</div>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="wizard-actions"><button type="button" className="button outline" disabled={busy} onClick={() => void save('Borrador')}>{existing?.status === 'Activo' ? 'Guardar como borrador' : 'Guardar borrador'}</button><div className="flex flex-wrap gap-2">{step > 0 && <button type="button" className="button outline" onClick={() => { setError(''); setStep(step - 1) }}>Atrás</button>}<button type="submit" className="button primary" disabled={busy}>{busy ? 'Guardando…' : step === steps.length - 1 ? (existing?.status === 'Activo' ? 'Guardar cambios' : 'Publicar evento') : 'Continuar'}</button></div></div>
    </form>
  </div>
}

/* ───────────── Mis eventos / seguimiento ───────────── */
export function MyEvents({ events, favorites, tracking, canCreate, initialTab, onDelete }: { events: Event[]; favorites: Event[]; tracking: boolean; canCreate: boolean; initialTab: string; onDelete: (event: Event) => void }) {
  const [tab, setTab] = useState(initialTab)
  const tabs: [string, string][] = [['Activo', 'Eventos activos'], ['Finalizado', 'Historial de finalizados'], ...(canCreate && !tracking ? [['Borrador', 'Borradores'] as [string, string]] : []), ...(!tracking ? [['Favoritos', 'Favoritos'] as [string, string]] : [])]
  const list = tab === 'Favoritos' ? favorites : events.filter(event => event.status === tab)
  return <>{tracking && <div className="section-heading"><div><h1>Seguimiento por evento</h1><p>Consulta las revisiones y las evidencias ambientales desde el detalle de cada evento.</p></div></div>}
    <div className="flex flex-wrap gap-3 mb-6">{tabs.map(([value, label]) => <button className={'button ' + (tab === value ? 'primary' : 'outline')} key={value} onClick={() => setTab(value)} aria-pressed={tab === value}>{label}</button>)}</div>
    <div className="grid gap-4">{list.map(event => <article className="card event-row" key={event.id}><img src={photo(event.image)} alt="" loading="lazy" /><div><h3>{event.title}</h3><small>{event.town} · {event.date || 'Sin fecha'} · {event.joined} inscritos</small>{event.status !== 'Borrador' && <p>{event.plants} plantas · {event.survivors} sobrevivientes · {event.area} m² · {event.waste} kg de residuos</p>}</div>
      <div className="flex flex-wrap gap-2">{event.status === 'Borrador' ? <><a href={'#/crear/' + event.id} className="button outline">Editar borrador</a><button className="button outline danger" onClick={() => onDelete(event)} aria-label={'Eliminar borrador ' + event.title}><Trash2 size={16} /></button></> : <>{canCreate && event.status === 'Activo' && <a href={'#/crear/' + event.id} className="button outline">Editar</a>}<a href={linkToEvent(event) + '/impacto'} className="button outline">Ver impacto e informes</a></>}</div></article>)}
      {!list.length && <p className="card panel">{tab === 'Favoritos' ? 'Aún no guardas eventos favoritos.' : canCreate ? 'No hay eventos en esta sección. ' : 'No hay eventos en esta sección. Inscríbete a un evento para verlo aquí.'}{canCreate && tab !== 'Favoritos' && <a className="link" href="#/crear">Crear un evento</a>}</p>}</div>
  </>
}

/* ───────────── Detalle del evento ───────────── */
type DetailProps = {
  event: Event; events: Event[]; me: Profile | null; enrolled: boolean; favorite: boolean; impact: boolean; notify: Notify
  onEnroll: () => void; onFavorite: () => void; onResults: (results: { plants: number; survivors: number; area: number; waste: number }, finish: boolean) => Promise<void>
}

export function Detail({ event, events, me, enrolled, favorite, impact, notify, onEnroll, onFavorite, onResults }: DetailProps) {
  const [tab, setTab] = useState('Resultados')
  const [copyStatus, setCopyStatus] = useState('')
  const [logs, setLogs] = useState<LogEntry[] | null>(null)
  const [note, setNote] = useState('')
  const [results, setResults] = useState({ plants: String(event.plants), survivors: String(event.survivors), area: String(event.area), waste: String(event.waste) })
  const [saving, setSaving] = useState(false)
  const [day, month] = dateParts(event.date)
  const left = Math.max(0, event.capacity - event.joined)
  const owner = Boolean(me && event.organizerId === me.id)
  const past = Boolean(event.date) && event.date < today()
  useEffect(() => { if (impact) document.getElementById('impacto-evento')?.scrollIntoView() }, [impact])
  useEffect(() => { if (tab === 'Bitácora' && logs === null) api.loadLogs(event.id).then(setLogs).catch(problem => { setLogs([]); notify(failure(problem), 'error') }) }, [tab, logs, event.id, notify])
  const data = [
    ['Plantas establecidas', event.plants, 'Dato registrado'],
    ['Superficie recuperada', event.area + ' m²', 'Dato registrado'],
    ['Residuos recolectados', event.waste + ' kg', 'Dato registrado'],
    ['Supervivencia', event.plants ? Math.round(event.survivors / event.plants * 100) + '%' : 'No aplica', event.survivors + ' sobrevivientes'],
    ['CO₂ potencial anual', 'Sin estimación', 'Requiere datos de especie y crecimiento'],
    ['Infiltración modelada', 'Sin estimación', 'Requiere datos del suelo y precipitación'],
  ]
  async function saveResults(finish: boolean) {
    const parsed = { plants: Math.floor(Number(results.plants)), survivors: Math.floor(Number(results.survivors)), area: Number(results.area), waste: Number(results.waste) }
    if (Object.values(parsed).some(value => !Number.isFinite(value) || value < 0)) { notify('Los resultados deben ser números iguales o mayores a 0.', 'error'); return }
    if (parsed.survivors > parsed.plants) { notify('Las plantas sobrevivientes no pueden superar a las plantadas.', 'error'); return }
    if (finish && !window.confirm('Al finalizar el evento se cerrarán las inscripciones. ¿Continuar?')) return
    setSaving(true)
    try { await onResults(parsed, finish) } finally { setSaving(false) }
  }
  async function addNote(e: FormEvent) {
    e.preventDefault()
    if (!me || !note.trim()) return
    try { await api.addLog(event.id, me.id, note.trim()); setNote(''); setLogs(await api.loadLogs(event.id)) } catch (problem) { notify(failure(problem), 'error') }
  }
  const located = event.lat != null && event.lng != null && inHidalgo(event.lat, event.lng)
  const enrollLabel = enrolled ? 'Cancelar inscripción' : !me ? 'Inicia sesión para inscribirte' : event.status !== 'Activo' ? 'Inscripción cerrada' : past ? 'El evento ya ocurrió' : left ? 'Inscribirme al evento' : 'Sin cupo'
  return <><div className="detail-nav"><a href="#/eventos" className="icon-line"><ArrowLeft size={16} />Volver a eventos</a><select aria-label="Cambiar evento" value={event.id} onChange={e => go('/evento/' + e.target.value)}>{events.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></div>
    <div className="detail-hero" style={{ backgroundImage: 'linear-gradient(0deg,#092a20 0%,#092a2020 78%), url(' + photo(event.image) + ')' }}><div className="flex gap-2"><Category name={event.category} />{event.status !== 'Activo' && <span className="badge">{event.status}</span>}</div><h1>{event.title}</h1><div className="detail-meta"><span className="icon-line"><MapPin size={16} />{event.town}</span><span className="icon-line"><CalendarDays size={16} />{day} {month} · {event.time} h</span><span>{event.joined} participantes</span></div></div>
    <div className="detail-layout"><div className="grid gap-6">
      <section className="card panel"><h2>Sobre esta actividad</h2><p className="my-4">{event.description || 'Jornada comunitaria de ' + event.category.toLowerCase() + ' en ' + event.town + '. Consulta las recomendaciones y documenta los resultados con el equipo organizador.'}</p><div className="detail-tiles">{[
        ['Objetivo ambiental', event.goal || 'Recuperar espacios naturales mediante ' + event.category.toLowerCase() + '.'],
        ['Organiza', event.organization || 'Red ambiental comunitaria de Hidalgo'],
        ['Materiales necesarios', event.materials || 'Guantes, gorra, agua y calzado de campo.'],
        ['Recomendaciones', 'Usa protector solar y lleva un recipiente reutilizable.'],
      ].map(([label, content]) => <div className="soft-tile" key={label}><Leaf size={17} /><strong>{label}</strong><p>{content}</p></div>)}</div></section>
      <section className="card panel" id="impacto-evento"><h2>Impacto ambiental</h2><div className="flex flex-wrap gap-2 my-4">{['Resultados', 'Bitácora'].map(item => <button key={item} className={'button ' + (tab === item ? 'selected' : 'outline')} onClick={() => setTab(item)} aria-pressed={tab === item}>{item}</button>)}</div>
        {tab === 'Resultados' ? <><p className="notice">Datos registrados por la persona organizadora · Verificación pendiente.</p><div className="detail-tiles">{data.map(([label, value, note]) => <div className="soft-tile" key={label}><p>{label}</p><strong className="tile-value">{value}</strong><small>{note}</small></div>)}</div>
          {owner && <form className="results-form" onSubmit={e => { e.preventDefault(); void saveResults(false) }}><h3>Registrar resultados</h3><div className="fields">{([['plants', 'Plantas establecidas'], ['survivors', 'Plantas sobrevivientes'], ['area', 'Superficie (m²)'], ['waste', 'Residuos (kg)']] as const).map(([key, label]) => <label key={key}>{label}<input type="number" min="0" step={key === 'plants' || key === 'survivors' ? 1 : 'any'} value={results[key]} onChange={e => setResults({ ...results, [key]: e.target.value })} /></label>)}</div><div className="flex flex-wrap gap-2"><button className="button primary" disabled={saving}>Guardar resultados</button>{event.status === 'Activo' && <button type="button" className="button outline" disabled={saving} onClick={() => void saveResults(true)}>Finalizar evento</button>}</div></form>}
          <details className="card p-4 mt-4"><summary>Metodología y límites de las estimaciones</summary><p className="mt-2">La supervivencia se calcula dividiendo el número de plantas sobrevivientes entre las plantas establecidas. El CO₂ y la infiltración requieren datos adicionales antes de mostrar una estimación.</p></details></> :
          <div className="grid gap-3"><div className="detail-tiles">{[30, 90, 180].map(days => <div className="soft-tile" key={days}><strong>Revisión de {days} días</strong><p>Pendiente de evidencia</p></div>)}</div>
            {owner && <form className="composer" onSubmit={addNote}><input required maxLength={1000} aria-label="Nueva nota de bitácora" placeholder="Registra un avance, una revisión o una observación…" value={note} onChange={e => setNote(e.target.value)} /><button className="button primary">Agregar</button></form>}
            {logs === null ? <Loading /> : logs.length ? <ul className="log-list">{logs.map(log => <li key={log.id}><p>{log.note}</p><small>{log.author} · {timeAgo(log.createdAt)}</small></li>)}</ul> : <p className="muted">Todavía no hay notas en la bitácora.</p>}</div>}
      </section>
      <section className="card panel"><div className="section-heading"><h2>Ubicación</h2>{located && <div className="flex flex-wrap gap-2"><a className="button outline" target="_blank" rel="noopener noreferrer" href={streetViewUrl(event.lat!, event.lng!)}><Eye size={16} />Street View</a><a className="button outline" target="_blank" rel="noopener noreferrer" href={`https://www.openstreetmap.org/directions?to=${event.lat}%2C${event.lng}`}><Navigation size={16} />Cómo llegar</a></div>}</div>
        {located ? <MapView className="map-board location-board" label={'Ubicación de ' + event.title} point={{ lat: event.lat!, lng: event.lng! }} /> : <p className="muted">La persona organizadora aún no marcó la ubicación en el mapa.</p>}<p className="mt-3">{event.town}, Hidalgo{event.location ? ' · ' + event.location : ''}</p></section>
      <section className="card panel"><h2>Avances y fotografías</h2><img className="evidence-photo mt-4" alt="Imagen de referencia de la actividad" src={photo(event.image)} /></section>
    </div>
    <aside className="card panel capacity"><small>Cupo disponible</small><div className="flex items-end justify-between gap-2"><strong>{left}</strong><small>de {event.capacity} personas</small></div><progress aria-label="Cupo ocupado" max={event.capacity} value={event.joined} />
      {owner ? <p className="notice mt-4">Eres la persona organizadora de este evento.</p> : <button className="button primary w-full mt-4" onClick={onEnroll} disabled={Boolean(me) && !enrolled && (!left || event.status !== 'Activo' || past)}>{enrollLabel}</button>}
      <div className="share"><strong>Comparte esta actividad</strong><div className="flex flex-wrap gap-2"><button className="button outline" onClick={async () => { try { await navigator.clipboard.writeText(new URL(linkToEvent(event), location.href).href); setCopyStatus('Enlace copiado') } catch { setCopyStatus('No se pudo copiar. Usa la dirección del navegador.') } }}>Copiar enlace</button><button className="button outline" aria-label={favorite ? 'Quitar de favoritos' : 'Guardar como favorito'} aria-pressed={favorite} onClick={onFavorite}><Heart size={17} fill={favorite ? 'currentColor' : 'none'} /></button></div><small aria-live="polite">{copyStatus}</small></div></aside></div>
  </>
}

/* ───────────── Comunidad ───────────── */
export function Community({ posts, me, stats, reload, notify, targetPost, targetComment }: { targetPost?: string; targetComment?: string; posts: Post[] | null; me: Profile | null; stats: Stats | null; reload: () => Promise<void>; notify: Notify }) {
  const [message, setMessage] = useState('')
  const [open, setOpen] = useState(targetComment ? targetPost ?? '' : '')
  const [reply, setReply] = useState('')
  useEffect(() => {
    if (targetComment && posts?.length) document.getElementById('comment-' + targetComment)?.scrollIntoView({ block: 'center' })
  }, [posts?.length, targetComment])
  const run = async (action: () => Promise<void>) => { try { await action(); await reload() } catch (problem) { notify(failure(problem), 'error') } }
  const initials = (name: string) => name.split(' ').filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || '?'
  return <div className="community-layout"><div className="grid gap-4">
    {me ? <form className="card panel composer" onSubmit={e => { e.preventDefault(); const text = message.trim(); if (!text) return; setMessage(''); void run(() => api.addPost(me.id, text)) }}><span className="avatar">{initials(me.name)}</span><input required maxLength={1000} aria-label="Nueva publicación" placeholder="Comparte una experiencia o pregunta…" value={message} onChange={e => setMessage(e.target.value)} /><button className="button primary"><Plus size={16} />Publicar</button></form> : <div className="card panel"><a className="link" href="#/acceso">Inicia sesión</a> para compartir una publicación.</div>}
    {targetPost && <a className="button outline w-fit" href="#/comunidad">Ver toda la comunidad</a>}{posts === null && <Loading />}
    {posts?.map(post => <article className="card panel post" key={post.id}><div className="flex items-start justify-between gap-3"><div className="icon-line"><span className="avatar">{initials(post.name)}</span><div><strong>{post.name}</strong><small>{post.meta} · {timeAgo(post.createdAt)}</small></div></div>{me?.id === post.authorId && <button className="icon-btn" aria-label="Eliminar publicación" onClick={() => { if (window.confirm('¿Eliminar esta publicación?')) void run(() => api.removePost(post.id)) }}><Trash2 size={16} /></button>}</div><p className="my-4">{post.text}</p>
      <div className="post-actions"><button className="icon-line" aria-pressed={post.liked} onClick={() => me ? void run(() => api.toggleLike(post.id, me.id, !post.liked)) : go('/acceso')}><Heart size={17} fill={post.liked ? 'currentColor' : 'none'} />{post.likes}</button><button className="icon-line" aria-expanded={open === post.id} onClick={() => { setOpen(open === post.id ? '' : post.id); setReply('') }}><MessageSquare size={16} />{post.comments.length} comentarios</button></div>
      {open === post.id && <div className="grid gap-3 mt-4">{post.comments.map(item => <div className="soft-tile" key={item.id} id={'comment-' + item.id}><strong>{item.name}</strong><p>{item.text}</p><button type="button" className="icon-line mt-2" aria-label={item.liked ? 'Quitar me gusta del comentario' : 'Me gusta este comentario'} aria-pressed={item.liked} onClick={() => me ? void run(() => api.toggleCommentLike(item.id, me.id, !item.liked)) : go('/acceso')}><Heart size={17} fill={item.liked ? 'currentColor' : 'none'} />{item.likes}</button></div>)}{me ? <form className="composer" onSubmit={e => { e.preventDefault(); const text = reply.trim(); if (!text) return; setReply(''); void run(() => api.addComment(post.id, me.id, text)) }}><input required maxLength={500} aria-label="Comentario" placeholder="Escribe un comentario…" value={reply} onChange={e => setReply(e.target.value)} /><button className="button outline">Comentar</button></form> : <a className="link" href="#/acceso">Inicia sesión para comentar</a>}</div>}
    </article>)}
    {posts?.length === 0 && <p className="card panel">{targetPost ? 'Esta publicación ya no está disponible.' : 'Aún no hay publicaciones. Comparte la primera experiencia de la comunidad.'}</p>}
  </div><aside className="grid gap-4 content-start"><section className="soft-tile panel"><Users size={20} /><h2>{stats ? num(stats.volunteers) : '—'} {stats?.volunteers === 1 ? 'persona' : 'personas'}</h2><p>Se han inscrito a eventos ambientales en Hidalgo.</p></section></aside></div>
}

/* ───────────── Logros ───────────── */
type Achievement = { id: string; title: string; text: string; icon: LucideIcon; value: number; goal: number }

function achievementsFor(mine: Event[]): Achievement[] {
  const finished = mine.filter(event => event.status === 'Finalizado').length
  const towns = new Set(mine.map(event => event.town).filter(Boolean)).size
  const kinds = new Set(mine.map(event => event.category)).size
  return [
    { id: 'primero', title: 'Primer paso', text: 'Inscríbete a tu primer evento.', icon: Sprout, value: mine.length, goal: 1 },
    { id: 'constante', title: 'Constante', text: 'Inscríbete a 3 eventos.', icon: CalendarDays, value: mine.length, goal: 3 },
    { id: 'comprometido', title: 'Voluntariado comprometido', text: 'Participa en 5 eventos finalizados.', icon: Check, value: finished, goal: 5 },
    { id: 'explorador', title: 'Explorador', text: 'Participa en eventos de 3 municipios.', icon: Map, value: towns, goal: 3 },
    { id: 'versatil', title: 'Versátil', text: 'Prueba 3 tipos de actividad distintos.', icon: Leaf, value: kinds, goal: 3 },
    { id: 'guardian', title: 'Guardián de Hidalgo', text: 'Inscríbete a 10 eventos.', icon: Trophy, value: mine.length, goal: 10 },
  ]
}

function Achievements({ mine }: { mine: Event[] }) {
  const list = achievementsFor(mine)
  const unlocked = list.filter(item => item.value >= item.goal).length
  return <section className="card panel mt-6" aria-labelledby="logros-titulo">
    <div className="section-heading"><div><span className="eyebrow">Tu trayectoria</span><h2 id="logros-titulo">Logros</h2></div><span className="badge">{unlocked} de {list.length}</span></div>
    <div className="achievement-grid">{list.map(({ id, title, text, icon: Icon, value, goal }) => {
      const done = value >= goal
      return <article key={id} className={'achievement ' + (done ? 'done' : 'locked')}>
        <span className="tile-icon">{done ? <Icon size={20} /> : <Lock size={18} />}</span>
        <div><strong>{title}</strong><p>{text}</p>
          <progress aria-label={'Progreso de ' + title} max={goal} value={Math.min(value, goal)} />
          <small>{done ? '¡Conseguido!' : `${value} de ${goal}`}</small></div>
      </article>
    })}</div>
  </section>
}

