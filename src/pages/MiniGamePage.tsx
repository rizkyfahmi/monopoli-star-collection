import { Suspense, useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Loader2, PackageX } from 'lucide-react'
import EmptyState from '../components/EmptyState'
import LandscapeStage from '../components/LandscapeStage'
import { usePlayers } from '../hooks/usePlayers'
import { findGame } from '../utils/games'
import { getSlotColors } from '../utils/playerColors'

export default function MiniGamePage() {
  const { slug } = useParams()
  const { players, playerColors } = usePlayers()
  const game = findGame(slug)
  const colors = useMemo(
    () => (players === null ? undefined : getSlotColors(players, playerColors)),
    [players, playerColors],
  )

  const back = (
    <Link
      to="/games"
      className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-full bg-ink-800 px-4 text-sm font-medium active:bg-ink-700"
    >
      <ArrowLeft className="size-4" aria-hidden />
      Katalog
    </Link>
  )

  if (!game || players === null) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <EmptyState icon={PackageX} title="Mini game tidak ditemukan">
          Mini game ini tidak tersedia. Kembali ke katalog untuk memilih yang lain.
        </EmptyState>
      </div>
    )
  }

  const GameComponent = game.component

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center gap-3">
        {back}
        <h1 className="min-w-0 truncate text-lg font-semibold">{game.title}</h1>
      </div>

      {GameComponent ? (
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center py-20 text-slate-400">
              <Loader2 className="size-8 animate-spin" aria-label="Memuat mini game" />
            </div>
          }
        >
          <LandscapeStage>
            <GameComponent players={players} colors={colors} />
          </LandscapeStage>
        </Suspense>
      ) : game.url ? (
        <iframe
          title={game.title}
          src={game.url}
          className="min-h-[70dvh] w-full flex-1 rounded-2xl border border-ink-700 bg-white"
        />
      ) : (
        <EmptyState icon={PackageX} title="Mini game belum siap">
          Mini game ini belum memiliki isi.
        </EmptyState>
      )}
    </div>
  )
}




