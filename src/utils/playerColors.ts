/**
 * WARNA PION PEMAIN
 * -----------------
 * 4 warna tetap. Pemain memilihnya di lobi (hanya bila 2 atau 3 pemain); bila 4 pemain, semua warna
 * terpakai dan urutan bawaan dipakai. Game menerima hasilnya lewat prop `colors` (satu entri per slot pemain).
 */

export type PlayerColor = 'red' | 'yellow' | 'blue' | 'green'

export interface PlayerColorInfo {
  id: PlayerColor
  /** Nama untuk tampilan (Indonesia). */
  label: string
  /** Warna utama (hex). */
  color: string
  /** Warna gelap pendamping (hex), untuk bayangan/garis tepi. */
  deepColor: string
  /** Warna sangat terang (hex), untuk garis tepi/sorotan karakter. */
  outline: string
}

/** Palet disamakan dengan warna pemain di minigame 01 (Lantai Neraka). */
export const PLAYER_COLOR_PALETTE: Readonly<Record<PlayerColor, PlayerColorInfo>> = {
  red: { id: 'red', label: 'Merah', color: '#EF4444', deepColor: '#B91C1C', outline: '#FEE2E2' },
  yellow: { id: 'yellow', label: 'Kuning', color: '#FACC15', deepColor: '#A16207', outline: '#FEF9C3' },
  blue: { id: 'blue', label: 'Biru', color: '#3B82F6', deepColor: '#1D4ED8', outline: '#DBEAFE' },
  green: { id: 'green', label: 'Hijau', color: '#22C55E', deepColor: '#15803D', outline: '#DCFCE7' },
}

/** Urutan tampil di pemilih warna. */
export const COLOR_CHOICES: readonly PlayerColor[] = ['red', 'yellow', 'blue', 'green']

/** Urutan bawaan per slot pemain 1..4 (sama dengan minigame 01): kuning, biru, merah, hijau. */
export const DEFAULT_COLOR_ORDER: readonly PlayerColor[] = ['yellow', 'blue', 'red', 'green']

export const isPlayerColor = (value: unknown): value is PlayerColor =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(PLAYER_COLOR_PALETTE, value)

/** Pilih warna hanya untuk 2 atau 3 pemain. Dengan 4 pemain semua warna terpakai. */
export const needsColorPick = (playerCount: number): boolean => playerCount === 2 || playerCount === 3

/** Pilihan sah: panjang = jumlah pemain, semua warna dikenal dan tidak kembar. */
export function isValidColorChoice(playerCount: number, chosen: unknown): chosen is PlayerColor[] {
  return (
    Array.isArray(chosen) &&
    chosen.length === playerCount &&
    chosen.every(isPlayerColor) &&
    new Set(chosen).size === chosen.length
  )
}

/**
 * Warna tiap slot pemain (indeks 0 = pemain 1). Memakai pilihan pemain bila sah dan jumlah pemainnya 2-3;
 * selain itu (4 pemain, belum memilih, atau pilihan rusak) memakai urutan bawaan.
 */
export function getSlotColors(playerCount: number, chosen?: readonly PlayerColor[] | null): PlayerColorInfo[] {
  const count = Math.max(1, Math.min(DEFAULT_COLOR_ORDER.length, Math.floor(playerCount)))
  const ids =
    needsColorPick(count) && isValidColorChoice(count, chosen) ? chosen : DEFAULT_COLOR_ORDER.slice(0, count)
  return ids.map((id) => PLAYER_COLOR_PALETTE[id])
}
