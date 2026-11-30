import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.NEXT_PUBLIC_SUPABASE_URL as string | undefined
const key = import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY as string | undefined

export const configured = Boolean(url && key)

const REMEMBER = 'yoltlalli-remember'
export const setRemember = (value: boolean) => localStorage.setItem(REMEMBER, value ? '1' : '0')

// «Recuérdame» activo → la sesión vive en localStorage; si no, solo mientras dure la pestaña.
const storage = {
  getItem: (name: string) => localStorage.getItem(name) ?? sessionStorage.getItem(name),
  setItem: (name: string, value: string) => {
    const remember = localStorage.getItem(REMEMBER) !== '0'
    const [keep, drop] = remember ? [localStorage, sessionStorage] : [sessionStorage, localStorage]
    keep.setItem(name, value)
    drop.removeItem(name)
  },
  removeItem: (name: string) => { localStorage.removeItem(name); sessionStorage.removeItem(name) },
}

export const supabase = createClient(url ?? 'http://localhost', key ?? 'missing', {
  auth: { flowType: 'pkce', storage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: true },
})

export function publicImage(path: string) {
  return supabase.storage.from('event-images').getPublicUrl(path).data.publicUrl
}
