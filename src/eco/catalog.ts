// EcoAsistente · catálogo preliminar de especies de Hidalgo y reglas de sitio (ecosistema, altitud, temporada).
// Es una guía general: una visita diagnóstica confirma suelo, pendiente y humedad, y una persona con formación forestal debe validar el catálogo.

export const CATALOG_VERSION = '2026.12-borrador-2'
export const CATALOG_SOURCE = 'Catálogo preliminar Yoltlalli para Hidalgo (borrador, pendiente de validación técnica)'

export type Terrain = 'ladera' | 'plano' | 'ribera'
export type Water = 'bajo' | 'medio' | 'alto'
export type Ecosystem = 'bosque templado' | 'semiárido' | 'cálido húmedo'

export type Species = {
  id: string; common: string; scientific: string
  ecosystems: Ecosystem[]
  altitude: [number, number]   // msnm donde la especie se da de forma natural o habitual
  terrains: Terrain[]; water: Water
  planting: [number, number]   // meses (1-12) de plantación recomendados
  stock: string                // tipo y edad de la planta a conseguir
  technique: string            // cuidado propio de la especie
  note: string
}

const T: Ecosystem = 'bosque templado', S: Ecosystem = 'semiárido', C: Ecosystem = 'cálido húmedo'
const ALL: Ecosystem[] = [T, S, C]

export const catalog: Species[] = [
  // Bosque templado (Valle de Tulancingo, Sierra Alta y Altiplano)
  { id: 'pinus-greggii', common: 'Pino prieto', scientific: 'Pinus greggii', ecosystems: [T], altitude: [1500, 2700], terrains: ['ladera'], water: 'bajo', planting: [6, 8], stock: 'Planta en contenedor de 6 a 8 meses (20–30 cm)', technique: 'Plántala en la parte alta del bordo o terraza y deja el cuello de la raíz a ras del suelo.', note: 'Tolera suelos pobres y laderas degradadas.' },
  { id: 'quercus-rugosa', common: 'Encino quebracho', scientific: 'Quercus rugosa', ecosystems: [T], altitude: [1800, 2900], terrains: ['ladera', 'plano'], water: 'medio', planting: [6, 8], stock: 'Planta de vivero de 12 meses o más (30–40 cm) en contenedor alto', technique: 'Cepa profunda (40 cm) para no doblar la raíz principal; protégela del ganado porque crece lento.', note: 'Especie nativa de bosque de encino; crecimiento lento y buena cobertura.' },
  { id: 'juniperus-deppeana', common: 'Táscate', scientific: 'Juniperus deppeana', ecosystems: [T], altitude: [1800, 3000], terrains: ['ladera', 'plano'], water: 'bajo', planting: [6, 8], stock: 'Planta de vivero de 12 meses (20–30 cm)', technique: 'Tolera suelo somero; no la plantes en suelo encharcado.', note: 'Resiste sequía y suelos someros.' },
  { id: 'buddleja-cordata', common: 'Tepozán', scientific: 'Buddleja cordata', ecosystems: [T], altitude: [1500, 3000], terrains: ['ladera', 'plano', 'ribera'], water: 'bajo', planting: [6, 8], stock: 'Planta de vivero de 4 a 6 meses', technique: 'Crece rápido: combínala con especies de crecimiento lento para dar sombra y proteger el suelo.', note: 'Pionera de crecimiento rápido; ayuda a estabilizar el suelo.' },
  { id: 'arbutus-xalapensis', common: 'Madroño', scientific: 'Arbutus xalapensis', ecosystems: [T], altitude: [1200, 2700], terrains: ['ladera'], water: 'medio', planting: [6, 8], stock: 'Planta en contenedor de 12 meses', technique: 'Prefiere sombra parcial al inicio: plántala junto a arbustos o árboles existentes.', note: 'Nativa de bosques templados; requiere sitio con algo de humedad.' },
  { id: 'alnus-acuminata', common: 'Aile', scientific: 'Alnus acuminata', ecosystems: [T], altitude: [1500, 3000], terrains: ['ribera', 'plano'], water: 'alto', planting: [6, 8], stock: 'Planta de vivero de 6 a 8 meses', technique: 'Plántala donde el suelo se mantenga húmedo; mejora el suelo porque fija nitrógeno.', note: 'Típica de cauces y sitios húmedos; no apta donde no hay agua.' },
  { id: 'salix-bonplandiana', common: 'Sauce', scientific: 'Salix bonplandiana', ecosystems: ALL, altitude: [500, 2700], terrains: ['ribera'], water: 'alto', planting: [6, 8], stock: 'Estacas de 1.5 a 2 m recién cortadas (4–6 cm de grosor)', technique: 'Entierra la estaca 50 cm en suelo húmedo al inicio de las lluvias.', note: 'Para orillas de ríos y escurrimientos.' },
  { id: 'pinus-montezumae', common: 'Ocote', scientific: 'Pinus montezumae', ecosystems: [T], altitude: [2000, 3200], terrains: ['ladera'], water: 'bajo', planting: [6, 8], stock: 'Planta en contenedor de 8 a 10 meses (25–35 cm)', technique: 'Plántala en bordo o terraza; evita zonas con helada fuerte al inicio de la temporada.', note: 'Pino nativo de zonas altas; buena para laderas frías.' },
  { id: 'cupressus-lusitanica', common: 'Cedro blanco', scientific: 'Cupressus lusitanica', ecosystems: [T], altitude: [1500, 3000], terrains: ['ladera', 'plano'], water: 'medio', planting: [6, 8], stock: 'Planta de vivero de 8 a 12 meses (25–40 cm)', technique: 'Necesita suelo con algo de profundidad; no la plantes en roca somera.', note: 'Conífera nativa de México, útil en laderas con suelo profundo.' },
  { id: 'prunus-serotina', common: 'Capulín', scientific: 'Prunus serotina', ecosystems: [T], altitude: [1500, 2800], terrains: ['ladera', 'plano'], water: 'medio', planting: [6, 8], stock: 'Planta de vivero de 8 a 12 meses', technique: 'Cepa de 40 cm con tierra suelta; riégala bien las primeras semanas.', note: 'Árbol nativo que da frutos y alimento a la fauna.' },
  { id: 'crataegus-mexicana', common: 'Tejocote', scientific: 'Crataegus mexicana', ecosystems: [T], altitude: [1800, 3000], terrains: ['ladera', 'plano'], water: 'medio', planting: [6, 8], stock: 'Planta de vivero de 12 meses', technique: 'Plántala en sitios con buen suelo; dale riego de auxilio en el primer año.', note: 'Árbol nativo de clima templado, también de uso comunitario.' },
  { id: 'fraxinus-uhdei', common: 'Fresno', scientific: 'Fraxinus uhdei', ecosystems: [T, S], altitude: [1200, 2300], terrains: ['ribera', 'plano'], water: 'medio', planting: [6, 8], stock: 'Planta de vivero de 6 a 10 meses', technique: 'Crece bien cerca de cauces y en suelos profundos; evita suelos muy compactados.', note: 'Árbol nativo de sitios con humedad moderada.' },
  { id: 'liquidambar-styraciflua', common: 'Liquidámbar', scientific: 'Liquidambar styraciflua', ecosystems: [T], altitude: [800, 2000], terrains: ['ladera'], water: 'medio', planting: [6, 8], stock: 'Planta de vivero de 8 meses', technique: 'Prefiere laderas húmedas y suelos ricos; no la plantes en zonas secas.', note: 'Típica del bosque húmedo de montaña de la Sierra.' },
  { id: 'taxodium-mucronatum', common: 'Ahuehuete', scientific: 'Taxodium mucronatum', ecosystems: ALL, altitude: [500, 2300], terrains: ['ribera'], water: 'alto', planting: [6, 8], stock: 'Planta de vivero de 12 meses', technique: 'Plántala pegada a la orilla donde el suelo siempre esté húmedo.', note: 'Árbol nativo de ríos y manantiales.' },
  // Semiárido (Valle del Mezquital y barrancas)
  { id: 'prosopis-laevigata', common: 'Mezquite', scientific: 'Prosopis laevigata', ecosystems: [S], altitude: [1000, 2300], terrains: ['plano', 'ladera'], water: 'bajo', planting: [7, 9], stock: 'Planta en contenedor alto de 6 a 8 meses', technique: 'Cepa profunda por su raíz larga; una vez establecida tolera la sequía.', note: 'Nativa del semiárido; mejora el suelo y da sombra.' },
  { id: 'vachellia-schaffneri', common: 'Huizache chino', scientific: 'Vachellia schaffneri', ecosystems: [S], altitude: [1000, 2300], terrains: ['plano', 'ladera'], water: 'bajo', planting: [7, 9], stock: 'Planta de vivero de 6 meses', technique: 'Protégela del ganado en el primer año.', note: 'Leñosa nativa del semiárido; coloniza suelos degradados.' },
  { id: 'myrtillocactus-geometrizans', common: 'Garambullo', scientific: 'Myrtillocactus geometrizans', ecosystems: [S], altitude: [1200, 2400], terrains: ['ladera'], water: 'bajo', planting: [7, 9], stock: 'Planta joven de 1 a 2 años o esquejes enraizados', technique: 'Suelo bien drenado y poco riego: el exceso de agua la pudre.', note: 'Cactácea nativa; da fruto y retiene suelo en laderas secas.' },
  { id: 'agave-salmiana', common: 'Maguey', scientific: 'Agave salmiana', ecosystems: [S, T], altitude: [1800, 2600], terrains: ['ladera', 'plano'], water: 'bajo', planting: [6, 9], stock: 'Hijuelos de 30–40 cm', technique: 'Plántalos en bordos o terrazas, sin encharcar; frenan la erosión.', note: 'Típico del altiplano; sirve para barreras vivas.' },
  { id: 'dodonaea-viscosa', common: 'Jarilla', scientific: 'Dodonaea viscosa', ecosystems: [S, T], altitude: [1000, 2600], terrains: ['ladera'], water: 'bajo', planting: [7, 9], stock: 'Planta de vivero de 4 a 6 meses', technique: 'Arbusto resistente para laderas erosionadas; plántalo en hileras a lo largo de la curva de nivel.', note: 'Arbusto nativo que estabiliza suelos pobres.' },
  { id: 'opuntia-streptacantha', common: 'Nopal cardón', scientific: 'Opuntia streptacantha', ecosystems: [S, T], altitude: [1400, 2600], terrains: ['ladera', 'plano'], water: 'bajo', planting: [6, 9], stock: 'Pencas (cladodios) maduras, secadas una semana a la sombra', technique: 'Entierra un tercio de la penca en suelo bien drenado.', note: 'Nativa del altiplano semiárido; da cobertura y alimento.' },
  // Cálido húmedo (Huasteca y Sierra baja)
  { id: 'cedrela-odorata', common: 'Cedro rojo', scientific: 'Cedrela odorata', ecosystems: [C], altitude: [0, 1200], terrains: ['ladera', 'plano'], water: 'medio', planting: [6, 9], stock: 'Planta de vivero de 6 meses (30–40 cm)', technique: 'Plántala a media sombra en suelo profundo; riega las primeras semanas.', note: 'Árbol nativo de selva; maderable y de rápido crecimiento.' },
  { id: 'bursera-simaruba', common: 'Palo mulato', scientific: 'Bursera simaruba', ecosystems: [C], altitude: [0, 1000], terrains: ['ladera', 'plano'], water: 'bajo', planting: [6, 9], stock: 'Estacas gruesas o planta de vivero de 6 meses', technique: 'Prende fácil de estaca al inicio de las lluvias; tolera sequía.', note: 'Nativa de selva baja; útil para laderas pedregosas.' },
  { id: 'brosimum-alicastrum', common: 'Ramón', scientific: 'Brosimum alicastrum', ecosystems: [C], altitude: [0, 1200], terrains: ['ladera', 'plano'], water: 'medio', planting: [6, 9], stock: 'Planta de vivero de 6 a 8 meses', technique: 'Árbol de sombra denso; déjale espacio de copa.', note: 'Nativa de selva; alimento para fauna y personas.' },
  { id: 'ceiba-pentandra', common: 'Ceiba', scientific: 'Ceiba pentandra', ecosystems: [C], altitude: [0, 1000], terrains: ['plano', 'ribera'], water: 'medio', planting: [6, 9], stock: 'Planta de vivero de 6 a 8 meses', technique: 'Crece muy grande: plántala lejos de casas y líneas eléctricas.', note: 'Árbol emblemático de selva baja.' },
]

const SEMIARID_TOWNS = new Set(['Actopan', 'Ajacuba', 'Alfajayucan', 'Atitalaquia', 'Atotonilco de Tula', 'Cardonal', 'Chapantongo', 'Chilcuautla', 'El Arenal', 'Francisco I. Madero', 'Huichapan', 'Ixmiquilpan', 'Metztitlán', 'Mixquiahuala de Juárez', 'Nopala de Villagrán', 'Pacula', 'Progreso de Obregón', 'San Agustín Metzquititlán', 'San Agustín Tlaxiaca', 'San Salvador', 'Santiago de Anaya', 'Tasquillo', 'Tecozautla', 'Tepeji del Río de Ocampo', 'Tepetitlán', 'Tetepango', 'Tezontepec de Aldama', 'Tlahuelilpan', 'Tlahuiltepa', 'Tlaxcoapan', 'Tula de Allende', 'Villa de Tezontepec', 'Zimapán'])

/** Ecosistema probable según altitud y municipio. La persona puede corregirlo. */
export function inferEcosystem(altitude: number | null | undefined, town?: string): { ecosystem: Ecosystem; reason: string } {
  if (altitude != null && altitude < 1000) return { ecosystem: C, reason: `A ${Math.round(altitude)} msnm el clima es cálido y húmedo (Huasteca o Sierra baja).` }
  if (town && SEMIARID_TOWNS.has(town) && (altitude == null || altitude <= 2300)) return { ecosystem: S, reason: `${town} está en una zona semiárida (Valle del Mezquital o barrancas).` }
  return { ecosystem: T, reason: altitude != null ? `A ${Math.round(altitude)} msnm el clima es templado, con bosque de pino y encino.` : 'Sin altitud se asume clima templado.' }
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const monthName = (month: number) => MONTHS[(month - 1 + 12) % 12]
export const monthsIn = ([from, to]: [number, number]) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
export const rangeLabel = (months: number[]) => months.length === 0 ? '' : months.length === 1 ? monthName(months[0]) : `${monthName(months[0])} a ${monthName(months[months.length - 1])}`
