import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, Building2, Eye, EyeOff, Landmark, MailCheck, User } from 'lucide-react'
import { useAuth } from './auth'
import { configured } from './lib/supabase'
import { roles } from './lib/api'
import type { Role } from './lib/api'
import { Brand } from './ui'

export type AuthMode = 'login' | 'signup' | 'forgot' | 'reset'

const roleInfo: Record<string, { icon: typeof User; text: string }> = {
  Ciudadano: { icon: User, text: 'Participa en eventos y comparte con la comunidad.' },
  Empresa: { icon: Building2, text: 'Organiza acciones ambientales y mide su impacto.' },
  'Institución': { icon: Landmark, text: 'Convoca y da seguimiento a proyectos públicos.' },
}

function PasswordField({ id, label, value, onChange, autoComplete, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string; hint?: string }) {
  const [shown, setShown] = useState(false)
  return <div className="field"><label htmlFor={id}>{label}</label>
    <div className="password"><input id={id} type={shown ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)} required minLength={8} autoComplete={autoComplete} placeholder="Mínimo 8 caracteres" />
      <button type="button" aria-label={shown ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
    {hint && <small>{hint}</small>}</div>
}

export function AuthScreen({ mode, next, creating }: { mode: AuthMode; next: string; creating: boolean }) {
  const auth = useAuth()
  const suffix = next ? '/' + next : ''
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [name, setName] = useState('')
  const [organization, setOrganization] = useState('')
  const [role, setRole] = useState<Role>(creating ? 'Empresa' : 'Ciudadano')
  const [remember, setRemember] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<'' | 'confirm' | 'reset'>('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!configured) { setError('Falta configurar Supabase (revisa el archivo .env).'); return }
    if ((mode === 'signup' || mode === 'reset') && password.length < 8) { setError('La contraseña debe tener al menos 8 caracteres.'); return }
    if (mode === 'reset' && password !== confirm) { setError('Las contraseñas no coinciden.'); return }
    if (mode === 'signup' && role !== 'Ciudadano' && !organization.trim()) { setError('Escribe el nombre de tu organización.'); return }
    setBusy(true)
    try {
      if (mode === 'login') await auth.signIn(email, password, remember)
      else if (mode === 'signup') { if (await auth.signUp({ name, email, password, role, organization }) === 'confirm') setDone('confirm') }
      else if (mode === 'forgot') { await auth.sendReset(email); setDone('reset') }
      else { await auth.setPassword(password); location.hash = '/resumen' }
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Ocurrió un error inesperado.') }
    finally { setBusy(false) }
  }

  const titles: Record<AuthMode, [string, string, string]> = {
    login: ['Te damos la bienvenida', 'Inicia sesión', 'Accede a tus eventos, avances y comunidad.'],
    signup: ['Únete a la red', 'Crea tu cuenta', 'Participa o convoca acciones ambientales en Hidalgo.'],
    forgot: ['Recupera el acceso', 'Olvidé mi contraseña', 'Te enviaremos un enlace para crear una nueva.'],
    reset: ['Casi listo', 'Nueva contraseña', 'Elige una contraseña segura para tu cuenta.'],
  }
  const [eyebrow, title, subtitle] = titles[mode]

  return <main className="access"><aside><Brand /><div><h2>Cada acción deja una huella.<br />Hagamos que sea verde.</h2><p>Únete a las personas y organizaciones que recuperan la riqueza natural de Hidalgo.</p></div><small>Yoltlalli Hidalgo · Red de acción ambiental</small></aside>
    <div className="access-main"><div className="access-form">
      {done ? <div className="done-card card" role="status"><span className="tile-icon solid"><MailCheck size={22} /></span>
        <h1>Revisa tu correo</h1>
        <p>{done === 'confirm' ? <>Enviamos un enlace de confirmación a <strong>{email}</strong>. Ábrelo para activar tu cuenta y vuelve a iniciar sesión.</> : <>Si <strong>{email}</strong> tiene una cuenta, recibirás un enlace para crear una nueva contraseña.</>}</p>
        <a className="button primary w-full" href={'#/acceso' + suffix}>Ir a iniciar sesión</a></div>
      : <>
        <span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p className="lead">{subtitle}</p>
        <form onSubmit={submit} className="auth-form" noValidate={false}>
          {mode === 'signup' && <div className="role-picker" role="radiogroup" aria-label="Tipo de perfil">{roles.map(item => { const Icon = roleInfo[item].icon
            return <button key={item} type="button" role="radio" aria-checked={item === role} className={'role-card ' + (item === role ? 'on' : '')} onClick={() => setRole(item)}><Icon size={20} /><strong>{item}</strong><small>{roleInfo[item].text}</small></button> })}</div>}
          {mode === 'signup' && <div className="field"><label htmlFor="name">Nombre completo</label><input id="name" value={name} onChange={e => setName(e.target.value)} required maxLength={120} autoComplete="name" placeholder="Tu nombre" /></div>}
          {mode === 'signup' && role !== 'Ciudadano' && <div className="field"><label htmlFor="org">{role === 'Empresa' ? 'Nombre de la empresa' : 'Nombre de la institución'}</label><input id="org" value={organization} onChange={e => setOrganization(e.target.value)} required maxLength={160} autoComplete="organization" /></div>}
          {mode !== 'reset' && <div className="field"><label htmlFor="email">Correo electrónico</label><input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" placeholder="correo@ejemplo.com" /></div>}
          {(mode === 'login' || mode === 'signup' || mode === 'reset') && <PasswordField id="password" label={mode === 'reset' ? 'Nueva contraseña' : 'Contraseña'} value={password} onChange={setPassword} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />}
          {mode === 'reset' && <PasswordField id="confirm" label="Confirma la contraseña" value={confirm} onChange={setConfirm} autoComplete="new-password" />}
          {mode === 'login' && <div className="auth-row"><label className="check"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />Recuérdame</label><a href={'#/recuperar'}>Olvidé mi contraseña</a></div>}
          {error && <p className="notice error" role="alert">{error}</p>}
          <button className="button primary w-full" disabled={busy}>{busy ? 'Un momento…' : mode === 'login' ? 'Iniciar sesión' : mode === 'signup' ? 'Crear cuenta' : mode === 'forgot' ? 'Enviar enlace' : 'Guardar contraseña'}</button>
        </form>
        {mode === 'login' && <p className="switch">¿Aún no tienes cuenta? <a href={'#/registro' + suffix}>Regístrate gratis</a></p>}
        {mode === 'signup' && <p className="switch">¿Ya tienes cuenta? <a href={'#/acceso' + suffix}>Inicia sesión</a></p>}
        {mode === 'forgot' && <p className="switch"><a href="#/acceso">Volver a iniciar sesión</a></p>}
      </>}
      <a className="back-home icon-line" href="#/"><ArrowLeft size={16} />Volver al inicio</a>
    </div></div>
  </main>
}
