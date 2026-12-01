import { useEffect, useRef, useState } from 'react'
import { MapPin, Search } from 'lucide-react'
import { MapView } from './lazyMap'
import { searchPlaces } from './lib/hidalgo'
import type { Place } from './lib/hidalgo'

type Props = {
  point: { lat: number; lng: number } | null
  onChange: (point: { lat: number; lng: number }, place?: Place) => void
  title: string
  help: string
  label: string
  sites?: { lat: number; lng: number; title: string }[]
  onError: (message: string) => void
  /** Modo rápido: el municipio y la colonia vienen de campos externos; el mapa se acerca solo y se sugieren lugares al escribir. */
  town?: string
  query?: string
}

const townCache = new Map<string, Place | null>()

/** Búsqueda de lugares y selector de punto, limitados al estado de Hidalgo. */
export function PlacePicker({ point, onChange, title, help, label, sites, onError, town, query }: Props) {
  const quick = town !== undefined
  const [search, setSearch] = useState('')
  const [places, setPlaces] = useState<Place[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [focus, setFocus] = useState<{ lat: number; lng: number; zoom: number } | null>(null)
  const report = useRef(onError)
  report.current = onError

  async function look() {
    if (!search.trim()) return
    setSearching(true)
    try { setPlaces(await searchPlaces(search.trim() + ', Hidalgo')) } catch (problem) { onError(problem instanceof Error ? problem.message : 'No se pudo buscar el lugar.') } finally { setSearching(false) }
  }

  // Al elegir municipio, el mapa se acerca a él.
  useEffect(() => {
    if (!quick || !town) return
    let alive = true
    const done = (place: Place | null) => { if (alive && place) setFocus({ lat: place.lat, lng: place.lng, zoom: 12 }) }
    if (townCache.has(town)) { done(townCache.get(town) ?? null); return () => { alive = false } }
    searchPlaces(town + ', Hidalgo').then(found => { const best = found[0] ?? null; townCache.set(town, best); done(best) }).catch(() => undefined)
    return () => { alive = false }
  }, [quick, town])

  // Al escribir calle o colonia, se sugieren lugares dentro del municipio (con una pausa para no saturar el buscador).
  useEffect(() => {
    if (!quick) return
    const text = (query ?? '').trim()
    if (text.length < 3) { setPlaces(null); return }
    let alive = true
    setSearching(true)
    const timer = setTimeout(() => {
      searchPlaces([text, town, 'Hidalgo'].filter(Boolean).join(', '))
        .then(found => { if (alive) setPlaces(found) })
        .catch(() => { if (alive) setPlaces(null) })
        .finally(() => { if (alive) setSearching(false) })
    }, 700)
    return () => { alive = false; clearTimeout(timer); setSearching(false) }
  }, [quick, query, town])

  const choose = (place: Place) => { onChange({ lat: place.lat, lng: place.lng }, place); setFocus({ lat: place.lat, lng: place.lng, zoom: 17 }); setPlaces(null) }

  return <div className="wide place-picker">{title && <strong>{title}</strong>}{help && <small>{help}</small>}
    {!quick && <div className="place-search"><input aria-label="Buscar lugar en Hidalgo" placeholder="Buscar lugar o colonia…" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void look() } }} /><button type="button" className="button outline" onClick={() => void look()} disabled={searching}><Search size={16} />{searching ? 'Buscando…' : 'Buscar'}</button></div>}
    {quick && searching && <small className="muted" aria-live="polite">Buscando en el mapa…</small>}
    {places && <ul className="place-results">{places.map(place => <li key={place.lat + ',' + place.lng}><button type="button" onClick={() => choose(place)}><MapPin size={15} />{place.label}</button></li>)}{!places.length && <li className="muted">Sin resultados. Toca el mapa para marcar el punto.</li>}</ul>}
    <MapView className="map-board picker" label={label} point={point} sites={sites} focus={focus} onPick={(lat, lng) => onChange({ lat, lng })} onOutside={() => report.current('Ese punto queda fuera de Hidalgo. Elige una ubicación dentro del estado.')} />
    <small aria-live="polite">{point ? `Ubicación marcada: ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : quick ? 'Elige el municipio, escribe la calle o colonia y toca el mapa para marcar el punto.' : 'Aún no has marcado un punto.'}</small></div>
}
