import { useEffect } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { enterFullscreen, isFullscreen } from '../utils/fullscreen'
import { isStageRotated, useViewportValue } from '../utils/orientation'
import { installInputMode } from '../utils/inputMode'

const readStage = (): string => {
  if (!isStageRotated()) return ''
  const vv = typeof window !== 'undefined' ? window.visualViewport : null
  const w = Math.round(vv?.width ?? window.innerWidth)
  const h = Math.round(vv?.height ?? window.innerHeight)
  return `${w}x${h}`
}

/**
 * Wadah layar penuh untuk minigame. Di HP/tablet yang masih tegak, isinya
 * diputar 90° sehingga game selalu landscape, termasuk saat rotasi layar dikunci.
 * Catatan: keluar dari fullscreen dikelola di AppLayout saat berpindah dari rute /game/
 * agar StrictMode / React.Suspense tidak langsung membatalkan fullscreen saat mulai.
 */
export default function LandscapeStage({ children }: { children: ReactNode }) {
  const rotated = useViewportValue(readStage)

  // Deteksi layar sentuh / keyboard untuk semua minigame.
  useEffect(() => installInputMode(), [])

  // Selama minigame tampil: masuk fullscreen otomatis & kunci scroll/orientasi.
  useEffect(() => {
    document.documentElement.classList.add('game-lock')
    const orientation = window.screen.orientation as ScreenOrientation & {
      lock?: (type: string) => Promise<void>
    }
    const lockLandscape = () => {
      orientation?.lock?.('landscape')?.catch(() => {
        /* Tidak didukung / bukan fullscreen: LandscapeStage memutar tampilan sendiri. */
      })
    }

    let firstGestureDone = false
    const tryAutoFullscreen = () => {
      void enterFullscreen().then((entered) => {
        if (entered) lockLandscape()
      })
    }

    const removeGestureListeners = () => {
      window.removeEventListener('pointerdown', onFirstGesture, true)
      window.removeEventListener('keydown', onFirstGesture, true)
    }

    const onFirstGesture = () => {
      if (firstGestureDone) return
      firstGestureDone = true
      removeGestureListeners()
      if (!isFullscreen()) tryAutoFullscreen()
    }

    const onFullscreenChange = () => {
      if (isFullscreen()) {
        firstGestureDone = true
        removeGestureListeners()
        lockLandscape()
      }
      window.dispatchEvent(new Event('resize'))
    }

    tryAutoFullscreen()
    lockLandscape()

    // Fallback satu kali bila halaman dibuka langsung tanpa klik tombol Main (mis. refresh / QR langsung)
    if (!isFullscreen()) {
      window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true })
      window.addEventListener('keydown', onFirstGesture, { capture: true })
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    document.addEventListener('webkitfullscreenchange', onFullscreenChange)

    return () => {
      removeGestureListeners()
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange)
      document.documentElement.classList.remove('game-lock')
      orientation?.unlock?.()
    }
  }, [])

  let style: CSSProperties = { inset: 0, containerType: 'size' };
  if (rotated) {
    const [width, height] = rotated.split('x').map(Number)
    style = {
      top: 0,
      left: width,
      width: height,
      height: width,
      containerType: 'size',
      transform: 'rotate(90deg)',
      transformOrigin: 'top left',
    }
  }
  return (
    <div className="fixed z-50 select-none overflow-hidden overscroll-none touch-none" style={style}>
      {children}
    </div>
  )
}


