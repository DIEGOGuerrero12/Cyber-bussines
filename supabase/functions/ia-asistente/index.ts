// IA de Yoltlalli (Groq) detrás de una sola función con varias tareas. La llave vive solo aquí (secreto de Supabase).
//   supabase secrets set GROQ_API_KEY=...
//   supabase functions deploy ia-asistente
// Reglas comunes: exige sesión, la IA SOLO sugiere (la persona decide), no inventa cifras y todo lo que devuelve se valida aquí.
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
const MODEL = 'openai/gpt-oss-120b'
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const clip = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const oneOf = <T extends string>(value: unknown, list: readonly T[], fallback: T): T => list.includes(value as T) ? value as T : fallback
const int = (value: unknown) => { const n = Number(value); return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : null }

const TOPICS = ['residuos', 'agua', 'bosque', 'fauna', 'suelo', 'otro'] as const
const KINDS = ['aviso', 'denuncia', 'sugerencia'] as const
const URGENCY = ['baja', 'media', 'alta'] as const
const SUPPORT = ['voluntarios', 'herramientas', 'transporte', 'materiales', 'asesoria', 'orientacion'] as const
const RISK = ['bajo', 'medio', 'alto'] as const

const FAQ = `Yoltlalli Hidalgo conecta personas y organizaciones para cuidar el medio ambiente en Hidalgo.
- Cualquier persona se registra gratis (Ciudadano, Empresa o Institución).
- Para participar: abre una jornada y pulsa «Inscribirme a la jornada»; puedes indicar grupo o matrícula (opcional) y cancelar para liberar tu lugar.
- El día de la jornada la organización muestra un QR; al escanearlo con el celular tu asistencia queda registrada. Al terminar, la organización la confirma y recibes una constancia con folio verificable.
- Para avisar de un problema: «Reportar una necesidad» (tipo, tema, ubicación en el mapa, qué apoyo hace falta). Un administrador lo revisa y luego las organizaciones pueden ofrecer apoyo.
- Qué llevar normalmente: agua, gorra, protector solar, calzado cerrado y guantes; cada jornada indica sus materiales e indicaciones.
- La plataforma no estima CO₂.`

const PROMPTS: Record<string, string> = {
  reporte: `Eres el asistente de la caja de sugerencias ambientales de Hidalgo, México. Lees lo que una persona escribió sobre un problema y propones cómo llenar el formulario.
Reglas: no inventes hechos ni cantidades (usa null si no las menciona); no incluyas nombres, teléfonos ni datos personales; «alta» solo si hay riesgo inmediato para personas, fauna o el agua.
Responde SOLO JSON: {"titulo": string (máx. 80, claro y concreto), "tema": "residuos"|"agua"|"bosque"|"fauna"|"suelo"|"otro", "tipo": "aviso"|"denuncia"|"sugerencia", "urgencia": "baja"|"media"|"alta", "apoyos": [{"tipo": "voluntarios"|"herramientas"|"transporte"|"materiales"|"asesoria"|"orientacion", "cantidad": entero|null, "detalle": string (máx. 60)}] (máx. 5, solo lo que se desprenda del texto)}`,
  resumen: `Eres redactor de reportes de impacto ambiental. Recibes cifras YA VERIFICADAS de un proyecto. Escribe un resumen ejecutivo claro en español de México.
Reglas estrictas: usa SOLO las cifras que aparecen en los datos, tal cual (sin redondear, sin sumar ni inventar otras); no menciones CO₂; no prometas resultados futuros; si no hay datos verificados, dilo; no cites fuentes externas.
Responde SOLO JSON: {"resumen": string (4 a 6 frases), "logros": [string] (máx. 4, cada uno con una cifra de los datos), "pendientes": [string] (máx. 4)}`,
  moderar: `Eres un apoyo para quienes moderan comentarios en una plataforma ambiental comunitaria. Clasificas cada comentario por riesgo: «alto» = insultos, discriminación, amenazas, acoso, datos personales expuestos, contenido sexual o spam comercial; «medio» = ataques leves, tono agresivo o posible desinformación; «bajo» = el resto. Una crítica legítima o una queja respetuosa es «bajo».
Tu clasificación solo ayuda: una persona decide. Motivo breve (máx. 90 caracteres), sin repetir el comentario completo.
Responde SOLO JSON: {"resultados": [{"id": string, "riesgo": "bajo"|"medio"|"alto", "motivo": string}]}`,
  bandeja: `Eres un apoyo para un administrador que revisa reportes ciudadanos ambientales en Hidalgo. Ordena por prioridad de atención (1 = más urgente, 5 = menos) considerando: riesgo para personas, fauna o agua; urgencia declarada; fecha límite cercana; cuántas personas lo observaron. Resumen de máx. 120 caracteres, sin datos personales.
Responde SOLO JSON: {"orden": [{"id": string, "prioridad": 1|2|3|4|5, "resumen": string}]}`,
  ayuda: `Eres el asistente de ayuda de Yoltlalli Hidalgo para la ciudadanía. Responde en español de México, breve y amable (máx. 600 caracteres).
Usa SOLO la información de AYUDA y de las JORNADAS que se te dan; si no sabes algo, dilo y sugiere preguntar a la organización. Puedes recomendar jornadas de la lista (solo por su id) según lo que la persona pide (fecha, lugar, tipo de actividad, lugares disponibles).
Responde SOLO JSON: {"respuesta": string, "jornadas": [string] (ids de la lista, máx. 3)}`,
}

type Handler = { input: (payload: Record<string, unknown>) => unknown; output: (parsed: Record<string, unknown>, payload: Record<string, unknown>) => unknown }

const list = (value: unknown, max: number) => Array.isArray(value) ? value.slice(0, max) as Record<string, unknown>[] : []

const HANDLERS: Record<string, Handler> = {
  reporte: {
    input: p => ({ texto: clip(p.texto, 1500) }),
    output: parsed => ({
      titulo: clip(parsed.titulo, 80), tema: oneOf(parsed.tema, TOPICS, 'otro'), tipo: oneOf(parsed.tipo, KINDS, 'aviso'), urgencia: oneOf(parsed.urgencia, URGENCY, 'media'),
      apoyos: list(parsed.apoyos, 5).map(item => ({ tipo: oneOf(item.tipo, SUPPORT, 'orientacion'), cantidad: int(item.cantidad), detalle: clip(item.detalle, 60) })),
    }),
  },
  resumen: {
    input: p => ({ datos: p.datos }),
    output: parsed => ({ resumen: clip(parsed.resumen, 1200), logros: list(parsed.logros as unknown, 4).map(item => clip(item, 220)), pendientes: list(parsed.pendientes as unknown, 4).map(item => clip(item, 220)) }),
  },
  moderar: {
    input: p => ({ items: list(p.items, 30).map(item => ({ id: clip(item.id, 60), text: clip(item.text, 500) })) }),
    output: (parsed, payload) => {
      const ids = new Set(list(payload.items, 30).map(item => clip(item.id, 60)))
      return { resultados: list(parsed.resultados, 30).filter(item => ids.has(clip(item.id, 60))).map(item => ({ id: clip(item.id, 60), riesgo: oneOf(item.riesgo, RISK, 'bajo'), motivo: clip(item.motivo, 90) })) }
    },
  },
  bandeja: {
    input: p => ({ items: list(p.items, 30).map(item => ({ id: clip(item.id, 60), title: clip(item.title, 140), description: clip(item.description, 400), town: clip(item.town, 60), urgency: clip(item.urgency, 10), neededBy: clip(item.neededBy, 10), supports: Number(item.supports) || 0 })) }),
    output: (parsed, payload) => {
      const ids = new Set(list(payload.items, 30).map(item => clip(item.id, 60)))
      return { orden: list(parsed.orden, 30).filter(item => ids.has(clip(item.id, 60))).map(item => ({ id: clip(item.id, 60), prioridad: Math.min(5, Math.max(1, Math.round(Number(item.prioridad)) || 3)), resumen: clip(item.resumen, 120) })) }
    },
  },
  ayuda: {
    input: p => ({ pregunta: clip(p.pregunta, 400), hoy: clip(p.hoy, 10), eventos: list(p.eventos, 15).map(item => ({ id: clip(item.id, 60), titulo: clip(item.titulo, 120), fecha: clip(item.fecha, 10), horario: clip(item.horario, 40), municipio: clip(item.municipio, 60), actividad: clip(item.actividad, 40), lugares: Number(item.lugares) || 0 })) }),
    output: (parsed, payload) => {
      const ids = new Set(list(payload.eventos, 15).map(item => clip(item.id, 60)))
      return { respuesta: clip(parsed.respuesta, 700), jornadas: (Array.isArray(parsed.jornadas) ? parsed.jornadas : []).map(id => clip(id, 60)).filter(id => ids.has(id)).slice(0, 3) }
    },
  },
}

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

  let body: { task?: string; payload?: Record<string, unknown> }
  try { body = await request.json() } catch { return json({ error: 'Solicitud inválida' }, 400) }
  const handler = body.task ? HANDLERS[body.task] : undefined
  if (!handler || !body.payload || typeof body.payload !== 'object') return json({ error: 'Tarea no válida' }, 400)

  const cleaned = handler.input(body.payload) as Record<string, unknown>
  const user = JSON.stringify(cleaned)
  if (user.length > 16000) return json({ error: 'La solicitud es demasiado grande' }, 413)
  const system = PROMPTS[body.task!] + (body.task === 'ayuda' ? '\n\nAYUDA:\n' + FAQ : '')

  const response = await fetch(GROQ_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: MODEL, temperature: 0.2, max_tokens: 1500, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
  })
  if (!response.ok) return json({ error: 'El servicio de IA no respondió. Intenta de nuevo.', status: response.status }, 502)
  const data = await response.json()
  try {
    const parsed = JSON.parse(data.choices?.[0]?.message?.content ?? '{}') as Record<string, unknown>
    return json(handler.output(parsed, cleaned))
  } catch { return json({ error: 'La IA devolvió una respuesta que no se pudo leer.' }, 502) }
})
