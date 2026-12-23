import QRCode from 'qrcode'
import { GAME_QUERY_KEY } from '../data/config'
import type { MiniGame } from '../types'

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** Membungkus daftar file ke arsip ZIP standar (metode STORE) tanpa dependensi tambahan. */
function buildZip(entries: Array<{ name: string; data: Uint8Array }>): Blob {
  const encoder = new TextEncoder()
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name)
    const crc = crc32(entry.data)
    const size = entry.data.length

    const localHeader = new Uint8Array(30 + nameBytes.length)
    const lv = new DataView(localHeader.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x0800, true) // UTF-8 filename
    lv.setUint16(8, 0, true) // STORE
    lv.setUint16(10, 0, true)
    lv.setUint16(12, 0, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, size, true)
    lv.setUint32(22, size, true)
    lv.setUint16(26, nameBytes.length, true)
    lv.setUint16(28, 0, true)
    localHeader.set(nameBytes, 30)

    localParts.push(localHeader, entry.data)

    const centralHeader = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(centralHeader.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, 0, true)
    cv.setUint16(14, 0, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, size, true)
    cv.setUint32(24, size, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint16(30, 0, true)
    cv.setUint16(32, 0, true)
    cv.setUint16(34, 0, true)
    cv.setUint16(36, 0, true)
    cv.setUint32(38, 0, true)
    cv.setUint32(42, offset, true)
    centralHeader.set(nameBytes, 46)

    centralParts.push(centralHeader)
    offset += localHeader.length + size
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(4, 0, true)
  ev.setUint16(6, 0, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)
  ev.setUint16(20, 0, true)

  return new Blob([...localParts, ...centralParts, eocd] as BlobPart[], { type: 'application/zip' })
}

/** Menggambar 1 kartu QR Code PNG lengkap dengan teks judul mini game di bawahnya. */
async function renderGameQrPng(game: MiniGame, origin: string): Promise<Uint8Array> {
  const cardW = 640
  const cardH = 740
  const qrSize = 520

  const qrCanvas = document.createElement('canvas')
  const url = `${origin}/?${GAME_QUERY_KEY}=${encodeURIComponent(game.slug)}`
  await QRCode.toCanvas(qrCanvas, url, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#111827',
      light: '#FFFFFF',
    },
  })

  const canvas = document.createElement('canvas')
  canvas.width = cardW
  canvas.height = cardH
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas context tidak tersedia')

  // Latar kartu putih bersih dengan bingkai tipis emas-cokelat
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, cardW, cardH)

  ctx.strokeStyle = '#d97706'
  ctx.lineWidth = 8
  ctx.strokeRect(12, 12, cardW - 24, cardH - 24)

  // QR Code di bagian atas-tengah
  const qrX = Math.round((cardW - qrSize) / 2)
  const qrY = 36
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize)

  // Garis pemisah halus
  ctx.strokeStyle = '#e5e7eb'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(48, qrY + qrSize + 18)
  ctx.lineTo(cardW - 48, qrY + qrSize + 18)
  ctx.stroke()

  // Teks judul mini game (otomatis mengecil jika judul panjang)
  ctx.fillStyle = '#1c0b02'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let fontSize = 40
  while (fontSize > 22) {
    ctx.font = `800 ${fontSize}px "Fredoka", "Space Grotesk", system-ui, sans-serif`
    if (ctx.measureText(game.title).width <= cardW - 72) break
    fontSize -= 2
  }
  ctx.fillText(game.title, cardW / 2, qrY + qrSize + 72)

  // Keterangan jumlah pemain kecil di bawah judul
  const minP = game.minPlayers ?? 2
  const maxP = game.maxPlayers ?? 4
  ctx.fillStyle = '#78350f'
  ctx.font = '600 22px "Fredoka", system-ui, sans-serif'
  ctx.fillText(`${minP}–${maxP} Pemain`, cardW / 2, qrY + qrSize + 118)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal membuat PNG'))), 'image/png')
  })
  return new Uint8Array(await blob.arrayBuffer())
}

/** Membuat dan mengunduh 1 file ZIP berisi semua QR code PNG dari tiap mini game. */
export async function downloadAllMiniGameQrs(games: readonly MiniGame[]): Promise<void> {
  const origin = window.location.origin
  const entries = await Promise.all(
    games.map(async (game) => {
      const safeName = game.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
      const data = await renderGameQrPng(game, origin)
      return {
        name: `${safeName || game.slug}-qr.png`,
        data,
      }
    }),
  )

  const zipBlob = buildZip(entries)
  const objectUrl = URL.createObjectURL(zipBlob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = 'qr-code-minigame.zip'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500)
}
