import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, setRemember, configured } from './lib/supabase'
import { friendly, loadProfile, roleToDb } from './lib/api'
import type { Profile, Role } from './lib/api'

type SignUpInput = { name: string; email: string; password: string; role: Role; organization: string }
type Auth = {
  session: Session | null
  profile: Profile | null
  loading: boolean
  recovery: boolean
  signIn: (email: string, password: string, remember: boolean) => Promise<void>
  signUp: (input: SignUpInput) => Promise<'confirm' | 'ready'>
  signOut: () => Promise<void>
  sendReset: (email: string) => Promise<void>
  setPassword: (password: string) => Promise<void>
  reloadProfile: () => Promise<void>
}

const Ctx = createContext<Auth>(null!)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(configured)
  const [recovery, setRecovery] = useState(false)

  useEffect(() => {
    if (!configured) return
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setLoading(false) })
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next)
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (!next) { setProfile(null); setLoading(false) }
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    setLoading(true)
    // El perfil lo crea un trigger al registrarse; se reintenta brevemente por si tarda.
    ;(async () => {
      for (let attempt = 0; attempt < 4 && !cancelled; attempt++) {
        try {
          const found = await loadProfile(userId)
          if (found) { if (!cancelled) setProfile(found); break }
        } catch { /* se reintenta */ }
        await new Promise(resolve => setTimeout(resolve, 500))
      }
      if (!cancelled) setLoading(false)
    })()
    return () => { cancelled = true }
  }, [userId])

  const value = useMemo<Auth>(() => ({
    session, profile, loading, recovery,
    async signIn(email, password, remember) {
      setRemember(remember)
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (error) throw new Error(friendly(error.message))
    },
    async signUp({ name, email, password, role, organization }) {
      setRemember(true)
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(), password,
        options: { data: { full_name: name.trim(), role: roleToDb(role), organization: organization.trim() }, emailRedirectTo: location.origin + location.pathname },
      })
      if (error) throw new Error(friendly(error.message))
      // Con correo ya registrado Supabase devuelve un usuario sin identidades (no revela si existe).
      if (data.user && data.user.identities?.length === 0) throw new Error('Ya existe una cuenta con ese correo.')
      return data.session ? 'ready' : 'confirm'
    },
    async signOut() { await supabase.auth.signOut(); setProfile(null) },
    async reloadProfile() { const id = session?.user.id; if (!id) return; const fresh = await loadProfile(id); if (fresh) setProfile(fresh) },
    async sendReset(email) {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + location.pathname })
      if (error) throw new Error(friendly(error.message))
    },
    async setPassword(password) {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw new Error(friendly(error.message))
      setRecovery(false)
    },
  }), [session, profile, loading, recovery])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
