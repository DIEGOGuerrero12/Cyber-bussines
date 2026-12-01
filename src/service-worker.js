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
    try {
      const subscription = await self.registration.pushManager?.getSubscription()
      await subscription?.unsubscribe()
    } catch { /* La limpieza de la suscripción no impide actualizar la app. */ }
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
