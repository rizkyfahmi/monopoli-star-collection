import { useEffect, useRef, useState } from 'react'

/** HP dan tablet (layar sentuh). Laptop/PC tidak ikut diputar. */
const isTouchDevice = (): boolean => window.matchMedia('(pointer: coarse)').matches

/** Ukuran viewport aktual (memperhitungkan visualViewport di HP/tablet saat address bar berubah). */
const rawViewport = (): { width: number; height: number } => {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null
  const width = Math.round(vv?.width ?? window.innerWidth)
  const height = Math.round(vv?.height ?? window.innerHeight)
  return { width: Math.max(1, width), height: Math.max(1, height) }
}

/** True bila layar masih tegak sehingga minigame perlu diputar 90° agar landscape. */
export const isStageRotated = (): boolean => {
  const { width, height } = rawViewport()
  return isTouchDevice() && height > width
}

/** True bila HP/tablet dipegang miring. Keyboard yang muncul tidak dihitung. */
export const isDeviceSideways = (): boolean => {
  const { width, height } = rawViewport()
  return (
    isTouchDevice() &&
    width > height &&
    (window.screen.orientation?.type.startsWith('landscape') ?? true)
  )
}

/** Ukuran area bermain, dilihat dari sisi pemain. */
export const getStageSize = (): { width: number; height: number } => {
  const { width, height } = rawViewport()
  return isStageRotated() ? { width: height, height: width } : { width, height }
}

/** Mengubah geseran jari di layar menjadi arah di area bermain yang diputar. */
export const toStageVector = (x: number, y: number): { x: number; y: number } =>
  isStageRotated() ? { x: y, y: -x } : { x, y }

/** Area aman (poni, dll.) ikut diputar bersama area bermain. */
export const toStageInsets = <T extends { top: number; right: number; bottom: number; left: number }>(
  insets: T,
): T =>
  isStageRotated()
    ? { ...insets, top: insets.right, right: insets.bottom, bottom: insets.left, left: insets.top }
    : insets

/** Membaca ulang nilai setiap kali layar diputar atau diubah ukurannya. */
export function useViewportValue<T>(read: () => T): T {
  const readRef = useRef(read)
  readRef.current = read
  const [value, setValue] = useState<T>(() => read())
  useEffect(() => {
    const update = () => setValue(readRef.current())
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    window.visualViewport?.addEventListener('resize', update)
    window.screen.orientation?.addEventListener('change', update)
    document.addEventListener('fullscreenchange', update)
    document.addEventListener('webkitfullscreenchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
      window.visualViewport?.removeEventListener('resize', update)
      window.screen.orientation?.removeEventListener('change', update)
      document.removeEventListener('fullscreenchange', update)
      document.removeEventListener('webkitfullscreenchange', update)
    }
  }, [])
  return value
}
