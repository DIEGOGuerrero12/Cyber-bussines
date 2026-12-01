import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const source = await readFile(new URL('../src/service-worker.js', import.meta.url), 'utf8')
const scope = 'https://yoltlalli.example/app/'

function worker(cacheNames = [], pushManager) {
  const handlers = new Map()
  const deleted = []
  const offline = new Response('Sin conexión')
  const cache = { addAll: async () => {}, match: async request => request === scope + 'offline.html' ? offline : undefined }
  const self = {
    location: { origin: new URL(scope).origin },
    addEventListener: (name, callback) => handlers.set(name, callback),
    registration: { scope, pushManager },
    clients: { claim: async () => {} },
  }
  runInNewContext(source, { self, URL, Response, caches: {
    open: async () => cache, keys: async () => cacheNames, delete: async key => deleted.push(key),
  }, fetch: async () => { throw new Error('Offline') } })
  return { handlers, deleted }
}

test('muestra la página de respaldo sin conexión y deja las API fuera del caché', async () => {
  const { handlers } = worker()
  let response
  const fetchEvent = handlers.get('fetch')
  fetchEvent({ request: { url: scope, method: 'GET', mode: 'navigate' }, respondWith: result => { response = result } })
  assert.equal(await (await response).text(), 'Sin conexión')
  fetchEvent({ request: { url: 'https://example.supabase.co/rest/v1/events', method: 'GET', mode: 'cors' }, respondWith: () => assert.fail('Se interceptó la API') })
})

test('limpia exclusivamente versiones anteriores de su propia instalación', async () => {
  const key = 'yoltlalli-' + scope + '-old'
  const { handlers, deleted } = worker([key, 'otra-app'])
  let until
  handlers.get('activate')({ waitUntil: promise => { until = promise } })
  await until
  assert.deepEqual(deleted, [key])
})

test('al actualizar cancela la suscripción anterior del dispositivo', async () => {
  let unsubscribed = false
  const { handlers } = worker([], {
    getSubscription: async () => ({ unsubscribe: async () => { unsubscribed = true } }),
  })
  let until
  handlers.get('activate')({ waitUntil: promise => { until = promise } })
  await until
  assert.equal(unsubscribed, true)
})
