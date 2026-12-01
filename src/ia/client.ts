import { supabase } from '../lib/supabase'

/** Llama a la función de IA de Supabase (que guarda la llave de Groq). Exige sesión iniciada. */
export async function runIA<T>(task: 'reporte' | 'resumen' | 'moderar' | 'bandeja' | 'ayuda', payload: unknown): Promise<T> {
  const { data, error } = await supabase.functions.invoke('ia-asistente', { body: { task, payload } })
  if (error) {
    let detail = ''
    try { detail = (await (error as { context?: Response }).context?.json())?.error ?? '' } catch { /* sin detalle */ }
    throw new Error(detail || 'La IA no está disponible por ahora. Inténtalo más tarde.')
  }
  return data as T
}
