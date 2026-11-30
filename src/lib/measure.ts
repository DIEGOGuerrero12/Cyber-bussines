// Resumen de mediciones sin doble conteo: la superficie de un lote se cuenta una vez (la mayor medida)
// y la supervivencia se toma de la última revisión de cada lote.
export type M = { kind: string; plotId: string | null; projectId: string; measuredOn: string; planted: number | null; reviewed: number | null; alive: number | null; area: number | null; waste: number | null }

const sum = (values: (number | null)[]) => values.reduce<number>((total, value) => total + (value ?? 0), 0)
const keyOf = (m: M) => m.projectId + '|' + (m.plotId ?? '-')

export function summarize(list: M[]) {
  const planted = sum(list.filter(m => m.kind === 'plantacion').map(m => m.planted))
  const latest = new Map<string, M>()
  for (const m of list.filter(item => item.kind === 'revision')) {
    const current = latest.get(keyOf(m))
    if (!current || m.measuredOn > current.measuredOn) latest.set(keyOf(m), m)
  }
  const reviewed = sum([...latest.values()].map(m => m.reviewed)), alive = sum([...latest.values()].map(m => m.alive))
  const maxByPlot = new Map<string, number>()
  let unplotted = 0
  for (const m of list.filter(item => (item.kind === 'plantacion' || item.kind === 'superficie') && item.area != null)) {
    if (m.plotId) maxByPlot.set(keyOf(m), Math.max(maxByPlot.get(keyOf(m)) ?? 0, m.area!))
    else unplotted += m.area!
  }
  const area = [...maxByPlot.values()].reduce((total, value) => total + value, 0) + unplotted
  return {
    planted, reviewed, alive, area, waste: sum(list.map(m => m.waste)),
    survivalPct: reviewed > 0 ? Math.round(alive / reviewed * 100) : null,
    coveragePct: planted > 0 && reviewed > 0 ? Math.round(reviewed / planted * 100) : null,
  }
}
