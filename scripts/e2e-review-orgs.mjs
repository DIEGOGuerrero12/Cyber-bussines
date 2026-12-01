// La revisión de reportes la hace la organización de la zona (migración 013).
// Uso: node --env-file=.env scripts/e2e-review-orgs.mjs
// Crea cuentas temporales «e2e-revision-*», las aprueba y les asigna zona con la CLI de Supabase (necesita estar enlazada),
// y al final borra todo lo que creó.
import { execSync } from 'node:child_process'
import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const ref = new URL(url).hostname.split('.')[0]
const stamp = Date.now(), password = 'Prueba-' + stamp + '-Aa1'
const dir = mkdtempSync(join(tmpdir(), 'e2e-revision-'))
const sql = text => { const file = join(dir, 'q.sql'); writeFileSync(file, text); return execSync(`npx supabase db query --remote=${ref} --yes -f "${file}"`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
let failed = 0
const check = async (name, fn) => { try { await fn(); console.log('ok     ' + name) } catch (error) { failed++; console.log('FALLA  ' + name + ' → ' + error.message) } }
const ok = (value, message) => { if (!value) throw new Error(message) }
const must = ({ data, error }, what) => { if (error) throw new Error(what + ': ' + error.message); return data }
async function signUp(label, role, organization = '') {
  const db = client(), email = `e2e-revision-${stamp}-${label}@example.com`
  const { data, error } = await db.auth.signUp({ email, password, options: { data: { full_name: 'E2E ' + label, role, organization } } })
  if (error) throw new Error('registro ' + label + ': ' + error.message)
  if (!data.session) must(await db.auth.signInWithPassword({ email, password }), 'login ' + label)
  return { db, id: data.user.id }
}

try {
  const R = await signUp('ciudadano', 'ciudadano')
  const A = await signUp('zona', 'institucion', 'Institución de la zona')
  const B = await signUp('otra', 'institucion', 'Institución de otra zona')
  const C = await signUp('coord', 'empresa', 'Empresa coordinadora')
  sql(`update public.profiles set org_status = 'aprobada', towns = case id
    when '${A.id}' then array['Tulancingo de Bravo'] when '${B.id}' then array['Tepeapulco'] when '${C.id}' then array['Tulancingo de Bravo'] end
    where id in ('${A.id}','${B.id}','${C.id}');`)

  const created = must(await R.db.from('needs').insert({ reporter_id: R.id, title: 'Prueba E2E revisión por zona', description: 'Reporte de prueba automatizada', town: 'Tulancingo de Bravo', lat: 20.0868, lng: -98.3702, kind: 'aviso', topic: 'residuos', urgency: 'media' }).select('id, status').single(), 'crear reporte')
  const id = created.id
  await check('el reporte nace pendiente', async () => ok(created.status === 'pendiente', 'estado ' + created.status))
  await check('la organización de la zona ve el reporte pendiente', async () => ok(must(await A.db.from('needs').select('id').eq('id', id), 'leer').length === 1, 'no lo ve'))
  await check('una organización de otra zona NO lo ve', async () => ok(must(await B.db.from('needs').select('id').eq('id', id), 'leer').length === 0, 'lo ve'))
  await check('una organización de otra zona NO puede publicarlo', async () => { const r = await B.db.from('needs').update({ status: 'buscando' }).eq('id', id).select('id'); ok(r.error || !r.data?.length, 'pudo publicarlo') })
  await check('la ciudadana tampoco puede publicar su propio reporte', async () => { const r = await R.db.from('needs').update({ status: 'buscando' }).eq('id', id).select('id'); ok(r.error || !r.data?.length, 'pudo publicarlo') })
  await check('rechazar sin motivo no se permite', async () => { const r = await A.db.from('needs').update({ status: 'rechazada' }).eq('id', id).select('id'); ok(r.error, 'rechazó sin motivo') })
  await check('la organización de la zona NO puede editar el contenido', async () => { const r = await A.db.from('needs').update({ title: 'Cambiado', status: 'buscando' }).eq('id', id).select('title, status').single(); ok(!r.error && r.data.title === 'Prueba E2E revisión por zona', 'cambió el título') })
  await check('la organización de la zona lo publicó (status buscando)', async () => ok((must(await A.db.from('needs').select('status').eq('id', id).single(), 'leer')).status === 'buscando', 'no quedó publicado'))
  await check('la organización de la zona NO puede saltar estados', async () => { const r = await A.db.from('needs').update({ status: 'atendido' }).eq('id', id).select('id'); ok(r.error || !r.data?.length, 'saltó a atendido') })

  must(await A.db.from('need_offers').insert({ need_id: id, org_id: A.id, mode: 'coordinar', kind: 'orientacion', description: 'Yo coordino' }).select('id').single(), 'oferta A')
  const offerA = must(await A.db.from('need_offers').select('id').eq('need_id', id).eq('org_id', A.id).single(), 'leer oferta A').id
  await check('no puede confirmar su propia propuesta de coordinación', async () => { const r = await A.db.rpc('assign_coordinator', { p_offer: offerA }); ok(r.error, 'confirmó la propia') })
  const offerC = must(await C.db.from('need_offers').insert({ need_id: id, org_id: C.id, mode: 'coordinar', kind: 'orientacion', description: 'Coordino yo' }).select('id').single(), 'oferta C').id
  await check('otra organización de otra zona NO confirma coordinación', async () => { const r = await B.db.rpc('assign_coordinator', { p_offer: offerC }); ok(r.error, 'confirmó sin ser de la zona') })
  await check('la organización de la zona confirma la propuesta de otra', async () => { must({ data: 1, error: (await A.db.rpc('assign_coordinator', { p_offer: offerC })).error }, 'confirmar'); ok((must(await A.db.from('needs').select('coordinator_id').eq('id', id).single(), 'leer')).coordinator_id === C.id, 'no quedó la coordinadora') })

  sql(`update public.needs set status = 'resultado', result_note = 'Se limpió el sitio' where id = '${id}';`)
  await check('quien coordina NO se da por atendido a sí misma', async () => { const r = await C.db.from('needs').update({ status: 'atendido' }).eq('id', id).select('id'); ok(r.error || !r.data?.length, 'se auto-revisó') })
  await check('la organización de la zona da por atendido el reporte con resultado', async () => { must(await A.db.from('needs').update({ status: 'atendido' }).eq('id', id).select('id'), 'atender'); ok((must(await A.db.from('needs').select('status').eq('id', id).single(), 'leer')).status === 'atendido', 'no quedó atendido') })
} finally {
  try { sql(`delete from public.needs where title = 'Prueba E2E revisión por zona'; delete from auth.users where email like 'e2e-revision-%@example.com';`) } catch (error) { console.log('No se pudo limpiar: ' + error.message) }
}
console.log(failed ? `FALLARON ${failed}` : 'Todo bien'); process.exit(failed ? 1 : 0)
