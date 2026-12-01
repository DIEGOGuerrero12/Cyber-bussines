import assert from 'node:assert/strict'
import { test } from 'node:test'
import { allowedNumbers, cleanFlags, cleanReportSuggestion, fallbackSummary, impactData, numbersIn, onlyAllowedNumbers, similarNeeds, similarity } from '../src/ia/guards.ts'
import { recommendNeeds } from '../src/lib/needs.ts'

test('la sugerencia de la IA solo puede usar valores del catálogo', () => {
  const clean = cleanReportSuggestion({ titulo: '  Basura en el río  '.padEnd(200, 'x'), tema: 'hackeado', tipo: 'delito', urgencia: 'critica', apoyos: [
    { tipo: 'transporte', cantidad: 2, detalle: 'camioneta' }, { tipo: 'transporte', cantidad: 5, detalle: 'duplicado' },
    { tipo: 'drones', cantidad: 3, detalle: 'inventado' }, { tipo: 'materiales', cantidad: -4, detalle: 'costales' }, { tipo: 'voluntarios', cantidad: 2.5, detalle: '' },
  ] })
  assert.ok(clean.title.length <= 80)
  assert.equal(clean.topic, 'otro'); assert.equal(clean.kind, 'aviso'); assert.equal(clean.urgency, 'media')
  assert.deepEqual(clean.items.map(item => item.kind), ['transporte', 'orientacion', 'materiales', 'voluntarios'])   // sin duplicados; lo desconocido pasa a «orientación»
  assert.equal(clean.items[0].qty, 2)
  assert.equal(clean.items[2].qty, null)    // cantidad negativa
  assert.equal(clean.items[3].qty, null)    // cantidad no entera
})

test('se leen los números de un texto con miles, decimales y porcentajes', () => {
  assert.deepEqual(numbersIn('Se plantaron 1,200 ejemplares en 12.5 hectáreas con 84% de supervivencia.'), [1200, 12.5, 84])
  assert.deepEqual(numbersIn('Sin cifras aquí.'), [])
  assert.deepEqual(numbersIn('Terminó el 5.'), [5])
})

const snapshot = {
  generated_at: '2026-12-01T10:00:00Z',
  project: { id: 'p', title: 'Bosque de La Lagunilla', category: 'Reforestación', town: 'Tulancingo de Bravo', site: null, lat: 20, lng: -98, goal: null, goal_plants: 200, goal_area_m2: 500, is_demo: false },
  org: { name: 'Empresa A', status: 'aprobada' }, totals: { planted: 200, reviewed: 50, alive: 42, area_m2: 500, waste_kg: 0 },
  events: [{ title: 'Plantación', date: '2026-09-12', status: 'Finalizado', joined: 30, confirmed: 25 }], measurements: [], pending: { reported: 1, open_tasks: 2 },
}

test('un resumen que inventa una cifra se descarta; uno fiel a los datos se acepta', () => {
  const allowed = allowedNumbers(impactData(snapshot))
  assert.ok(allowed.has(200) && allowed.has(84) && allowed.has(25))
  assert.equal(onlyAllowedNumbers('Se verificaron 200 ejemplares y 84% de supervivencia entre los 50 revisados, en 2026.', allowed), true)
  assert.equal(onlyAllowedNumbers('Se plantaron 350 ejemplares.', allowed), false)       // 350 no está en los datos
  assert.equal(onlyAllowedNumbers('Capturó 12 toneladas de carbono.', allowed), false)
})

test('el resumen de respaldo usa solo cifras verificadas y sus pendientes', () => {
  const text = fallbackSummary(snapshot)
  assert.match(text, /200 ejemplares plantados/); assert.match(text, /84%/); assert.match(text, /1 medición pendiente de verificar/)
  assert.equal(onlyAllowedNumbers(text, allowedNumbers(impactData(snapshot))), true)
  assert.equal(/CO[₂2]/i.test(text), false)
})

test('las marcas de moderación solo valen para los ids enviados y con riesgos válidos', () => {
  const flags = cleanFlags({ resultados: [{ id: 'a', riesgo: 'alto', motivo: 'Insulto' }, { id: 'zzz', riesgo: 'alto', motivo: 'inyectado' }, { id: 'b', riesgo: 'extremo', motivo: 'x' }] }, ['a', 'b'])
  assert.deepEqual(Object.keys(flags), ['a', 'b'])
  assert.equal(flags.a.risk, 'alto'); assert.equal(flags.b.risk, 'bajo')
})

test('textos parecidos se detectan aunque cambien palabras y acentos', () => {
  assert.ok(similarity('Basura acumulada junto al río', 'Hay basura acumulada cerca del río') > 0.3)
  assert.ok(similarity('Basura acumulada junto al río', 'Tala de árboles en el cerro') < 0.1)
  const needs = [
    { id: '1', title: 'Residuos acumulados en el río', description: 'Basura y escombro junto al río de la colonia', status: 'buscando', town: 'Tulancingo de Bravo' },
    { id: '2', title: 'Tala sin permiso', description: 'Cortan árboles en el cerro', status: 'buscando', town: 'Tulancingo de Bravo' },
    { id: '3', title: 'Basura en el río', description: 'Basura en el río', status: 'atendido', town: 'Tulancingo de Bravo' },
    { id: '4', title: 'Basura en el río', description: 'Basura en el río de otro lugar', status: 'buscando', town: 'Tepeapulco' },
  ]
  const found = similarNeeds('Tiran basura y escombro en el río de mi colonia', needs, 'Tulancingo de Bravo')
  assert.deepEqual(found.map(item => item.need.id), ['1'])   // no sugiere atendidos, otros temas ni otro municipio
})

test('las recomendaciones para organizaciones salen de reglas explicables', () => {
  const today = '2027-05-20'
  const base = { coordinatorId: null, supports: 0, offers: [] }
  const needs = [
    { ...base, id: 'zona', status: 'buscando', town: 'Tulancingo de Bravo', urgency: 'media', neededBy: '', items: [{ kind: 'transporte', qty: 1 }] },
    { ...base, id: 'urgente', status: 'buscando', town: 'Tula de Allende', urgency: 'alta', neededBy: '2027-05-25', supports: 5, items: [{ kind: 'voluntarios', qty: 10 }] },
    { ...base, id: 'ya', status: 'buscando', town: 'Tulancingo de Bravo', urgency: 'alta', neededBy: '', items: [{ kind: 'transporte', qty: 1 }], offers: [{ kind: 'transporte', quantity: 1, status: 'propuesta', mode: 'aportar', orgId: 'org' }] },
    { ...base, id: 'cerrado', status: 'atendido', town: 'Tulancingo de Bravo', urgency: 'alta', neededBy: '', items: [{ kind: 'transporte', qty: 1 }] },
    { ...base, id: 'cubierto', status: 'ofrecido', town: 'Tulancingo de Bravo', urgency: 'alta', neededBy: '', items: [{ kind: 'materiales', qty: 5 }], offers: [{ kind: 'materiales', quantity: 5, status: 'aceptada', mode: 'aportar', orgId: 'otra' }] },
  ]
  const recos = recommendNeeds(needs, { id: 'org', towns: ['Tulancingo de Bravo'], pastKinds: ['transporte'] }, today)
  assert.deepEqual(recos.map(item => item.id), ['zona', 'urgente'])        // sin lo ya ofrecido, lo cerrado ni lo ya cubierto
  assert.ok(recos[0].reasons.some(reason => /tu zona/.test(reason)) && recos[0].reasons.some(reason => /transporte/.test(reason)))
  assert.ok(recos[1].reasons.includes('Es urgente') && recos[1].reasons.some(reason => /próximas dos semanas/.test(reason)))
})
