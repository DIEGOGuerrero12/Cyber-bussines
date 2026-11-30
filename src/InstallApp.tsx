import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'

type InstallEvent = Event & { prompt: () => Promise<void> }

export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null)
  const [showHelp, setShowHelp] = useState(false)
  const [installed, setInstalled] = useState(() =>
    matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

  useEffect(() => {
    function onPrompt(event: Event) { event.preventDefault(); setPrompt(event as InstallEvent) }
    function onInstall() { setInstalled(true); setPrompt(null) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstall)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstall)
    }
  }, [])

  if (installed || !import.meta.env.PROD || !window.isSecureContext || (!prompt && !appleMobile)) return null
  return <div className="install-app">
    <button type="button" className="button on-dark" aria-expanded={!prompt ? showHelp : undefined} onClick={() => {
      if (!prompt) { setShowHelp(!showHelp); return }
      void prompt.prompt().catch(() => setShowHelp(true)).finally(() => setPrompt(null))
    }}><Download size={17} />Instalar Yoltlalli</button>
    {showHelp && <p>{appleMobile ? 'En Safari, toca Compartir y luego Agregar a pantalla de inicio.' : 'Abre el menú del navegador y elige Instalar aplicación.'}</p>}
  </div>
}
