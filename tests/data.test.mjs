import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dateParts, defaultImage, today } from '../src/data.ts'
import { inHidalgo, matchMunicipality, municipalities, streetViewUrl } from '../src/lib/hidalgo.ts'

test('formatea fechas de eventos y admite una fecha vacía', () => {
  assert.deepEqual(dateParts('2027-06-08'), ['08', 'JUN'])
  assert.deepEqual(dateParts(''), ['—', ''])
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/)
})

test('elige la portada según la categoría', () => {
  assert.equal(defaultImage('Limpieza'), 'rio')
  assert.equal(defaultImage('Conservación'), 'humedal')
  assert.equal(defaultImage('otra'), 'bosque')
})

test('busca en un catálogo de 84 municipios sin exigir acentos', () => {
  assert.equal(municipalities.length, 84)
  assert.equal(new Set(municipalities).size, 84)
  assert.equal(matchMunicipality('  Acaxochitlan '), 'Acaxochitlán')
  assert.equal(matchMunicipality('Tulancingo'), 'Tulancingo de Bravo')
  assert.equal(matchMunicipality('Monterrey'), '')
})

test('valida el contorno del mapa', () => {
  assert.equal(inHidalgo(20.0833, -98.3633), true)
  assert.equal(inHidalgo(21.41, -97.97), false)
  assert.equal(inHidalgo(19.58, -99.87), false)
  assert.equal(inHidalgo(NaN, -98.9), false)
})

test('genera un enlace de Street View con las coordenadas solicitadas', () => {
  const url = new URL(streetViewUrl(20.48, -98.9))
  assert.equal(url.searchParams.get('map_action'), 'pano')
  assert.equal(url.searchParams.get('viewpoint'), '20.48,-98.9')
})
