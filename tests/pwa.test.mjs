import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const source = await readFile(new URL('../src/service-worker.js', import.meta.url), 'utf8')
const scope = 'https://yoltlalli.example/app/'
const eventId = '4711c617-4000-4020-8000-000000000001'

function worker(overrides = {}, cacheNames = []) {
  const handlers = new Map()
  const shown = []
  const opened = []
  const deleted = []
  const offline = new Response('Sin conexión')
  const cache = { addAll: async () => {}, match: async request => request === scope + 'offline.html' ? offline : undefined }
  const self = {
    location: { origin: new URL(scope).origin },
    addEventListener: (name, callback) => handlers.set(name, callback),
    registration: { scope, showNotification: async (title, options) => shown.push({ title, options }) },
    clients: { claim: async () => {}, matchAll: async () => [], openWindow: async url => opened.push(url), ...overrides },
  }
  runInNewContext(source, { self, URL, Response, caches: {
    open: async () => cache, keys: async () => cacheNames, delete: async key => deleted.push(key),
  }, fetch: async () => { throw new Error('Offline') } })
  return { handlers, shown, opened, deleted }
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
  const { handlers, deleted } = worker({}, [key, 'otra-app'])
  let until
  handlers.get('activate')({ waitUntil: promise => { until = promise } })
  await until
  assert.deepEqual(deleted, [key])
})

test('muestra el recordatorio y abre el evento dentro de la app', async () => {
  const { handlers, shown, opened } = worker()
  let until
  handlers.get('push')({ data: { json: () => ({ eventId, body: 'Jornada de limpieza' }) }, waitUntil: promise => { until = promise } })
  await until
  assert.equal(shown[0].options.body, 'Jornada de limpieza')
  handlers.get('notificationclick')({ notification: { close() {}, data: shown[0].options.data }, waitUntil: promise => { until = promise } })
  await until
  assert.deepEqual(opened, [scope + '#/evento/' + eventId])
})

test('usa un aviso genérico si llega una notificación sin datos válidos', async () => {
  const { handlers, shown } = worker()
  let until
  handlers.get('push')({ data: { json: () => null }, waitUntil: promise => { until = promise } })
  await until
  assert.equal(shown[0].options.data.eventId, '')
  assert.match(shown[0].options.body, /eventos ambientales/)
})

test('abre la publicación y el comentario desde un aviso de comunidad', async () => {
  const { handlers, shown, opened } = worker()
  const postId = '4711c617-4000-4020-8000-000000000002'
  const commentId = '4711c617-4000-4020-8000-000000000003'
  let until
  handlers.get('push')({ data: { json: () => ({ activityId: eventId, postId, commentId, body: 'A alguien le gustó tu comentario.' }) }, waitUntil: promise => { until = promise } })
  await until
  assert.equal(shown[0].title, 'Yoltlalli · Comunidad')
  assert.equal(shown[0].options.tag, 'comunidad-' + eventId)
  handlers.get('notificationclick')({ notification: { close() {}, data: shown[0].options.data }, waitUntil: promise => { until = promise } })
  await until
  assert.deepEqual(opened, [scope + '#/comunidad/' + postId + '/' + commentId])
})
