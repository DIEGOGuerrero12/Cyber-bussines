export type Event = {
  id: string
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
}

export const categories = ['Reforestación', 'Limpieza', 'Conservación']
export const initialEvents: Event[] = [
  { id: 'bosque', title: 'Reforestación del Bosque de La Lagunilla', category: 'Reforestación', town: 'Tulancingo de Bravo', date: '2027-05-24', time: '08:00', image: 'bosque', joined: 86, capacity: 120, plants: 200, survivors: 170, area: 500, waste: 85, status: 'Activo' },
  { id: 'rio', title: 'Jornada de limpieza Río Grande', category: 'Limpieza', town: 'Tulancingo de Bravo', date: '2027-06-01', time: '08:00', image: 'rio', joined: 42, capacity: 100, plants: 0, survivors: 0, area: 0, waste: 120, status: 'Activo' },
  { id: 'humedal', title: 'Rescate del Humedal de Tecocomulco', category: 'Conservación', town: 'Tepeapulco', date: '2027-06-08', time: '08:00', image: 'humedal', joined: 64, capacity: 120, plants: 0, survivors: 0, area: 0, waste: 0, status: 'Activo' },
]

export function dateParts(date: string) {
  if (!date) return ['—', '']
  const [, month, day] = date.split('-')
  const months = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']
  return [day, months[Number(month) - 1]]
}

export const photo = (image: string) => image.startsWith('data:') ? image : import.meta.env.BASE_URL + image + '.jpg'
