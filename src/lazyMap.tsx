import { lazy, Suspense } from 'react'
import type { ComponentProps } from 'react'
import { Loading } from './ui'

// Leaflet se carga bajo demanda: solo las pantallas con mapa lo descargan.
const LazyMap = lazy(() => import('./MapView').then(module => ({ default: module.MapView })))
export const MapView = (props: ComponentProps<typeof LazyMap>) =>
  <Suspense fallback={<div className={'leaflet-host ' + (props.className ?? '')}><Loading text="Cargando mapa…" /></div>}><LazyMap {...props} /></Suspense>
