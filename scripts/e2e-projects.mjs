// Prueba de punta a punta del modelo proyecto → jornada → medición (migración 005).
// Uso: node --env-file=.env scripts/e2e-projects.mjs
// Opcional: E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD para probar la verificación como administrador.
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const stamp = Date.now()
const password = 'Prueba-' + stamp
const results = []
let passed = 0, failed = 0, skipped = 0

async function check(name, fn) {
  try { const out = await fn(); if (out === 'skip') { skipped++; results.push(['SKIP', name]) } else { passed++; results.push(['PASS', name]) } }
  catch (error) { failed++; results.push(['FAIL', name, error.message]) }
}
const ok = (value, message) => { if (!value) throw new Error(message) }
const must = ({ data, error }, what) => { if (error) throw new Error(what + ': ' + error.message); return data }
const rejected = ({ error }, what) => { if (!error) throw new Error(what + ' debió ser rechazado'); return error.message }

async function signUp(label, role, organization = '') {
  const db = client()
  const email = `e2e-${stamp}-${label}@example.com`
  const { data, error } = await db.auth.signUp({ email, password, options: { data: { full_name: 'Prueba ' + label, role, organization } } })
  if (error) throw new Error(`registro ${label}: ${error.message}`)
  if (!data.session) throw new Error(`registro ${label}: sin sesión (¿confirmación de correo activa?)`)
  return { db, id: data.user.id, email }
}
const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10)
const inside = { lat: 20.0833, lng: -98.3633 }

const A = await signUp('pa', 'empresa', 'Empresa A').catch(e => { console.error(e.message); process.exit(1) })
const D = await signUp('pd', 'institucion', 'Institución D')
const B = await signUp('pb', 'ciudadano')
const C = await signUp('pc', 'ciudadano')
const anon = client()
let projectId, eventId, measureId

await check('Las organizaciones nuevas quedan «pendiente» y las personas ciudadanas «aprobada»', async () => {
  const a = must(await A.db.from('profiles').select('org_status').eq('id', A.id).single(), 'perfil A')
  const b = must(await B.db.from('profiles').select('org_status').eq('id', B.id).single(), 'perfil B')
  ok(a.org_status === 'pendiente' && b.org_status === 'aprobada', `A=${a.org_status} B=${b.org_status}`)
})
await check('Nadie puede aprobarse a sí mismo ni volverse administrador', async () => {
  await A.db.from('profiles').update({ org_status: 'aprobada' }).eq('id', A.id)
  await B.db.from('profiles').update({ role: 'admin' }).eq('id', B.id)
  ok(must(await A.db.from('profiles').select('org_status').eq('id', A.id).single(), 'A').org_status === 'pendiente', 'A se auto-aprobó')
  ok(must(await B.db.from('profiles').select('role').eq('id', B.id).single(), 'B').role === 'ciudadano', 'B se volvió admin')
})
await check('Los proyectos de demostración existen y están marcados', async () => {
  const demo = must(await anon.from('projects').select('id, is_demo').like('title', '%'), 'leer proyectos').filter(p => p.is_demo)
  ok(demo.length >= 3, `solo ${demo.length} proyectos demo`)
})
await check('Una persona ciudadana NO puede crear proyectos', async () => {
  rejected(await B.db.from('projects').insert({ owner_id: B.id, title: 'Intruso', category: 'Limpieza', town: 'Tulancingo de Bravo', ...inside }), 'proyecto de ciudadano')
})
await check('Un proyecto fuera del contorno de Hidalgo se rechaza', async () => {
  rejected(await A.db.from('projects').insert({ owner_id: A.id, title: 'Fuera', category: 'Limpieza', town: 'Tula de Allende', lat: 19.9, lng: -99.8 }), 'punto fuera de Hidalgo')
})
await check('Una organización crea su proyecto', async () => {
  projectId = must(await A.db.from('projects').insert({ owner_id: A.id, title: 'E2E proyecto', category: 'Reforestación', town: 'Tulancingo de Bravo', ...inside, goal_plants: 100, goal_area_m2: 400 }).select('id').single(), 'crear proyecto').id
})
await check('Otra organización no puede editar el proyecto ni colgarle jornadas', async () => {
  const { data } = await D.db.from('projects').update({ title: 'hackeado' }).eq('id', projectId).select()
  ok(!data || data.length === 0, 'D editó un proyecto ajeno')
  rejected(await D.db.from('events').insert({ organizer_id: D.id, project_id: projectId, title: 'Intruso', category: 'Reforestación', town: 'Tulancingo de Bravo', status: 'Borrador' }), 'jornada en proyecto ajeno')
})
await check('Se crea una jornada con horario, apoyo y punto de reunión', async () => {
  eventId = must(await A.db.from('events').insert({ organizer_id: A.id, project_id: projectId, title: 'E2E plantación', category: 'Reforestación', activity: 'Plantación', support_type: 'Brigada general', town: 'Tulancingo de Bravo', event_date: tomorrow, event_time: '08:00', end_time: '11:00', capacity: 5, status: 'Activo', ...inside, lat: 20.0846, lng: -98.3651 }).select('id').single(), 'crear jornada').id
  const read = must(await anon.from('events').select('end_time, support_type, project_id').eq('id', eventId).single(), 'leer')
  ok(read.end_time === '11:00:00' && read.project_id === projectId, 'campos nuevos incorrectos')
})
let before
await check('Medición: siempre entra como «reportada», aunque intente entrar verificada', async () => {
  before = must(await anon.rpc('public_stats'), 'stats antes')
  measureId = must(await A.db.from('measurements').insert({ project_id: projectId, event_id: eventId, kind: 'plantacion', measured_on: new Date().toISOString().slice(0, 10), planted: 120, area_m2: 400, method: 'Conteo total', status: 'verificada', created_by: A.id }).select('id, status').single(), 'medición').id
  ok(must(await anon.from('measurements').select('status').eq('id', measureId).single(), 'leer').status === 'reportada', 'entró como verificada')
})
await check('El propietario no puede verificar su propia medición ni editarla a verificada', async () => {
  await A.db.from('measurements').update({ status: 'verificada' }).eq('id', measureId)
  ok(must(await anon.from('measurements').select('status').eq('id', measureId).single(), 'leer').status === 'reportada', 'se auto-verificó')
})
await check('Los indicadores públicos NO cuentan mediciones reportadas', async () => {
  const after = must(await anon.rpc('public_stats'), 'stats después')
  ok(Number(after.planted) === Number(before.planted), `planted cambió de ${before.planted} a ${after.planted}`)
})
await check('Los proyectos de demostración no cuentan en los indicadores', async () => {
  const rows = must(await anon.rpc('indicator_breakdown'), 'desglose')
  const demoIds = must(await anon.from('projects').select('id').eq('is_demo', true), 'demo').map(p => p.id)
  ok(!rows.some(r => demoIds.includes(r.project_id)), 'el desglose incluye proyectos demo')
})
await check('Revisión: vivos > revisados se rechaza', async () => {
  rejected(await A.db.from('measurements').insert({ project_id: projectId, kind: 'revision', measured_on: new Date().toISOString().slice(0, 10), reviewed: 10, alive: 12, method: 'Muestra', created_by: A.id }), 'vivos > revisados')
})
await check('Otra cuenta no puede registrar mediciones en un proyecto ajeno', async () => {
  rejected(await D.db.from('measurements').insert({ project_id: projectId, kind: 'residuos', measured_on: new Date().toISOString().slice(0, 10), waste_kg: 5, method: 'Báscula', created_by: D.id }), 'medición ajena')
})
await check('Acción necesaria y condición observada se guardan por separado', async () => {
  const id = must(await A.db.from('measurements').insert({ project_id: projectId, kind: 'revision', measured_on: new Date().toISOString().slice(0, 10), reviewed: 50, alive: 42, action_needed: 'riego', condition_note: 'viva', method: 'Muestra de 50', created_by: A.id }).select('id').single(), 'revisión').id
  const row = must(await anon.from('measurements').select('alive, action_needed, condition_note').eq('id', id).single(), 'leer')
  ok(row.alive === 42 && row.action_needed === 'riego' && row.condition_note === 'viva', 'campos incorrectos')
})
await check('Tareas: la organización las crea; otras cuentas no', async () => {
  must(await A.db.from('tasks').insert({ project_id: projectId, title: 'Riego del lote A', kind: 'riego', due_on: tomorrow, created_by: A.id }), 'tarea')
  rejected(await B.db.from('tasks').insert({ project_id: projectId, title: 'Intruso', kind: 'otra', created_by: B.id }), 'tarea de ciudadano')
  ok(must(await anon.from('tasks').select('id').eq('project_id', projectId), 'leer tareas').length === 1, 'las tareas no son públicas')
})
await check('Asistencia: inscrito → registrada → confirmada emite constancia con folio', async () => {
  must(await B.db.from('enrollments').insert({ event_id: eventId, user_id: B.id }), 'inscribir B')
  must(await C.db.from('enrollments').insert({ event_id: eventId, user_id: C.id }), 'inscribir C')
  must(await A.db.from('enrollments').update({ attendance: 'registrada' }).eq('event_id', eventId).eq('user_id', B.id), 'registrar')
  must(await A.db.from('enrollments').update({ attendance: 'confirmada' }).eq('event_id', eventId).eq('user_id', B.id), 'confirmar')
  const cert = must(await B.db.from('certificates').select('folio').eq('event_id', eventId), 'constancias B')
  ok(cert.length === 1 && /^YH-\d{4}-[0-9A-F]{8}$/.test(cert[0].folio), 'no se emitió una constancia con folio válido')
  const check = must(await anon.rpc('verify_certificate', { p_folio: cert[0].folio.toLowerCase() }), 'verificar')
  ok(check && check.name === 'Prueba pb' && check.event === 'E2E plantación', 'la verificación pública no coincide')
  ok(must(await C.db.from('certificates').select('folio').eq('event_id', eventId), 'constancias C').length === 0, 'C recibió constancia sin asistir')
})
await check('Una persona participante no puede marcarse su propia asistencia', async () => {
  await C.db.from('enrollments').update({ attendance: 'confirmada' }).eq('event_id', eventId).eq('user_id', C.id)
  ok(must(await A.db.from('enrollments').select('attendance').eq('event_id', eventId).eq('user_id', C.id).single(), 'leer').attendance === 'inscrito', 'C se confirmó sola')
})
await check('Una constancia inexistente no se verifica', async () => {
  ok(must(await anon.rpc('verify_certificate', { p_folio: 'YH-2026-00000000' }), 'verificar') === null, 'folio falso aceptado')
})
await check('Foro: tipo, municipio y cierre solo por la persona autora', async () => {
  const id = must(await B.db.from('posts').insert({ author_id: B.id, body: 'E2E necesito riego', kind: 'apoyo', town: 'Tulancingo de Bravo' }).select('id').single(), 'publicar').id
  await C.db.from('posts').update({ status: 'cerrada' }).eq('id', id)
  ok(must(await anon.from('posts').select('status').eq('id', id).single(), 'leer').status === 'abierta', 'C cerró una publicación ajena')
  must(await B.db.from('posts').update({ status: 'cerrada' }).eq('id', id), 'cerrar')
  ok(must(await anon.from('posts').select('status, kind').eq('id', id).single(), 'leer').status === 'cerrada', 'no se cerró')
  must(await B.db.from('posts').delete().eq('id', id), 'borrar')
})
await check('Administrador: verificar una medición actualiza el indicador una sola vez', async () => {
  const email = process.env.E2E_ADMIN_EMAIL, pass = process.env.E2E_ADMIN_PASSWORD
  if (!email || !pass) return 'skip'
  const admin = client()
  must(await admin.auth.signInWithPassword({ email, password: pass }), 'login admin')
  const stats0 = must(await anon.rpc('public_stats'), 'antes')
  must(await admin.from('measurements').update({ status: 'verificada', review_note: 'ok' }).eq('id', measureId), 'verificar')
  must(await admin.from('measurements').update({ status: 'verificada' }).eq('id', measureId), 'verificar otra vez')
  const stats1 = must(await anon.rpc('public_stats'), 'después')
  ok(Number(stats1.planted) - Number(stats0.planted) === 120, `el indicador subió ${Number(stats1.planted) - Number(stats0.planted)} (esperado 120)`)
  const rows = must(await anon.rpc('indicator_breakdown'), 'desglose')
  ok(rows.some(r => r.measurement_id === measureId), 'la medición no aparece en el desglose')
  must(await admin.from('measurements').update({ status: 'devuelta', review_note: 'limpieza de prueba' }).eq('id', measureId), 'devolver')
})

// Limpieza (lo que las políticas permiten)
for (const who of [B, C]) await who.db.from('enrollments').delete().eq('user_id', who.id)
await A.db.from('measurements').delete().eq('project_id', projectId)
await A.db.from('tasks').delete().eq('project_id', projectId)
await A.db.from('events').update({ status: 'Borrador' }).eq('id', eventId)
await A.db.from('events').delete().eq('id', eventId)
await A.db.from('projects').delete().eq('id', projectId)

for (const [state, name, why] of results) console.log(`${state.padEnd(4)} ${name}${why ? '\n       → ' + why : ''}`)
console.log(`\n${passed} correctas · ${failed} fallidas · ${skipped} omitidas`)
console.log(`Cuentas de prueba: e2e-${stamp}-{pa,pd,pb,pc}@example.com`)
process.exit(failed ? 1 : 0)
