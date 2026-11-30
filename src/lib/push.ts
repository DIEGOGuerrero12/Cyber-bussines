import { supabase } from './supabase'

const publicKey = (import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY as string | undefined)?.trim()
export const canUsePush = () => import.meta.env.PROD && window.isSecureContext &&
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

let registration: Promise<ServiceWorkerRegistration> | undefined
export function registerWorker() {
  if (!import.meta.env.PROD || !window.isSecureContext || !('serviceWorker' in navigator)) return
  registration ??= navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(error => {
    registration = undefined
    throw error
  })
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

export async function pushPreferences(userId: string) {
  if (!canUsePush() || !publicKey || Notification.permission !== 'granted') return { enabled: false, community: false }
  const sub = await (await activeWorker()).pushManager.getSubscription()
  if (!sub) return { enabled: false, community: false }
  const { data, error } = await supabase.from('push_subscriptions').select('community_enabled_since')
    .eq('endpoint', sub.endpoint).eq('user_id', userId).maybeSingle()
  if (error) throw error
  return { enabled: Boolean(data), community: Boolean(data?.community_enabled_since) }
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

export async function showDeviceNotification() {
  if (Notification.permission !== 'granted') throw new Error('Permite las notificaciones en los ajustes de este dispositivo.')
  const worker = await activeWorker()
  await worker.showNotification('Yoltlalli · Prueba', {
    body: 'Este dispositivo puede mostrar notificaciones de Yoltlalli.',
    icon: new URL('icon-192.png', worker.scope).href,
    tag: 'yoltlalli-prueba',
  })
}

export async function setCommunityPush(enabled: boolean) {
  const sub = await (await activeWorker()).pushManager.getSubscription()
  if (!sub) throw new Error('Primero activa las notificaciones en este dispositivo.')
  const { error } = await supabase.rpc('set_community_push', { device_endpoint: sub.endpoint, enabled })
  if (error) throw new Error('No se pudo guardar la preferencia de la comunidad.')
}
