import QRCode from 'qrcode'

const QR_OPTIONS = {
  errorCorrectionLevel: 'M' as const,
  color: { dark: '#000000', light: '#FFFFFF' },
}

/** Gambar QR untuk pratinjau di kartu (data URL PNG). */
export const makePreviewDataUrl = (text: string): Promise<string> =>
  QRCode.toDataURL(text, { ...QR_OPTIONS, margin: 2, width: 480 })

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif'

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const test = current ? `${current} ${word}` : word
    if (ctx.measureText(test).width <= maxWidth || !current) {
      current = test
    } else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    kept[maxLines - 1] = `${kept[maxLines - 1]}…`
    return kept
  }
  return lines
}

/**
 * PNG siap cetak: judul di atas, QR di bawahnya, alamat tujuan sebagai keterangan kecil.
 * Latar putih penuh supaya QR terbaca baik saat dicetak maupun dibuka dari galeri.
 */
export async function makePrintablePng(title: string, text: string): Promise<Blob> {
  const width = 1000
  const pad = 70
  const qrSize = width - pad * 2

  const qrCanvas = document.createElement('canvas')
  await QRCode.toCanvas(qrCanvas, text, { ...QR_OPTIONS, margin: 1, width: qrSize })

  const measure = document.createElement('canvas').getContext('2d')
  if (!measure) throw new Error('Canvas tidak tersedia')
  const titleSize = 68
  measure.font = `800 ${titleSize}px ${FONT}`
  const titleLines = wrapLines(measure, title, width - pad * 2, 2)
  const titleLineHeight = Math.round(titleSize * 1.2)
  const titleBlock = titleLines.length * titleLineHeight

  const captionSize = 26
  const gap = 44
  const height = pad + titleBlock + gap + qrSize + gap + captionSize + pad

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas tidak tersedia')

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, width, height)

  ctx.fillStyle = '#0B1220'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.font = `800 ${titleSize}px ${FONT}`
  titleLines.forEach((line, i) => ctx.fillText(line, width / 2, pad + i * titleLineHeight))

  ctx.drawImage(qrCanvas, pad, pad + titleBlock + gap, qrSize, qrSize)

  ctx.fillStyle = '#475569'
  ctx.font = `500 ${captionSize}px ${FONT}`
  let caption = text
  while (caption.length > 8 && ctx.measureText(caption).width > width - pad * 2) {
    caption = `${caption.slice(0, -2)}…`
  }
  ctx.fillText(caption, width / 2, pad + titleBlock + gap + qrSize + gap)

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Gagal membuat PNG'))), 'image/png')
  })
}

export function downloadBlob(blob: Blob, filename: string): void {
  const href = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = href
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  // Beri waktu browser memulai unduhan sebelum URL dilepas.
  window.setTimeout(() => URL.revokeObjectURL(href), 4000)
}
