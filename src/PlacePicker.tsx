import { useState } from 'react'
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
}

/** Búsqueda de lugares y selector de punto, limitados al estado de Hidalgo. */
export function PlacePicker({ point, onChange, title, help, label, sites, onError }: Props) {
  const [search, setSearch] = useState('')
  const [places, setPlaces] = useState<Place[] | null>(null)
  const [searching, setSearching] = useState(false)
  async function look() {
    if (!search.trim()) return
    setSearching(true)
    try { setPlaces(await searchPlaces(search.trim() + ', Hidalgo')) } catch (problem) { onError(problem instanceof Error ? problem.message : 'No se pudo buscar el lugar.') } finally { setSearching(false) }
  }
  return <div className="wide place-picker"><strong>{title}</strong><small>{help}</small>
    <div className="place-search"><input aria-label="Buscar lugar en Hidalgo" placeholder="Buscar lugar, colonia o paraje…" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void look() } }} /><button type="button" className="button outline" onClick={() => void look()} disabled={searching}><Search size={16} />{searching ? 'Buscando…' : 'Buscar'}</button></div>
    {places && <ul className="place-results">{places.map(place => <li key={place.lat + ',' + place.lng}><button type="button" onClick={() => { onChange({ lat: place.lat, lng: place.lng }, place); setPlaces(null) }}><MapPin size={15} />{place.label}</button></li>)}{!places.length && <li className="muted">Sin resultados en Hidalgo. Marca el punto directamente en el mapa.</li>}</ul>}
    <MapView className="map-board picker" label={label} point={point} sites={sites} onPick={(lat, lng) => onChange({ lat, lng })} onOutside={() => onError('Ese punto queda fuera de Hidalgo. Elige una ubicación dentro del estado.')} />
    <small aria-live="polite">{point ? `Ubicación marcada: ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : 'Aún no has marcado un punto.'}</small></div>
}
