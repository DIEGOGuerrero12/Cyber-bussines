import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, Check, Eye, Handshake, MapPin, Megaphone, Plus, ShieldCheck, Users } from 'lucide-react'
import { longDate, photo, today } from './data'
import type { Event } from './data'
import { MapView } from './lazyMap'
import { PlacePicker } from './PlacePicker'
import { municipalities, streetViewUrl } from './lib/hidalgo'
import * as api from './lib/api'
import type { Profile } from './lib/api'
import * as needsApi from './lib/needsApi'
import type { Need, NeedOffer, NeedUpdate } from './lib/needsApi'
import { byUrgency, coverage, distanceKm, headline, kindLabel, primaryAction, reportKinds, statusHelp, statusLabel, supportKinds, topicLabel, topics, urgencyLabel } from './lib/needs'
import type { ReportKind, SupportKind, Topic, Urgency } from './lib/needs'
import { DemoBadge, ErrorState, EventCard, Loading, ModerationBar, go, linkToEvent, timeAgo } from './ui'
import * as mod from './lib/moderation'
import { AiReviewButton, DictateButton, FlagBadge, Recommendations, ReportAssist } from './ia/Widgets'
import type { Flags } from './ia/Widgets'
import { similarNeeds } from './ia/guards'
import type { ReportSuggestion } from './ia/guards'

import { isUnreadableText, readableTextHint } from './lib/textQuality'
import { PdfDownloadButton } from './PdfDownloadButton'

type Notify = (text: string, kind?: 'ok' | 'error') => void
const failure = (problem: unknown) => problem instanceof Error ? problem.message : 'Ocurrió un error inesperado.'
export type NeedsState = 'loading' | 'error' | 'ok'

export const StatusPill = ({ status }: { status: Need['status'] }) => <span className={'badge need-status need-' + status}>{statusLabel[status]}</span>

/* ───────────── Tarjeta ───────────── */
export function NeedCard({ need, events, featured = false }: { need: Need; events: Event[]; featured?: boolean }) {
  const linked = events.find(event => event.needId === need.id && event.status === 'Activo')
  const action = primaryAction(need.status, need.items, need.offers, Boolean(linked))
  const href = action.kind === 'enroll' && linked ? linkToEvent(linked) : '#/necesidad/' + need.folio
  const summary = headline(need.items, need.offers)
  return <article className={'need-card card ' + (featured ? 'featured' : '')}>
    <div className="need-photo"><img src={photo(need.photoUrl || 'rio')} alt="" loading="lazy" /><StatusPill status={need.status} />{need.isDemo && <DemoBadge />}</div>
    <div className="need-body">
      <h3>{need.title}</h3>
      <p className="icon-line muted"><MapPin size={15} />{need.town} · Reporte ciudadano</p>
      <p className="chips"><span className="chip">{topicLabel(need.topic)}</span><span className={'chip urgency-' + need.urgency}>{need.neededBy ? 'Para el ' + longDate(need.neededBy) : urgencyLabel[need.urgency]}</span></p>
      <blockquote>«{need.description.length > 150 ? need.description.slice(0, 147) + '…' : need.description}»</blockquote>
      {summary && <p className="coverage-line">{summary}</p>}
      <div className="flex flex-wrap gap-2"><a className={'button ' + (action.kind === 'wait' ? 'outline' : 'primary')} href={href}>{action.label}</a>{action.kind !== 'wait' && <a className="button outline" href={'#/necesidad/' + need.folio}>Ver seguimiento</a>}</div>
    </div>
  </article>
}

/* ───────────── Tablero público ───────────── */
export function NeedsBoard({ needs, events, me, state, retry }: { needs: Need[]; events: Event[]; me: Profile | null; state: NeedsState; retry: () => void }) {
  const [town, setTown] = useState('')
  const [kind, setKind] = useState('')
  const [status, setStatus] = useState('')
  const [topic, setTopic] = useState('')
  const [urgency, setUrgency] = useState('')
  const open = needs.filter(need => !['pendiente', 'rechazada'].includes(need.status))
  const myTowns = me?.towns ?? []
  const [zone, setZone] = useState(myTowns.length > 0)
  const shown = [...open].sort(byUrgency).filter(need => (!zone || !myTowns.length || myTowns.includes(need.town)) && (!town || need.town === town) && (!kind || need.items.some(item => item.kind === kind)) && (!status || need.status === status) && (!topic || need.topic === topic) && (!urgency || need.urgency === urgency))
  const org = api.isOrg(me)
  return <><div className="section-heading"><div><span className="eyebrow">Caja de sugerencias</span><h1>{org ? 'Necesidades de la comunidad' : 'Necesidades ambientales'}</h1><p>{org ? 'Reportes ciudadanos que esperan apoyo. Ofrece lo que puedas aportar.' : 'Lo que vecinas y vecinos han detectado, y cómo va su atención.'}</p></div>{api.canReportNeed(me) && <a className="button primary" href="#/reportar"><Megaphone size={16} />Reportar una necesidad</a>}</div>
    {org && me && <Recommendations needs={needs} me={me} />}
    <div className="card filters mb-5"><select aria-label="Municipio" value={town} onChange={e => setTown(e.target.value)}><option value="">Municipio</option>{Array.from(new Set(open.map(need => need.town))).sort().map(item => <option key={item}>{item}</option>)}</select>
      <select aria-label="Tipo de apoyo" value={kind} onChange={e => setKind(e.target.value)}><option value="">Tipo de apoyo</option>{supportKinds.map(item => <option key={item} value={item}>{kindLabel[item]}</option>)}</select>
      <select aria-label="Estado" value={status} onChange={e => setStatus(e.target.value)}><option value="">Estado</option>{(['buscando', 'ofrecido', 'programada', 'resultado', 'atendido'] as const).map(item => <option key={item} value={item}>{statusLabel[item]}</option>)}</select>
      <select aria-label="Tema" value={topic} onChange={e => setTopic(e.target.value)}><option value="">Tema</option>{topics.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      <select aria-label="Urgencia" value={urgency} onChange={e => setUrgency(e.target.value)}><option value="">Urgencia</option>{(Object.keys(urgencyLabel) as Urgency[]).map(value => <option key={value} value={value}>{urgencyLabel[value]}</option>)}</select>
      {myTowns.length > 0 && <button type="button" className={'chip-button ' + (zone ? 'on' : '')} aria-pressed={zone} onClick={() => setZone(!zone)}>Mi zona ({myTowns.length} {myTowns.length === 1 ? 'municipio' : 'municipios'})</button>}
      {(town || kind || status || topic || urgency) && <button className="button outline" onClick={() => { setTown(''); setKind(''); setStatus(''); setTopic(''); setUrgency('') }}>Limpiar</button>}</div>
    {state === 'loading' ? <Loading text="Cargando reportes…" /> : state === 'error' ? <ErrorState text="No pudimos cargar los reportes." retry={retry} /> : <>
      <p className="results">{shown.length} {shown.length === 1 ? 'reporte' : 'reportes'}</p><div className="event-grid">{shown.map(need => <NeedCard key={need.id} need={need} events={events} />)}</div>
      {!shown.length && <p className="card panel">No hay reportes con esos filtros.{api.canReportNeed(me) && <> <a className="link" href="#/reportar">Reporta una necesidad</a>.</>}</p>}</>}</>
}

/* ───────────── Reportar una necesidad ───────────── */
type ItemDraft = { on: boolean; qty: string; label: string }
const blankItems = (): Record<SupportKind, ItemDraft> => Object.fromEntries(supportKinds.map(kind => [kind, { on: false, qty: '', label: '' }])) as Record<SupportKind, ItemDraft>

export function ReportNeed({ me, needs, start, notify, onCreated }: { me: Profile; needs: Need[]; start?: { lat: number; lng: number }; notify: Notify; onCreated: () => Promise<void> }) {
  const [f, setF] = useState({ title: '', description: '', town: '', location: '', caption: '', kind: 'aviso' as ReportKind, topic: 'residuos' as Topic, urgency: 'media' as Urgency, neededBy: '', contact: '' })
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(start ?? null)
  const [items, setItems] = useState(blankItems)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [mine, setMine] = useState<Set<string>>(new Set())
  const set = (key: keyof typeof f, value: string) => setF(previous => ({ ...previous, [key]: value }))
  const similar = useMemo(() => similarNeeds(f.title + ' ' + f.description, needs, f.town), [needs, f.title, f.description, f.town])
  const applySuggestion = (s: ReportSuggestion) => {
    setF(previous => ({ ...previous, title: previous.title.trim() ? previous.title : s.title, topic: s.topic, kind: s.kind, urgency: s.urgency }))
    setItems(previous => { const next = { ...previous }; for (const item of s.items) next[item.kind] = { on: true, qty: previous[item.kind].qty || (item.qty ? String(item.qty) : ''), label: previous[item.kind].label || item.label }; return next })
  }
  const nearby = useMemo(() => point ? needs.filter(need => !['pendiente', 'rechazada', 'atendido'].includes(need.status) && distanceKm(point, need) <= 0.5).slice(0, 3) : [], [needs, point])

  async function alsoSeen(need: Need) {
    try { await needsApi.supportNeed(need.id, me.id, true); setMine(previous => new Set(previous).add(need.id)); notify('Gracias: sumamos tu observación a ese reporte.'); await onCreated() } catch (problem) { notify(failure(problem), 'error') }
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    const chosen = supportKinds.filter(kind => items[kind].on)
    if (f.title.trim().length < 5) { setError('Escribe un título de al menos 5 caracteres.'); return }
    if (f.description.trim().length < 10) { setError('Cuéntanos qué está pasando (al menos 10 caracteres).'); return }
    if ([f.title, f.description].some(isUnreadableText)) { setError(readableTextHint); return }
    if (!f.town) { setError('Selecciona el municipio.'); return }
    if (!point) { setError('Marca un punto aproximado en el mapa, dentro de Hidalgo.'); return }
    if (!chosen.length) { setError('Elige qué apoyo crees que hace falta (o «Necesito orientación»).'); return }
    if (chosen.some(kind => items[kind].qty !== '' && (!Number.isInteger(Number(items[kind].qty)) || Number(items[kind].qty) < 1))) { setError('Las cantidades deben ser números enteros mayores a 0.'); return }
    if (file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024)) { setError('La fotografía debe ser JPG, PNG o WebP menor de 2 MB.'); return }
    if (f.neededBy && f.neededBy < today()) { setError('La fecha en que hace falta el apoyo no puede estar en el pasado.'); return }
    setBusy(true); setError('')
    try {
      const photoUrl = file ? await api.uploadImage(file, me.id) : ''
      const folio = await needsApi.createNeed({ kind: f.kind, topic: f.topic, urgency: f.urgency, neededBy: f.neededBy, contact: f.contact.trim(), title: f.title.trim(), description: f.description.trim(), town: f.town, location: f.location.trim(), lat: point.lat, lng: point.lng, photoUrl, photoCaption: f.caption.trim(), items: chosen.map(kind => ({ kind, qty: items[kind].qty === '' ? null : Number(items[kind].qty), label: items[kind].label.trim() })) }, me.id)
      notify('Reporte enviado. Folio: ' + folio)
      await onCreated()
      go('/necesidad/' + folio)
    } catch (problem) { setError(failure(problem)); setBusy(false) }
  }
  return <div className="wizard"><a href="#/necesidades" className="icon-line mb-4"><ArrowLeft size={16} />Volver a necesidades</a>
    <div className="section-heading"><div><span className="eyebrow">Caja de sugerencias</span><h1>Reportar una necesidad ambiental</h1><p>Tres preguntas cortas. Recibirás un folio y un enlace para ver qué pasó con tu reporte.</p></div></div>
    <form className="card wizard-form" onSubmit={submit}>
      <h2>1. ¿Dónde ocurre?</h2>
      <div className="fields"><label>Municipio<select value={f.town} onChange={e => set('town', e.target.value)} required><option value="">Selecciona…</option>{municipalities.map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Calle, colonia o referencia<textarea rows={2} className="compact-field" value={f.location} onChange={e => set('location', e.target.value.replace(/\n/g, ' '))} maxLength={160} placeholder="Ej. Av. Juárez, col. Centro" autoComplete="off" /></label>
        <PlacePicker town={f.town} query={f.location} point={point} onChange={(next, place) => { setPoint(next); setError(''); if (place?.town && !f.town) set('town', place.town) }} onError={setError} title="" help="" label="Selector de ubicación del reporte" /></div>
      {nearby.length > 0 && <div className="notice"><strong>Ya hay reportes cerca de ese punto.</strong> Si es el mismo problema, súmate en lugar de crear otro:
        <ul className="plain mt-2">{nearby.map(need => <li key={need.id} className="flex flex-wrap items-center justify-between gap-2"><span><a className="link" href={'#/necesidad/' + need.folio}>{need.title}</a> · {need.supports} {need.supports === 1 ? 'persona lo observó' : 'personas lo observaron'}</span><button type="button" className="button outline" disabled={mine.has(need.id) || need.supportedByMe} onClick={() => void alsoSeen(need)}>{mine.has(need.id) || need.supportedByMe ? 'Ya lo sumaste' : 'También lo observé'}</button></li>)}</ul></div>}
      <h2 className="mt-6">2. ¿Qué está pasando?</h2>
      <div className="fields"><div className="wide" role="radiogroup" aria-label="Tipo de reporte"><strong className="text-sm">Tipo de reporte</strong><div className="intent-chips mt-2">{reportKinds.map(([value, label]) => <button type="button" role="radio" aria-checked={f.kind === value} key={value} className={'chip-button ' + (f.kind === value ? 'on' : '')} onClick={() => setF(previous => ({ ...previous, kind: value }))}>{label}</button>)}</div></div>
        <label>Tema<select value={f.topic} onChange={e => setF(previous => ({ ...previous, topic: e.target.value as Topic }))}>{topics.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="wide">Título corto<textarea rows={2} className="compact-field" value={f.title} onChange={e => set('title', e.target.value.replace(/\n/g, ' '))} maxLength={140} placeholder="Ej. Basura en el parque" required /></label>
        <label className="wide">Descripción<textarea value={f.description} onChange={e => set('description', e.target.value)} maxLength={1500} placeholder="Cuenta lo que observas y desde cuándo. Si puedes, propón cómo ayudar." required /></label>
        <div className="wide ai-row"><ReportAssist text={f.title + '. ' + f.description} onApply={applySuggestion} /><DictateButton onText={text => set('description', (f.description + ' ' + text).trim())} /></div>
        {similar.filter(item => !nearby.some(near => near.id === item.need.id)).length > 0 && <div className="wide notice"><strong>Se parece a reportes que ya existen.</strong> Si es el mismo problema, súmate en lugar de crear otro:<ul className="plain mt-2">{similar.filter(item => !nearby.some(near => near.id === item.need.id)).map(item => <li key={item.need.id} className="flex flex-wrap items-center justify-between gap-2"><span><a className="link" href={'#/necesidad/' + item.need.folio}>{item.need.title}</a> · {item.need.town}</span><button type="button" className="button outline" disabled={mine.has(item.need.id) || item.need.supportedByMe} onClick={() => void alsoSeen(item.need)}>{mine.has(item.need.id) || item.need.supportedByMe ? 'Ya lo sumaste' : 'También lo observé'}</button></li>)}</ul></div>}
        <label>Fotografía (opcional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
        <label>¿Qué muestra la foto?<input value={f.caption} onChange={e => set('caption', e.target.value)} maxLength={200} placeholder="Fecha y qué se ve" /></label></div>
      <h2 className="mt-6">3. ¿Qué apoyo crees que hace falta?</h2>
      <div className="grid gap-2">{supportKinds.map(kind => <div key={kind} className={'item-row ' + (items[kind].on ? 'on' : '')}>
        <label className="check"><input type="checkbox" checked={items[kind].on} onChange={e => setItems({ ...items, [kind]: { ...items[kind], on: e.target.checked } })} />{kindLabel[kind]}</label>
        {items[kind].on && kind !== 'orientacion' && <><input type="number" min="1" aria-label={'Cantidad de ' + kindLabel[kind]} placeholder="Cantidad" value={items[kind].qty} onChange={e => setItems({ ...items, [kind]: { ...items[kind], qty: e.target.value } })} /><textarea rows={2} className="compact-field" aria-label={'Detalle de ' + kindLabel[kind]} placeholder="Detalle (ej. costales)" maxLength={80} value={items[kind].label} onChange={e => setItems({ ...items, [kind]: { ...items[kind], label: e.target.value.replace(/\n/g, ' ') } })} /></>}</div>)}</div>
      <h2 className="mt-6">4. ¿Para cuándo y cómo te contactamos?</h2>
      <div className="fields"><label>¿Para cuándo hace falta el apoyo?<input type="date" min={today()} value={f.neededBy} onChange={e => set('neededBy', e.target.value)} /></label>
        <label>Urgencia<select value={f.urgency} onChange={e => setF(previous => ({ ...previous, urgency: e.target.value as Urgency }))}>{(Object.keys(urgencyLabel) as Urgency[]).map(value => <option key={value} value={value}>{urgencyLabel[value]}</option>)}</select></label>
        <label className="wide">¿Cómo te contactamos? (opcional)<input value={f.contact} onChange={e => set('contact', e.target.value)} maxLength={200} placeholder="Teléfono o correo" /><small className="muted">Solo lo verán el administrador y la organización que coordine la atención.</small></label></div>
      <p className="notice mt-4">Tu nombre aparecerá en el reporte para que la comunidad sepa quién lo hizo.</p>
      {error && <p className="notice error mt-4" role="alert">{error}</p>}
      <div className="wizard-actions"><span className="muted">Un administrador revisa el reporte antes de publicarlo.</span><button className="button primary" disabled={busy}>{busy ? 'Enviando…' : 'Enviar reporte'}</button></div>
    </form></div>
}

/* ───────────── Línea de tiempo ───────────── */
function Timeline({ updates, canModerate, onChange, flags }: { updates: NeedUpdate[] | null; canModerate: boolean; onChange: () => void | Promise<void>; flags?: Flags }) {
  if (!updates) return <Loading />
  return <ol className="timeline">{updates.map(item => <li key={item.id} className={'tl-' + item.kind + (item.hidden ? ' is-hidden' : '')}><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })}</time>
    <p className="break-words">{item.note}</p><FlagBadge flag={flags?.[item.id]} />{item.hidden && <small>Oculto: {item.hiddenReason}</small>}{canModerate && item.kind === 'comentario' && <ModerationBar hidden={item.hidden} reason={item.hiddenReason} onHide={reason => mod.setHidden('need_updates', item.id, true, reason).then(onChange)} onShow={() => mod.setHidden('need_updates', item.id, false).then(onChange)} label="Ocultar comentario" />}{item.actorName && item.kind !== 'estado' && <small>{item.actorName}</small>}{item.evidenceUrl && <img src={item.evidenceUrl} alt="Evidencia del resultado" loading="lazy" />}</li>)}
    {!updates.length && <li><p className="muted">Todavía no hay movimientos.</p></li>}</ol>
}

/* ───────────── Ficha de seguimiento ───────────── */
type PageProps = { folio: string; me: Profile | null; events: Event[]; notify: Notify; reload: () => Promise<void> }

export function NeedPage({ folio, me, events, notify, reload }: PageProps) {
  const [need, setNeed] = useState<Need | null | undefined>(undefined)
  const [updates, setUpdates] = useState<NeedUpdate[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [contact, setContact] = useState('')
  const [flags, setFlags] = useState<Flags>({})
  const load = useCallback(() => {
    setFailed(false)
    needsApi.loadNeed(folio, me?.id).then(found => { setNeed(found); if (found) { needsApi.loadNeedUpdates(found.id).then(setUpdates).catch(() => setUpdates([])); needsApi.loadNeedContact(found.id).then(setContact).catch(() => setContact('')) } }).catch(() => setFailed(true))
  }, [folio, me?.id])
  useEffect(load, [load])
  const refresh = async () => { load(); await reload() }
  const run = async (action: () => Promise<unknown>, ok?: string) => { try { await action(); await refresh(); if (ok) notify(ok) } catch (problem) { notify(failure(problem), 'error') } }

  if (failed) return <ErrorState text="No se pudo cargar el reporte." retry={load} />
  if (need === undefined) return <Loading text="Cargando reporte…" />
  if (need === null) return <div className="card panel"><h1>No encontramos ese reporte</h1><p className="my-3">Revisa el folio, o puede que aún esté en revisión.</p><a className="button outline" href="#/necesidades">Ver necesidades</a></div>

  const admin = api.isAdmin(me), org = api.isOrg(me)
  const coordinator = Boolean(me && need.coordinatorId === me.id)
  const reviewer = api.canReviewNeed(me, need)
  const reporter = Boolean(me && need.reporterId === me.id)
  const linked = events.filter(event => event.needId === need.id)
  const liveEvent = linked.find(event => event.status === 'Activo' && event.date >= today())
  const covers = coverage(need.items, need.offers)
  const accepting = ['buscando', 'ofrecido', 'programada'].includes(need.status)
  const action = primaryAction(need.status, need.items, need.offers, Boolean(liveEvent))
  const coordinatorOffers = need.offers.filter(offer => offer.mode === 'coordinar' && offer.status === 'propuesta')
  const confirmedCoordinator = need.offers.find(offer =>
    need.coordinatorId && offer.orgId === need.coordinatorId && offer.mode === 'coordinar' && offer.status === 'aceptada')
  const coordinatorName = confirmedCoordinator?.orgName ?? (coordinator ? me?.organization || me?.name : undefined)
  const coordinatorLabel = coordinatorName ?? (need.coordinatorId ? 'Organización asignada' : 'Por confirmar')
  const pendingItems = need.items.filter((_, index) => !covers[index].done)
  const needsSummary = action.kind === 'result' ? 'La atención ya tiene un resultado documentado.'
    : need.status === 'rechazada' ? 'El reporte no está publicado.'
    : !accepting ? 'El reporte está en revisión.' : !need.items.length ? 'El reporte no detalla apoyos específicos.'
    : pendingItems.length ? headline(pendingItems, need.offers) : 'El apoyo solicitado ya está confirmado.'
  const showOfferAbove = org && me && action.kind === 'offer'

  function jumpToSection(id: string) {
    const section = document.getElementById(id)
    section?.focus({ preventScroll: true })
    section?.scrollIntoView({ block: 'start' })
  }

  return <><a href="#/necesidades" className="icon-line mb-4"><ArrowLeft size={16} />Todas las necesidades</a>
    <div className="card panel project-head"><div className="flex flex-wrap items-center gap-2"><StatusPill status={need.status} />{need.isDemo && <DemoBadge />}<span className="badge">Folio {need.folio}</span><span className="badge">{reportKinds.find(([value]) => value === need.kind)?.[1]}</span><span className="badge">{topicLabel(need.topic)}</span><span className={'badge chip urgency-' + need.urgency}>{urgencyLabel[need.urgency]}</span></div>
      <h1>{need.title}</h1><p className="icon-line muted"><MapPin size={15} />{need.location ? need.location + ', ' : ''}{need.town}, Hidalgo · Reporte de {need.reporterName} · {timeAgo(need.createdAt)}</p>
      <section className="need-next-step" aria-label="Resumen y siguiente paso">
        <dl className="need-next-step-details">
          <div><dt>Qué falta</dt><dd>{needsSummary}</dd></div>
          <div><dt>Quién coordina</dt><dd>{coordinatorLabel}</dd></div>
        </dl>
        {showOfferAbove ? <OfferForm need={need} me={me} notify={notify} onDone={refresh} cta="Ofrecer apoyo" />
          : action.kind === 'enroll' && liveEvent ? <a className="button primary" href={linkToEvent(liveEvent)}><Users size={16} />Inscribirme · {longDate(liveEvent.date)}</a>
          : action.kind === 'result' ? <button type="button" className="button primary" onClick={() => jumpToSection('need-result')}>Ver resultado</button>
          : action.kind === 'offer' ? <button type="button" className="button primary" onClick={() => jumpToSection('need-offers')}>Ver cómo ayudar</button>
          : <button type="button" className="button outline" onClick={() => jumpToSection('need-timeline')}>Ver seguimiento</button>}
      </section>
      <p className="notice">{statusHelp[need.status]}{need.status === 'rechazada' && need.reviewNote ? ' Motivo: ' + need.reviewNote : ''}</p>
      <p>{need.description}</p>{need.photoUrl && <figure><img className="evidence-photo" src={photo(need.photoUrl)} alt={need.photoCaption || 'Fotografía del reporte'} /><figcaption className="muted">{need.photoCaption}</figcaption></figure>}
      {need.photoUrl && (coordinator || admin) && <ModerationBar hidden={false} label="Quitar fotografía" confirmLabel="Quitar fotografía" onHide={reason => mod.removeNeedPhoto(need.id, reason).then(refresh)} />}
      {!need.photoUrl && need.photoRemovedReason && <p className="notice">Se quitó la fotografía de este reporte: {need.photoRemovedReason}</p>}
      <div className="flex flex-wrap gap-2">
        <PdfDownloadButton className="button outline" onDownload={async () => {
          const { downloadNeedPdf } = await import('./lib/reportPdf')
          const url = new URL('#/necesidad/' + encodeURIComponent(need.folio), window.location.href).href
          await downloadNeedPdf(need, { support: needsSummary, coordinator: coordinatorLabel }, url)
        }} />
        {me && !reporter && need.status !== 'pendiente' && need.status !== 'rechazada' && <button className="button outline" aria-pressed={need.supportedByMe} onClick={() => void run(() => needsApi.supportNeed(need.id, me.id, !need.supportedByMe))}><Eye size={16} />{need.supportedByMe ? 'Ya lo observaste' : 'También lo observé'} · {need.supports}</button>}
        {!me && <a className="button outline" href={'#/acceso'}>Inicia sesión para participar</a>}
        <a className="button outline" target="_blank" rel="noopener noreferrer" href={streetViewUrl(need.lat, need.lng)}><Eye size={16} />Street View</a></div></div>

    <section className="card panel mt-5"><h2>Cómo, cuándo y dónde apoyar</h2><div className="hww">
      <div><strong>Cómo</strong><p>{headline(need.items, need.offers) || 'No se indicó un apoyo específico.'}</p></div>
      <div><strong>Cuándo</strong><p>{need.neededBy ? 'Hace falta para el ' + longDate(need.neededBy) : urgencyLabel[need.urgency]}{need.neededBy ? ' · ' + urgencyLabel[need.urgency] : ''}</p></div>
      <div><strong>Dónde</strong><p>{need.location ? need.location + ', ' : ''}{need.town}</p><p className="flex flex-wrap gap-x-3"><a className="link" target="_blank" rel="noopener noreferrer" href={`https://www.openstreetmap.org/directions?to=${need.lat}%2C${need.lng}`}>Cómo llegar</a><a className="link" target="_blank" rel="noopener noreferrer" href={streetViewUrl(need.lat, need.lng)}>Street View</a></p></div>
      <div><strong>Contacto</strong><p>{contact || 'Se comparte solo con quien coordine la atención.'}</p></div></div></section>
    <div className="detail-layout mt-5"><div className="grid gap-5">
      <section className="card panel"><h2>Apoyo que hace falta</h2>
        {need.items.length ? <div className="grid gap-2 mt-3">{covers.map((cover, index) => <div key={need.items[index].id} className={'cover-row ' + (cover.done ? 'done' : '')}><div><strong>{kindLabel[cover.kind]}{need.items[index].label ? ' · ' + need.items[index].label : ''}</strong><small>{cover.qty != null ? `${cover.accepted} de ${cover.qty} confirmados` : cover.done ? 'Confirmado' : 'Sin confirmar'}{cover.proposed ? ` · ${cover.proposed} en propuesta` : ''}</small></div>{cover.qty != null && <progress max={cover.qty} value={Math.min(cover.accepted, cover.qty)} aria-label="Apoyo confirmado" />}{cover.done ? <span className="badge verified"><Check size={13} />Confirmado</span> : <span className="badge">Pendiente</span>}</div>)}</div> : <p className="muted mt-2">La persona que reportó no indicó apoyo específico.</p>}
        <p className="coverage-line mt-3">{headline(need.items, need.offers)}</p></section>

      <section id="need-offers" tabIndex={-1} className="card panel need-jump-target"><h2>Propuestas de apoyo</h2>
        <div className="grid gap-2 mt-3">{need.offers.map(offer => <OfferRow key={offer.id} offer={offer} need={need} me={me} admin={admin} reviewer={reviewer} coordinator={coordinator} run={run} />)}{!need.offers.length && <p className="muted">Aún no hay propuestas.</p>}</div>
        {org && accepting && me && !showOfferAbove && <OfferForm need={need} me={me} notify={notify} onDone={refresh} cta="Ofrecer apoyo" />}
        {!org && accepting && <p className="muted mt-3">Las empresas, instituciones y colectivos pueden ofrecer apoyo desde su cuenta de organización. Cuando se publique una jornada, podrás inscribirte como voluntario.</p>}</section>

      {(coordinator || reviewer) && <section className="card panel"><h2>Coordinación</h2>
        {reviewer && coordinatorOffers.length > 0 && !need.coordinatorId && <p className="notice mt-3">Hay {coordinatorOffers.length} {coordinatorOffers.length === 1 ? 'organización que se ofrece' : 'organizaciones que se ofrecen'} a coordinar. Confirma a una en «Propuestas de apoyo».</p>}
        {coordinator && me && <div className="grid gap-3 mt-3">
          {need.status === 'programada' || linked.length > 0 ? null : <button className="button primary w-fit" onClick={() => void run(async () => { const id = await needsApi.createJornadaFromNeed(need, me); go('/crear/' + id) })}><Plus size={16} />Crear jornada desde este reporte</button>}
          {linked.length > 0 && <div className="grid gap-2"><strong>Jornadas de este reporte</strong>{linked.map(event => <EventCard key={event.id} event={event} compact />)}</div>}
          {need.status === 'programada' && <ResultForm need={need} me={me} notify={notify} onDone={refresh} />}</div>}
        {reviewer && !coordinator && <div className="flex flex-wrap gap-2 mt-3">{need.status === 'resultado' && <button className="button primary" onClick={() => void run(() => needsApi.reviewNeed(need.id, 'atendido'), 'Marcado como atendido.')}><ShieldCheck size={16} />Marcar como atendido</button>}</div>}</section>}

      {reviewer && need.status === 'pendiente' && <section className="card panel"><h2>Revisión</h2>{!admin && <p className="muted mt-2">Este reporte es de tu zona: te toca decidir si se publica.</p>}<ReviewForm need={need} run={run} /></section>}

      {(need.status === 'resultado' || need.status === 'atendido') && <section id="need-result" tabIndex={-1} className="card panel need-jump-target"><h2>Resultado</h2><p className="my-2">{need.resultNote || 'El resultado se está documentando.'}</p>{need.resultUrl && <img className="evidence-photo" src={need.resultUrl} alt="Evidencia del resultado" loading="lazy" />}
        {need.status === 'resultado' && <p className="muted mt-2">¿El problema persiste? Cuéntalo en un comentario abajo.</p>}</section>}
    </div>
    <aside className="grid gap-5 content-start">
      <section id="need-timeline" tabIndex={-1} className="card panel need-jump-target"><h2>Seguimiento</h2>{(coordinator || admin) && updates && <AiReviewButton label="Revisar comentarios con IA" items={updates.filter(item => item.kind === 'comentario' && !item.hidden).map(item => ({ id: item.id, text: item.note }))} onFlags={setFlags} />}<div className="mt-3"><Timeline updates={updates} canModerate={coordinator || admin} onChange={refresh} flags={flags} /></div>
        {me && need.status !== 'pendiente' && need.status !== 'rechazada' && <CommentForm need={need} me={me} notify={notify} onDone={refresh} />}</section>
      <section className="card panel"><h2>Ubicación</h2><MapView className="map-board location-board mt-3" label={'Ubicación de ' + need.title} point={{ lat: need.lat, lng: need.lng }} /></section>
    </aside></div></>
}

function OfferRow({ offer, need, me, admin, reviewer, coordinator, run }: { offer: NeedOffer; need: Need; me: Profile | null; admin: boolean; reviewer: boolean; coordinator: boolean; run: (action: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const mine = Boolean(me && offer.orgId === me.id)
  return <div className={'offer-row ' + offer.status}><div><strong>{offer.orgName}</strong><small>{offer.mode === 'coordinar' ? 'Se ofrece a coordinar la atención' : `Aporta ${offer.quantity ?? ''} ${kindLabel[offer.kind].toLowerCase()}`}{offer.dueOn ? ` · para el ${longDate(offer.dueOn)}` : ''}</small><p>{offer.description}</p></div>
    <div className="flex flex-wrap items-center gap-2"><span className={'badge offer-' + offer.status}>{offer.status === 'propuesta' ? 'Propuesta' : offer.status === 'aceptada' ? 'Aceptada' : 'Rechazada'}</span>
      {offer.status === 'propuesta' && offer.mode === 'coordinar' && reviewer && (admin || !mine) && !need.coordinatorId && <button className="button primary" onClick={() => void run(() => needsApi.assignCoordinator(offer.id), 'Coordinación confirmada.')}><Handshake size={15} />Confirmar coordinación</button>}
      {offer.status === 'propuesta' && offer.mode === 'aportar' && (coordinator || admin) && <><button className="button primary" onClick={() => void run(() => needsApi.setOfferStatus(offer.id, 'aceptada'), 'Aportación aceptada.')}>Aceptar</button><button className="button outline danger" onClick={() => void run(() => needsApi.setOfferStatus(offer.id, 'rechazada'), 'Aportación rechazada.')}>Rechazar</button></>}
      {mine && offer.status === 'propuesta' && <button className="button outline" onClick={() => void run(() => needsApi.withdrawOffer(offer.id), 'Propuesta retirada.')}>Retirar</button>}</div></div>
}

function OfferForm({ need, me, notify, onDone, cta }: { need: Need; me: Profile; notify: Notify; onDone: () => Promise<void>; cta: string }) {
  const [open, setOpen] = useState(false)
  const pending = coverage(need.items, need.offers).find(cover => !cover.done)
  const [f, setF] = useState({ mode: 'aportar' as 'coordinar' | 'aportar', kind: (pending?.kind ?? 'materiales') as SupportKind, quantity: '', description: '', dueOn: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (f.description.trim().length < 3) { setError('Describe qué ofreces.'); return }
    if (isUnreadableText(f.description)) { setError(readableTextHint); return }
    if (f.quantity !== '' && (!Number.isInteger(Number(f.quantity)) || Number(f.quantity) < 1)) { setError('La cantidad debe ser un entero mayor a 0.'); return }
    if (f.dueOn && f.dueOn < today()) { setError('La fecha no puede estar en el pasado.'); return }
    setBusy(true); setError('')
    try { await needsApi.addOffer({ needId: need.id, mode: f.mode, kind: f.kind, quantity: f.quantity === '' ? null : Number(f.quantity), description: f.description.trim(), dueOn: f.dueOn }, me.id); notify('Propuesta enviada.'); setOpen(false); setF({ ...f, description: '', quantity: '' }); await onDone() }
    catch (problem) { setError(failure(problem)) } finally { setBusy(false) }
  }
  if (!open) return <button className="button primary mt-4" onClick={() => setOpen(true)}><Handshake size={16} />{cta}</button>
  return <form className="results-form" onSubmit={submit}><h3>Ofrecer apoyo</h3>
    <div className="fields"><label className="wide">¿Cómo puedes ayudar?<select value={f.mode} onChange={e => setF({ ...f, mode: e.target.value as 'coordinar' | 'aportar' })}><option value="aportar">Puedo aportar una parte</option><option value="coordinar">Puedo coordinar la atención</option></select></label>
      <label>Tipo de apoyo<select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as SupportKind })}>{supportKinds.map(kind => <option key={kind} value={kind}>{kindLabel[kind]}</option>)}</select></label>
      <label>Cantidad<input type="number" min="1" value={f.quantity} onChange={e => setF({ ...f, quantity: e.target.value })} placeholder="Ej. 20" /></label>
      <label className="wide">¿Qué ofreces?<textarea rows={2} className="compact-field" value={f.description} onChange={e => setF({ ...f, description: e.target.value })} maxLength={500} placeholder="Ej. Camioneta el sábado" /></label>
      <label>Para la fecha<input type="date" min={today()} value={f.dueOn} onChange={e => setF({ ...f, dueOn: e.target.value })} /></label></div>
    {error && <p className="notice error" role="alert">{error}</p>}<div className="flex gap-2"><button className="button primary" disabled={busy}>{busy ? 'Enviando…' : 'Enviar propuesta'}</button><button type="button" className="button outline" onClick={() => setOpen(false)}>Cancelar</button></div></form>
}

function ReviewForm({ need, run }: { need: Need; run: (action: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const [note, setNote] = useState('')
  const [reasonError, setReasonError] = useState(false)
  return <div className="grid gap-2 mt-3"><textarea rows={2} className="compact-field" aria-label="Motivo" aria-invalid={reasonError} aria-describedby={reasonError ? 'review-reason-error' : undefined} value={note} onChange={e => { setNote(e.target.value); setReasonError(false) }} placeholder="Motivo (obligatorio si no se publica)" />
    {reasonError && <p className="notice error" id="review-reason-error" role="alert">Escribe el motivo para no publicarlo.</p>}
    <div className="flex flex-wrap gap-2"><button className="button primary" onClick={() => void run(() => needsApi.reviewNeed(need.id, 'buscando'), 'Reporte publicado.')}><ShieldCheck size={16} />Publicar</button>
      <button className="button outline danger" onClick={() => { if (!note.trim()) { setReasonError(true); return } void run(() => needsApi.reviewNeed(need.id, 'rechazada', note.trim()), 'Reporte no publicado.') }}>No publicar</button></div></div>
}

function ResultForm({ need, me, notify, onDone }: { need: Need; me: Profile; notify: Notify; onDone: () => Promise<void> }) {
  const [note, setNote] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (note.trim().length < 5) { notify('Describe lo que se realizó.', 'error'); return }
    if (file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024)) { notify('La fotografía debe ser JPG, PNG o WebP menor de 2 MB.', 'error'); return }
    setBusy(true)
    try { const url = file ? await api.uploadImage(file, me.id) : ''; await needsApi.setNeedResult(need.id, me.id, note.trim(), url); notify('Resultado enviado a revisión.'); await onDone() } catch (problem) { notify(failure(problem), 'error') } finally { setBusy(false) }
  }
  return <form className="results-form" onSubmit={submit}><h3>Documentar el resultado</h3><p className="muted">Pasará a «Resultado en revisión» y un administrador lo marcará como atendido.</p>
    <label className="grid gap-1 text-sm font-semibold">¿Qué se hizo?<textarea value={note} onChange={e => setNote(e.target.value)} maxLength={1000} placeholder="Describe lo realizado y si quedó trabajo pendiente" /></label>
    <label className="grid gap-1 text-sm font-semibold">Fotografía de evidencia<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
    <button className="button primary w-fit" disabled={busy}>{busy ? 'Enviando…' : 'Enviar resultado'}</button></form>
}

function CommentForm({ need, me, notify, onDone }: { need: Need; me: Profile; notify: Notify; onDone: () => Promise<void> }) {
  const [text, setText] = useState('')
  const [textError, setTextError] = useState('')
  return <form className="composer mt-4" onSubmit={e => { e.preventDefault(); const note = text.trim(); if (!note) return; if (isUnreadableText(note)) { setTextError(readableTextHint); return }; setText(''); needsApi.addNeedComment(need.id, me.id, note).then(onDone).then(() => notify('Comentario publicado.')).catch(problem => notify(failure(problem), 'error')) }}>
    <textarea rows={2} className="compact-field" required maxLength={1000} aria-label="Comentario sobre el reporte" aria-invalid={Boolean(textError)} aria-describedby={textError ? 'need-comment-error' : undefined} placeholder={need.status === 'resultado' ? '¿El problema persiste? Cuéntanos…' : 'Agrega un comentario…'} value={text} onChange={e => { setText(e.target.value); setTextError('') }} /><button className="button outline">Comentar</button>{textError && <p id="need-comment-error" className="notice error w-full" role="alert">{textError}</p>}</form>
}


/* ───────────── Cola de revisión: la hace quien corresponde (organización de la zona o administración) ───────────── */
export function reviewTasks(needs: Need[], me: Profile | null) {
  const mine = (need: Need) => api.canReviewNeed(me, need)
  const own = (need: Need) => Boolean(me && need.coordinatorId === me.id)
  return {
    pending: needs.filter(need => need.status === 'pendiente' && mine(need)),
    coordination: needs.filter(need => mine(need) && !need.coordinatorId && need.offers.some(offer => offer.mode === 'coordinar' && offer.status === 'propuesta' && (api.isAdmin(me) || offer.orgId !== me?.id))),
    results: needs.filter(need => need.status === 'resultado' && mine(need) && !own(need)),
  }
}

export function ReviewQueue({ needs, me }: { needs: Need[]; me: Profile | null }) {
  const { pending, coordination, results } = reviewTasks(needs, me)
  const empty = !pending.length && !coordination.length && !results.length
  return <div className="grid gap-2 mt-3">
    {pending.map(n => <a key={n.id} className="pending-row" href={'#/necesidad/' + n.folio}><StatusPill status={n.status} /><span>Publicar o rechazar: {n.title} · {n.town}</span></a>)}
    {coordination.map(n => <a key={n.id} className="pending-row" href={'#/necesidad/' + n.folio}><StatusPill status={n.status} /><span>Confirmar quién coordina: {n.title} · {n.town}</span></a>)}
    {results.map(n => <a key={n.id} className="pending-row" href={'#/necesidad/' + n.folio}><StatusPill status={n.status} /><span>Revisar resultado: {n.title} · {n.town}</span></a>)}
    {empty && <p className="muted">No hay reportes pendientes.</p>}</div>
}

export function ReviewPage({ needs, me }: { needs: Need[]; me: Profile | null }) {
  const towns = me?.towns ?? []
  return <><div className="section-heading"><div><span className="eyebrow">Caja de sugerencias</span><h1>Reportes por revisar</h1><p>Los reportes ciudadanos de los municipios que atiendes los revisas tú: decides si se publican, confirmas quién coordina y das por atendidos los que ya tienen resultado.</p></div></div>
    {me?.orgStatus !== 'aprobada' ? <p className="notice">Tu organización aún no está verificada. Cuando la administración la apruebe podrás revisar reportes.</p>
      : !towns.length ? <p className="notice">Aún no indicas qué municipios atiendes. Agrégalos en <a className="link" href="#/cuenta">Mi cuenta</a> para recibir los reportes de tu zona.</p>
      : <p className="muted">Zona que atiendes: {towns.join(', ')}.</p>}
    <section className="card panel mt-4"><h2>Pendientes</h2><ReviewQueue needs={needs} me={me} /></section></>
}
