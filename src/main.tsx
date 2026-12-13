import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App'
import { PlayersProvider } from './hooks/usePlayers'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <PlayersProvider>
        <App />
      </PlayersProvider>
    </BrowserRouter>
  </StrictMode>,
)
