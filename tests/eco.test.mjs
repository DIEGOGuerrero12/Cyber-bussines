import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildPlan, defaultParams, dueDate, pickSpecies } from '../src/eco/plan.ts'

const forest = { kind: 'Reforestación', areaM2: 500, terrain: 'ladera', vegetation: 'sin cobertura', water: 'en el sitio', maintainer: 'Brigada local', problem: 'Erosión' }

test('calcula plantas, personas y agua con parámetros visibles', () => {
  const plan = buildPlan(forest)
  const q = Object.fromEntries(plan.quantities.map(item => [item.label, item.value]))
  assert.equal(q['Plantas a establecer'], 56)           // 500 / 3² = 55.6 → 56
  assert.equal(q['Plantas a conseguir (con reserva)'], 65) // 56 × 1.15 = 64.4 → 65
  assert.equal(q['Personas necesarias'], 9)             // 65 / 8 = 8.1 → 9
  assert.equal(plan.species.reduce((sum, item) => sum + item.plants, 0), 65)
  assert.ok(plan.quantities.every(item => item.formula.length > 3))
})

test('si cambia la superficie, el plan cambia con el mismo código', () => {
  const small = buildPlan({ ...forest, areaM2: 200 }), big = buildPlan({ ...forest, areaM2: 1000 })
  const total = plan => plan.species.reduce((sum, item) => sum + item.plants, 0)
  assert.ok(total(big) > total(small))
  assert.equal(buildPlan(forest, { ...defaultParams, spacingM: 4 }).quantities[0].value, 32) // 500 / 16
})

test('sin agua no recomienda especies de ribera y evita aile y sauce', () => {
  const ids = pickSpecies('ladera', 'sin acceso').map(item => item.id)
  assert.ok(!ids.includes('alnus-acuminata') && !ids.includes('salix-bonplandiana'))
  assert.ok(pickSpecies('ribera', 'en el sitio').some(item => item.id === 'salix-bonplandiana'))
})

test('si el catálogo no alcanza, propone visita diagnóstica y no inventa cantidades', () => {
  const plan = buildPlan({ ...forest, terrain: 'ribera', water: 'sin acceso' })
  assert.equal(plan.diagnosticVisit.needed, true)
  assert.equal(plan.species.length, 0)
  assert.equal(plan.quantities.length, 0)
  assert.ok(plan.pending.some(text => /visita diagnóstica/i.test(text)))
})

test('marca los datos pendientes', () => {
  const plan = buildPlan({ ...forest, maintainer: '', water: 'sin acceso' })
  assert.ok(plan.pending.some(text => /mantenimiento/i.test(text)))
  assert.ok(plan.pending.some(text => /agua/i.test(text)))
})

test('la limpieza no estima kilogramos por adelantado', () => {
  const plan = buildPlan({ kind: 'Limpieza', lengthM: 300, waste: 'plástico', destination: 'Acopio municipal', problem: '' })
  assert.equal(plan.quantities.find(item => item.label === 'Personas necesarias').value, 12)
  assert.ok(plan.pending.some(text => /báscula/i.test(text)))
  assert.ok(!plan.quantities.some(item => item.unit === 'kg'))
})

test('las tareas se programan con respecto a la fecha de la jornada', () => {
  assert.equal(dueDate('2027-05-24', 30), '2027-06-23')
  assert.equal(dueDate('', 30), '')
})

import { inferEcosystem } from '../src/eco/plan.ts'
test('el ecosistema sale de la altitud y el municipio', () => {
  assert.equal(inferEcosystem(2151, 'Tulancingo de Bravo').ecosystem, 'bosque templado')
  assert.equal(inferEcosystem(1700, 'Ixmiquilpan').ecosystem, 'semiárido')
  assert.equal(inferEcosystem(120, 'Huejutla de Reyes').ecosystem, 'cálido húmedo')
  assert.equal(inferEcosystem(null).ecosystem, 'bosque templado')
})

test('las especies se filtran por ecosistema y altitud', () => {
  const ids = (ecosystem, altitude, terrain = 'ladera') => pickSpecies(terrain, 'en el sitio', { ecosystem, altitude }).map(item => item.id)
  assert.ok(ids('semiárido', 1700, 'plano').includes('prosopis-laevigata'))
  assert.ok(!ids('semiárido', 1700, 'plano').includes('pinus-greggii'))
  assert.ok(ids('cálido húmedo', 200, 'plano').includes('cedrela-odorata'))
  assert.ok(!ids('cálido húmedo', 200).includes('quercus-rugosa'))
  assert.ok(!ids('bosque templado', 1600).includes('pinus-montezumae'), 'el ocote no se da por debajo de 2,000 m')
  assert.ok(ids('bosque templado', 2150).length >= 3)
})

test('el plan trae temporada, técnicas y avisa si la jornada cae fuera de temporada', () => {
  const site = { town: 'Tulancingo de Bravo', lat: 20.08, lng: -98.37, altitudeM: 2151 }
  const inside = buildPlan({ ...forest, ...site, eventDate: '2027-07-10' })
  assert.equal(inside.season.inWindow, true)
  assert.equal(inside.season.label, 'junio a agosto')
  assert.equal(inside.site.ecosystem, 'bosque templado')
  assert.ok(inside.techniques.length >= 5)
  assert.ok(inside.species.every(item => item.planting && item.technique && item.stock))
  assert.ok(!inside.risks.some(item => item.level === 'alto'))

  const outside = buildPlan({ ...forest, ...site, eventDate: '2027-01-15' })
  assert.equal(outside.season.inWindow, false)
  assert.equal(outside.risks[0].level, 'alto')
  assert.match(outside.season.suggestion, /junio de 2027/)
  assert.equal(buildPlan({ ...forest, ...site, eventDate: '2027-09-15' }).season.suggestion, 'Conviene mover la jornada a junio de 2028, o asegurar riego frecuente y protección.')
})

test('sin altitud lo pide como dato pendiente y la semiárida no recibe pinos', () => {
  assert.ok(buildPlan(forest).pending.some(text => /altitud/i.test(text)))
  const dry = buildPlan({ ...forest, terrain: 'plano', town: 'Ixmiquilpan', altitudeM: 1700, eventDate: '2027-08-01' })
  assert.equal(dry.site.ecosystem, 'semiárido')
  assert.ok(dry.species.length > 0 && dry.species.every(item => !/Pinus/.test(item.scientific)))
})

import { summarize } from '../src/lib/measure.ts'
test('las mediciones no se suman dos veces: superficie por lote y última revisión', () => {
  const base = { projectId: 'p', planted: null, reviewed: null, alive: null, area: null, waste: null }
  const list = [
    { ...base, kind: 'plantacion', plotId: 'a', measuredOn: '2026-09-12', planted: 200, area: 500 },
    { ...base, kind: 'superficie', plotId: 'a', measuredOn: '2026-12-01', area: 500 },   // misma superficie, otra visita
    { ...base, kind: 'revision', plotId: 'a', measuredOn: '2026-10-12', reviewed: 40, alive: 36 },
    { ...base, kind: 'revision', plotId: 'a', measuredOn: '2026-12-12', reviewed: 50, alive: 42 }, // la más reciente
  ]
  const s = summarize(list)
  assert.equal(s.area, 500)
  assert.equal(s.planted, 200)
  assert.equal(s.reviewed, 50)
  assert.equal(s.survivalPct, 84)
  assert.equal(s.coveragePct, 25)
})
