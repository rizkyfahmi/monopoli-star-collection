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
  return {
    x: Math.round(Math.max(8, Math.min(STICK_CORNER_OFFSET, maxX))),
    y: Math.round(Math.max(8, Math.min(STICK_CORNER_OFFSET, maxY))),
  }
}
