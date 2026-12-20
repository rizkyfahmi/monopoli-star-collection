import type { MiniGame } from '../types'
import { supportsPlayers } from '../utils/games'
import GameCover from './GameCover'

interface Props {
  game: MiniGame
  players: number
  onOpen: (game: MiniGame) => void
}

/** Satu kartu = judul game di atas, gambar di bawahnya. Diketuk untuk membuka popup. */
export default function MiniGameCard({ game, players, onOpen }: Props) {
  const fits = supportsPlayers(game, players)

  return (
    <button
      type="button"
      onClick={() => onOpen(game)}
      aria-haspopup="dialog"
      className={`animate-rise flex flex-col overflow-hidden rounded-2xl border border-ink-700 bg-ink-900 text-left transition active:scale-[0.97] active:bg-ink-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-star-400 ${
        fits ? '' : 'opacity-60'
      }`}
    >
      <span className="flex h-14 items-center px-3">
        <span className="line-clamp-2 text-[15px] font-semibold leading-tight">{game.title}</span>
      </span>
      <GameCover game={game} className="aspect-[4/3] w-full" />
    </button>
  )
}
