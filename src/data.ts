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
