import { MAX_PLAYERS, MIN_PLAYERS, PLAYERS_STORAGE_KEY, PLAYER_COLORS_STORAGE_KEY } from '../data/config'
import { isValidColorChoice, type PlayerColor } from './playerColors'

export function readPlayers(): number | null {
  try {
    const raw = localStorage.getItem(PLAYERS_STORAGE_KEY)
    if (raw === null) return null
    const n = Number.parseInt(raw, 10)
    return Number.isInteger(n) && n >= MIN_PLAYERS && n <= MAX_PLAYERS ? n : null
  } catch {
    return null
  }
}

export function writePlayers(value: number | null): void {
  try {
    if (value === null) localStorage.removeItem(PLAYERS_STORAGE_KEY)
    else localStorage.setItem(PLAYERS_STORAGE_KEY, String(value))
  } catch {
    /* localStorage bisa tidak tersedia (mode privat); state di memori tetap berjalan. */
  }
}



/** Warna pilihan pemain. Hanya dikembalikan bila sah untuk `playerCount` (panjang sesuai, tanpa kembar). */
export function readPlayerColors(playerCount: number | null): PlayerColor[] | null {
  if (playerCount === null) return null
  try {
    const raw = localStorage.getItem(PLAYER_COLORS_STORAGE_KEY)
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    return isValidColorChoice(playerCount, parsed) ? parsed : null
  } catch {
    return null
  }
}

export function writePlayerColors(value: readonly PlayerColor[] | null): void {
  try {
    if (value === null) localStorage.removeItem(PLAYER_COLORS_STORAGE_KEY)
    else localStorage.setItem(PLAYER_COLORS_STORAGE_KEY, JSON.stringify(value))
  } catch {
    /* sama seperti writePlayers: abaikan bila localStorage tidak tersedia. */
  }
}


