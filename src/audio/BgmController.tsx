import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { miniGames } from '../data/miniGames'
import { usePlayers } from '../hooks/usePlayers'
import { findGame } from '../utils/games'
import { bgm } from './bgm'
import { trackForPath, validateMusicMap } from './musicMap'

/**
 * Mengatur musik latar mengikuti halaman, lewat peta di musicMap.ts:
 * lobby hanya di lobby, tiap minigame hanya di minigame-nya, halaman lain senyap.
 */
export default function BgmController() {
  const { pathname } = useLocation()
  const { players } = usePlayers()

  useEffect(() => {
    if (!import.meta.env.DEV) return
    const problems = validateMusicMap(miniGames.map((game) => game.slug))
    for (const problem of problems) console.error(`[musik] ${problem}`)
  }, [])

  useEffect(() => {
    const track = trackForPath(pathname, (slug) => players !== null && findGame(slug) !== undefined)
    bgm.play(track)
  }, [pathname, players])

  return null
}

