import { useEffect, useMemo, useRef, useState } from 'react'
import { Bot, Lightbulb, Mic, MicOff, ShieldAlert, Sparkles } from 'lucide-react'
import { runIA } from './client'
import { allowedNumbers, cleanFlags, cleanReportSuggestion, fallbackSummary, impactData, onlyAllowedNumbers } from './guards'
import type { Risk, ReportSuggestion } from './guards'
import { longDate, schedule, spotsLeft, today } from '../data'
import type { Event } from '../data'
import type { Profile } from '../lib/api'
import type { Need } from '../lib/needsApi'
import { recommendNeeds, statusLabel } from '../lib/needs'
import type { SupportKind } from '../lib/needs'
import type { Snapshot } from '../lib/reports'
import { useAuth } from '../auth'
import { linkToEvent } from '../ui'

const message = (problem: unknown) => problem instanceof Error ? problem.message : 'Ocurrió un error inesperado.'
export const Disclaimer = ({ text = 'Sugerencia de IA: revísala antes de usarla.' }: { text?: string }) => <small className="ai-note"><Sparkles size={12} className="inline" /> {text}</small>

/* ───────────── Dictado por voz (voz del navegador, sin enviar audio a ningún servicio nuestro) ───────────── */
type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: ((event: any) => void) | null; onend: (() => void) | null; onerror: (() => void) | null }
const speech = (): (new () => Recognition) | null => (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null

export function DictateButton({ onText }: { onText: (text: string) => void }) {
  const [listening, setListening] = useState(false)
  const recognition = useRef<Recognition | null>(null)
  const Ctor = speech()
  useEffect(() => () => recognition.current?.stop(), [])
  if (!Ctor) return null
  function toggle() {
    if (listening) { recognition.current?.stop(); return }
    const instance = new Ctor!()
    instance.lang = 'es-MX'; instance.interimResults = false; instance.continuous = false
    instance.onresult = event => { const text = Array.from(event.results as ArrayLike<{ 0: { transcript: string } }>).map(result => result[0].transcript).join(' ').trim(); if (text) onText(text) }
    instance.onend = () => setListening(false)
    instance.onerror = () => setListening(false)
    recognition.current = instance
    setListening(true)
    instance.start()
  }
  return <button type="button" className={'button outline dictate ' + (listening ? 'on' : '')} aria-pressed={listening} onClick={toggle}>{listening ? <MicOff size={16} /> : <Mic size={16} />}{listening ? 'Escuchando… toca para parar' : 'Dictar'}</button>
}

/* ───────────── Reporte: completar el formulario a partir de lo que la persona cuenta ───────────── */
export function ReportAssist({ text, onApply }: { text: string; onApply: (suggestion: ReportSuggestion) => void }) {
  const [busy, setBusy] = useState(false)
  const [state, setState] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  async function run() {
    setBusy(true); setState(null)
    try {
      const raw = await runIA<Record<string, unknown>>('reporte', { texto: text })
      onApply(cleanReportSuggestion(raw))
      setState({ kind: 'ok', text: 'Completé el título, tema, tipo, urgencia y apoyos. Revisa y corrige lo que haga falta.' })
    } catch (problem) { setState({ kind: 'error', text: message(problem) }) } finally { setBusy(false) }
  }
  return <div className="ai-box"><button type="button" className="button outline" disabled={busy || text.trim().length < 15} onClick={() => void run()}><Sparkles size={16} />{busy ? 'Pensando…' : 'Completar con IA'}</button>
    <small className="muted">{text.trim().length < 15 ? 'Cuéntanos qué pasa (al menos una frase) y la IA llenará el resto.' : 'La IA propone título, tema, tipo, urgencia y apoyos; tú decides.'}</small>
    {state && <p className={'notice ' + (state.kind === 'error' ? 'error' : '')} role={state.kind === 'error' ? 'alert' : 'status'}>{state.text}{state.kind === 'ok' && <> <Disclaimer text="Generado por IA." /></>}</p>}</div>
}

/* ───────────── Moderación asistida: marca lo que conviene revisar (nunca oculta nada) ───────────── */
export type Flags = Record<string, { risk: Risk; reason: string }>
export function AiReviewButton({ items, onFlags, label = 'Revisar con IA' }: { items: { id: string; text: string }[]; onFlags: (flags: Flags) => void; label?: string }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('')
  async function run() {
    setBusy(true); setResult('')
    try {
      const flags = cleanFlags(await runIA<{ resultados?: unknown }>('moderar', { items }), items.map(item => item.id))
      onFlags(flags)
      const marked = Object.values(flags).filter(flag => flag.risk !== 'bajo').length
      setResult(marked ? `${marked} ${marked === 1 ? 'elemento merece' : 'elementos merecen'} revisión.` : 'No se marcó nada: todo parece normal.')
    } catch (problem) { setResult(message(problem)) } finally { setBusy(false) }
  }
  return <span className="ai-review"><button type="button" className="mod-open" disabled={busy || !items.length} onClick={() => void run()}><ShieldAlert size={13} className="inline" /> {busy ? 'Revisando…' : label}</button>{result && <small className="muted" role="status"> {result} <Disclaimer text="La IA solo sugiere: tú decides." /></small>}</span>
}
export function FlagBadge({ flag }: { flag?: { risk: Risk; reason: string } }) {
  if (!flag || flag.risk === 'bajo') return null
  return <span className={'badge flag flag-' + flag.risk} title={flag.reason}><ShieldAlert size={12} /> {flag.risk === 'alto' ? 'Revisar con prioridad' : 'Conviene revisar'}{flag.reason ? ': ' + flag.reason : ''}</span>
}

/* ───────────── Reporte de impacto: resumen ejecutivo con cifras verificadas ───────────── */
export function ImpactSummary({ snapshot, signedIn }: { snapshot: Snapshot; signedIn: boolean }) {
  const [busy, setBusy] = useState(false)
  const [out, setOut] = useState<{ resumen: string; logros: string[]; pendientes: string[]; ai: boolean; note?: string } | null>(null)
  const [error, setError] = useState('')
  async function run() {
    setBusy(true); setError('')
    try {
      const datos = impactData(snapshot)
      const result = await runIA<{ resumen: string; logros: string[]; pendientes: string[] }>('resumen', { datos })
      const allowed = allowedNumbers(datos)
      const texts = [result.resumen, ...result.logros, ...result.pendientes]
      // Si la IA menciona una cifra que no está en los datos verificados, se descarta todo su texto.
      if (!result.resumen || !texts.every(text => onlyAllowedNumbers(text, allowed)) || texts.some(text => /CO[₂2]/i.test(text))) setOut({ resumen: fallbackSummary(snapshot), logros: [], pendientes: [], ai: false, note: 'La IA mencionó una cifra que no está en los datos verificados, así que se muestra un resumen básico con las cifras exactas.' })
      else setOut({ ...result, ai: true })
    } catch (problem) { setError(message(problem)); setOut({ resumen: fallbackSummary(snapshot), logros: [], pendientes: [], ai: false }) } finally { setBusy(false) }
  }
  return <section className="ai-summary"><div className="no-print flex flex-wrap items-center gap-2"><h2>Resumen ejecutivo</h2>{signedIn && <button className="button outline" disabled={busy} onClick={() => void run()}><Sparkles size={16} />{busy ? 'Redactando…' : out ? 'Redactar de nuevo con IA' : 'Redactar con IA'}</button>}</div>
    {!out && <p className="muted no-print">{signedIn ? 'La IA redacta un resumen usando únicamente las cifras verificadas de este reporte.' : 'Inicia sesión para generar un resumen con IA.'}</p>}
    {error && <p className="notice no-print">{error} Mostramos un resumen básico.</p>}
    {out && <><p>{out.resumen}</p>{out.logros.length > 0 && <><strong>Logros</strong><ul className="plain">{out.logros.map(item => <li key={item}>{item}</li>)}</ul></>}{out.pendientes.length > 0 && <><strong>Pendientes</strong><ul className="plain">{out.pendientes.map(item => <li key={item}>{item}</li>)}</ul></>}
      <small className="muted">{out.ai ? 'Redactado con IA a partir de cifras verificadas; se comprobó que no incluya números ajenos a los datos.' : out.note ?? 'Resumen automático con las cifras verificadas.'}</small></>}</section>
}

/* ───────────── Bandeja del administrador: priorizar reportes ───────────── */
export function AdminPriority({ needs }: { needs: Need[] }) {
  const pending = useMemo(() => needs.filter(need => need.status === 'pendiente' || need.status === 'resultado' || (!need.coordinatorId && need.offers.some(offer => offer.mode === 'coordinar' && offer.status === 'propuesta'))), [needs])
  const [busy, setBusy] = useState(false)
  const [order, setOrder] = useState<{ id: string; prioridad: number; resumen: string }[] | null>(null)
  const [error, setError] = useState('')
  async function run() {
    setBusy(true); setError('')
    try {
      const out = await runIA<{ orden: { id: string; prioridad: number; resumen: string }[] }>('bandeja', { items: pending.map(need => ({ id: need.id, title: need.title, description: need.description, town: need.town, urgency: need.urgency, neededBy: need.neededBy, supports: need.supports })) })
      setOrder([...out.orden].sort((a, b) => a.prioridad - b.prioridad))
    } catch (problem) { setError(message(problem)) } finally { setBusy(false) }
  }
  if (!pending.length) return null
  return <div className="ai-box"><button className="button outline" disabled={busy} onClick={() => void run()}><Sparkles size={16} />{busy ? 'Priorizando…' : 'Priorizar con IA'}</button>
    {error && <p className="notice error" role="alert">{error}</p>}
    {order && <ol className="priority-list">{order.map(item => { const need = pending.find(candidate => candidate.id === item.id); return need ? <li key={item.id}><a className="pending-row" href={'#/necesidad/' + need.folio}><span className={'badge prio prio-' + item.prioridad}>Prioridad {item.prioridad}</span><span><strong>{need.title}</strong> · {need.town} · {statusLabel[need.status]}<small className="block">{item.resumen}</small></span></a></li> : null })}</ol>}
    {order && <Disclaimer text="Orden sugerido por IA: tú decides qué atender primero." />}</div>
}

/* ───────────── Recomendaciones para organizaciones (reglas explicables) ───────────── */
export function Recommendations({ needs, me }: { needs: Need[]; me: Profile }) {
  const recos = useMemo(() => {
    const pastKinds = Array.from(new Set(needs.flatMap(need => need.offers.filter(offer => offer.orgId === me.id).map(offer => offer.kind)))) as SupportKind[]
    return recommendNeeds(needs.map(need => ({ id: need.id, status: need.status, town: need.town, urgency: need.urgency, neededBy: need.neededBy, supports: need.supports, coordinatorId: need.coordinatorId, items: need.items, offers: need.offers })), { id: me.id, towns: me.towns, pastKinds }, today())
  }, [needs, me.id, me.towns])
  if (!recos.length) return null
  return <section className="card panel reco"><div className="flex items-center gap-2"><Lightbulb size={18} /><h2>Te recomendamos apoyar</h2></div><p className="muted">Según tu zona, lo que ya has ofrecido y la urgencia de cada caso.</p>
    <div className="grid gap-2 mt-3">{recos.map(reco => { const need = needs.find(item => item.id === reco.id)!; return <a key={reco.id} className="pending-row" href={'#/necesidad/' + need.folio}><span><strong>{need.title}</strong> · {need.town}<small className="block">{reco.reasons.join(' · ')}</small></span></a> })}</div></section>
}

/* ───────────── Asistente de ayuda para la ciudadanía ───────────── */
export function HelpAssistant({ events }: { events: Event[] }) {
  const me = useAuth().profile
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState<{ text: string; ids: string[] } | null>(null)
  const [error, setError] = useState('')
  const upcoming = useMemo(() => events.filter(event => event.status === 'Activo' && event.date >= today()).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 15), [events])
  async function ask() {
    if (question.trim().length < 4) return
    setBusy(true); setError('')
    try {
      const out = await runIA<{ respuesta: string; jornadas: string[] }>('ayuda', { pregunta: question, hoy: today(), eventos: upcoming.map(event => ({ id: event.id, titulo: event.title, fecha: event.date, horario: schedule(event), municipio: event.town, actividad: event.activity, lugares: spotsLeft(event) })) })
      setAnswer({ text: out.respuesta, ids: out.jornadas })
    } catch (problem) { setError(message(problem)) } finally { setBusy(false) }
  }
  return <section className="card panel help"><div className="flex items-center gap-2"><Bot size={18} /><h2>Pregúntale al asistente</h2></div>
    <p className="muted">Cómo participar, qué llevar o qué jornada te conviene este fin de semana.</p>
    {me ? <form className="grid gap-2 mt-3" onSubmit={e => { e.preventDefault(); void ask() }}>
      <textarea rows={2} aria-label="Tu pregunta" maxLength={400} value={question} onChange={e => setQuestion(e.target.value)} placeholder="Ej. ¿Qué jornada hay este sábado?" />
      <div className="flex flex-wrap gap-2"><button className="button primary" disabled={busy || question.trim().length < 4}>{busy ? 'Pensando…' : 'Preguntar'}</button><DictateButton onText={text => setQuestion(previous => (previous + ' ' + text).trim())} /></div></form>
      : <p className="notice mt-3"><a className="link" href="#/acceso">Inicia sesión</a> para preguntarle al asistente.</p>}
    {error && <p className="notice error mt-3" role="alert">{error}</p>}
    {answer && <div className="ai-answer" role="status"><p>{answer.text}</p>
      {answer.ids.map(id => upcoming.find(event => event.id === id)).filter((event): event is Event => Boolean(event)).map(event => <a key={event.id} className="pending-row" href={linkToEvent(event)}><span><strong>{event.title}</strong> · {event.town}<small className="block">{longDate(event.date)} · {schedule(event)} · {spotsLeft(event)} lugares</small></span></a>)}
      <Disclaimer text="Respuesta de IA basada en la ayuda de la plataforma y las jornadas publicadas." /></div>}</section>
}

