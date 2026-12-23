import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './layouts/AppLayout'
import RequirePlayers from './components/RequirePlayers'
import PlayerSelectionPage from './pages/PlayerSelectionPage'
import ColorSelectionPage from './pages/ColorSelectionPage'
import MainPage from './pages/MainPage'
import MiniGamePage from './pages/MiniGamePage'
import NotFoundPage from './pages/NotFoundPage'

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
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


