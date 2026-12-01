import { jsPDF } from 'jspdf'
import { toDataURL } from 'qrcode'
import { longDate } from '../data'
import { download } from '../ui'
import { statusLabel } from './needs'
import type { Need } from './needsApi'
import { coveragePct, kindText, survivalPct } from './reports'
import type { SnapshotMeasurement } from './reports'
import type { ReportRecord } from './extrasApi'

const pine = '#304F28'
const ink = '#1D3031'
const muted = '#4C646C'
const mist = '#E4E9E2'
const margin = 16
const bottom = 273
const number = new Intl.NumberFormat('es-MX')
const date = (value?: string | null) => value ? longDate(value.slice(0, 10)) : 'Sin fecha'

// Mantiene el texto en la codificación de la fuente PDF estándar.
const clean = (value: string) => value.normalize('NFC')
  .replace(/[–—‐‑]/g, '-').replace(/\r\n?/g, '\n').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, ' ')

function printableUrl(value: string) {
  try {
    const url = new URL(value, window.location.href)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

function makeDocument(title: string) {
  const doc = new jsPDF({ format: 'a4', unit: 'mm', compress: true })
  const pageWidth = doc.internal.pageSize.getWidth()
  const width = pageWidth - margin * 2
  let y = margin
  doc.setProperties({ title: clean(title), author: 'Yoltlalli Hidalgo' })

  function ensureSpace(height: number) {
    if (y + height <= bottom) return
    doc.addPage()
    y = margin
  }

  function paragraph(value: string, options: { size?: number; bold?: boolean; color?: string; limit?: number; width?: number } = {}) {
    const { size = 11, bold = false, color = ink, limit, width: lineWidth = width } = options
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color)
    const lines: string[] = doc.splitTextToSize(clean(value), lineWidth)
    if (limit && lines.length > limit) {
      lines.length = limit
      lines[limit - 1] = lines[limit - 1].trimEnd().slice(0, -4) + '...'
    }
    const lineHeight = size * .46
    for (const line of lines) {
      ensureSpace(lineHeight)
      doc.text(line, margin, y)
      y += lineHeight
    }
    y += 2
  }

  function section(name: string, minContent = 0) {
    ensureSpace(20 + minContent)
    y += 3
    paragraph(name, { size: 14, bold: true, color: pine })
  }

  function entry(label: string, value: string, limit?: number) {
    ensureSpace(13)
    paragraph(label, { size: 10, bold: true, color: pine })
    paragraph(value, { limit })
  }

  async function header(label: string, heading: string, folio: string, { generated, url }: { generated: string; url: string }) {
    const qr = await toDataURL(url, { width: 280, margin: 2 })
    const qrSize = 30
    const qrX = pageWidth - margin - qrSize
    doc.addImage(qr, 'PNG', qrX, margin - 3, qrSize, qrSize)
    doc.link(qrX, margin - 3, qrSize, qrSize, { url })
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(muted)
    doc.text('Ver en Yoltlalli', qrX + qrSize / 2, margin + qrSize + 1, { align: 'center' })
    paragraph('YOLTLALLI HIDALGO', { size: 10, bold: true, color: pine, width: width - 37 })
    paragraph(label, { size: 11, bold: true, color: muted, width: width - 37 })
    paragraph(heading, { size: 21, bold: true, limit: 3, width: width - 37 })
    paragraph('Folio ' + folio + ' | ' + generated, { size: 10, color: muted, limit: 2, width: width - 37 })
    y = Math.max(y, margin + qrSize + 5)
    doc.setDrawColor(mist).line(margin, y, pageWidth - margin, y)
    y += 8
  }

  function image(asset: { jpeg: string; ratio: number }) {
    const imageWidth = Math.min(width, 64 * asset.ratio)
    const imageHeight = imageWidth / asset.ratio
    ensureSpace(imageHeight + 12)
    doc.addImage(asset.jpeg, 'JPEG', margin, y - 3, imageWidth, imageHeight)
    y += imageHeight + 3
  }

  function link(label: string, url: string) {
    ensureSpace(8)
    doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(pine)
    doc.textWithLink(label, margin, y, { url })
    y += 7
  }

  function save(filename: string, url: string) {
    const pages = doc.getNumberOfPages()
    for (let page = 1; page <= pages; page++) {
      doc.setPage(page).setDrawColor(mist).line(margin, 280, pageWidth - margin, 280)
      doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(muted)
      doc.textWithLink('Consultar en Yoltlalli', margin, 286, { url })
      doc.text('Página ' + page + ' de ' + pages, pageWidth - margin, 286, { align: 'right' })
    }
    download(filename, doc.output('blob'))
  }

  return { header, paragraph, section, entry, image, link, save }
}

async function evidenceImage(url: string) {
  try {
    const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(5000) })
    if (!response.ok || !/^image\/(jpeg|png|webp)$/.test(response.headers.get('content-type') ?? '')) return null
    const blob = await response.blob()
    if (blob.size > 4 * 1024 * 1024) return null
    const image = await createImageBitmap(blob)
    try {
      const canvas = document.createElement('canvas')
      const scale = Math.min(1, 960 / Math.max(image.width, image.height))
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      const context = canvas.getContext('2d')
      if (!context) return null
      context.fillStyle = '#FFFFFF'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      return { jpeg: canvas.toDataURL('image/jpeg', .82), ratio: canvas.width / canvas.height }
    } finally {
      image.close()
    }
  } catch {
    return null
  }
}

function measurementValue(item: SnapshotMeasurement) {
  switch (item.kind) {
    case 'plantacion': return number.format(item.planted ?? 0) + ' ejemplares plantados'
    case 'revision': return number.format(item.alive ?? 0) + ' vivos de ' + number.format(item.reviewed ?? 0) + ' revisados'
    case 'residuos': return number.format(item.waste_kg ?? 0) + ' kg de residuos'
    default: return item.area_m2 == null ? 'Sin superficie registrada' : number.format(item.area_m2) + ' m²'
  }
}

const filename = (format: string, folio: string) => 'Yoltlalli-' + format + '-' + folio.replace(/[^A-Za-z0-9_-]/g, '-') + '.pdf'

export async function downloadImpactPdf(record: ReportRecord, url: string) {
  const s = record.snapshot
  const pdf = makeDocument('Reporte de impacto ' + record.folio)
  await pdf.header('Reporte de impacto', s.project.title, record.folio, { generated: date(record.created_at), url })
  pdf.entry('Ubicación', [s.project.site, s.project.town, 'Hidalgo'].filter(Boolean).join(', '))
  pdf.entry('Organización', s.org.name ?? 'Sin organización registrada')
  if (s.project.is_demo) pdf.paragraph('Proyecto de demostración. Sus cifras no cuentan en los indicadores públicos.', { bold: true })
  pdf.section('Resultados verificados')
  const survival = survivalPct(s.totals)
  const coverage = coveragePct(s.totals)
  pdf.paragraph('Ejemplares plantados: ' + number.format(s.totals.planted) +
    '\nSuperficie intervenida: ' + number.format(s.totals.area_m2) + ' m²' +
    '\nResiduos recolectados: ' + number.format(s.totals.waste_kg) + ' kg' +
    '\nSupervivencia: ' + (survival == null ? 'Sin revisión verificada' : survival + '% de los ejemplares revisados') +
    (coverage == null ? '' : '\nCobertura de revisión: ' + coverage + '%'))
  if (s.pending.reported || s.pending.open_tasks) {
    pdf.paragraph('Pendientes: ' + s.pending.reported + ' por verificar y ' + s.pending.open_tasks + ' tareas abiertas.', { color: muted })
  }
  pdf.section('Jornadas')
  if (!s.events.length) pdf.paragraph('Sin jornadas publicadas.')
  for (const event of s.events) {
    pdf.entry(event.title, date(event.date) + ' | ' + event.joined + ' inscripciones | ' + event.confirmed + ' asistencias confirmadas')
  }
  pdf.section('Mediciones verificadas')
  if (!s.measurements.length) pdf.paragraph('Todavía no hay mediciones verificadas.')
  for (const item of s.measurements) {
    pdf.entry(date(item.date) + ' | ' + kindText(item.kind), [
      item.plot, measurementValue(item), item.method ? 'Método: ' + item.method : null,
    ].filter(Boolean).join('\n'))
  }

  const evidence = s.measurements.flatMap(item => {
    const link = item.evidence_url && printableUrl(item.evidence_url)
    return link ? [{ item, link }] : []
  })
  if (evidence.length) {
    const previews = await Promise.all(evidence.slice(0, 6).map(({ link }) => evidenceImage(link)))
    pdf.section('Evidencias', previews[0] ? 64 : 0)
    for (const [index, { item, link }] of evidence.entries()) {
      if (previews[index]) pdf.image(previews[index])
      pdf.paragraph([date(item.date), item.stage === 'despues' ? 'Después' : item.stage, item.caption].filter(Boolean).join(' | '), { color: muted })
      pdf.link('Abrir evidencia', link)
    }
  }
  pdf.save(filename('Impacto', record.folio), url)
}

export async function downloadNeedPdf(need: Pick<Need, 'folio' | 'title' | 'status' | 'town' | 'location' | 'description' | 'createdAt' | 'isDemo'>,
  summary: { support: string; coordinator: string }, url: string) {
  const pdf = makeDocument('Ficha de reporte ' + need.folio)
  await pdf.header('Ficha de reporte ciudadano', need.title, need.folio, { generated: date(need.createdAt), url })
  pdf.entry('Estado', statusLabel[need.status] + (need.isDemo ? ' | Demostración' : ''), 2)
  pdf.entry('Ubicación', [need.location, need.town, 'Hidalgo'].filter(Boolean).join(', '), 3)
  pdf.entry('Quién coordina', summary.coordinator, 3)
  pdf.entry('Qué apoyo falta', summary.support, 6)
  pdf.entry('Descripción', need.description, 18)
  pdf.link('Ver el reporte completo y su seguimiento', url)
  pdf.save(filename('Reporte', need.folio), url)
}
