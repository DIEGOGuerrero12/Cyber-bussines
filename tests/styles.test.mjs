import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')

test('las reglas de imágenes y SVG no colapsan las capas del mapa (el recorte gris de Hidalgo)', () => {
  // Una regla global «svg { max-width: 100% }» deja con ancho 0 la capa del recorte, que vive en un contenedor de ancho 0.
  if (/\bsvg\b[^{}]*\{[^}]*max-width:\s*100%/.test(css)) {
    assert.match(css, /\.leaflet-container svg[^{}]*\{[^}]*max-width:\s*none\s*!important/, 'falta exceptuar las capas de Leaflet de max-width: 100%')
  }
})

test('el mapa sigue el tamaño de su contenedor', () => {
  const map = readFileSync(new URL('../src/MapView.tsx', import.meta.url), 'utf8')
  assert.match(map, /new ResizeObserver/)
  assert.match(map, /invalidateSize/)
  assert.match(map, /watcher\.disconnect\(\)/)
})
