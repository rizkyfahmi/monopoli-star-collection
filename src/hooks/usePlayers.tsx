import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { isValidColorChoice, type PlayerColor } from '../utils/playerColors'
import { readPlayerColors, readPlayers, writePlayerColors, writePlayers } from '../utils/storage'

interface PlayersContextValue {
  players: number | null
  /** Mengubah jumlah pemain. Bila jumlahnya berubah, warna pilihan dihapus. */
  setPlayers: (n: number) => void
  resetPlayers: () => void
  /** Warna pilihan per slot (2-3 pemain), atau null = pakai urutan bawaan. */
  playerColors: PlayerColor[] | null
  /** Simpan warna pilihan untuk jumlah pemain saat ini; null menghapusnya. Pilihan tidak sah diabaikan. */
  setPlayerColors: (colors: readonly PlayerColor[] | null) => void
}

const PlayersContext = createContext<PlayersContextValue | null>(null)

export function PlayersProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(() => {
    const count = readPlayers()
    return { count, colors: readPlayerColors(count) }
  })
  const [players, setPlayersState] = useState<number | null>(initial.count)
  const [playerColors, setColorsState] = useState<PlayerColor[] | null>(initial.colors)
  // Cermin nilai terbaru agar callback tetap stabil dan setPlayers + setPlayerColors berurutan tetap benar.
  const playersRef = useRef(players)
  const colorsRef = useRef(playerColors)

  const applyColors = useCallback((next: PlayerColor[] | null) => {
    colorsRef.current = next
    setColorsState(next)
    writePlayerColors(next)
  }, [])

  const setPlayers = useCallback(
    (n: number) => {
      if (n !== playersRef.current && colorsRef.current !== null) applyColors(null)
      playersRef.current = n
      setPlayersState(n)
      writePlayers(n)
    },
    [applyColors],
  )

  const resetPlayers = useCallback(() => {
    playersRef.current = null
    setPlayersState(null)
    writePlayers(null)
    applyColors(null)
  }, [applyColors])

  const setPlayerColors = useCallback(
    (colors: readonly PlayerColor[] | null) => {
      const count = playersRef.current
      applyColors(colors !== null && count !== null && isValidColorChoice(count, colors) ? [...colors] : null)
    },
    [applyColors],
  )

  const value = useMemo(
    () => ({ players, setPlayers, resetPlayers, playerColors, setPlayerColors }),
    [players, setPlayers, resetPlayers, playerColors, setPlayerColors],
  )
  return <PlayersContext.Provider value={value}>{children}</PlayersContext.Provider>
}

export function usePlayers(): PlayersContextValue {
  const ctx = useContext(PlayersContext)
  if (!ctx) throw new Error('usePlayers harus dipakai di dalam PlayersProvider')
  return ctx
}


