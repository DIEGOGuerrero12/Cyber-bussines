import assert from 'node:assert/strict'
import { test } from 'node:test'
import { attendanceCsv, beforeAfter, coveragePct, csvCell, groupSummary, hoursBetween, reportCsv, survivalPct, toCsv, volunteerHours } from '../src/lib/reports.ts'

test('las horas salen de la hora de inicio y término', () => {
  assert.equal(hoursBetween('08:00', '11:00'), 3)
  assert.equal(hoursBetween('08:30', '10:00'), 1.5)
  assert.equal(hoursBetween('08:00', ''), 2)            // sin término se asume 2 h
  assert.equal(hoursBetween('10:00', '09:00'), 2)       // nunca negativas
})

test('solo las asistencias confirmadas suman horas de voluntariado', () => {
  const list = [
    { attendance: 'confirmada', time: '08:00', endTime: '11:00' },
    { attendance: 'registrada', time: '08:00', endTime: '12:00' },
    { attendance: 'confirmada', time: '09:00', endTime: '10:30' },
  ]
  assert.equal(volunteerHours(list), 4.5)
})

test('el CSV escapa comas, comillas y saltos, y protege contra fórmulas de Excel', () => {
  assert.equal(csvCell('Ana, "la" jefa'), '"Ana, ""la"" jefa"')
  assert.equal(csvCell('=SUMA(A1:A2)'), "'=SUMA(A1:A2)")
  assert.equal(csvCell(-5), '-5')
  assert.equal(csvCell(null), '')
  assert.ok(toCsv([['a', 'b']]).startsWith('﻿'))
})

test('la asistencia se resume por grupo y se exporta con horas', () => {
  const rows = [
    { name: 'Ana', group: 'Ecología 3A', memberCode: '1723110020', attendance: 'confirmada' },
    { name: 'Luis', group: 'Ecología 3A', memberCode: '1723110021', attendance: 'registrada' },
    { name: 'Eva', group: '', memberCode: '', attendance: 'inscrito' },
    { name: 'Raúl', group: 'Sucursal Norte', memberCode: '', attendance: 'confirmada' },
  ]
  const summary = groupSummary(rows)
  assert.deepEqual(summary.find(item => item.group === 'Ecología 3A'), { group: 'Ecología 3A', enrolled: 2, registered: 2, confirmed: 1 })
  assert.deepEqual(summary.find(item => item.group === 'Sin grupo'), { group: 'Sin grupo', enrolled: 1, registered: 0, confirmed: 0 })
  const csv = attendanceCsv(rows, { title: 'Plantación', date: '2027-05-24', time: '08:00', endTime: '11:00' })
  const lines = csv.replace('﻿', '').split('\r\n')
  assert.equal(lines.length, 5)
  assert.match(lines[1], /Ana,Ecología 3A,1723110020,Asistencia confirmada,3$/)
  assert.match(lines[2], /Luis,Ecología 3A,1723110021,Asistencia registrada,0$/)
})

test('supervivencia y cobertura se calculan entre lo revisado', () => {
  assert.equal(survivalPct({ reviewed: 50, alive: 42 }), 84)
  assert.equal(survivalPct({ reviewed: 0, alive: 0 }), null)
  assert.equal(coveragePct({ reviewed: 50, planted: 200 }), 25)
})

test('antes y después: la primera foto «antes» y la última «después» del mismo lote', () => {
  const base = { kind: 'plantacion', plot: 'Lote A', planted: null, reviewed: null, alive: null, replaced: null, area_m2: null, waste_kg: null, method: null, action_needed: null, caption: null }
  const list = [
    { ...base, date: '2026-09-12', evidence_url: 'a1.jpg', stage: 'antes' },
    { ...base, date: '2026-09-13', evidence_url: 'a2.jpg', stage: 'antes' },
    { ...base, date: '2026-12-01', evidence_url: 'd1.jpg', stage: 'despues' },
    { ...base, plot: 'Lote B', date: '2026-09-12', evidence_url: 'b1.jpg', stage: 'antes' },   // sin «después»: no hay par
    { ...base, date: '2026-10-01', evidence_url: null, stage: 'durante' },
  ]
  const pairs = beforeAfter(list)
  assert.equal(pairs.length, 1)
  assert.equal(pairs[0].before.evidence_url, 'a1.jpg')
  assert.equal(pairs[0].after.evidence_url, 'd1.jpg')
})

test('el CSV del reporte incluye el folio, el resumen verificado y cada medición', () => {
  const snap = {
    generated_at: '2026-12-01T10:00:00Z', project: { id: 'p', title: 'Bosque', category: 'Reforestación', town: 'Tulancingo de Bravo', site: null, lat: 20, lng: -98, goal: null, goal_plants: 200, goal_area_m2: 500, is_demo: false },
    org: { name: 'Empresa A', status: 'aprobada' }, totals: { planted: 200, reviewed: 50, alive: 42, area_m2: 500, waste_kg: 0 }, events: [], pending: { reported: 0, open_tasks: 0 },
    measurements: [{ kind: 'plantacion', date: '2026-09-12', plot: 'Lote A', planted: 200, reviewed: null, alive: null, replaced: null, area_m2: 500, waste_kg: null, method: 'Conteo total', action_needed: null, evidence_url: null, caption: null, stage: null }],
  }
  const csv = reportCsv('RI-2026-ABCD1234', snap).replace('﻿', '')
  assert.match(csv, /Reporte de impacto,RI-2026-ABCD1234/)
  assert.match(csv, /Supervivencia \(%\),84/)
  assert.match(csv, /2026-09-12,Plantación,Lote A,200/)
})
