// Comprueba que solo la ciudadanía puede crear reportes (política needs_insert).
// Uso: node --env-file=.env scripts/e2e-citizens-only.mjs   (crea y deja cuentas temporales «e2e-solo-ciudad-*»)
import { createClient } from '@supabase/supabase-js'
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const stamp = Date.now(); let fails = 0
const check = (ok, name) => { console.log((ok ? 'ok   ' : 'FALLA ') + name); if (!ok) fails++ }
async function as(role) {
  const c = createClient(url, key, { auth: { persistSession: false } })
  const email = `e2e-solo-ciudad-${role}-${stamp}@example.com`, password = 'Prueba-' + stamp + '-Aa1'
  const { data, error } = await c.auth.signUp({ email, password, options: { data: { role, full_name: 'E2E ' + role, organization: role === 'ciudadano' ? '' : 'Org E2E' } } })
  if (error) throw error
  if (!data.session) await c.auth.signInWithPassword({ email, password })
  return { c, id: (await c.auth.getUser()).data.user.id }
}
const row = id => ({ reporter_id: id, title: 'Prueba E2E solo ciudadanía', description: 'Reporte de prueba automatizada', town: 'Tulancingo de Bravo', lat: 20.08, lng: -98.36, kind: 'aviso', topic: 'residuos', urgency: 'media' })
for (const role of ['institucion', 'empresa']) {
  const { c, id } = await as(role)
  const { error } = await c.from('needs').insert(row(id))
  check(Boolean(error), `${role} NO puede crear un reporte`)
}
const { c, id } = await as('ciudadano')
const { error } = await c.from('needs').insert(row(id))
check(!error, 'ciudadano SÍ puede crear un reporte' + (error ? ': ' + error.message : ''))
console.log(fails ? 'FALLARON ' + fails : 'Todo bien'); process.exit(fails ? 1 : 0)
