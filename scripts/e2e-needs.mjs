// Recorrido completo de necesidades (migración 007) contra tu Supabase.
// Uso: E2E_ADMIN_EMAIL=... E2E_ADMIN_PASSWORD=... node --env-file=.env scripts/e2e-needs.mjs
// Necesita una cuenta de administrador para publicar el reporte y confirmar la coordinación.
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const stamp = Date.now()
const password = 'Prueba-' + stamp
const results = []
let passed = 0, failed = 0

async function check(name, fn) {
  try { await fn(); passed++; results.push(['PASS', name]) } catch (error) { failed++; results.push(['FAIL', name, error.message]) }
}
const ok = (value, message) => { if (!value) throw new Error(message) }
const must = ({ data, error }, what) => { if (error) throw new Error(what + ': ' + error.message); return data }
const rejected = (result, what) => { if (!result.error) throw new Error(what + ' debió ser rechazado'); return result.error.message }
const zero = (result, what) => { if (result.error) return; if (result.data && result.data.length) throw new Error(what + ' debió afectar 0 filas') }

async function signUp(label, role, organization = '') {
  const db = client()
  const email = `e2e-${stamp}-${label}@example.com`
  const { data, error } = await db.auth.signUp({ email, password, options: { data: { full_name: 'Prueba ' + label, role, organization } } })
  if (error || !data.session) throw new Error(`registro ${label}: ${error?.message ?? 'sin sesión'}`)
  return { db, id: data.user.id }
}
if (!process.env.E2E_ADMIN_EMAIL || !process.env.E2E_ADMIN_PASSWORD) { console.error('Faltan E2E_ADMIN_EMAIL y E2E_ADMIN_PASSWORD'); process.exit(1) }
const admin = client()
must(await admin.auth.signInWithPassword({ email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD }), 'login admin')
const R = await signUp('nr', 'ciudadano')
const V = await signUp('nv', 'ciudadano')
const A = await signUp('na', 'empresa', 'Comercio A')
const B = await signUp('nb', 'institucion', 'Colectivo B')
const anon = client()
const inside = { lat: 20.0868, lng: -98.3702 }
let need, offerA, offerB, projectId, eventId

await check('El reporte de demostración existe, es público y está marcado', async () => {
  const demo = must(await anon.from('needs').select('folio, is_demo, status, need_items(kind, qty), need_offers(status, quantity)').eq('folio', 'NE-2026-DEMO0001').single(), 'leer demo')
  ok(demo.is_demo && demo.status === 'ofrecido' && demo.need_items.length === 3 && demo.need_offers[0].quantity === 20, 'demo incompleto')
})
await check('Un punto fuera del contorno de Hidalgo se rechaza', async () => {
  rejected(await R.db.from('needs').insert({ reporter_id: R.id, title: 'Fuera de Hidalgo', description: 'Descripción suficiente', town: 'Tula de Allende', lat: 19.43, lng: -99.13 }), 'punto fuera')
})
await check('Una persona crea un reporte: queda «pendiente», con folio, aunque intente publicarlo', async () => {
  need = must(await R.db.from('needs').insert({ reporter_id: R.id, title: 'E2E basura junto al parque', description: 'Hay residuos acumulados desde hace semanas', town: 'Tulancingo de Bravo', location: 'junto al acceso', ...inside, status: 'buscando', is_demo: true }).select('id, folio, status, is_demo').single(), 'crear reporte')
  ok(need.status === 'pendiente' && need.is_demo === false && /^NE-\d{4}-[0-9A-F]{8}$/.test(need.folio), `estado=${need.status} demo=${need.is_demo} folio=${need.folio}`)
  must(await R.db.from('need_items').insert([{ need_id: need.id, kind: 'materiales', label: 'Costales', qty: 20 }, { need_id: need.id, kind: 'transporte', label: 'Camioneta', qty: 1 }, { need_id: need.id, kind: 'voluntarios', qty: 15 }]), 'items')
})
await check('Mientras está pendiente solo lo ven quien reportó y el administrador', async () => {
  ok(must(await anon.from('needs').select('id').eq('id', need.id), 'anon').length === 0, 'el público ve un reporte pendiente')
  ok(must(await V.db.from('needs').select('id').eq('id', need.id), 'otra persona').length === 0, 'otra persona ve un reporte pendiente')
  ok(must(await R.db.from('needs').select('id').eq('id', need.id), 'autor').length === 1, 'la autora no ve su reporte')
  ok(must(await admin.from('needs').select('id').eq('id', need.id), 'admin').length === 1, 'el admin no ve el reporte')
})
await check('Nadie más puede editar el reporte, ni siquiera quien lo creó', async () => {
  zero(await V.db.from('needs').update({ title: 'hackeado' }).eq('id', need.id).select(), 'otra persona edita')
  zero(await R.db.from('needs').update({ status: 'atendido' }).eq('id', need.id).select(), 'autora cambia estado')
})
await check('Una organización no puede ofrecer apoyo a un reporte que aún no es público', async () => {
  rejected(await A.db.from('need_offers').insert({ need_id: need.id, org_id: A.id, mode: 'aportar', kind: 'materiales', quantity: 20, description: 'Costales' }), 'oferta anticipada')
})
await check('El administrador publica el reporte y queda en la línea de tiempo', async () => {
  must(await admin.from('needs').update({ status: 'buscando' }).eq('id', need.id), 'publicar')
  ok(must(await anon.from('needs').select('id').eq('id', need.id), 'anon').length === 1, 'no es público')
  const line = must(await anon.from('need_updates').select('kind, note').eq('need_id', need.id), 'línea de tiempo')
  ok(line.some(item => /publicado/i.test(item.note)), 'sin entrada de publicación')
})
await check('«También lo observé»: cuenta una vez por persona', async () => {
  must(await V.db.from('need_supports').insert({ need_id: need.id, user_id: V.id }), 'sumar')
  rejected(await V.db.from('need_supports').insert({ need_id: need.id, user_id: V.id }), 'sumar dos veces')
  ok(must(await anon.from('need_supports').select('user_id').eq('need_id', need.id), 'contar').length === 1, 'conteo incorrecto')
})
await check('Una persona ciudadana no puede ofrecer apoyo', async () => {
  rejected(await V.db.from('need_offers').insert({ need_id: need.id, org_id: V.id, mode: 'aportar', kind: 'materiales', quantity: 5, description: 'Costales' }), 'oferta de ciudadano')
})
await check('La primera oferta pasa el reporte a «ofrecido» y queda en la línea de tiempo', async () => {
  offerA = must(await A.db.from('need_offers').insert({ need_id: need.id, org_id: A.id, mode: 'aportar', kind: 'materiales', quantity: 20, description: 'Aportamos 20 costales' }).select('id, status, org_name').single(), 'oferta A')
  ok(offerA.status === 'propuesta' && offerA.org_name === 'Comercio A', 'oferta mal registrada')
  ok(must(await anon.from('needs').select('status').eq('id', need.id).single(), 'leer').status === 'ofrecido', 'no pasó a ofrecido')
  ok(must(await anon.from('need_updates').select('note').eq('need_id', need.id).eq('kind', 'oferta'), 'línea').length === 1, 'sin entrada de oferta')
})
await check('Otra organización se ofrece a coordinar; solo el administrador confirma la coordinación', async () => {
  offerB = must(await B.db.from('need_offers').insert({ need_id: need.id, org_id: B.id, mode: 'coordinar', kind: 'voluntarios', quantity: 15, description: 'Coordinamos la jornada' }).select('id').single(), 'oferta B')
  rejected(await A.db.rpc('assign_coordinator', { p_offer: offerB.id }), 'asignación por una organización')
  must(await admin.rpc('assign_coordinator', { p_offer: offerB.id }), 'asignar')
  const row = must(await anon.from('needs').select('coordinator_id').eq('id', need.id).single(), 'leer')
  ok(row.coordinator_id === B.id, 'la coordinación no quedó en B')
})
await check('Quien ofrece no puede aceptar su propia propuesta; quien coordina sí', async () => {
  zero(await A.db.from('need_offers').update({ status: 'aceptada' }).eq('id', offerA.id).select(), 'A se acepta sola')
  must(await B.db.from('need_offers').update({ status: 'aceptada' }).eq('id', offerA.id), 'B acepta')
  ok(must(await anon.from('need_offers').select('status').eq('id', offerA.id).single(), 'leer').status === 'aceptada', 'no quedó aceptada')
})
await check('Solo quien coordina puede crear la jornada del reporte', async () => {
  projectId = must(await B.db.from('projects').insert({ owner_id: B.id, title: 'E2E proyecto del reporte', category: 'Limpieza', town: 'Tulancingo de Bravo', ...inside }).select('id').single(), 'proyecto').id
  const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10)
  const base = { project_id: projectId, title: 'E2E jornada del reporte', category: 'Limpieza', activity: 'Limpieza', town: 'Tulancingo de Bravo', event_date: tomorrow, event_time: '09:00', capacity: 20, need_id: need.id, ...inside }
  const A2 = must(await A.db.from('projects').insert({ owner_id: A.id, title: 'E2E proyecto A', category: 'Limpieza', town: 'Tulancingo de Bravo', ...inside }).select('id').single(), 'proyecto A')
  rejected(await A.db.from('events').insert({ ...base, project_id: A2.id, organizer_id: A.id, status: 'Borrador' }), 'jornada por quien no coordina')
  await A.db.from('projects').delete().eq('id', A2.id)
  eventId = must(await B.db.from('events').insert({ ...base, organizer_id: B.id, status: 'Borrador' }).select('id').single(), 'jornada B').id
  ok(must(await anon.from('needs').select('status').eq('id', need.id).single(), 'leer').status === 'ofrecido', 'cambió de estado con un borrador')
})
await check('Al publicar la jornada, la atención queda «programada» y se avisa en la línea de tiempo', async () => {
  must(await B.db.from('events').update({ status: 'Activo' }).eq('id', eventId), 'publicar jornada')
  ok(must(await anon.from('needs').select('status').eq('id', need.id).single(), 'leer').status === 'programada', 'no quedó programada')
  const line = must(await anon.from('need_updates').select('note').eq('need_id', need.id), 'línea')
  ok(line.some(item => /Jornada programada/.test(item.note)), 'sin entrada de la jornada')
})
await check('La persona ciudadana se inscribe a la jornada del reporte', async () => {
  must(await V.db.from('enrollments').insert({ event_id: eventId, user_id: V.id }), 'inscribirse')
})
await check('Quien coordina documenta el resultado pero no puede darlo por atendido ni cambiar el reporte', async () => {
  rejected(await B.db.from('needs').update({ status: 'atendido' }).eq('id', need.id), 'atendido por la coordinación')
  await B.db.from('needs').update({ title: 'cambiado', status: 'resultado', result_note: 'Se retiraron 40 costales' }).eq('id', need.id)
  const row = must(await anon.from('needs').select('title, status, result_note').eq('id', need.id).single(), 'leer')
  ok(row.status === 'resultado' && row.result_note === 'Se retiraron 40 costales' && row.title === 'E2E basura junto al parque', `estado=${row.status} título=${row.title}`)
  must(await B.db.from('need_updates').insert({ need_id: need.id, actor_id: B.id, kind: 'resultado', note: 'Se retiraron 40 costales' }), 'entrada de resultado')
})
await check('Cualquier persona con sesión comenta, pero no puede escribir un «resultado»', async () => {
  must(await V.db.from('need_updates').insert({ need_id: need.id, actor_id: V.id, kind: 'comentario', note: 'El problema persiste en la esquina' }), 'comentar')
  rejected(await V.db.from('need_updates').insert({ need_id: need.id, actor_id: V.id, kind: 'resultado', note: 'falso' }), 'resultado falso')
})
await check('La persona que reportó ve todas las novedades de su reporte', async () => {
  const mine = must(await R.db.from('need_updates').select('note, needs!inner(reporter_id)').eq('needs.reporter_id', R.id), 'novedades')
  ok(mine.length >= 5, `solo ${mine.length} novedades`)
})
await check('El administrador marca el reporte como atendido', async () => {
  must(await admin.from('needs').update({ status: 'atendido' }).eq('id', need.id), 'atender')
  ok(must(await anon.from('needs').select('status').eq('id', need.id).single(), 'leer').status === 'atendido', 'no quedó atendido')
})

// Limpieza
await B.db.from('enrollments').delete().eq('event_id', eventId)
await B.db.from('events').update({ status: 'Borrador' }).eq('id', eventId); await B.db.from('events').delete().eq('id', eventId)
await B.db.from('projects').delete().eq('id', projectId)
await admin.from('needs').delete().eq('id', need.id)

for (const [state, name, why] of results) console.log(`${state.padEnd(4)} ${name}${why ? '\n       → ' + why : ''}`)
console.log(`\n${passed} correctas · ${failed} fallidas`)
process.exit(failed ? 1 : 0)
