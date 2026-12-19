import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './layouts/AppLayout'
import RequirePlayers from './components/RequirePlayers'
import PlayerSelectionPage from './pages/PlayerSelectionPage'
import MainPage from './pages/MainPage'
import MiniGamePage from './pages/MiniGamePage'
import NotFoundPage from './pages/NotFoundPage'
import { TEMP_QR_PATH } from './features/temp-qr/routes'

// [SEMENTARA] Halaman QR untuk tester/tim. Hapus bersama folder src/features/temp-qr sebelum rilis final.
const TempQrPage = lazy(() => import('./features/temp-qr/TempQrPage'))

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<PlayerSelectionPage />} />
        <Route element={<RequirePlayers />}>
          <Route path="games" element={<MainPage />} />
          <Route path="game/:slug" element={<MiniGamePage />} />
        </Route>
        <Route path="home" element={<Navigate to="/" replace />} />
        {/* [SEMENTARA] di luar RequirePlayers: QR bisa dibuka tanpa memilih jumlah pemain dulu. */}
        <Route
          path={TEMP_QR_PATH}
          element={
            <Suspense fallback={null}>
              <TempQrPage />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}


