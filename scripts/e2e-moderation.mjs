// Moderación por institución y caja de sugerencias (migraciones 008 y 009) contra tu Supabase.
// Uso: E2E_ADMIN_EMAIL=... E2E_ADMIN_PASSWORD=... node --env-file=.env scripts/e2e-moderation.mjs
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
const A = await signUp('ma', 'empresa', 'Empresa A')      // organiza la jornada y es dueña del proyecto
const B = await signUp('mb', 'institucion', 'Institución B') // ajena (y luego coordina un reporte)
const C1 = await signUp('c1', 'ciudadano')                 // inscrita
const C2 = await signUp('c2', 'ciudadano')                 // no inscrita
const anon = client()
const inside = { lat: 20.0868, lng: -98.3702 }
const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10)
let projectId, eventId, commentId, postId, postFreeId, postCommentId, needId

// ───────── Jornada: comentarios y fotos ─────────
await check('Preparación: proyecto, jornada publicada y una inscripción', async () => {
  projectId = must(await A.db.from('projects').insert({ owner_id: A.id, title: 'E2E proyecto moderación', category: 'Limpieza', town: 'Tulancingo de Bravo', ...inside }).select('id').single(), 'proyecto').id
  eventId = must(await A.db.from('events').insert({ organizer_id: A.id, project_id: projectId, title: 'E2E jornada moderación', category: 'Limpieza', activity: 'Limpieza', town: 'Tulancingo de Bravo', event_date: tomorrow, event_time: '09:00', capacity: 10, status: 'Activo', ...inside }).select('id').single(), 'jornada').id
  must(await C1.db.from('enrollments').insert({ event_id: eventId, user_id: C1.id }), 'inscribir C1')
})
await check('Solo comentan quienes están inscritas o la organización; el público no', async () => {
  rejected(await C2.db.from('event_comments').insert({ event_id: eventId, author_id: C2.id, body: 'No estoy inscrita' }), 'comentario sin inscripción')
  rejected(await anon.from('event_comments').insert({ event_id: eventId, author_id: C1.id, body: 'anónimo' }), 'comentario anónimo')
  commentId = must(await C1.db.from('event_comments').insert({ event_id: eventId, author_id: C1.id, body: 'Muy buena jornada', photo_url: 'https://example.com/foto.jpg', photo_caption: 'Equipo al final' }).select('id').single(), 'comentario C1').id
  must(await A.db.from('event_comments').insert({ event_id: eventId, author_id: A.id, body: 'Gracias a todas y todos' }), 'comentario organización')
  ok(must(await anon.from('event_comments').select('id').eq('event_id', eventId), 'leer público').length === 2, 'el público no ve los comentarios')
})
await check('Otra institución no puede ocultar; la organización de la jornada sí, y solo con motivo', async () => {
  zero(await B.db.from('event_comments').update({ hidden: true, hidden_reason: 'spam' }).eq('id', commentId).select(), 'B oculta')
  rejected(await A.db.from('event_comments').update({ hidden: true }).eq('id', commentId), 'ocultar sin motivo')
  must(await A.db.from('event_comments').update({ hidden: true, hidden_reason: 'Contenido ajeno a la jornada' }).eq('id', commentId), 'ocultar')
})
await check('Lo oculto lo ven la persona autora y quien modera, no el público ni otras personas', async () => {
  ok(must(await anon.from('event_comments').select('id').eq('id', commentId), 'público').length === 0, 'el público ve un comentario oculto')
  ok(must(await C2.db.from('event_comments').select('id').eq('id', commentId), 'otra persona').length === 0, 'otra persona ve un comentario oculto')
  const mine = must(await C1.db.from('event_comments').select('hidden, hidden_reason').eq('id', commentId), 'autora')
  ok(mine.length === 1 && mine[0].hidden && /ajeno/.test(mine[0].hidden_reason), 'la autora no ve el motivo')
  ok(must(await A.db.from('event_comments').select('id').eq('id', commentId), 'organización').length === 1, 'la organización no lo ve')
})
await check('La persona autora no puede volver a mostrar su comentario; la organización no puede editarlo', async () => {
  zero(await C1.db.from('event_comments').update({ hidden: false }).eq('id', commentId).select(), 'autora se muestra')
  await A.db.from('event_comments').update({ body: 'editado por la organización', photo_url: null }).eq('id', commentId)
  const row = must(await A.db.from('event_comments').select('body, photo_url, hidden').eq('id', commentId).single(), 'leer')
  ok(row.body === 'Muy buena jornada' && row.photo_url === 'https://example.com/foto.jpg' && row.hidden === true, 'la organización pudo alterar el contenido')
})
await check('La organización vuelve a mostrar; la autora y la organización pueden eliminar', async () => {
  must(await A.db.from('event_comments').update({ hidden: false }).eq('id', commentId), 'mostrar')
  const row = must(await anon.from('event_comments').select('hidden, hidden_reason').eq('id', commentId).single(), 'público')
  ok(row.hidden === false && row.hidden_reason === null, 'no se limpió el motivo')
  zero(await B.db.from('event_comments').delete().eq('id', commentId).select(), 'B elimina')
  must(await C1.db.from('event_comments').delete().eq('id', commentId), 'autora elimina')
})
await check('Solo la organización de la jornada puede quitar a una persona', async () => {
  zero(await B.db.from('enrollments').delete().eq('event_id', eventId).eq('user_id', C1.id).select(), 'B quita')
  must(await A.db.from('enrollments').delete().eq('event_id', eventId).eq('user_id', C1.id), 'A quita')
  ok(must(await A.db.from('enrollments').select('user_id').eq('event_id', eventId), 'leer').length === 0, 'no se quitó')
})

// ───────── Foro ─────────
await check('Foro: la organización dueña del proyecto oculta publicaciones y comentarios ligados a él', async () => {
  postId = must(await C1.db.from('posts').insert({ author_id: C1.id, body: 'E2E publicación ligada', kind: 'apoyo', project_id: projectId }).select('id').single(), 'publicar').id
  postFreeId = must(await C1.db.from('posts').insert({ author_id: C1.id, body: 'E2E publicación libre', kind: 'pregunta' }).select('id').single(), 'publicar libre').id
  postCommentId = must(await C2.db.from('post_comments').insert({ post_id: postId, author_id: C2.id, body: 'comentario a moderar' }).select('id').single(), 'comentar').id
  zero(await B.db.from('posts').update({ hidden: true, hidden_reason: 'spam' }).eq('id', postId).select(), 'B oculta publicación')
  zero(await B.db.from('post_comments').update({ hidden: true, hidden_reason: 'spam' }).eq('id', postCommentId).select(), 'B oculta comentario')
  zero(await A.db.from('posts').update({ hidden: true, hidden_reason: 'spam' }).eq('id', postFreeId).select(), 'A oculta una publicación ajena a su proyecto')
  must(await A.db.from('posts').update({ hidden: true, hidden_reason: 'Lenguaje inapropiado' }).eq('id', postId), 'A oculta publicación')
  must(await A.db.from('post_comments').update({ hidden: true, hidden_reason: 'Insulto' }).eq('id', postCommentId), 'A oculta comentario')
  ok(must(await anon.from('posts').select('id').eq('id', postId), 'público').length === 0, 'el público ve la publicación oculta')
  ok(must(await C1.db.from('posts').select('hidden_reason').eq('id', postId), 'autora').length === 1, 'la autora no ve su publicación oculta')
  ok(must(await C2.db.from('post_comments').select('hidden_reason').eq('id', postCommentId), 'autora comentario').length === 1, 'la autora no ve su comentario oculto')
})
await check('Foro: la autora puede seguir cambiando el estado de lo suyo pero no su ocultado; el administrador modera todo', async () => {
  await C1.db.from('posts').update({ status: 'cerrada', hidden: false }).eq('id', postId)
  const row = must(await A.db.from('posts').select('status, hidden').eq('id', postId).single(), 'leer')
  ok(row.status === 'cerrada' && row.hidden === true, `estado=${row.status} oculto=${row.hidden}`)
  must(await admin.from('posts').update({ hidden: true, hidden_reason: 'Moderación general' }).eq('id', postFreeId), 'admin oculta publicación libre')
  ok(must(await anon.from('posts').select('id').eq('id', postFreeId), 'público').length === 0, 'el público ve la publicación libre oculta')
})

// ───────── Caja de sugerencias ─────────
let contactNeed
await check('Un reporte lleva tipo, tema, urgencia y fecha; el contacto es privado', async () => {
  contactNeed = must(await C1.db.from('needs').insert({ reporter_id: C1.id, title: 'E2E tala sin permiso', description: 'Se están cortando árboles en la ladera', town: 'Tulancingo de Bravo', ...inside, kind: 'denuncia', topic: 'bosque', urgency: 'alta', needed_by: tomorrow, photo_url: 'https://example.com/tala.jpg', photo_caption: 'Árboles cortados' }).select('id, kind, topic, urgency').single(), 'reporte')
  needId = contactNeed.id
  ok(contactNeed.kind === 'denuncia' && contactNeed.topic === 'bosque' && contactNeed.urgency === 'alta', 'campos nuevos incorrectos')
  rejected(await C1.db.from('needs').insert({ reporter_id: C1.id, title: 'E2E tema inválido', description: 'Descripción suficiente', town: 'Tula de Allende', ...inside, topic: 'inventado' }), 'tema inválido')
  must(await C1.db.from('need_contacts').insert({ need_id: needId, contact: 'WhatsApp 771 000 0000' }), 'contacto')
  ok(must(await C1.db.from('need_contacts').select('contact').eq('need_id', needId), 'autora').length === 1, 'la autora no ve su contacto')
  ok(must(await admin.from('need_contacts').select('contact').eq('need_id', needId), 'admin').length === 1, 'el administrador no ve el contacto')
  for (const [who, name] of [[anon, 'público'], [C2.db, 'otra persona'], [A.db, 'organización ajena'], [B.db, 'organización sin coordinar']]) ok((await (who.db ?? who).from('need_contacts').select('contact').eq('need_id', needId)).data?.length === 0, name + ' ve el contacto')
})
await check('Quien coordina ve el contacto, pero no cambia el tema ni la urgencia; modera comentarios y foto', async () => {
  must(await admin.from('needs').update({ status: 'buscando' }).eq('id', needId), 'publicar')
  const offer = must(await B.db.from('need_offers').insert({ need_id: needId, org_id: B.id, mode: 'coordinar', kind: 'voluntarios', quantity: 5, description: 'Coordinamos la atención' }).select('id').single(), 'oferta')
  ok((await B.db.from('need_contacts').select('contact').eq('need_id', needId)).data.length === 0, 'B ve el contacto antes de coordinar')
  must(await admin.rpc('assign_coordinator', { p_offer: offer.id }), 'asignar')
  ok(must(await B.db.from('need_contacts').select('contact').eq('need_id', needId), 'coordinación').length === 1, 'quien coordina no ve el contacto')
  await B.db.from('needs').update({ urgency: 'baja', topic: 'agua', kind: 'sugerencia', needed_by: null, title: 'cambiado' }).eq('id', needId)
  const row = must(await anon.from('needs').select('urgency, topic, kind, needed_by, title').eq('id', needId).single(), 'leer')
  ok(row.urgency === 'alta' && row.topic === 'bosque' && row.kind === 'denuncia' && row.needed_by === tomorrow && row.title === 'E2E tala sin permiso', 'la coordinación alteró el reporte')
})
await check('Comentarios del reporte: oculta quien coordina, con motivo; otras organizaciones no', async () => {
  const note = must(await C2.db.from('need_updates').insert({ need_id: needId, actor_id: C2.id, kind: 'comentario', note: 'comentario ofensivo de prueba' }).select('id').single(), 'comentar')
  zero(await A.db.from('need_updates').update({ hidden: true, hidden_reason: 'spam' }).eq('id', note.id).select(), 'A oculta')
  rejected(await B.db.from('need_updates').update({ hidden: true }).eq('id', note.id), 'ocultar sin motivo')
  must(await B.db.from('need_updates').update({ hidden: true, hidden_reason: 'Lenguaje ofensivo' }).eq('id', note.id), 'B oculta')
  ok(must(await anon.from('need_updates').select('id').eq('id', note.id), 'público').length === 0, 'el público ve el comentario oculto')
  ok(must(await C2.db.from('need_updates').select('hidden_reason').eq('id', note.id), 'autora').length === 1, 'la autora no ve el motivo')
  const estado = must(await anon.from('need_updates').select('id').eq('need_id', needId).eq('kind', 'estado'), 'estados')
  ok(estado.length >= 1, 'los estados deben seguir públicos')
})
await check('Quitar la foto del reporte exige motivo, solo la quita (no la cambia) y la hace quien coordina', async () => {
  rejected(await B.db.from('needs').update({ photo_url: null }).eq('id', needId), 'quitar foto sin motivo')
  await B.db.from('needs').update({ photo_url: 'https://example.com/otra.jpg' }).eq('id', needId)
  ok(must(await anon.from('needs').select('photo_url').eq('id', needId).single(), 'leer').photo_url === 'https://example.com/tala.jpg', 'la coordinación cambió la foto por otra')
  zero(await A.db.from('needs').update({ photo_url: null, photo_removed_reason: 'x los demás' }).eq('id', needId).select(), 'A quita foto')
  must(await B.db.from('needs').update({ photo_url: null, photo_removed_reason: 'La foto muestra a una persona menor' }).eq('id', needId), 'quitar foto')
  const row = must(await anon.from('needs').select('photo_url, photo_removed_reason').eq('id', needId).single(), 'leer')
  ok(row.photo_url === null && /menor/.test(row.photo_removed_reason), 'no quedó quitada con su motivo')
})

// Limpieza
for (const id of [postId, postFreeId]) await admin.from('posts').delete().eq('id', id)
await admin.from('needs').delete().eq('id', needId)
await A.db.from('events').update({ status: 'Borrador' }).eq('id', eventId); await A.db.from('events').delete().eq('id', eventId)
await A.db.from('projects').delete().eq('id', projectId)

for (const [state, name, why] of results) console.log(`${state.padEnd(4)} ${name}${why ? '\n       → ' + why : ''}`)
console.log(`\n${passed} correctas · ${failed} fallidas`)
process.exit(failed ? 1 : 0)
