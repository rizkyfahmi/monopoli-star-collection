/**
 * PENGATURAN PEMAIN: warna pion + posisi analog (pojok tempat duduk).
 * Diisi sekali di halaman /atur, disimpan di perangkat, dan dipakai SEMUA minigame.
 */
import type { CSSProperties } from 'react'
import { DEFAULT_COLOR_ORDER, PLAYER_COLOR_PALETTE, isPlayerColor, isValidColorChoice, type PlayerColor } from './playerColors'

export type Seat = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export const SEATS: readonly Seat[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right']

export const SEAT_LABELS: Readonly<Record<Seat, string>> = {
  'top-left': 'Kiri atas',
  'top-right': 'Kanan atas',
  'bottom-left': 'Kiri bawah',
  'bottom-right': 'Kanan bawah',
}

export interface PlayerSetup {
  colors: PlayerColor[]
  seats: Seat[]
}

const STORAGE_KEY = 'star-collection:setup'

const isValid = (value: unknown): value is PlayerSetup => {
  const s = value as Partial<PlayerSetup> | null
  if (!s || !Array.isArray(s.colors) || !Array.isArray(s.seats)) return false
  const n = s.colors.length
  return (
    s.colors.every(isPlayerColor) &&
    isValidColorChoice(n, s.colors) &&
    s.seats.length === n &&
    s.seats.every((seat) => SEATS.includes(seat)) &&
    new Set(s.seats).size === n
  )
}

const load = (): PlayerSetup | null => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    return isValid(value) ? value : null
  } catch {
    return null
  }
}

let current: PlayerSetup | null = load()

export const readSetup = (): PlayerSetup | null => current

export function writeSetup(setup: PlayerSetup): void {
  current = setup
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(setup))
  } catch {
    /* Mode privat: pengaturan tetap berlaku selama halaman terbuka. */
  }
}

/** 'player-3' / 'hippo-3' / 'p3' -> 2 */
const slotOf = (id: string): number => {
  const match = id.match(/(\d+)$/)
  return match ? Number(match[1]) - 1 : 0
}

/** Pojok analog yang dipilih pemain ini. `undefined` = pakai posisi bawaan game. */
export const seatFor = (id: string, playerCount?: number): Seat | undefined => {
  if (!current) return undefined
  if (playerCount !== undefined && current.colors.length !== playerCount) return undefined
  return current.seats[slotOf(id)]
}

/** ID warna pilihan ('red' | 'yellow' | 'blue' | 'green') untuk slot (0 = pemain 1). */
export const colorIdFor = (slot: number): PlayerColor | undefined => current?.colors[slot]

/** Warna pilihan untuk slot (0 = pemain 1). */
export const colorFor = (slot: number) => {
  const id = current?.colors[slot]
  return id ? PLAYER_COLOR_PALETTE[id] : undefined
}

/** Posisi bawaan: 2 pemain duduk berseberangan (diagonal), 3-4 pemain mengisi pojok berurutan. */
export const defaultSeats = (players: number): Seat[] =>
  players === 2 ? ['top-left', 'bottom-right'] : SEATS.slice(0, players)

/** Pengaturan tersimpan bila cocok dengan jumlah pemain ini. */
export const setupFor = (players: number): PlayerSetup | null =>
  current && current.colors.length === players ? current : null

/** Warna semua slot: pilihan pemain, atau urutan bawaan. */
export const slotColorsFor = (players: number) =>
  (setupFor(players)?.colors ?? DEFAULT_COLOR_ORDER.slice(0, players)).map((id) => PLAYER_COLOR_PALETTE[id])

/** Style posisi absolut untuk analog di pojok `seat`. */
export const seatStyle = (
  seat: Seat,
  safe: { top: number; right: number; bottom: number; left: number },
  x: number,
  y: number,
): CSSProperties => ({
  ...(seat.endsWith('left') ? { left: safe.left + x } : { right: safe.right + x }),
  ...(seat.startsWith('top') ? { top: safe.top + y } : { bottom: safe.bottom + y }),
})

/**
 * Untuk tema gambar yang ditulis tetap per slot: entri `keys[i]` mengembalikan tema warna pilihan slot i.
 * `order` = warna asli tema keys[0..3].
 */
export function themeByChosenColor<K extends string | number, T>(
  themes: Record<K, T>,
  keys: readonly K[],
  order: readonly PlayerColor[],
): void {
  const originals = keys.map((key) => themes[key])
  keys.forEach((key, slot) => {
    Object.defineProperty(themes, key, {
      enumerable: true,
      get: () => originals[order.indexOf(current?.colors[slot] ?? order[slot])],
    })
  })
}

/** Latar gelap per warna (dipakai game yang punya field `base`). */
const BASE: Record<PlayerColor, string> = { red: '#3F0F0F', yellow: '#3A2C06', blue: '#0E1F44', green: '#0B3018' }
const TINT_RGBA: Record<PlayerColor, string> = {
  red: 'rgba(239, 68, 68, 0.28)',
  yellow: 'rgba(250, 204, 21, 0.28)',
  blue: 'rgba(59, 130, 246, 0.28)',
  green: 'rgba(34, 197, 94, 0.28)',
}

/** Kostum karakter Prison Escape per warna. */
const EXPLORER: Record<PlayerColor, string> = {
  red: 'red-ranger',
  yellow: 'yellow-explorer',
  blue: 'blue-scout',
  green: 'green-specialist',
}

/**
 * Membuat field warna pada blueprint pemain mengikuti pilihan di /atur. Dibaca saat dipakai (getter),
 * jadi ganti warna langsung berlaku di ronde berikutnya tanpa memuat ulang halaman.
 */
export function withPlayerSetup<T extends readonly { id: string }[]>(blueprints: T): T {
  for (const blueprint of blueprints) {
    const fields: Record<string, (c: NonNullable<ReturnType<typeof colorFor>>) => string> = {
      color: (c) => c.color,
      deepColor: (c) => c.deepColor,
      deep: (c) => c.deepColor,
      outline: (c) => c.outline,
      lightColor: (c) => c.outline,
      glowColor: (c) => c.color,
      colorName: (c) => c.label,
      tintRgba: (c) => TINT_RGBA[c.id],
      base: (c) => BASE[c.id],
      explorerClass: (c) => EXPLORER[c.id],
    }
    for (const [key, pick] of Object.entries(fields)) {
      if (!(key in blueprint)) continue
      const original = (blueprint as unknown as Record<string, string>)[key]
      Object.defineProperty(blueprint, key, {
        enumerable: true,
        get: () => {
          const chosen = colorFor(slotOf(blueprint.id))
          return chosen ? pick(chosen) : original
        },
      })
    }
  }
  return blueprints
}
