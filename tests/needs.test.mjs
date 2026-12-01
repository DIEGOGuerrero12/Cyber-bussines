import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coverage, distanceKm, headline, primaryAction } from '../src/lib/needs.ts'

test('cobertura: lo confirmado y lo que falta se leen como en la tarjeta', () => {
  const items = [{ kind: 'materiales', qty: 20 }, { kind: 'transporte', qty: 1 }, { kind: 'voluntarios', qty: 15 }]
  const offers = [
    { kind: 'materiales', quantity: 20, status: 'aceptada', mode: 'aportar' },
    { kind: 'voluntarios', quantity: 9, status: 'aceptada', mode: 'aportar' },
    { kind: 'transporte', quantity: 1, status: 'propuesta', mode: 'aportar' },   // propuesta: aún no confirma
    { kind: 'voluntarios', quantity: 4, status: 'rechazada', mode: 'aportar' },  // rechazada: no cuenta
  ]
  const cover = coverage(items, offers)
  assert.equal(cover[0].done, true)
  assert.equal(cover[1].done, false)
  assert.equal(cover[1].proposed, 1)
  assert.equal(cover[2].remaining, 6)
  assert.equal(headline(items, offers), 'Materiales confirmados · Aún se necesita 1 transporte · Aún se necesitan 6 voluntarios')
  assert.equal(headline([{ kind: 'transporte', qty: null }], []), 'Aún se necesita transporte')
  assert.equal(headline([{ kind: 'transporte', qty: null }], [{ kind: 'transporte', quantity: 1, status: 'aceptada', mode: 'aportar' }]), 'Transporte confirmado')
})

test('la oferta de coordinar no cuenta como apoyo cubierto', () => {
  assert.equal(coverage([{ kind: 'voluntarios', qty: 5 }], [{ kind: 'voluntarios', quantity: 5, status: 'aceptada', mode: 'coordinar' }])[0].done, false)
})

test('el botón principal cambia según el estado y lo pendiente', () => {
  const items = [{ kind: 'materiales', qty: 20 }, { kind: 'transporte', qty: 1 }]
  const done = [{ kind: 'materiales', quantity: 20, status: 'aceptada', mode: 'aportar' }]
  assert.equal(primaryAction('ofrecido', items, done, false).label, 'Ofrecer transporte')
  assert.equal(primaryAction('buscando', [{ kind: 'voluntarios', qty: 3 }], [], false).label, 'Sumarme como voluntario')
  assert.equal(primaryAction('programada', items, done, true).label, 'Inscribirme')
  assert.equal(primaryAction('atendido', items, done, true).kind, 'result')
  assert.equal(primaryAction('pendiente', items, [], false).kind, 'wait')
})

test('distancia entre puntos para detectar reportes cercanos', () => {
  assert.ok(distanceKm({ lat: 20.0868, lng: -98.3702 }, { lat: 20.0870, lng: -98.3705 }) < 0.1)
  assert.ok(distanceKm({ lat: 20.0868, lng: -98.3702 }, { lat: 20.1228, lng: -98.7362 }) > 30)
})

import { byUrgency, topicLabel, urgencyLabel } from '../src/lib/needs.ts'
test('el tablero ordena lo urgente primero y, a igual urgencia, la fecha más cercana', () => {
  const list = [
    { id: 'a', urgency: 'baja', neededBy: '' },
    { id: 'b', urgency: 'media', neededBy: '2027-03-01' },
    { id: 'c', urgency: 'alta', neededBy: '2027-05-01' },
    { id: 'd', urgency: 'alta', neededBy: '2027-04-01' },
    { id: 'e', urgency: 'media', neededBy: '' },
  ].sort(byUrgency).map(item => item.id)
  assert.deepEqual(list, ['d', 'c', 'b', 'e', 'a'])
  assert.equal(topicLabel('bosque'), 'Bosque y árboles')
  assert.equal(topicLabel('inexistente'), 'Otro')
  assert.equal(urgencyLabel.alta, 'Urgente')
})
