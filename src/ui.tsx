import type { ReactNode } from 'react'
import { ArrowRight, Leaf, MapPin, Users } from 'lucide-react'
import { categories, dateParts, photo } from './data'
import type { Event } from './data'

export const linkToEvent = (event: Event) => '#/evento/' + event.id
export const go = (path: string) => { location.hash = path }

export function Brand() {
  return <a href="#/" className="brand"><span><Leaf size={19} /></span><strong>Yoltlalli<small>HIDALGO</small></strong></a>
}

export function Category({ name }: { name: string }) {
  return <span className={'badge category category-' + categories.indexOf(name)}>{name}</span>
}

export function EventCard({ event, compact = false }: { event: Event; compact?: boolean }) {
  const [day, month] = dateParts(event.date)
  if (compact) return <a href={linkToEvent(event)} className="compact card">
    <img src={photo(event.image)} alt="" loading="lazy" />
    <div><Category name={event.category} /><strong>{event.title}</strong><small>{event.town} · {day} {month}</small></div>
  </a>
  return <article className="event-card card">
    <div className="event-photo"><img src={photo(event.image)} alt="" loading="lazy" /><Category name={event.category} /><time dateTime={event.date}><strong>{day}</strong>{month}</time></div>
    <div className="event-content">
      <h3>{event.title}</h3>
      <p className="icon-line muted"><MapPin size={15} />{event.town}</p>
      <div className="event-bottom"><span className="icon-line"><Users size={15} />{event.joined} inscritos</span><a href={linkToEvent(event)} className="icon-line">Ver detalles <ArrowRight size={15} /></a></div>
    </div>
  </article>
}

export function Metrics({ items }: { items: { label: string; value: ReactNode; icon: typeof Leaf; note?: string }[] }) {
  return <div className="metrics">{items.map(({ label, value, icon: Icon, note }) =>
    <div className="metric card" key={label}><span className="tile-icon"><Icon size={19} /></span><div><small>{label}</small><strong>{value}</strong>{note && <small>{note}</small>}</div></div>
  )}</div>
}

export type Toast = { id: number; text: string; kind: 'ok' | 'error' }

export function Toasts({ items, dismiss }: { items: Toast[]; dismiss: (id: number) => void }) {
  return <div className="toasts" aria-live="polite">{items.map(item =>
    <div key={item.id} className={'toast ' + item.kind} role={item.kind === 'error' ? 'alert' : 'status'}><span>{item.text}</span><button aria-label="Cerrar aviso" onClick={() => dismiss(item.id)}>×</button></div>
  )}</div>
}

export function Loading({ text = 'Cargando…' }: { text?: string }) {
  return <div className="loading" role="status"><span className="spinner" />{text}</div>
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
