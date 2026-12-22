import LobbyPage from './pages/LobbyPage'
import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './layouts/AppLayout'
import RequirePlayers from './components/RequirePlayers'
import PlayerSelectionPage from './pages/PlayerSelectionPage'
import MainPage from './pages/MainPage'
import ColorSelectionPage from './pages/ColorSelectionPage'
import MiniGamePage from './pages/MiniGamePage'
import NotFoundPage from './pages/NotFoundPage'

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        {/* Tujuan QR minigame: jumlah pemain dan warna pion dipilih di sini. */}
        <Route path="lobi/:slug" element={<LobbyPage />} />
        <Route index element={<PlayerSelectionPage />} />
        <Route element={<RequirePlayers />}>
          <Route path="warna" element={<ColorSelectionPage />} />
          <Route path="games" element={<MainPage />} />
          <Route path="game/:slug" element={<MiniGamePage />} />
        </Route>
        <Route path="home" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
