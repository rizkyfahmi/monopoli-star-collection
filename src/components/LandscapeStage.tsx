import type { CSSProperties, ReactNode } from 'react'
import { isStageRotated, useViewportValue } from '../utils/orientation'

const readStage = (): string =>
  isStageRotated() ? `${window.innerWidth}x${window.innerHeight}` : ''

/**
 * Wadah layar penuh untuk minigame. Di HP/tablet yang masih tegak, isinya
 * diputar 90° sehingga game selalu landscape, termasuk saat rotasi layar dikunci.
 */
export default function LandscapeStage({ children }: { children: ReactNode }) {
  const rotated = useViewportValue(readStage)
  let style: CSSProperties = { inset: 0 }
  if (rotated) {
    const [width, height] = rotated.split('x').map(Number)
    style = {
      top: 0,
      left: width,
      width: height,
      height: width,
      transform: 'rotate(90deg)',
      transformOrigin: 'top left',
    }
  }
  return (
    <div className="fixed z-50 overflow-hidden" style={style}>
      {children}
    </div>
  )
}
