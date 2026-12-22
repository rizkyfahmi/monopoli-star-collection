/**
 * Pengaturan analog (joystick) yang dipakai SEMUA minigame.
 * Ubah angkanya di sini, semua game ikut berubah.
 */

/** Analog diperbesar 20% dari ukuran semula. */
export const STICK_SCALE = 1.2

/** Jarak analog dari pojok layar, ke arah dalam (diagonal): 50 px ke samping dan 50 px ke bawah/atas. */
export const STICK_CORNER_OFFSET = 50

/** Memperbesar ukuran analog sesuai STICK_SCALE. */
export const scaleStick = (size: number): number => Math.round(size * STICK_SCALE)

/**
 * Jarak analog dari pojok. Nilai dasarnya 50 px, tetapi otomatis dikecilkan
 * di layar yang sangat pendek/sempit supaya dua analog tidak saling menumpuk.
 */
export const stickCornerOffset = (
  stageWidth: number,
  stageHeight: number,
  stickSize: number,
): { x: number; y: number } => {
  const maxY = (stageHeight - stickSize * 2 - 16) / 2
  const maxX = stageWidth / 2 - stickSize - 24
  const base = STICK_CORNER_OFFSET * stageScale(stageWidth, stageHeight)
  return {
    x: Math.round(Math.max(8, Math.min(base, maxX))),
    y: Math.round(Math.max(8, Math.min(base, maxY))),
  }
}

/**
 * Faktor skala untuk layar besar (monitor 1440p/4K, TV). 1 sampai tinggi sisi pendek 1080 px (tampilan
 * lama tidak berubah), lalu naik sebanding. Dipakai untuk ukuran analog, jarak pojok, dan ruang HUD.
 * Nilainya sama dengan faktor yang memperbesar ukuran huruf dasar (rem) di index.css.
 */
export const stageScale = (stageWidth: number, stageHeight: number): number =>
  Math.max(1, Math.min(2.2, Math.min(stageWidth, stageHeight) / 1080))

/**
 * Transparansi analog (SEMUA minigame, satu nilai tetap).
 *  - Dasar analog (lingkaran, cincin, label tombol, keterangan) dibuat sangat tipis supaya tidak
 *    menutupi arena.
 *  - Knob berwarna di tengah TIDAK memakai opacity ini: selalu tampil penuh (opacity 1).
 * Ubah angkanya di sini, semua game ikut berubah.
 */
export const STICK_BASE_OPACITY = 0.14
export const STICK_KNOB_OPACITY = 1

/**
 * Ukuran analog standar semua minigame (mengikuti Ice Drift Race, sudah termasuk STICK_SCALE).
 * HP landscape: 30% sisi pendek layar; tablet/desktop: 22%.
 */
export const stickSizeFor = (width: number, height: number): number => {
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
  const portrait = height > width
  const shortSide = Math.min(width, height)
  const longSide = Math.max(width, height)
  const isTouch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
  const isPhone =
    !portrait &&
    (shortSide <= 520 || (isTouch && shortSide <= 560 && longSide / Math.max(1, shortSide) >= 1.5))
  const grow = stageScale(width, height)
  return scaleStick(
    isPhone
      ? Math.round(clamp(shortSide * 0.3, 102, 134))
      : Math.round(clamp(shortSide * 0.22, 128, 176) * grow),
  )
}




