import type { ReactNode } from 'react'
import { ArrowRight, Leaf, MapPin, Users } from 'lucide-react'
import { categories, dateParts, photo, schedule, spotsLeft } from './data'
import type { Event } from './data'
import type { MeasureStatus } from './lib/api'

export const linkToEvent = (event: Event) => '#/evento/' + event.id
export const go = (path: string) => { location.hash = path }
export const logoUrl = import.meta.env.BASE_URL + 'icon-192.png'

export function Brand() {
  return <a href="#/" className="brand"><span><img src={logoUrl} alt="" width={40} height={40} /></span><strong>Yoltlalli<small>HIDALGO</small></strong></a>
}

export function Category({ name }: { name: string }) {
  return <span className={'badge category category-' + categories.indexOf(name)}>{name}</span>
}
export const DemoBadge = () => <span className="badge demo" title="Proyecto de demostración: no cuenta en los indicadores reales">Demostración</span>

const statusText: Record<MeasureStatus, string> = { reportada: 'Reportado', verificada: 'Verificado', devuelta: 'Devuelto para corrección', rechazada: 'Rechazado' }
export const StatusBadge = ({ status }: { status: MeasureStatus }) => <span className={'badge status status-' + status}>{statusText[status]}</span>

function Availability({ event }: { event: Event }) {
  const left = spotsLeft(event)
  if (event.status === 'Finalizado') return <span className="muted">Jornada finalizada</span>
  return <span className={'icon-line ' + (left === 0 ? 'full' : '')}><Users size={15} />{left === 0 ? 'Sin lugares' : left === 1 ? 'Queda 1 lugar' : `Quedan ${left} lugares`}</span>
}

export function EventCard({ event, compact = false }: { event: Event; compact?: boolean }) {
  const [day, month] = dateParts(event.date)
  const year = event.date.slice(0, 4)
  if (compact) return <a href={linkToEvent(event)} className="compact card">
    <img src={photo(event.image)} alt="" loading="lazy" />
    <div><Category name={event.category} /><strong>{event.title}</strong><small>{event.town} · {day} {month} {year}</small><small>{schedule(event)}</small></div>
  </a>
  return <article className="event-card card">
    <div className="event-photo"><img src={photo(event.image)} alt="" loading="lazy" /><Category name={event.category} />{event.isDemo && <DemoBadge />}<time dateTime={event.date}><strong>{day}</strong>{month}<small>{year}</small></time></div>
    <div className="event-content">
      <h3>{event.title}</h3>
      <p className="icon-line muted"><MapPin size={15} />{event.town}{event.location ? ' · ' + event.location : ''}</p>
      <p className="when">{schedule(event)}</p>
      <p className="chips"><span className="chip">{event.activity}</span><span className="chip">{event.support}</span></p>
      <div className="event-bottom"><Availability event={event} /><a href={linkToEvent(event)} className="icon-line">Ver detalles <ArrowRight size={15} /></a></div>
    </div>
  </article>
}

export function Metrics({ items }: { items: { label: string; value: ReactNode; icon: typeof Leaf; note?: string; href?: string }[] }) {
  return <div className="metrics">{items.map(({ label, value, icon: Icon, note, href }) => {
    const body = <><span className="tile-icon"><Icon size={19} /></span><div><small>{label}</small><strong>{value}</strong>{note && <small>{note}</small>}</div></>
    return href ? <a className="metric card linked" key={label} href={href}>{body}</a> : <div className="metric card" key={label}>{body}</div>
  })}</div>
}

export type Toast = { id: number; text: string; kind: 'ok' | 'error' }

export function Toasts({ items, dismiss }: { items: Toast[]; dismiss: (id: number) => void }) {
  return <div className="toasts" aria-live="polite">{items.map(item =>
    <div key={item.id} className={'toast ' + item.kind} role={item.kind === 'error' ? 'alert' : 'status'}><span>{item.text}</span><button aria-label="Cerrar aviso" onClick={() => dismiss(item.id)}>×</button></div>
  )}</div>
}

export function Loading({ text = 'Cargando…' }: { text?: string }) {
  return <div className="loading" role="status">
    <span className="loading-logo" aria-hidden="true"><img src={logoUrl} alt="" width={44} height={44} /></span>
    <span>{text}</span>
  </div>
}

/** Falla de carga con opción de reintentar (distinta del catálogo vacío). */
export function ErrorState({ text, retry }: { text: string; retry: () => void }) {
  return <div className="card panel error-state" role="alert"><p>{text}</p><button className="button outline" onClick={retry}>Reintentar</button></div>
}

export function timeAgo(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (minutes < 1) return 'hace un momento'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  const days = Math.round(hours / 24)
  return days < 30 ? `hace ${days} d` : new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
}
