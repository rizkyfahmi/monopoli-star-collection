interface VendorFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void
  mozRequestFullScreen?: () => Promise<void> | void
  msRequestFullscreen?: () => Promise<void> | void
}

interface VendorFullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null
  mozFullScreenElement?: Element | null
  msFullscreenElement?: Element | null
  webkitExitFullscreen?: () => Promise<void> | void
  mozCancelFullScreen?: () => Promise<void> | void
  msExitFullscreen?: () => Promise<void> | void
}

export function isFullscreen(): boolean {
  if (typeof document === 'undefined') return false
  const doc = document as VendorFullscreenDocument
  return Boolean(
    doc.fullscreenElement ??
      doc.webkitFullscreenElement ??
      doc.mozFullScreenElement ??
      doc.msFullscreenElement,
  )
}

/**
 * Masuk ke mode fullscreen sejati pada root dokumen (tab browser & bilah alamat tersembunyi,
 * seperti fullscreen video YouTube). Dipanggil langsung saat tombol mulai diklik.
 */
export async function enterFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false
  if (isFullscreen()) return true

  const root = document.documentElement as VendorFullscreenElement
  try {
    if (typeof root.requestFullscreen === 'function') {
      let req: Promise<void> | undefined
      try {
        req = root.requestFullscreen({ navigationUI: 'hide' })
      } catch {
        req = root.requestFullscreen()
      }
      try {
        await req
      } catch {
        if (!isFullscreen()) {
          await root.requestFullscreen()
        }
      }
      return isFullscreen()
    }
    if (typeof root.webkitRequestFullscreen === 'function') {
      await root.webkitRequestFullscreen()
      return isFullscreen()
    }
    if (typeof root.mozRequestFullScreen === 'function') {
      await root.mozRequestFullScreen()
      return isFullscreen()
    }
    if (typeof root.msRequestFullscreen === 'function') {
      await root.msRequestFullscreen()
      return isFullscreen()
    }
  } catch {
    // Beberapa browser menolak fullscreen bila tanpa user gesture / dibatasi perangkat.
  }
  return false
}

/** Keluar dari mode fullscreen jika sedang aktif. */
export async function exitFullscreen(): Promise<void> {
  if (typeof document === 'undefined' || !isFullscreen()) return
  const doc = document as VendorFullscreenDocument
  try {
    if (typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen()
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      await doc.webkitExitFullscreen()
    } else if (typeof doc.mozCancelFullScreen === 'function') {
      await doc.mozCancelFullScreen()
    } else if (typeof doc.msExitFullscreen === 'function') {
      await doc.msExitFullscreen()
    }
  } catch {
    // Abaikan jika browser sudah keluar fullscreen lebih dulu.
  }
}
