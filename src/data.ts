export type Event = {
  id: string
  organizerId: string | null
  title: string
  category: string
  town: string
  date: string
  time: string
  image: string
  joined: number
  capacity: number
  plants: number
  survivors: number
  area: number
  waste: number
  status: 'Activo' | 'Finalizado' | 'Borrador'
  description?: string
  organization?: string
  goal?: string
  materials?: string
  location?: string
  lat: number | null
  lng: number | null
  projectId: string | null
  activity: string
  endTime: string
  support: string
  instructions?: string
  isDemo: boolean
  plan?: unknown
  planVersion?: number
  sourcePostId?: string
  needId?: string
}

export const activities = ['Evaluación del predio', 'Plantación', 'Riego', 'Revisión de supervivencia', 'Mantenimiento', 'Limpieza', 'Conservación', 'Otra']
export const supportTypes = ['Brigada general', 'Riego y mantenimiento', 'Observación y registro', 'Apoyo técnico', 'Logística']
// Jornadas que piden ayuda con el cuidado de un sitio ya intervenido.
export const isMaintenance = (event: { activity: string; support: string }) => ['Riego', 'Mantenimiento', 'Revisión de supervivencia'].includes(event.activity) || /mantenimiento|riego/i.test(event.support)

const weekdays = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const monthsLong = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const hour = (time: string) => time ? (time.slice(3, 5) === '00' ? String(Number(time.slice(0, 2))) : String(Number(time.slice(0, 2))) + ':' + time.slice(3, 5)) : ''
export const weekdayOf = (date: string) => date ? weekdays[new Date(date + 'T12:00:00').getDay()] : ''
/** «sábado 24 de mayo de 2027» */
export const longDate = (date: string) => { if (!date) return 'Fecha por definir'; const [y, m, d] = date.split('-'); return `${weekdayOf(date)} ${Number(d)} de ${monthsLong[Number(m) - 1]} de ${y}` }
/** «Sábado de 8 a 11 h» */
export const schedule = (event: { date: string; time: string; endTime: string }) => { const day = weekdayOf(event.date); const label = day ? day[0].toUpperCase() + day.slice(1) : ''; return `${label}${label ? ' de ' : ''}${hour(event.time)}${event.endTime ? ' a ' + hour(event.endTime) : ''} h` }
export const spotsLeft = (event: { capacity: number; joined: number }) => Math.max(0, event.capacity - event.joined)
/** ¿Cae en el próximo fin de semana (sábado o domingo, a partir de hoy)? */
export function isThisWeekend(date: string, from = new Date()) {
  if (!date) return false
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  const day = start.getDay()
  const saturday = new Date(start); saturday.setDate(start.getDate() + (day === 0 ? -1 : 6 - day))
  const sunday = new Date(saturday); sunday.setDate(saturday.getDate() + 1)
  const when = new Date(date + 'T12:00:00')
  const noon = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate(), 23, 59)
  return when >= new Date(Math.max(start.getTime(), saturday.getTime() - 1)) && when <= noon(sunday)
}

export const categories = ['Reforestación', 'Limpieza', 'Conservación']
const fallbackImages = ['bosque', 'rio', 'humedal']
export const defaultImage = (category: string) => fallbackImages[Math.max(0, categories.indexOf(category))]

export function dateParts(date: string) {
  if (!date) return ['—', '']
  const [, month, day] = date.split('-')
  const months = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']
  return [day, months[Number(month) - 1]]
}

export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)

// Las imágenes de ejemplo viven en /public; las subidas por usuarios son URLs de Supabase Storage.
export const photo = (image: string) => /^(https?:|data:)/.test(image) ? image : import.meta.env.BASE_URL + (image || 'bosque') + '.jpg'
