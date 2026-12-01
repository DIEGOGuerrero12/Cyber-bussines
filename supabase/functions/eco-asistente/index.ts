// EcoAsistente: explica un plan ya calculado en código. La llave de Groq vive solo aquí (secreto de Supabase).
//   supabase secrets set GROQ_API_KEY=...
//   supabase functions deploy eco-asistente        (verifica el JWT: solo cuentas con sesión)
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
const MODEL = 'openai/gpt-oss-120b'
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const SYSTEM = `Eres EcoAsistente de Yoltlalli Hidalgo. Ayudas a quien organiza una jornada ambiental en Hidalgo, México.
Recibes un PLAN ya calculado por código (sitio con altitud y ecosistema, especies del catálogo con su temporada, técnicas, riesgos, cantidades, fórmulas, supuestos y datos pendientes) y las respuestas de la persona.
Reglas estrictas:
- Usa SOLO las especies, cantidades, fórmulas, temporadas, técnicas y riesgos del PLAN. No inventes especies, números, superficies, meses, leyes ni fuentes.
- Si el PLAN trae riesgos altos (por ejemplo fecha fuera de temporada), menciónalos primero en el resumen.
- La única fuente que puedes citar es la que aparece en "fuente" del PLAN, y debes decir que es un catálogo preliminar pendiente de validación técnica.
- Si falta información, dilo en "pendientes" y formula preguntas concretas en "preguntas".
- Escribe en español de México, claro y breve, sin tecnicismos innecesarios. No uses nombres de variables ni de código (por ejemplo waterLitersPerPlant): di «litros de agua por planta».
Responde SOLO un objeto JSON con esta forma:
{"resumen": string (máx. 3 frases),
 "fundamentos": [{"tema": string, "explicacion": string, "fuente": string}] (máx. 5, uno por decisión importante: especies, cantidad, agua, mantenimiento),
 "supuestos": [string] (copia o resume los del PLAN),
 "pendientes": [string],
 "preguntas": [string] (máx. 4, solo si ayudan a mejorar el plan)}`

const clip = (value: unknown, max = 4000) => String(value ?? '').slice(0, max)

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405)
  const key = Deno.env.get('GROQ_API_KEY')
  if (!key) return json({ error: 'El asistente no está configurado (falta GROQ_API_KEY).' }, 503)

  // Solo personas con sesión iniciada: la llave publicable por sí sola no basta.
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const authUrl = Deno.env.get('SUPABASE_URL'), anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!token || !authUrl || !anonKey) return json({ error: 'Inicia sesión para usar el asistente.' }, 401)
  const who = await fetch(`${authUrl}/auth/v1/user`, { headers: { Authorization: `Bearer ${token}`, apikey: anonKey } })
  if (!who.ok) return json({ error: 'Inicia sesión para usar el asistente.' }, 401)

  let body: { plan?: Record<string, unknown>; fuente?: string }
  try { body = await request.json() } catch { return json({ error: 'Solicitud inválida' }, 400) }
  if (!body.plan || typeof body.plan !== 'object' || !('answers' in body.plan) || !Array.isArray((body.plan as { tasks?: unknown }).tasks)) return json({ error: 'Falta el plan' }, 400)
  const plan = body.plan
  const compact = JSON.stringify({
    fuente: clip(body.fuente, 300), respuestas: plan.answers, parametros: plan.params, resumen: plan.summary, especies: plan.species, cantidades: plan.quantities,
    supuestos: plan.assumptions, pendientes: plan.pending, visita_diagnostica: plan.diagnosticVisit,
    sitio: plan.site, temporada: plan.season, tecnicas: plan.techniques, riesgos: plan.risks,
  })
  if (compact.length > 12000) return json({ error: 'El plan es demasiado grande' }, 413)

  const response = await fetch(GROQ_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: MODEL, temperature: 0.2, max_tokens: 1500, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: 'PLAN:\n' + compact }] }),
  })
  if (!response.ok) return json({ error: 'El servicio de IA no respondió. Intenta de nuevo.', status: response.status }, 502)
  const data = await response.json()
  try {
    const parsed = JSON.parse(data.choices?.[0]?.message?.content ?? '{}')
    return json({
      resumen: clip(parsed.resumen, 600), fundamentos: Array.isArray(parsed.fundamentos) ? parsed.fundamentos.slice(0, 5).map((item: Record<string, unknown>) => ({ tema: clip(item.tema, 80), explicacion: clip(item.explicacion, 500), fuente: clip(item.fuente, 200) })) : [],
      supuestos: Array.isArray(parsed.supuestos) ? parsed.supuestos.slice(0, 8).map((item: unknown) => clip(item, 300)) : [],
      pendientes: Array.isArray(parsed.pendientes) ? parsed.pendientes.slice(0, 8).map((item: unknown) => clip(item, 300)) : [],
      preguntas: Array.isArray(parsed.preguntas) ? parsed.preguntas.slice(0, 4).map((item: unknown) => clip(item, 300)) : [],
    })
  } catch { return json({ error: 'La IA devolvió una respuesta que no se pudo leer.' }, 502) }
})
