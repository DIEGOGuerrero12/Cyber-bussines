const CACHE_PREFIX = 'yoltlalli-' + self.registration.scope + '-'
const CACHE = CACHE_PREFIX + '__BUILD__'
const PRECACHE = /* precache */ []
const url = path => new URL(path, self.registration.scope).href

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(PRECACHE.map(url))))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(CACHE_PREFIX) && key !== CACHE) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return
  if (request.mode === 'navigate' && new URL(request.url).origin === self.location.origin) {
    event.respondWith(fetch(request).catch(async () =>
      (await (await caches.open(CACHE)).match(url('offline.html'))) ?? Response.error()))
    return
  }
  if (PRECACHE.some(path => url(path) === request.url)) {
    event.respondWith(caches.open(CACHE).then(async cache => await cache.match(request) ?? fetch(request)))
  }
})

const isId = value => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)

self.addEventListener('push', event => {
  let payload = {}
  try { payload = event.data?.json() ?? {} } catch { /* Use the default message. */ }
  const eventId = isId(payload?.eventId) ? payload.eventId : ''
  const postId = isId(payload?.postId) ? payload.postId : ''
  const commentId = isId(payload?.commentId) ? payload.commentId : ''
  const tag = postId && isId(payload?.activityId) ? 'comunidad-' + payload.activityId : eventId ? 'evento-' + eventId : 'yoltlalli'
  event.waitUntil(self.registration.showNotification(postId ? 'Yoltlalli · Comunidad' : 'Yoltlalli · Recordatorio', {
    body: typeof payload?.body === 'string' ? payload.body : 'Consulta tus próximos eventos ambientales.',
    icon: url('icon-192.png'),
    tag,
    data: { eventId, postId, commentId },
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const { eventId, postId, commentId } = event.notification.data ?? {}
  const route = isId(postId) ? '#/comunidad/' + postId + (isId(commentId) ? '/' + commentId : '') :
    isId(eventId) ? '#/evento/' + eventId : '#/avisos'
  const target = url(route)
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const client = windows.find(item => item.url.split(/[?#]/)[0] === self.registration.scope)
    if (client) {
      await client.focus()
      await client.navigate(target)
    } else await self.clients.openWindow(target)
  })())
})
