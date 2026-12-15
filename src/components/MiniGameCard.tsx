import { Link } from 'react-router-dom'
import { ChevronRight, Gamepad2, Users } from 'lucide-react'
import type { MiniGame } from '../types'
import { playerRangeLabel, supportsPlayers } from '../utils/games'

export default function MiniGameCard({ game, players }: { game: MiniGame; players: number }) {
  const range = playerRangeLabel(game)
  const fits = supportsPlayers(game, players)

  return (
    <Link
      to={`/game/${game.slug}`}
      className="animate-rise group flex min-h-24 items-center gap-4 rounded-2xl border border-ink-700 bg-ink-900 p-4 transition active:scale-[0.98] active:bg-ink-800"
    >
      <div className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-ink-800 text-2xl text-star-400">
        {game.emoji ?? <Gamepad2 className="size-7" aria-hidden />}
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-lg font-semibold">{game.title}</h3>
        <p className="line-clamp-2 text-sm text-slate-400">{game.description}</p>
        {range && (
          <p className={`mt-1.5 flex items-center gap-1 text-xs font-medium ${fits ? 'text-star-300' : 'text-slate-500'}`}>
            <Users className="size-3.5 shrink-0" aria-hidden />
            {range}
          </p>
        )}
        {!fits && <p className="mt-0.5 text-xs text-slate-500">Tidak cocok untuk {players} pemain</p>}
      </div>
      <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
    </Link>
  )
}

