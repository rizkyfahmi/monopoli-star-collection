import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { readPlayers, writePlayers } from '../utils/storage'

interface PlayersContextValue {
  players: number | null
  setPlayers: (n: number) => void
  resetPlayers: () => void
}

const PlayersContext = createContext<PlayersContextValue | null>(null)

export function PlayersProvider({ children }: { children: ReactNode }) {
  const [players, setState] = useState<number | null>(() => readPlayers())

  const setPlayers = useCallback((n: number) => {
    setState(n)
    writePlayers(n)
  }, [])

  const resetPlayers = useCallback(() => {
    setState(null)
    writePlayers(null)
  }, [])

  const value = useMemo(() => ({ players, setPlayers, resetPlayers }), [players, setPlayers, resetPlayers])
  return <PlayersContext.Provider value={value}>{children}</PlayersContext.Provider>
}

export function usePlayers(): PlayersContextValue {
  const ctx = useContext(PlayersContext)
  if (!ctx) throw new Error('usePlayers harus dipakai di dalam PlayersProvider')
  return ctx
}

