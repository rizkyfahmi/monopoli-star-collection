/** Pengaturan analog (joystick) seragam mengikuti Armada Bajak Laut untuk SEMUA minigame. */
export const STICK_SCALE = 1

/** Jarak dasar analog dari pojok layar (px) sebagai fallback. */
export const STICK_CORNER_OFFSET = 14

const isTouch = (): boolean => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

/** Mempertahankan ukuran analog (tanpa perbesaran tambahan). */
export const scaleStick = (size: number): number => Math.round(size * STICK_SCALE)

/**
 * Jarak analog dari pojok layar (sama dengan Armada Bajak Laut):
 * 2% dari sisi pendek layar, dibatasi 6–22 px agar rapi di pojok HP, tablet, maupun komputer.
 */
export const stickCornerOffset = (
  stageWidth: number,
  stageHeight: number,
  _stickSize: number,
): { x: number; y: number } => {
  const shortSide = Math.min(stageWidth, stageHeight)
  const gap = Math.round(
    isTouch() ? clamp(shortSide * 0.055, 20, 56) : clamp(shortSide * 0.02, 6, 22),
  )
  return { x: gap, y: gap }
}

/**
 * Faktor skala untuk ruang HUD di layar besar (monitor 1440p/4K, TV).
 */
export const stageScale = (stageWidth: number, stageHeight: number): number =>
  Math.max(1, Math.min(2.2, Math.min(stageWidth, stageHeight) / 1080))

export const STICK_BASE_OPACITY = 0.14
export const STICK_KNOB_OPACITY = 1

/**
 * Ukuran analog standar semua minigame (mengikuti Armada Bajak Laut):
 * 21% dari sisi pendek layar, dibatasi 76–138 px.
 */
export const stickSizeFor = (width: number, height: number): number => {
  const shortSide = Math.min(width, height)
  return Math.round(
    isTouch() ? clamp(shortSide * 0.28, 108, 180) : clamp(shortSide * 0.21, 76, 138),
  )
}



