import { Navigate, Outlet } from 'react-router-dom'
import { usePlayers } from '../hooks/usePlayers'

/** Halaman di dalam ini hanya bisa dibuka setelah jumlah pemain dipilih. */
export default function RequirePlayers() {
  const { players } = usePlayers()
  if (players === null) return <Navigate to="/" replace />
  return <Outlet />
}

