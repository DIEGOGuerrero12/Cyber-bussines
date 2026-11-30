import { supabase } from '../lib/supabase'
import { CATALOG_SOURCE } from './plan'
import type { Plan } from './plan'

export type EcoExplanation = { resumen: string; fundamentos: { tema: string; explicacion: string; fuente: string }[]; supuestos: string[]; pendientes: string[]; preguntas: string[] }

/** Pide a la función de Supabase (que guarda la llave de Groq) que explique el plan ya calculado. */
export async function explainPlan(plan: Plan): Promise<EcoExplanation> {
  const { data, error } = await supabase.functions.invoke('eco-asistente', { body: { plan, fuente: CATALOG_SOURCE } })
  if (error) {
    let detail = ''
    try { detail = (await (error as { context?: Response }).context?.json())?.error ?? '' } catch { /* sin detalle */ }
    throw new Error(detail || 'La explicación con IA no está disponible por ahora.')
  }
  if (!data || typeof data.resumen !== 'string') throw new Error('La IA no devolvió una explicación válida.')
  return data as EcoExplanation
}
