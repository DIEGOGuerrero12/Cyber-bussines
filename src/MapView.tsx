import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { HIDALGO_BOUNDS, HIDALGO_CENTER, inHidalgo } from './lib/hidalgo'
import { categories } from './data'
import type { Event } from './data'

type Props = {
  events?: Event[]
  selectedId?: string
  onSelect?: (id: string) => void
  /** Modo selector: un solo punto que se mueve al hacer clic. */
  point?: { lat: number; lng: number } | null
  onPick?: (lat: number, lng: number) => void
  onOutside?: () => void
  className?: string
  label: string
}

const icon = (category: string, selected: boolean) => L.divIcon({
  className: '',
  html: `<span class="pin pin-${Math.max(0, categories.indexOf(category))}${selected ? ' pin-on' : ''}"></span>`,
  iconSize: [34, 34], iconAnchor: [17, 34],
})

export function MapView({ events = [], selectedId, onSelect, point, onPick, onOutside, className = '', label }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const pickMarker = useRef<L.Marker | null>(null)
  const handlers = useRef({ onPick, onOutside })
  handlers.current = { onPick, onOutside }

  useEffect(() => {
    if (!host.current) return
    const bounds = L.latLngBounds(HIDALGO_BOUNDS)
    const instance = L.map(host.current, { center: HIDALGO_CENTER, zoom: 8, minZoom: 8, maxZoom: 18, maxBounds: bounds.pad(0.08), maxBoundsViscosity: 1, scrollWheelZoom: true })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', maxZoom: 19 }).addTo(instance)
    L.rectangle(bounds, { color: '#1b593f', weight: 2, dashArray: '6 6', fill: false, interactive: false }).addTo(instance)
    instance.fitBounds(bounds)
    layer.current = L.layerGroup().addTo(instance)
    instance.on('click', (e: L.LeafletMouseEvent) => {
      if (!handlers.current.onPick) return
      if (inHidalgo(e.latlng.lat, e.latlng.lng)) handlers.current.onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)))
      else handlers.current.onOutside?.()
    })
    map.current = instance
    return () => { instance.remove(); map.current = null }
  }, [])

  useEffect(() => {
    const instance = map.current, group = layer.current
    if (!instance || !group) return
    group.clearLayers()
    const located = events.filter(event => event.lat != null && event.lng != null)
    located.forEach(event => {
      const marker = L.marker([event.lat!, event.lng!], { icon: icon(event.category, event.id === selectedId), title: event.title, keyboard: true, alt: event.title })
      marker.on('click', () => onSelect?.(event.id))
      marker.addTo(group)
    })
  }, [events, selectedId, onSelect])

  // Enfoca el evento seleccionado.
  useEffect(() => {
    const instance = map.current
    const current = events.find(event => event.id === selectedId)
    if (instance && current?.lat != null && current.lng != null) instance.flyTo([current.lat, current.lng], Math.max(instance.getZoom(), 11), { duration: .6 })
  }, [selectedId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Punto único (selector de ubicación y detalle del evento).
  useEffect(() => {
    const instance = map.current
    if (!instance) return
    pickMarker.current?.remove(); pickMarker.current = null
    if (point) {
      pickMarker.current = L.marker([point.lat, point.lng], { icon: icon('', true), keyboard: false }).addTo(instance)
      instance.flyTo([point.lat, point.lng], Math.max(instance.getZoom(), 13), { duration: .6 })
    }
  }, [point?.lat, point?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={host} className={'leaflet-host ' + className} role="application" aria-label={label} />
}
