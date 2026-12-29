import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import pirateDockBg from '../assets/pirate-dock-bg.jpg'
import PlayerSetupPicker from '../components/PlayerSetupPicker'
import { GAME_QUERY_KEY } from '../data/config'
import { usePlayers } from '../hooks/usePlayers'
import { findGame, supportsPlayers } from '../utils/games'
import { enterFullscreen } from '../utils/fullscreen'
import { needsColorPick, type PlayerColor } from '../utils/playerColors'
import { writeSetup, type Seat } from '../utils/playerSetup'

export default function ColorSelectionPage() {
  const { players, playerColors, setPlayerColors } = usePlayers()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const target = findGame(searchParams.get(GAME_QUERY_KEY) ?? undefined)
  const count = players ?? 0

  if (!needsColorPick(count)) {
    const dest = target && supportsPlayers(target, count) ? `/game/${target.slug}` : '/games'
    return <Navigate to={dest} replace />
  }

  const handleSave = (colors: PlayerColor[], seats: Seat[]) => {
    setPlayerColors(colors)
    writeSetup({ colors, seats })
    const dest = target && supportsPlayers(target, count) ? `/game/${target.slug}` : '/games'
    if (dest.startsWith('/game/')) void enterFullscreen()
    navigate(dest, {
      state: { colors: Object.fromEntries(colors.map((c, i) => [`P${i + 1}`, c])) },
    })
  }

  return (
    <div className="color-page pirate-selection-page relative flex min-h-dvh w-full flex-col items-center justify-center px-3 py-4">
      <img src={pirateDockBg} alt="" aria-hidden className="pointer-events-none fixed inset-0 h-full w-full select-none object-cover" />
      <PlayerSetupPicker
        key={count}
        count={count}
        initialColors={playerColors}
        ctaLabel="START"
        onSave={handleSave}
        onBack={() => navigate('/')}
      />
    </div>
  )
}
