import { useEffect, useState } from 'react'
import { canUsePush, disablePush, enablePush, pushConfigured, pushPreferences, setCommunityPush, showDeviceNotification } from './lib/push'

export function PushSettings({ userId }: { userId: string }) {
  const [enabled, setEnabled] = useState(false)
  const [community, setCommunity] = useState(false)
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const supported = canUsePush()
  const available = supported && pushConfigured
  const deviceMessage = !import.meta.env.PROD || !window.isSecureContext
    ? 'Abre la versión publicada de Yoltlalli con HTTPS para usar las notificaciones.'
    : !supported && /iPhone|iPad|iPod/.test(navigator.userAgent)
      ? 'Agrega Yoltlalli a la pantalla de inicio y ábrela desde su icono. Se requiere iOS o iPadOS 16.4 o posterior.'
      : !supported
        ? 'Abre Yoltlalli en un navegador compatible con notificaciones push. En Android puedes usar Chrome.'
        : 'Falta configurar el envío push en Yoltlalli.'

  useEffect(() => {
    let current = true
    pushPreferences(userId).then(value => { if (current) { setEnabled(value.enabled); setCommunity(value.community) } })
      .catch(() => { if (current) setMessage('No se pudo consultar el estado de las notificaciones.') })
      .finally(() => { if (current) setBusy(false) })
    return () => { current = false }
  }, [userId])

  async function toggle() {
    setBusy(true)
    setMessage('')
    try {
      if (enabled) { await disablePush(userId); setCommunity(false) }
      else await enablePush(userId)
      setEnabled(!enabled)
      setMessage(enabled ? 'Recordatorios desactivados.' : 'Te avisaremos hasta 24 horas antes de los eventos en los que te inscribas.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo actualizar la suscripción.')
    } finally { setBusy(false) }
  }

  async function toggleCommunity() {
    setBusy(true)
    setMessage('')
    try {
      await setCommunityPush(!community)
      setCommunity(!community)
      setMessage(community ? 'Avisos de comunidad desactivados.' : 'Avisos de comunidad activados.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo actualizar la preferencia.')
    } finally { setBusy(false) }
  }

  async function testDevice() {
    setBusy(true)
    setMessage('')
    try {
      await showDeviceNotification()
      setMessage('Revisa el centro de notificaciones del dispositivo. Esta prueba se genera en el celular.')
    } catch {
      setMessage('No se pudo mostrar la prueba. Revisa el permiso de notificaciones de Yoltlalli en el dispositivo.')
    } finally { setBusy(false) }
  }

  return <section className="push-settings">
    <strong>Notificaciones en este dispositivo</strong>
    {available ? <button type="button" className="button outline" disabled={busy} onClick={toggle}>{busy ? 'Un momento…' : enabled ? 'Desactivar notificaciones' : 'Activar notificaciones'}</button> :
      <p>{deviceMessage}</p>}
    {available && enabled && <button type="button" className="button outline" disabled={busy} onClick={testDevice}>
      Mostrar notificación de prueba
    </button>}
    {available && enabled && <button type="button" className="button outline" disabled={busy} onClick={toggleCommunity}>
      {community ? 'Desactivar avisos de comunidad' : 'Activar avisos de comunidad'}
    </button>}
    {message && <p role="status">{message}</p>}
  </section>
}
