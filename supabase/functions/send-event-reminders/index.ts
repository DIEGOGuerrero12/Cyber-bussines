import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import webpush from 'npm:web-push@3.6.7'

type Reminder = {
  endpoint: string
  p256dh: string
  auth_secret: string
  event_id: string
  event_start: string
  lease_until: string
  title: string
  town: string
}

function allowedEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint)
    const host = url.hostname
    const provider = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(host) ||
      host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com')
    return provider && url.protocol === 'https:' && !url.port && !url.username && !url.password && !url.hash
  } catch {
    return false
  }
}

const dateFormat = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City',
})

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  const secret = Deno.env.get('PUSH_CRON_SECRET')
  if (!secret || request.headers.get('x-push-cron-secret') !== secret) return new Response(null, { status: 401 })

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  try {
    webpush.setVapidDetails(Deno.env.get('WEB_PUSH_SUBJECT')!, Deno.env.get('WEB_PUSH_PUBLIC_KEY')!, Deno.env.get('WEB_PUSH_PRIVATE_KEY')!)
    const { data, error } = await db.rpc('claim_push_reminders')
    if (error) throw error
    let sent = 0
    let failed = 0

    async function deliver(item: Reminder) {
      try {
        if (!allowedEndpoint(item.endpoint)) {
          const { error } = await db.from('push_subscriptions').delete().eq('endpoint', item.endpoint).eq('p256dh', item.p256dh)
          if (error) throw error
          return
        }
        const remaining = Math.floor((Date.parse(item.event_start) - Date.now()) / 1000)
        if (remaining <= 0) return
        await webpush.sendNotification({
          endpoint: item.endpoint,
          keys: { p256dh: item.p256dh, auth: item.auth_secret },
        }, JSON.stringify({
          eventId: item.event_id,
          body: item.title.slice(0, 110) + ' · ' + item.town.slice(0, 80) + ' · ' + dateFormat.format(new Date(item.event_start)),
        }), { TTL: remaining, timeout: 5000 })
        const { error } = await db.from('push_event_deliveries').update({ sent_at: new Date().toISOString() })
          .eq('endpoint', item.endpoint).eq('event_id', item.event_id)
          .eq('event_start', item.event_start).eq('lease_until', item.lease_until)
        if (error) throw error
        sent += 1
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) {
          const { error: cleanupError } = await db.from('push_subscriptions').delete().eq('endpoint', item.endpoint).eq('p256dh', item.p256dh)
          if (!cleanupError) return
        }
        failed += 1
      }
    }

    const queue = (data ?? []) as Reminder[]
    for (let index = 0; index < queue.length; index += 10) {
      await Promise.all(queue.slice(index, index + 10).map(deliver))
    }
    return Response.json({ sent, failed }, { status: failed ? 502 : 200 })
  } catch {
    return Response.json({ error: 'No se pudieron procesar los recordatorios.' }, { status: 500 })
  }
})
