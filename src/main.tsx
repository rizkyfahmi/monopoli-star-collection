import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter } from 'react-router-dom'
import './index.css'
import App from './App'
import { PlayersProvider } from './hooks/usePlayers'
import { installZoomLock } from './utils/lockViewport'

installZoomLock()

// File yang dibuka langsung (file://) tidak mendukung BrowserRouter.
const Router = window.location.protocol === 'file:' ? HashRouter : BrowserRouter

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <PlayersProvider>
        <App />
      </PlayersProvider>
    </Router>
  </StrictMode>,
)

