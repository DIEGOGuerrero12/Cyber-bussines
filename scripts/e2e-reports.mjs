// Check-in por QR, grupos, reportes con folio, perfil público y zona (migración 010) contra tu Supabase.
// Uso: E2E_ADMIN_EMAIL=... E2E_ADMIN_PASSWORD=... node --env-file=.env scripts/e2e-reports.mjs
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const stamp = Date.now(), password = 'Prueba-' + stamp
const results = []
let passed = 0, failed = 0
async function check(name, fn) { try { await fn(); passed++; results.push(['PASS', name]) } catch (error) { failed++; results.push(['FAIL', name, error.message]) } }
const ok = (value, message) => { if (!value) throw new Error(message) }
const must = ({ data, error }, what) => { if (error) throw new Error(what + ': ' + error.message); return data }
const rejected = (result, what) => { if (!result.error) throw new Error(what + ' debió ser rechazado'); return result.error.message }
const zero = (result, what) => { if (result.error) return; if (result.data && result.data.length) throw new Error(what + ' debió afectar 0 filas') }
async function signUp(label, role, organization = '') {
  const db = client()
  const { data, error } = await db.auth.signUp({ email: `e2e-${stamp}-${label}@example.com`, password, options: { data: { full_name: 'Prueba ' + label, role, organization } } })
  if (error || !data.session) throw new Error(`registro ${label}: ${error?.message ?? 'sin sesión'}`)
  return { db, id: data.user.id }
}
if (!process.env.E2E_ADMIN_EMAIL || !process.env.E2E_ADMIN_PASSWORD) { console.error('Faltan E2E_ADMIN_EMAIL y E2E_ADMIN_PASSWORD'); process.exit(1) }
const admin = client()
must(await admin.auth.signInWithPassword({ email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD }), 'login admin')
const A = await signUp('ra', 'empresa', 'Empresa Reportes A')
const B = await signUp('rb', 'institucion', 'Institución Reportes B')
const P1 = await signUp('p1', 'ciudadano')   // se inscribe y escanea el QR
const P2 = await signUp('p2', 'ciudadano')   // no inscrita
const anon = client()
const inside = { lat: 20.0868, lng: -98.3702 }
const mexicoToday = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
const tomorrow = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10)
let projectId, eventToday, eventLater, folio, measureV, code

await check('Preparación: proyecto y dos jornadas (una hoy y otra más adelante)', async () => {
  projectId = must(await A.db.from('projects').insert({ owner_id: A.id, title: 'E2E proyecto reportes', category: 'Reforestación', town: 'Tulancingo de Bravo', ...inside, goal_plants: 100, goal_area_m2: 400 }).select('id').single(), 'proyecto').id
  const base = { organizer_id: A.id, project_id: projectId, category: 'Reforestación', activity: 'Plantación', town: 'Tulancingo de Bravo', event_time: '09:00', end_time: '12:30', capacity: 10, status: 'Activo', ...inside }
  eventToday = must(await A.db.from('events').insert({ ...base, title: 'E2E jornada de hoy', event_date: mexicoToday }).select('id').single(), 'jornada hoy').id
  eventLater = must(await A.db.from('events').insert({ ...base, title: 'E2E jornada futura', event_date: tomorrow }).select('id').single(), 'jornada futura').id
})
await check('La inscripción guarda grupo y matrícula; la organización los ve', async () => {
  must(await P1.db.from('enrollments').insert({ event_id: eventToday, user_id: P1.id, group_name: 'Ecología 3A', member_code: '1723110020' }), 'inscribir P1')
  must(await P1.db.from('enrollments').insert({ event_id: eventLater, user_id: P1.id }), 'inscribir P1 (futura)')
  rejected(await P2.db.from('enrollments').insert({ event_id: eventToday, user_id: P2.id, group_name: 'x'.repeat(81) }), 'grupo demasiado largo')
  const rows = must(await A.db.from('enrollments').select('group_name, member_code').eq('event_id', eventToday), 'leer inscritas')
  ok(rows.length === 1 && rows[0].group_name === 'Ecología 3A' && rows[0].member_code === '1723110020', 'grupo y matrícula no coinciden')
})
await check('El código del QR solo lo ve la organización', async () => {
  code = crypto.randomUUID().replace(/-/g, '')
  must(await A.db.from('event_checkin').upsert({ event_id: eventToday, code }), 'crear código')
  must(await A.db.from('event_checkin').upsert({ event_id: eventLater, code: 'otro' + code }), 'código futuro')
  for (const [who, name] of [[P1.db, 'participante'], [B.db, 'otra organización'], [anon, 'público']]) ok((await who.from('event_checkin').select('code').eq('event_id', eventToday)).data?.length === 0, name + ' ve el código')
  rejected(await P1.db.from('event_checkin').insert({ event_id: eventLater, code: 'falso' }), 'participante crea código')
})
await check('Escanear el QR registra la asistencia solo el día de la jornada, con código válido y estando inscrita', async () => {
  rejected(await P1.db.rpc('check_in', { p_event: eventToday, p_code: 'codigo-equivocado' }), 'código equivocado')
  rejected(await P2.db.rpc('check_in', { p_event: eventToday, p_code: code }), 'persona no inscrita')
  rejected(await anon.rpc('check_in', { p_event: eventToday, p_code: code }), 'sin sesión')
  rejected(await P1.db.rpc('check_in', { p_event: eventLater, p_code: 'otro' + code }), 'jornada de otro día')
  const done = must(await P1.db.rpc('check_in', { p_event: eventToday, p_code: code }), 'check-in')
  ok(done.status === 'registrada', 'estado ' + done.status)
  must(await P1.db.rpc('check_in', { p_event: eventToday, p_code: code }), 'check-in repetido')
  ok(must(await A.db.from('enrollments').select('attendance').eq('event_id', eventToday).eq('user_id', P1.id).single(), 'leer').attendance === 'registrada', 'no quedó registrada')
})
await check('Confirmar a todas las registradas emite las constancias; la persona no puede confirmarse sola', async () => {
  zero(await P1.db.from('enrollments').update({ attendance: 'confirmada' }).eq('event_id', eventToday).eq('user_id', P1.id).select(), 'autoconfirmación')
  const confirmed = must(await A.db.from('enrollments').update({ attendance: 'confirmada' }).eq('event_id', eventToday).eq('attendance', 'registrada').select('user_id'), 'confirmar todas')
  ok(confirmed.length === 1, `se confirmaron ${confirmed.length}`)
  const certs = must(await A.db.from('certificates').select('folio, profiles(full_name)').eq('event_id', eventToday), 'constancias')
  ok(certs.length === 1 && /^YH-\d{4}-[0-9A-F]{8}$/.test(certs[0].folio) && certs[0].profiles.full_name === 'Prueba p1', 'constancia incorrecta')
  ok(must(await B.db.from('certificates').select('folio').eq('event_id', eventToday), 'otra organización').length === 0, 'otra organización ve constancias ajenas')
})
await check('La etapa de la foto solo admite antes, durante o después', async () => {
  const day = new Date().toISOString().slice(0, 10)
  rejected(await A.db.from('measurements').insert({ project_id: projectId, kind: 'plantacion', measured_on: day, planted: 1, method: 'x', evidence_stage: 'inventada', created_by: A.id }), 'etapa inválida')
  const ids = []
  for (const [stage, planted] of [['antes', 0], ['despues', 120]]) ids.push(must(await A.db.from('measurements').insert({ project_id: projectId, kind: 'plantacion', measured_on: day, planted, area_m2: 400, method: 'Conteo total', evidence_url: 'https://example.com/' + stage + '.jpg', evidence_caption: stage, evidence_stage: stage, created_by: A.id }).select('id').single(), 'medición ' + stage).id)
  measureV = ids[1]
  must(await admin.from('measurements').update({ status: 'verificada' }).eq('id', measureV), 'verificar')
  must(await A.db.from('measurements').insert({ project_id: projectId, kind: 'residuos', measured_on: day, waste_kg: 5, method: 'Báscula', created_by: A.id }), 'medición sin verificar')
})
await check('El reporte de impacto solo lo genera la organización dueña y usa solo lo verificado', async () => {
  rejected(await B.db.rpc('create_impact_report', { p_project: projectId }), 'reporte de otra organización')
  rejected(await anon.rpc('create_impact_report', { p_project: projectId }), 'reporte sin sesión')
  folio = must(await A.db.rpc('create_impact_report', { p_project: projectId }), 'crear reporte')
  ok(/^RI-\d{4}-[0-9A-F]{8}$/.test(folio), 'folio inválido ' + folio)
  const rec = must(await anon.rpc('verify_report', { p_folio: folio.toLowerCase() }), 'verificar')
  const s = rec.snapshot
  ok(s.totals.planted === 120 && s.totals.area_m2 === 400 && Number(s.totals.waste_kg) === 0, `totales ${JSON.stringify(s.totals)}`)
  ok(s.pending.reported === 2, 'debe indicar 2 mediciones pendientes (foto «antes» y residuos), sin contarlas')
  ok(s.measurements.length === 1 && s.measurements[0].stage === 'despues', 'solo debe incluir la medición verificada')
  ok(s.org.name === 'Empresa Reportes A' && s.project.title === 'E2E proyecto reportes', 'org o proyecto incorrectos')
  ok(s.events.length === 2, 'debe listar las dos jornadas')
})
await check('El reporte es una foto fija: no cambia aunque después se verifique otra medición', async () => {
  const other = must(await admin.from('measurements').select('id').eq('project_id', projectId).eq('kind', 'residuos').single(), 'residuos')
  must(await admin.from('measurements').update({ status: 'verificada' }).eq('id', other.id), 'verificar residuos')
  const rec = must(await anon.rpc('verify_report', { p_folio: folio }), 'verificar')
  ok(Number(rec.snapshot.totals.waste_kg) === 0, 'el reporte emitido cambió')
  const next = must(await A.db.rpc('create_impact_report', { p_project: projectId }), 'segundo reporte')
  ok(Number(must(await anon.rpc('verify_report', { p_folio: next }), 'leer').snapshot.totals.waste_kg) === 5, 'el reporte nuevo no incluye lo recién verificado')
})
await check('Los reportes solo los lista su dueña; un folio falso no se verifica', async () => {
  ok(must(await A.db.from('impact_reports').select('folio').eq('project_id', projectId), 'dueña').length === 2, 'la dueña no ve sus reportes')
  for (const [who, name] of [[B.db, 'otra organización'], [anon, 'público']]) ok((await who.from('impact_reports').select('folio').eq('project_id', projectId)).data?.length === 0, name + ' lista reportes')
  ok(must(await anon.rpc('verify_report', { p_folio: 'RI-2026-00000000' }), 'folio falso') === null, 'folio falso aceptado')
})
await check('El perfil público muestra logotipo, zona y solo impacto verificado de proyectos reales', async () => {
  must(await A.db.from('profiles').update({ logo_url: 'https://example.com/logo.png', towns: ['Tulancingo de Bravo', 'Tepeapulco'] }).eq('id', A.id), 'guardar perfil')
  zero(await B.db.from('profiles').update({ logo_url: 'https://example.com/robado.png' }).eq('id', A.id).select(), 'B edita el perfil de A')
  const org = must(await anon.rpc('org_impact', { p_org: A.id }), 'org_impact')
  ok(org.org.name === 'Empresa Reportes A' && org.org.logo === 'https://example.com/logo.png' && org.org.towns.length === 2, 'datos de la organización incorrectos')
  ok(org.totals.planted === 120 && org.projects.length === 1 && org.events === 2 && org.people === 1, `impacto ${JSON.stringify({ t: org.totals, p: org.projects.length, e: org.events, n: org.people })}`)
  ok(must(await anon.rpc('org_impact', { p_org: P1.id }), 'ciudadana') === null, 'una persona ciudadana no debe tener perfil de organización')
  await A.db.from('profiles').update({ org_status: 'aprobada' }).eq('id', A.id)
  ok(must(await anon.rpc('org_impact', { p_org: A.id }), 'otra vez').org.status === 'pendiente', 'la organización se auto-aprobó')
})
await check('El desglose de indicadores incluye municipio y organización', async () => {
  const rows = must(await anon.rpc('indicator_breakdown'), 'desglose')
  const row = rows.find(item => item.measurement_id === measureV)
  ok(row && row.town === 'Tulancingo de Bravo' && row.org === 'Empresa Reportes A', 'faltan municipio u organización')
})

// Limpieza
await A.db.from('enrollments').delete().eq('event_id', eventToday)
for (const id of [eventToday, eventLater]) { await A.db.from('events').update({ status: 'Borrador' }).eq('id', id); await A.db.from('events').delete().eq('id', id) }
await admin.from('measurements').update({ status: 'devuelta', review_note: 'limpieza' }).eq('project_id', projectId)
await A.db.from('measurements').delete().eq('project_id', projectId)
await A.db.from('projects').delete().eq('id', projectId)

for (const [state, name, why] of results) console.log(`${state.padEnd(4)} ${name}${why ? '\n       → ' + why : ''}`)
console.log(`\n${passed} correctas · ${failed} fallidas`)
process.exit(failed ? 1 : 0)
