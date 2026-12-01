import { useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertCircle, ArrowRight, CheckCircle2, Leaf, MapPin, Users, X } from 'lucide-react'
import { categories, dateParts, photo, schedule, spotsLeft } from './data'
import type { Event } from './data'
import type { MeasureStatus } from './lib/api'

export const linkToEvent = (event: Event) => '#/evento/' + event.id
export function download(name: string, content: Blob | string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url; link.download = name; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const go = (path: string) => { location.hash = path }
export const logoUrl = import.meta.env.BASE_URL + 'logo-yoltlalli.png'

export function Brand({ compact = false }: { compact?: boolean }) {
  return <a href="#/" className="brand" aria-label="Yoltlalli Hidalgo, inicio">
    {compact
      ? <><span className="brand-icon"><img src={logoUrl} alt="" width={40} height={40} /></span><strong>Yoltlalli<small>HIDALGO</small></strong></>
      : <img className="brand-wordmark" src={logoUrl} alt="" width={440} height={223} />}
  </a>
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

export type PageMessage = { id: number; text: string; kind: 'ok' | 'error' }

export function InlineMessages({ items, dismiss }: { items: PageMessage[]; dismiss: (id: number) => void }) {
  if (!items.length) return null
  return <div className="inline-messages">{items.map(item => {
    const Icon = item.kind === 'error' ? AlertCircle : CheckCircle2
    return <div key={item.id} className={'inline-message ' + item.kind}>
      <Icon size={19} aria-hidden="true" />
      <span role={item.kind === 'error' ? 'alert' : 'status'}>{item.text}</span>
      <button type="button" aria-label="Cerrar mensaje" onClick={() => dismiss(item.id)}><X size={17} aria-hidden="true" /></button>
    </div>
  })}</div>
}

export function ConfirmAction({ children, message, onConfirm, className = 'button outline', label }: {
  children: ReactNode; message: string; onConfirm: () => void | Promise<void>; className?: string; label?: string
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  async function confirm() {
    setBusy(true)
    try { await onConfirm() }
    finally { setBusy(false); close() }
  }

  return <div className="inline-confirm">
    <button type="button" className={className} ref={trigger} aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined}
      disabled={busy} onClick={() => setOpen(!open)}>{children}</button>
    {open && <div className="inline-confirm-body" id={id}>
      <p>{message}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="button primary" disabled={busy} onClick={() => void confirm()}>{busy ? 'Procesando…' : 'Confirmar'}</button>
        <button type="button" className="button outline" disabled={busy} onClick={close}>Volver</button>
      </div>
    </div>}
  </div>
}

export function Loading({ text = 'Cargando…' }: { text?: string }) {
  return <div className="loading" role="status">
    <span className="loading-spinner" aria-hidden="true" />
    <span className="sr-only">{text}</span>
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

/** Ocultar (con motivo) o volver a mostrar un contenido. Lo oculto sigue visible para quien lo publicó y para quien modera. */
export function ModerationBar({ hidden, reason, onHide, onShow, label = 'Ocultar', confirmLabel = 'Ocultar' }: { hidden: boolean; reason?: string; onHide: (reason: string) => Promise<void>; onShow?: () => Promise<void>; label?: string; confirmLabel?: string }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function run(action: () => Promise<void>, done: () => void) {
    setBusy(true); setError('')
    try { await action(); done() } catch (problem) { setError(problem instanceof Error ? problem.message : 'No se pudo completar.') } finally { setBusy(false) }
  }
  if (hidden) return <div className="mod-note" role="status"><span>Oculto{reason ? ': ' + reason : ''}</span>{onShow && <button type="button" className="button outline" disabled={busy} onClick={() => void run(onShow, () => undefined)}>Mostrar de nuevo</button>}</div>
  if (!open) return <button type="button" className="mod-open" onClick={() => setOpen(true)}>{label}</button>
  return <form className="mod-form" onSubmit={e => { e.preventDefault(); void run(() => onHide(text), () => { setOpen(false); setText('') }) }}>
    <input aria-label="Motivo" value={text} onChange={e => setText(e.target.value)} maxLength={200} placeholder="Motivo (lo verá quien lo publicó)" autoFocus />
    <div className="flex flex-wrap gap-2"><button className="button primary" disabled={busy}>{busy ? 'Un momento…' : confirmLabel}</button><button type="button" className="button outline" onClick={() => { setOpen(false); setError('') }}>Cancelar</button></div>
    {error && <p className="notice error" role="alert">{error}</p>}</form>
}
