// Prueba de punta a punta contra el Supabase real del .env.
// Uso: node --env-file=.env scripts/e2e.mjs
// Crea 3 cuentas de prueba (e2e-*@example.com) y limpia lo que sus políticas permiten borrar.
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const stamp = Date.now()
const password = 'Prueba-' + stamp
const results = []
let passed = 0, failed = 0, skipped = 0

async function check(name, fn) {
  try {
    const out = await fn()
    if (out === 'skip') { skipped++; results.push(['SKIP', name]); return }
    passed++; results.push(['PASS', name])
  } catch (error) { failed++; results.push(['FAIL', name, error.message]) }
}
const ok = (value, message) => { if (!value) throw new Error(message) }
const must = ({ data, error }, what) => { if (error) throw new Error(what + ': ' + error.message); return data }
const rejected = ({ error }, what) => { if (!error) throw new Error(what + ' debió ser rechazado'); return error.message }

async function signUp(label, role, organization = '') {
  const db = client()
  const email = `e2e-${stamp}-${label}@example.com`
  const { data, error } = await db.auth.signUp({ email, password, options: { data: { full_name: 'Prueba ' + label, role, organization } } })
  if (error) throw new Error(`registro ${label}: ${error.message}`)
  if (!data.session) throw new Error(`registro ${label}: no devolvió sesión (¿sigue activa la confirmación de correo?)`)
  return { db, id: data.user.id, email }
}

const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10)
const yesterday = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10)
const base = { category: 'Limpieza', town: 'Tulancingo de Bravo', event_date: tomorrow, event_time: '09:00', capacity: 1 }
const inside = { lat: 20.0833, lng: -98.3633 }

const A = await signUp('a', 'empresa', 'Empresa de prueba').catch(e => { console.error(e.message); process.exit(1) })
const B = await signUp('b', 'ciudadano')
const C = await signUp('c', 'ciudadano')
const anon = client()
let eventId, draftId

await check('El perfil se crea solo con el rol correcto', async () => {
  const a = must(await A.db.from('profiles').select('role, organization').eq('id', A.id).single(), 'perfil A')
  const b = must(await B.db.from('profiles').select('role').eq('id', B.id).single(), 'perfil B')
  ok(a.role === 'empresa' && a.organization === 'Empresa de prueba' && b.role === 'ciudadano', 'rol/organización incorrectos')
})
await check('Iniciar sesión con correo y contraseña funciona', async () => {
  const fresh = client()
  const { data, error } = await fresh.auth.signInWithPassword({ email: B.email, password })
  ok(!error && data.session, 'login falló: ' + error?.message)
  const bad = await client().auth.signInWithPassword({ email: B.email, password: 'incorrecta-123' })
  ok(bad.error, 'una contraseña incorrecta no debió entrar')
})
await check('Una persona ciudadana NO puede crear eventos', async () => {
  rejected(await B.db.from('events').insert({ ...base, title: 'Intruso', status: 'Borrador', organizer_id: B.id }), 'insert de ciudadano')
})
await check('Empresa crea un borrador; el público no lo ve', async () => {
  draftId = must(await A.db.from('events').insert({ ...base, title: 'E2E borrador', status: 'Borrador', organizer_id: A.id }).select('id').single(), 'crear borrador').id
  ok(must(await anon.from('events').select('id').eq('id', draftId), 'leer anónimo').length === 0, 'el borrador es visible al público')
  ok(must(await B.db.from('events').select('id').eq('id', draftId), 'leer B').length === 0, 'el borrador es visible a otra cuenta')
  ok(must(await A.db.from('events').select('id').eq('id', draftId), 'leer A').length === 1, 'el organizador no ve su borrador')
})
await check('No se puede publicar sin fecha/municipio', async () => {
  rejected(await A.db.from('events').update({ status: 'Activo', event_date: null }).eq('id', draftId), 'publicar incompleto')
})
await check('Coordenadas fuera de la caja de Hidalgo se rechazan', async () => {
  rejected(await A.db.from('events').update({ lat: 19.43, lng: -99.13 }).eq('id', draftId), 'CDMX')
})
await check('Coordenadas dentro de la caja pero fuera del contorno real se rechazan (migración 003)', async () => {
  const { error } = await A.db.from('events').update({ lat: 19.9, lng: -99.8 }).eq('id', draftId)
  ok(error, 'se aceptó un punto fuera del contorno de Hidalgo → falta ejecutar 003_review_fixes.sql')
})
await check('Publicar evento con cupo 1 dentro de Hidalgo', async () => {
  eventId = draftId
  must(await A.db.from('events').update({ ...inside, status: 'Activo', title: 'E2E cupo 1' }).eq('id', eventId), 'publicar')
  ok(must(await anon.from('events').select('id').eq('id', eventId), 'leer anónimo').length === 1, 'el evento publicado no es público')
})
await check('Otro organizador/ciudadano NO puede editar el evento ajeno', async () => {
  const { data } = await B.db.from('events').update({ title: 'hackeado' }).eq('id', eventId).select()
  ok(!data || data.length === 0, 'B editó un evento ajeno')
})
await check('Dos cuentas se inscriben a la vez a cupo 1: solo una entra', async () => {
  const [r1, r2] = await Promise.all([
    B.db.from('enrollments').insert({ event_id: eventId, user_id: B.id }),
    C.db.from('enrollments').insert({ event_id: eventId, user_id: C.id }),
  ])
  const wins = [r1, r2].filter(r => !r.error).length
  ok(wins === 1, `se aceptaron ${wins} inscripciones (esperado 1)`)
})
await check('El cupo restante es el mismo para visitante y personas inscritas (migración 003)', async () => {
  const { data, error } = await anon.rpc('event_joined_counts')
  ok(!error, 'no existe event_joined_counts → falta ejecutar 003_review_fixes.sql')
  const joined = Number(data.find(row => row.event_id === eventId)?.joined)
  ok(joined === 1, `el visitante ve ${joined} inscritos (esperado 1)`)
  const seen = must(await B.db.rpc('event_joined_counts'), 'rpc B').find(row => row.event_id === eventId)
  ok(Number(seen.joined) === 1, 'otra cuenta ve un conteo distinto')
})
await check('El conteo viejo por RLS sí varía según la cuenta (demuestra el hallazgo)', async () => {
  const visitor = must(await anon.from('enrollments').select('user_id').eq('event_id', eventId), 'leer inscripciones anónimo')
  ok(visitor.length === 0, 'un visitante pudo ver quién se inscribió (privacidad)')
})
await check('Cancelar inscripción libera el cupo y se puede reinscribir otra cuenta', async () => {
  const winner = must(await A.db.from('enrollments').select('user_id').eq('event_id', eventId), 'ver inscritos (organizador)')[0].user_id
  const [w, l] = winner === B.id ? [B, C] : [C, B]
  must(await w.db.from('enrollments').delete().eq('event_id', eventId).eq('user_id', w.id), 'cancelar')
  must(await l.db.from('enrollments').insert({ event_id: eventId, user_id: l.id }), 'inscribir al otro')
})
await check('Inscripción doble de la misma cuenta se rechaza', async () => {
  const who = must(await A.db.from('enrollments').select('user_id').eq('event_id', eventId), 'ver inscritos')[0].user_id
  rejected(await (who === B.id ? B : C).db.from('enrollments').insert({ event_id: eventId, user_id: who }), 'doble inscripción')
})
await check('Inscripción a un evento ya pasado se rechaza en la base (migración 003)', async () => {
  const past = must(await A.db.from('events').insert({ ...base, title: 'E2E pasado', event_date: yesterday, capacity: 5, status: 'Activo', organizer_id: A.id, ...inside }).select('id').single(), 'crear evento pasado').id
  const { error } = await B.db.from('enrollments').insert({ event_id: past, user_id: B.id })
  await A.db.from('events').update({ status: 'Borrador' }).eq('id', past); await A.db.from('events').delete().eq('id', past)
  ok(error, 'se aceptó una inscripción a un evento pasado → falta ejecutar 003_review_fixes.sql')
})
await check('Registrar resultados; supervivientes > plantas se rechaza', async () => {
  must(await A.db.from('events').update({ plants: 100, survivors: 80, area: 250.5, waste: 40 }).eq('id', eventId), 'guardar resultados')
  rejected(await A.db.from('events').update({ plants: 10, survivors: 20 }).eq('id', eventId), 'supervivientes > plantas')
})
await check('Bitácora: el organizador escribe, otras cuentas no', async () => {
  must(await A.db.from('event_logs').insert({ event_id: eventId, author_id: A.id, note: 'Revisión de 30 días' }), 'nota A')
  rejected(await B.db.from('event_logs').insert({ event_id: eventId, author_id: B.id, note: 'intruso' }), 'nota B')
  ok(must(await anon.from('event_logs').select('id').eq('event_id', eventId), 'leer bitácora').length === 1, 'la bitácora no es pública')
})
await check('Favoritos son privados', async () => {
  must(await B.db.from('favorites').insert({ event_id: eventId, user_id: B.id }), 'favorito')
  ok(must(await C.db.from('favorites').select('event_id'), 'leer favoritos C').length === 0, 'C ve favoritos de B')
})
await check('Comunidad: publicar, like, comentar; no se puede publicar a nombre de otra cuenta', async () => {
  const post = must(await B.db.from('posts').insert({ author_id: B.id, body: 'E2E publicación' }).select('id').single(), 'publicar')
  must(await C.db.from('post_likes').insert({ post_id: post.id, user_id: C.id }), 'like')
  must(await C.db.from('post_comments').insert({ post_id: post.id, author_id: C.id, body: 'E2E comentario' }), 'comentar')
  rejected(await C.db.from('posts').insert({ author_id: B.id, body: 'suplantación' }), 'suplantar autor')
  const read = must(await anon.from('posts').select('body, profiles!posts_author_id_fkey(full_name), post_likes(user_id), post_comments(body)').eq('id', post.id).single(), 'leer público')
  ok(read.post_likes.length === 1 && read.post_comments.length === 1 && read.profiles.full_name === 'Prueba b', 'la lectura pública no coincide')
  rejected2(await C.db.from('posts').delete().eq('id', post.id).select(), 'borrar ajena')
  must(await B.db.from('posts').delete().eq('id', post.id), 'borrar propia')
})
function rejected2({ data }, what) { if (data && data.length) throw new Error(what + ' debió afectar 0 filas') }
await check('Estadísticas públicas responden', async () => {
  const stats = must(await anon.rpc('public_stats'), 'public_stats')
  ok(typeof stats.events === 'number', 'sin estadísticas')
})
await check('Persona ciudadana no puede cambiarse el rol a empresa', async () => {
  await B.db.from('profiles').update({ role: 'empresa' }).eq('id', B.id)
  ok(must(await B.db.from('profiles').select('role').eq('id', B.id).single(), 'perfil').role === 'ciudadano', 'B se auto-promovió a empresa')
})

// Limpieza (los usuarios de auth solo pueden borrarse desde el panel)
for (const who of [B, C]) { await who.db.from('enrollments').delete().eq('user_id', who.id); await who.db.from('favorites').delete().eq('user_id', who.id) }
await A.db.from('events').update({ status: 'Borrador', plants: 0, survivors: 0 }).eq('id', eventId)
await A.db.from('events').delete().eq('id', eventId)

for (const [state, name, why] of results) console.log(`${state.padEnd(4)} ${name}${why ? '\n       → ' + why : ''}`)
console.log(`\n${passed} correctas · ${failed} fallidas · ${skipped} omitidas`)
console.log(`Cuentas de prueba creadas: e2e-${stamp}-{a,b,c}@example.com`)
process.exit(failed ? 1 : 0)
