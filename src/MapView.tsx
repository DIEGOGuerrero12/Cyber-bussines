import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { HIDALGO_BOUNDS, HIDALGO_CENTER, HIDALGO_RING, inHidalgo } from './lib/hidalgo'
import { categories } from './data'
import type { Event } from './data'

type Props = {
  events?: Event[]
  selectedId?: string
  onSelect?: (id: string) => void
  /** Modo selector / detalle: un solo punto. */
  point?: { lat: number; lng: number } | null
  onPick?: (lat: number, lng: number) => void
  onOutside?: () => void
  /** Marcadores del sitio del proyecto (distintos del punto de reunión). */
  sites?: { lat: number; lng: number; title: string }[]
  /** Necesidades y resultados (distintos de las jornadas por icono y color). */
  markers?: { id: string; lat: number; lng: number; kind: 'need' | 'result'; title: string }[]
  selectedMarker?: string
  /** Jornadas de organizaciones verificadas: id de la jornada → logotipo (puede ir vacío). */
  featured?: Record<string, string>
  onMarker?: (id: string) => void
  className?: string
  label: string
  /** Acerca el mapa a un lugar (p. ej. el municipio elegido) sin marcar ningún punto. */
  focus?: { lat: number; lng: number; zoom: number } | null
}

const icon = (category: string, selected: boolean) => L.divIcon({
  className: '',
  html: `<span class="pin pin-${Math.max(0, categories.indexOf(category))}${selected ? ' pin-on' : ''}"></span>`,
  iconSize: [34, 34], iconAnchor: [17, 34],
})

const outline = HIDALGO_RING.map(([lng, lat]) => [lat, lng] as [number, number])

const siteIcon = L.divIcon({ className: '', html: '<span class="site-pin"></span>', iconSize: [30, 30], iconAnchor: [15, 15] })

const NO_EVENTS: Event[] = []
const NO_MARKERS: NonNullable<Props['markers']> = []
const glyphIcon = (kind: 'need' | 'result', selected: boolean) => L.divIcon({ className: '', html: `<span class="glyph glyph-${kind}${selected ? ' pin-on' : ''}">${kind === 'need' ? '!' : '✓'}</span>`, iconSize: [34, 34], iconAnchor: [17, 17] })
const NO_FEATURED: Record<string, string> = {}
const featuredIcon = (category: string, selected: boolean, logo: string) => {
  const pin = document.createElement('span')
  pin.className = `pin pin-${Math.max(0, categories.indexOf(category))} pin-feat${selected ? ' pin-on' : ''}`
  if (logo) { const img = document.createElement('img'); img.src = logo; img.alt = ''; img.referrerPolicy = 'no-referrer'; pin.appendChild(img) }
  return L.divIcon({ className: '', html: pin, iconSize: [40, 40], iconAnchor: [20, 40] })
}
const NO_SITES: NonNullable<Props['sites']> = []

export function MapView({ events = NO_EVENTS, selectedId, onSelect, point, onPick, onOutside, sites = NO_SITES, markers = NO_MARKERS, selectedMarker, onMarker, featured = NO_FEATURED, className = '', label, focus }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const touchedRef = useRef(false)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const pickMarker = useRef<L.Marker | null>(null)
  const handlers = useRef({ onPick, onOutside })
  handlers.current = { onPick, onOutside }

  useEffect(() => {
    if (!host.current) return
    const bounds = L.latLngBounds(HIDALGO_BOUNDS)
    const instance = L.map(host.current, { center: HIDALGO_CENTER, zoom: 8, minZoom: 8, maxZoom: 18, maxBounds: bounds.pad(0.05), maxBoundsViscosity: 1, scrollWheelZoom: true, zoomSnap: 0.25 })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', maxZoom: 19 }).addTo(instance)
    // Todo lo que queda fuera de Hidalgo se cubre en gris: un polígono del mundo con el estado recortado.
    instance.createPane('mask').style.zIndex = '350'
    const world: [number, number][] = [[-90, -360], [-90, 360], [90, 360], [90, -360]]
    L.polygon([world, outline], { pane: 'mask', stroke: false, fillColor: '#D1D4D3', fillOpacity: 1, fillRule: 'evenodd', interactive: false }).addTo(instance)
    L.polygon(outline, { pane: 'mask', color: '#304F28', weight: 2.5, fill: false, interactive: false }).addTo(instance)
    instance.fitBounds(bounds, { padding: [8, 8] })
    layer.current = L.layerGroup().addTo(instance)
    // Leaflet no se entera cuando el contenedor cambia de tamaño (menú lateral, carga diferida, giro de pantalla):
    // sin esto el recorte gris quedaba con ancho 0 y se veía todo el país. Mientras nadie mueva el mapa, se reencuadra Hidalgo.
    const touch = () => { touchedRef.current = true }
    host.current.addEventListener('pointerdown', touch)
    host.current.addEventListener('wheel', touch, { passive: true })
    const watcher = new ResizeObserver(() => {
      instance.invalidateSize({ pan: false })
      if (!touchedRef.current) instance.fitBounds(bounds, { padding: [8, 8], animate: false })
    })
    watcher.observe(host.current)
    instance.on('click', (e: L.LeafletMouseEvent) => {
      if (!handlers.current.onPick) return
      if (inHidalgo(e.latlng.lat, e.latlng.lng)) handlers.current.onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)))
      else handlers.current.onOutside?.()
    })
    map.current = instance
    const element = host.current
    return () => { watcher.disconnect(); element.removeEventListener('pointerdown', touch); element.removeEventListener('wheel', touch); instance.remove(); map.current = null }
  }, [])

  useEffect(() => {
    const group = layer.current
    if (!group) return
    group.clearLayers()
    sites.forEach(site => L.marker([site.lat, site.lng], { icon: siteIcon, title: 'Proyecto: ' + site.title, alt: 'Proyecto: ' + site.title, keyboard: false, zIndexOffset: -100 }).addTo(group))
    markers.forEach(item => {
      const marker = L.marker([item.lat, item.lng], { icon: glyphIcon(item.kind, item.id === selectedMarker), title: item.title, alt: item.title, keyboard: true })
      marker.on('click', () => onMarker?.(item.id))
      marker.addTo(group)
    })
    events.filter(event => event.lat != null && event.lng != null).forEach(event => {
      const marker = L.marker([event.lat!, event.lng!], { icon: event.id in featured ? featuredIcon(event.category, event.id === selectedId, featured[event.id]) : icon(event.category, event.id === selectedId), title: event.title, keyboard: true, alt: event.title, zIndexOffset: event.id in featured ? 200 : 0 })
      marker.on('click', () => onSelect?.(event.id))
      marker.addTo(group)
    })
  }, [events, selectedId, onSelect, sites, markers, selectedMarker, onMarker, featured])

  // Enfoca el evento seleccionado.
  useEffect(() => {
    const instance = map.current
    const current = events.find(event => event.id === selectedId) ?? markers.find(item => item.id === selectedMarker)
    if (instance && current?.lat != null && current.lng != null) instance.flyTo([current.lat, current.lng], Math.max(instance.getZoom(), 11), { duration: .6 })
  }, [selectedId, selectedMarker]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const instance = map.current
    if (!instance) return
    pickMarker.current?.remove(); pickMarker.current = null
    if (point) {
      pickMarker.current = L.marker([point.lat, point.lng], { icon: icon('', true), keyboard: false }).addTo(instance)
      instance.flyTo([point.lat, point.lng], Math.max(instance.getZoom(), 13), { duration: .6 })
    }
  }, [point?.lat, point?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const instance = map.current
    if (!instance || !focus) return
    touchedRef.current = true
    instance.flyTo([focus.lat, focus.lng], focus.zoom, { duration: .6 })
  }, [focus?.lat, focus?.lng, focus?.zoom]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={host} className={'leaflet-host ' + className} role="application" aria-label={label} />
}
