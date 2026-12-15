import { useEffect, useState } from 'react'

/** HP dan tablet (layar sentuh). Laptop/PC tidak ikut diputar. */
const isTouchDevice = (): boolean => window.matchMedia('(pointer: coarse)').matches

/** True bila layar masih tegak sehingga minigame perlu diputar 90° agar landscape. */
export const isStageRotated = (): boolean => isTouchDevice() && window.innerHeight > window.innerWidth

/** True bila HP/tablet dipegang miring. Keyboard yang muncul tidak dihitung. */
export const isDeviceSideways = (): boolean =>
  isTouchDevice() &&
  window.innerWidth > window.innerHeight &&
  (window.screen.orientation?.type.startsWith('landscape') ?? true)

/** Ukuran area bermain, dilihat dari sisi pemain. */
export const getStageSize = (): { width: number; height: number } =>
  isStageRotated()
    ? { width: window.innerHeight, height: window.innerWidth }
    : { width: window.innerWidth, height: window.innerHeight }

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
  const [value, setValue] = useState<T>(read)
  useEffect(() => {
    const update = () => setValue(read())
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    window.screen.orientation?.addEventListener('change', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
      window.screen.orientation?.removeEventListener('change', update)
    }
  }, [read])
  return value
}

