import { Navigate, Outlet, useLocation, useParams } from 'react-router-dom'
import { GAME_QUERY_KEY } from '../data/config'
import { usePlayers } from '../hooks/usePlayers'
import { setupFor } from '../utils/playerSetup'

/** Halaman di dalam ini hanya bisa dibuka setelah jumlah pemain, warna, dan posisi analog dipilih. */
export default function RequirePlayers() {
  const { players } = usePlayers()
  const { slug } = useParams()
  const { search } = useLocation()
  if (players === null) return <Navigate to="/" replace />
  // Jumlah pemain berubah (mis. lewat menu katalog) = atur ulang. Perekam bot (?bot=) dilewati.
  if (!setupFor(players) && !new URLSearchParams(search).has('bot')) {
    return <Navigate to={slug ? `/atur?${GAME_QUERY_KEY}=${slug}` : '/atur'} replace />
  }
  return <Outlet />
}


