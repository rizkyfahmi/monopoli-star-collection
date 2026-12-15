import { MAX_PLAYERS, MIN_PLAYERS, PLAYERS_STORAGE_KEY } from '../data/config'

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

