import { supabase } from './supabase'

const publicKey = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY as string | undefined
export const canUsePush = () => import.meta.env.PROD && window.isSecureContext &&
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

let registration: Promise<ServiceWorkerRegistration> | undefined
export function registerWorker() {
  if (!import.meta.env.PROD || !window.isSecureContext || !('serviceWorker' in navigator)) return
  registration ??= navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js')
  return registration
}

async function activeWorker() {
  const worker = await registerWorker()
  if (!worker) throw new Error('La aplicación necesita HTTPS para usar notificaciones.')
  if (worker.active) return worker
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('La aplicación sigue instalándose. Inténtalo en unos segundos.')), 8000)),
  ])
}

export async function pushEnabled(userId: string) {
  if (!canUsePush() || !publicKey || Notification.permission !== 'granted') return false
  const sub = await (await activeWorker()).pushManager.getSubscription()
  if (!sub) return false
  const { data, error } = await supabase.from('push_subscriptions').select('endpoint')
    .eq('endpoint', sub.endpoint).eq('user_id', userId).maybeSingle()
  if (error) throw error
  return Boolean(data)
}

export async function enablePush(userId: string) {
  if (!publicKey || !canUsePush()) throw new Error('Las notificaciones push aún no están disponibles en este dispositivo.')
  if (await Notification.requestPermission() !== 'granted') throw new Error('Permite las notificaciones en los ajustes del navegador e inténtalo de nuevo.')
  const manager = (await activeWorker()).pushManager
  const existing = await manager.getSubscription()
  const sub = existing ?? await manager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
  const { keys } = sub.toJSON()
  const { error } = await supabase.from('push_subscriptions').upsert({
    endpoint: sub.endpoint, user_id: userId, p256dh: keys?.p256dh, auth_secret: keys?.auth,
  }, { onConflict: 'endpoint' })
  if (error) {
    if (!existing) await sub.unsubscribe().catch(() => false)
    throw new Error('No se pudo guardar la suscripción. Inténtalo de nuevo.')
  }
}

export async function disablePush(userId: string) {
  if (!('serviceWorker' in navigator)) return
  const worker = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)
  const sub = await worker?.pushManager?.getSubscription()
  if (!sub) return
  const { error } = await supabase.from('push_subscriptions').delete()
    .eq('endpoint', sub.endpoint).eq('user_id', userId)
  if (error) throw new Error('No se pudo desactivar el recordatorio en este dispositivo.')
  await sub.unsubscribe()
}

export const pushConfigured = Boolean(publicKey)
