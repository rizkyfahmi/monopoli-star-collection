import { useEffect } from 'react'
import type { CSSProperties, ReactNode } from 'react'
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
 */
export default function LandscapeStage({ children }: { children: ReactNode }) {
  const rotated = useViewportValue(readStage)

  // Deteksi layar sentuh / keyboard untuk semua minigame.
  useEffect(() => installInputMode(), [])

  // Selama minigame tampil: halaman tidak bisa di-scroll dan layar dicoba dikunci landscape.
  useEffect(() => {
    document.documentElement.classList.add('game-lock')
    const orientation = window.screen.orientation as ScreenOrientation & {
      lock?: (type: string) => Promise<void>
    }
    orientation?.lock?.('landscape')?.catch(() => {
      /* Tidak didukung / bukan layar penuh: LandscapeStage memutar tampilan sendiri. */
    })
    return () => {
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


