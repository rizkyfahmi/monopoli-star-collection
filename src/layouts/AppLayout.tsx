import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Loader2, QrCode, Settings, Star, Users } from 'lucide-react'
import pirateCatalogBg from '../assets/pirate-catalog-bg.jpg'
import piratePillArrow from '../assets/pirate-pill-arrow.png'
import piratePillFrame from '../assets/pirate-pill-frame.png'
import piratePillStar from '../assets/pirate-pill-star.png'
import BgmController from '../audio/BgmController'
import { bgm } from '../audio/bgm'
import { PirateCatalogLogo } from '../components/PirateCatalogArt'
import PortraitNotice from '../components/PortraitNotice'
import PlayerSetupPicker from '../components/PlayerSetupPicker'
import SettingsModal from '../components/SettingsModal'
import { MAX_PLAYERS, MIN_PLAYERS } from '../data/config'
import { miniGames } from '../data/miniGames'
import { usePlayers } from '../hooks/usePlayers'
import { exitFullscreen } from '../utils/fullscreen'
import { writeSetup } from '../utils/playerSetup'
import { downloadAllMiniGameQrs } from '../utils/qrDownload'

const PLAYER_COUNT_OPTIONS = Array.from(
  { length: MAX_PLAYERS - MIN_PLAYERS + 1 },
  (_, i) => MIN_PLAYERS + i,
)

export default function AppLayout() {
  const { players, setPlayers, playerColors, setPlayerColors } = usePlayers()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [pendingCount, setPendingCount] = useState<number | null>(null)
  const [downloadingQr, setDownloadingQr] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [bgmVolume, setBgmVolume] = useState(() => bgm.state.volume)
  const [bgmEnabled, setBgmEnabled] = useState(() => bgm.state.enabled)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const prevPathnameRef = useRef(pathname)

  const isPlayerSelection = pathname === '/' || pathname === '/warna'
  const isCatalog = pathname === '/games'
  const showPlayers = players !== null && !isPlayerSelection

  useEffect(() => {
    setMenuOpen(false)
    const prev = prevPathnameRef.current
    prevPathnameRef.current = pathname
    if (prev.startsWith('/game/') && !pathname.startsWith('/game/')) {
      void exitFullscreen()
    }
  }, [pathname])

  useEffect(() => {
    if (!menuOpen) return
    const handleOutsideClick = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [menuOpen])

  if (isPlayerSelection) {
    return (
      <div className="relative flex min-h-dvh w-full flex-col overflow-x-hidden">
        <BgmController />
        <main className="relative flex flex-1 flex-col">
          <Outlet />
        </main>
        <SettingsModal
          open={settingsOpen}
          bgmVolume={bgmVolume}
          bgmEnabled={bgmEnabled}
          onVolumeChange={(next) => {
            setBgmVolume(next)
            bgm.setVolume(next)
          }}
          onToggleMusic={() => {
            const next = !bgmEnabled
            setBgmEnabled(next)
            bgm.setMusicEnabled(next)
          }}
          onGoHome={() => {
            setSettingsOpen(false)
            navigate('/')
          }}
          onClose={() => setSettingsOpen(false)}
        />
        <PortraitNotice />
      </div>
    )
  }

  if (isCatalog) {
    return (
      <div className="relative min-h-dvh w-full overflow-x-hidden">
        <BgmController />
        {/* Full-bleed HD Pirate Harbor & Pier Scene */}
        <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
          <img
            src={pirateCatalogBg}
            alt=""
            className="h-full w-full select-none object-cover object-[center_56%] sm:object-center"
          />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(4,24,56,0.04)_0%,rgba(4,16,38,0.14)_100%)]" />
        </div>

        <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[1640px] flex-col pb-[max(0.9rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.45rem,env(safe-area-inset-top))] sm:pl-[max(1.25rem,env(safe-area-inset-left))] sm:pr-[max(1.25rem,env(safe-area-inset-right))] lg:pl-[max(1.8vw,env(safe-area-inset-left))] lg:pr-[max(1.8vw,env(safe-area-inset-right))]">
          {/* Top Adventure Header matching exact reference: STAR COLLECTION Left | QR + Player Tag + Pirate Avatar Right */}
          <header className="relative z-30 flex items-center justify-between gap-1.5 pt-0.5 sm:items-start sm:gap-2 sm:pt-1">
            <Link
              to="/games"
              aria-label="Monopoli Star Collection"
              className="group shrink-0 rounded-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300"
            >
              <PirateCatalogLogo />
            </Link>

            <div className="flex shrink-0 items-center gap-1.5 pt-0.5 sm:gap-2.5 sm:pt-2" ref={dropdownRef}>
              <button
                type="button"
                aria-hidden="true"
                tabIndex={-1}
                disabled={downloadingQr}
                onClick={() => {
                  setDownloadingQr(true)
                  void downloadAllMiniGameQrs(miniGames).finally(() => setDownloadingQr(false))
                }}
                title="Download semua QR Code mini game"
                aria-label="Download semua QR Code mini game"
                className="group relative hidden h-[44px] w-[48px] select-none items-center justify-center gap-1.5 rounded-2xl px-2 drop-shadow-[0_6px_12px_rgba(3,12,28,0.48)] transition-all duration-150 hover:scale-[1.03] hover:brightness-[1.04] active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300 disabled:cursor-wait disabled:opacity-75 min-[420px]:w-[110px] min-[420px]:px-3 sm:h-[48px] sm:w-[136px] sm:px-3.5 lg:h-[52px] lg:w-[148px]"
              >
                <img
                  src={piratePillFrame}
                  alt=""
                  aria-hidden
                  draggable={false}
                  className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill sm:object-contain"
                />
                {downloadingQr ? (
                  <Loader2 className="relative z-10 size-[18px] shrink-0 animate-spin text-[#1c0b02] sm:size-5" aria-hidden />
                ) : (
                  <QrCode className="relative z-10 size-[18px] shrink-0 text-[#1c0b02] sm:size-5" strokeWidth={2.5} aria-hidden />
                )}
                <span className="font-pirate-display relative z-10 hidden whitespace-nowrap text-[12px] leading-none tracking-tight text-[#1c0b02] min-[420px]:inline sm:text-[14px] lg:text-[15px]">
                  {downloadingQr ? 'Proses...' : 'QR Game'}
                </span>
              </button>

              {showPlayers && (
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={menuOpen}
                    aria-haspopup="menu"
                    onClick={() => setMenuOpen((prev) => !prev)}
                    className="group relative inline-flex h-[44px] w-[114px] select-none items-center justify-between rounded-2xl px-2.5 drop-shadow-[0_6px_12px_rgba(3,12,28,0.48)] transition-all duration-150 hover:scale-[1.03] hover:brightness-[1.04] active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300 min-[375px]:w-[132px] min-[375px]:px-3.5 sm:h-[48px] sm:w-[162px] sm:px-4 lg:h-[52px] lg:w-[174px] lg:px-[18px]"
                  >
                    <img
                      src={piratePillFrame}
                      alt=""
                      aria-hidden
                      draggable={false}
                      className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill sm:object-contain"
                    />
                    <img
                      src={piratePillStar}
                      alt=""
                      aria-hidden
                      draggable={false}
                      className="pointer-events-none relative z-10 h-[50%] w-auto shrink-0 select-none sm:h-[55%]"
                    />
                    <span className="font-pirate-display relative z-10 whitespace-nowrap text-[12px] leading-none tracking-tight text-[#1c0b02] min-[375px]:text-[13px] sm:text-[15px] lg:text-[16px]">
                      {players} pemain
                    </span>
                    <img
                      src={piratePillArrow}
                      alt=""
                      aria-hidden
                      draggable={false}
                      className={`pointer-events-none relative z-10 h-[22%] w-auto shrink-0 select-none transition-transform duration-200 ${
                        menuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {menuOpen && (
                    <div
                      role="menu"
                      aria-label="Pilih jumlah pemain"
                      className="pirate-dropdown-panel absolute right-0 top-full z-40 mt-2 w-44 rounded-2xl p-2 sm:w-48"
                    >
                      <div className="flex flex-col gap-1.5">
                        {PLAYER_COUNT_OPTIONS.map((count) => {
                          const isCurrent = count === players
                          return (
                            <button
                              key={count}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMenuOpen(false)
                                setPendingCount(count)
                              }}
                              className={`font-pirate-display flex min-h-[44px] w-full items-center justify-between rounded-xl px-3 py-2 text-sm tracking-tight transition active:scale-95 ${
                                isCurrent
                                  ? 'pirate-dropdown-option-active'
                                  : 'pirate-dropdown-option hover:brightness-105'
                              }`}
                            >
                              <span>{count} pemain</span>
                              {isCurrent && (
                                <img
                                  src={piratePillStar}
                                  alt=""
                                  aria-hidden
                                  draggable={false}
                                  className="size-4 shrink-0 select-none"
                                />
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setBgmVolume(bgm.state.volume)
                  setBgmEnabled(bgm.state.enabled)
                  setSettingsOpen(true)
                }}
                title="Pengaturan"
                aria-label="Pengaturan"
                className="group relative inline-flex h-[44px] w-[52px] select-none items-center justify-center gap-1.5 rounded-2xl px-2.5 drop-shadow-[0_6px_12px_rgba(3,12,28,0.48)] transition-all duration-150 hover:scale-[1.03] hover:brightness-[1.04] active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300 min-[375px]:w-[60px] sm:h-[48px] sm:w-[148px] sm:px-4 lg:h-[52px] lg:w-[160px]"
              >
                <img
                  src={piratePillFrame}
                  alt=""
                  aria-hidden
                  draggable={false}
                  className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill sm:object-contain"
                />
                <Settings className="relative z-10 size-[19px] shrink-0 text-[#1c0b02] sm:size-5" strokeWidth={2.5} aria-hidden />
                <span className="font-pirate-display relative z-10 hidden whitespace-nowrap text-[13.5px] leading-none tracking-tight text-[#1c0b02] sm:inline lg:text-[14.5px]">
                  Setting
                </span>
              </button>
            </div>
          </header>

          <main className="relative z-10 flex flex-1 flex-col">
            <Outlet />
          </main>
        </div>
        {pendingCount !== null && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Pilih warna dan sudut untuk ${pendingCount} pemain`}
            className="color-page fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setPendingCount(null)
            }}
          >
            <PlayerSetupPicker
              key={pendingCount}
              count={pendingCount}
              initialColors={pendingCount === players ? playerColors : null}
              ctaLabel="SIMPAN"
              isModal
              onSave={(colors, seats) => {
                setPlayers(pendingCount)
                setPlayerColors(colors)
                writeSetup({ colors, seats })
                setPendingCount(null)
              }}
              onCancel={() => setPendingCount(null)}
            />
          </div>
        )}
        <SettingsModal
          open={settingsOpen}
          bgmVolume={bgmVolume}
          bgmEnabled={bgmEnabled}
          onVolumeChange={(next) => {
            setBgmVolume(next)
            bgm.setVolume(next)
          }}
          onToggleMusic={() => {
            const next = !bgmEnabled
            setBgmEnabled(next)
            bgm.setMusicEnabled(next)
          }}
          onGoHome={() => {
            setSettingsOpen(false)
            navigate('/')
          }}
          onClose={() => setSettingsOpen(false)}
        />
        <PortraitNotice />
      </div>
    )
  }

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
