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

self.addEventListener('push', event => {
  let payload = {}
  try { payload = event.data?.json() ?? {} } catch { /* Use the default message. */ }
  const id = String(payload?.eventId ?? '')
  const hasEvent = /^[0-9a-f-]{36}$/i.test(id)
  event.waitUntil(self.registration.showNotification('Yoltlalli · Recordatorio', {
    body: typeof payload?.body === 'string' ? payload.body : 'Consulta tus próximos eventos ambientales.',
    icon: url('icon-192.png'),
    tag: hasEvent ? 'evento-' + id : 'yoltlalli',
    data: { eventId: hasEvent ? id : '' },
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const id = String(event.notification.data?.eventId ?? '')
  const target = url(/^[0-9a-f-]{36}$/i.test(id) ? '#/evento/' + id : '#/mis-eventos')
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const client = windows.find(item => item.url.split(/[?#]/)[0] === self.registration.scope)
    if (client) {
      await client.focus()
      await client.navigate(target)
    } else await self.clients.openWindow(target)
  })())
})
