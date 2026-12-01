import { useState } from 'react'
import { Download } from 'lucide-react'

export function PdfDownloadButton({ onDownload, className = 'button primary', label }: {
  onDownload: () => Promise<void>
  className?: string
  label?: string
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function download() {
    setFailed(false)
    setBusy(true)
    try {
      await onDownload()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return <div className="min-w-0">
    <button type="button" className={className} disabled={busy} aria-label={label} aria-busy={busy} onClick={() => void download()}>
      <Download size={16} aria-hidden="true" />{busy ? 'Preparando PDF…' : 'Descargar PDF'}
    </button>
    {failed && <p className="notice error mt-2" role="alert">No se pudo descargar el PDF. Inténtalo de nuevo.</p>}
  </div>
}
