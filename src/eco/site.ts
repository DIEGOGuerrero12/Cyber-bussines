// Altitud del sitio a partir de las coordenadas (Open-Meteo, modelo digital de elevación, sin llave).
export async function fetchElevation(lat: number, lng: number, signal?: AbortSignal): Promise<number | null> {
  const response = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(5)}&longitude=${lng.toFixed(5)}`, { signal })
  if (!response.ok) return null
  const data = await response.json() as { elevation?: number[] }
  const value = data.elevation?.[0]
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null
}
