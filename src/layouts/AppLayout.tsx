import { Link, Outlet, useLocation } from 'react-router-dom'
import { Star, Users } from 'lucide-react'
import BgmController from '../audio/BgmController'
import PortraitNotice from '../components/PortraitNotice'
import { usePlayers } from '../hooks/usePlayers'

export default function AppLayout() {
  const { players } = usePlayers()
  const { pathname } = useLocation()
  const showPlayers = players !== null && pathname !== '/'

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col">
      <BgmController />
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/5 bg-ink-950/90 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur">
        <Link to={players === null ? '/' : '/games'} className="flex items-center gap-2 font-semibold tracking-tight">
          <Star className="size-5 fill-star-400 text-star-400" aria-hidden />
          Star Collection
        </Link>
        {showPlayers && (
          <Link
            to="/"
            aria-label={`${players} pemain. Ubah jumlah pemain`}
            className="flex min-h-11 items-center gap-1.5 rounded-full bg-ink-800 px-3.5 text-sm font-medium text-star-300 active:bg-ink-700"
          >
            <Users className="size-4" aria-hidden />
            {players} pemain
            <span className="text-xs font-normal text-slate-400">· Ubah</span>
          </Link>
        )}
      </header>
      <main className="flex flex-1 flex-col px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5">
        <Outlet />
      </main>
      {!pathname.startsWith('/game/') && <PortraitNotice />}
    </div>
  )
}
