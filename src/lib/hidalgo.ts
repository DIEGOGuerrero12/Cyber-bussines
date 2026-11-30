import ring from './hidalgo-ring.json' with { type: 'json' }

// Contorno real del estado de Hidalgo (OpenStreetMap, relación 1376490), como pares [lng, lat].
export const HIDALGO_RING = ring as [number, number][]
export const HIDALGO_BOUNDS: [[number, number], [number, number]] = [[19.59, -99.87], [21.41, -97.97]]
export const HIDALGO_CENTER: [number, number] = [20.48, -98.9]

// Prueba rápida de la caja y luego de punto-en-polígono (ray casting) contra el contorno.
export function inHidalgo(lat: number, lng: number) {
  if (lat < HIDALGO_BOUNDS[0][0] || lat > HIDALGO_BOUNDS[1][0] || lng < HIDALGO_BOUNDS[0][1] || lng > HIDALGO_BOUNDS[1][1]) return false
  let inside = false
  for (let i = 0, j = HIDALGO_RING.length - 1; i < HIDALGO_RING.length; j = i++) {
    const [xi, yi] = HIDALGO_RING[i], [xj, yj] = HIDALGO_RING[j]
    if ((yi > lat) !== (yj > lat) && lng < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export const municipalities = [
  'Acatlán', 'Acaxochitlán', 'Actopan', 'Agua Blanca de Iturbide', 'Ajacuba', 'Alfajayucan', 'Almoloya', 'Apan', 'El Arenal',
  'Atitalaquia', 'Atlapexco', 'Atotonilco el Grande', 'Atotonilco de Tula', 'Calnali', 'Cardonal', 'Cuautepec de Hinojosa',
  'Chapantongo', 'Chapulhuacán', 'Chilcuautla', 'Eloxochitlán', 'Emiliano Zapata', 'Epazoyucan', 'Francisco I. Madero',
  'Huasca de Ocampo', 'Huautla', 'Huazalingo', 'Huehuetla', 'Huejutla de Reyes', 'Huichapan', 'Ixmiquilpan', 'Jacala de Ledezma',
  'Jaltocán', 'Juárez Hidalgo', 'Lolotla', 'Metepec', 'San Agustín Metzquititlán', 'Metztitlán', 'Mineral del Chico',
  'Mineral del Monte', 'La Misión', 'Mixquiahuala de Juárez', 'Molango de Escamilla', 'Nicolás Flores', 'Nopala de Villagrán',
  'Omitlán de Juárez', 'San Felipe Orizatlán', 'Pacula', 'Pachuca de Soto', 'Pisaflores', 'Progreso de Obregón',
  'Mineral de la Reforma', 'San Agustín Tlaxiaca', 'San Bartolo Tutotepec', 'San Salvador', 'Santiago de Anaya',
  'Santiago Tulantepec de Lugo Guerrero', 'Singuilucan', 'Tasquillo', 'Tecozautla', 'Tenango de Doria', 'Tepeapulco',
  'Tepehuacán de Guerrero', 'Tepeji del Río de Ocampo', 'Tepetitlán', 'Tetepango', 'Villa de Tezontepec', 'Tezontepec de Aldama',
  'Tianguistengo', 'Tizayuca', 'Tlahuelilpan', 'Tlahuiltepa', 'Tlanalapa', 'Tlanchinol', 'Tlaxcoapan', 'Tolcayuca',
  'Tula de Allende', 'Tulancingo de Bravo', 'Xochiatipan', 'Xochicoatlán', 'Yahualica', 'Zacualtipán de Ángeles',
  'Zapotlán de Juárez', 'Zempoala', 'Zimapán',
]

const norm = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()

export function matchMunicipality(name?: string) {
  if (!name) return ''
  const wanted = norm(name)
  return municipalities.find(item => norm(item) === wanted) ?? municipalities.find(item => norm(item).startsWith(wanted)) ?? ''
}

export type Place = { label: string; lat: number; lng: number; town: string }

// Búsqueda de lugares limitada al estado de Hidalgo (OpenStreetMap Nominatim).
export async function searchPlaces(query: string): Promise<Place[]> {
  const [[s, w], [n, e]] = HIDALGO_BOUNDS
  const params = new URLSearchParams({ q: query, format: 'jsonv2', addressdetails: '1', limit: '6', countrycodes: 'mx', bounded: '1', viewbox: [w, n, e, s].join(','), 'accept-language': 'es' })
  const response = await fetch('https://nominatim.openstreetmap.org/search?' + params)
  if (!response.ok) throw new Error('No se pudo buscar el lugar')
  const rows = await response.json() as { display_name: string; lat: string; lon: string; address?: Record<string, string> }[]
  return rows.map(row => ({ label: row.display_name, lat: Number(row.lat), lng: Number(row.lon), town: matchMunicipality(row.address?.municipality ?? row.address?.city ?? row.address?.town ?? row.address?.county?.replace(/^Municipio de /, '')) }))
    .filter(place => inHidalgo(place.lat, place.lng))
}

// Enlace oficial de Google Maps (sin clave) para abrir Street View en un punto.
export const streetViewUrl = (lat: number, lng: number) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`
