// Comprueba que todas las consultas con relaciones de la app siguen siendo válidas contra tu Supabase.
// (Un error típico: una tabla con dos relaciones hacia perfiles, por ejemplo autor y quien ocultó.)
// Uso: node --env-file=.env scripts/e2e-queries.mjs
import { createClient } from '@supabase/supabase-js'

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
const queries = [
  ['event_comments', 'id, event_id, author_id, body, photo_url, photo_caption, hidden, hidden_reason, created_at, profiles!event_comments_author_id_fkey(full_name)'],
  ['need_updates', 'id, need_id, kind, note, evidence_url, created_at, hidden, hidden_reason, profiles!need_updates_actor_id_fkey(full_name)'],
  ['need_updates', 'id, note, created_at, needs!inner(title, folio, reporter_id)'],
  ['posts', 'id, author_id, body, created_at, kind, town, project_id, status, hidden, hidden_reason, profiles!posts_author_id_fkey(full_name, role, organization), post_likes(user_id), post_comments(id, author_id, body, created_at, hidden, hidden_reason, profiles!post_comments_author_id_fkey(full_name), comment_likes(user_id))'],
  ['needs', '*, need_items(*), need_offers(*), need_supports(user_id), profiles!needs_reporter_id_fkey(full_name)'],
  ['projects', '*, profiles!projects_owner_id_fkey(full_name, organization, org_status, logo_url)'],
  ['event_logs', 'id, note, created_at, profiles(full_name)'],
  ['enrollments', 'user_id, attendance, profiles(full_name)'],
  ['enrollments', 'user_id, attendance, group_name, member_code, profiles(full_name)'],
  ['certificates', 'folio, issued_at, profiles(full_name)'],
  ['profiles', 'id, full_name, role, organization, org_status, org_note, logo_url, towns'],
  ['measurements', '*, plots(name)'],
  ['measurements', '*, plots(name), projects!inner(title, is_demo)'],
]
let bad = 0
for (const [table, select] of queries) {
  const { error } = await db.from(table).select(select).limit(1)
  console.log((error ? 'FALLA ' : 'ok    ') + table + ' ' + select.slice(0, 60) + (error ? '\n       → ' + error.message : ''))
  if (error) bad++
}
console.log(bad ? `\n${bad} consultas fallan` : `\nLas ${queries.length} consultas son válidas`)
process.exit(bad ? 1 : 0)
