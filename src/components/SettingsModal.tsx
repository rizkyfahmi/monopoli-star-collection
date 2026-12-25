import { useEffect, useState } from 'react'
import { ArrowLeft, Keyboard, Music, Settings, Volume2, VolumeX, X } from 'lucide-react'
import { PirateHomeIcon } from './PirateCatalogArt'

interface GuideRow {
  player: string
  moveKeys: readonly string[]
  actionKey: string
}

const PLAYER_GUIDE_ROWS: readonly GuideRow[] = [
  {
    player: 'Pemain 1',
    moveKeys: ['W', 'A', 'S', 'D'],
    actionKey: 'F',
  },
  {
    player: 'Pemain 2',
    moveKeys: ['↑', '↓', '←', '→'],
    actionKey: 'Enter',
  },
  {
    player: 'Pemain 3',
    moveKeys: ['I', 'J', 'K', 'L'],
    actionKey: 'O',
  },
  {
    player: 'Pemain 4',
    moveKeys: ['T', 'F', 'G', 'H'],
    actionKey: 'Y',
  },
]

interface SettingsModalProps {
  open: boolean
  bgmVolume: number
  bgmEnabled: boolean
  onVolumeChange: (next: number) => void
  onToggleMusic: () => void
  onGoHome: () => void
  onClose: () => void
}

export default function SettingsModal({
  open,
  bgmVolume,
  bgmEnabled,
  onVolumeChange,
  onToggleMusic,
  onGoHome,
  onClose,
}: SettingsModalProps) {
  const [view, setView] = useState<'main' | 'guide'>('main')

  useEffect(() => {
    if (!open) {
      setView('main')
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (view === 'guide') setView('main')
        else onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, view, onClose])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={view === 'guide' ? 'Panduan Pemain' : 'Pengaturan'}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className={`pirate-dropdown-panel animate-rise relative my-auto w-full rounded-3xl p-5 text-[#2b1404] transition-all ${
          view === 'guide' ? 'max-w-md sm:max-w-xl' : 'max-w-xs sm:max-w-sm'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {view === 'guide' && (
              <button
                type="button"
                onClick={() => setView('main')}
                aria-label="Kembali ke Setting"
                className="flex size-9 items-center justify-center rounded-full border-2 border-[#3b1503] bg-[#fffbeb] text-[#3b1503] transition hover:bg-[#fef3c7] active:scale-95"
              >
                <ArrowLeft className="size-4" aria-hidden />
              </button>
            )}
            <h2 className="font-pirate-display flex items-center gap-2 text-xl tracking-tight text-[#1c0b02] sm:text-2xl">
              {view === 'guide' ? (
                <>
                  <Keyboard className="size-6 text-[#92400e]" aria-hidden />
                  Panduan Pemain
                </>
              ) : (
                <>
                  <Settings className="size-6 text-[#92400e]" aria-hidden />
                  Setting
                </>
              )}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-[#3b1503] bg-[#fffbeb] text-[#3b1503] transition hover:bg-[#fef3c7] active:scale-95"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>

        {view === 'main' ? (
          <div className="mt-4 flex flex-col gap-3">
            {/* Volume Musik */}
            <div className="rounded-2xl border-2 border-[#78350f]/50 bg-[#fffef8]/90 p-3.5 shadow-inner">
              <div className="flex items-center justify-between gap-2">
                <span className="font-pirate-display flex items-center gap-1.5 text-sm text-[#2b1404]">
                  {bgmVolume <= 0 || !bgmEnabled ? (
                    <VolumeX className="size-4 text-[#b45309]" aria-hidden />
                  ) : (
                    <Volume2 className="size-4 text-[#b45309]" aria-hidden />
                  )}
                  Volume Musik
                </span>
                <span className="font-pirate-ui text-sm font-bold tabular-nums text-[#78350f]">
                  {Math.round(bgmVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(bgmVolume * 100)}
                onChange={(event) => onVolumeChange(Number(event.currentTarget.value) / 100)}
                aria-label="Volume Musik"
                className="mt-2.5 h-2.5 w-full cursor-pointer accent-[#d97706]"
              />
            </div>

            {/* Tombol Nyala / Mati Musik */}
            <button
              type="button"
              aria-pressed={bgmEnabled}
              onClick={onToggleMusic}
              className={`font-pirate-display flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-base tracking-tight transition active:scale-95 ${
                bgmEnabled ? 'pirate-dropdown-option-active' : 'pirate-dropdown-option'
              }`}
            >
              <Music className="size-5 shrink-0" aria-hidden />
              <span>Musik: {bgmEnabled ? 'Nyala' : 'Mati'}</span>
            </button>

            {/* Tombol Panduan Pemain */}
            <button
              type="button"
              onClick={() => setView('guide')}
              className="font-pirate-display pirate-dropdown-option flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-base tracking-tight transition hover:brightness-105 active:scale-95"
            >
              <Keyboard className="size-5 shrink-0" aria-hidden />
              <span>Panduan pemain</span>
            </button>

            {/* Tombol Halaman Awal */}
            <button
              type="button"
              onClick={onGoHome}
              className="font-pirate-display pirate-dropdown-option flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-base tracking-tight transition hover:brightness-105 active:scale-95"
            >
              <PirateHomeIcon className="size-5 shrink-0" />
              <span>Halaman Awal</span>
            </button>
          </div>
        ) : (
          <div className="mt-4 flex flex-col gap-3">
            <p className="font-pirate-ui rounded-xl border border-[#78350f]/35 bg-[#fffef8]/85 px-3 py-2 text-xs font-medium leading-relaxed text-[#451a03] sm:text-sm">
              Jika dimainkan di komputer/laptop, gunakan tombol keyboard berikut sebagai ganti analog layar sentuh:
            </p>

            {/* Tabel Panduan Tombol Keyboard */}
            <div className="overflow-hidden rounded-2xl border-2 border-[#78350f]/60 bg-[#fffef8]/95 shadow-inner">
              <div className="grid grid-cols-[1.05fr_1.45fr_0.85fr] items-center gap-2 border-b-2 border-[#78350f]/30 bg-[#fef3c7] px-3 py-2.5 text-xs font-bold text-[#1c0b02] sm:px-4 sm:text-sm">
                <span className="font-pirate-display">Pemain</span>
                <span className="font-pirate-display">Tombol Gerakan</span>
                <span className="font-pirate-display text-center">Tombol Aksi</span>
              </div>

              <div className="divide-y divide-[#78350f]/20">
                {PLAYER_GUIDE_ROWS.map((row) => (
                  <div
                    key={row.player}
                    className="grid grid-cols-[1.05fr_1.45fr_0.85fr] items-center gap-2 px-3 py-2.5 sm:px-4 sm:py-3"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-pirate-display inline-flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-[#78350f]/55 bg-[#fffbeb] text-[11px] text-[#1c0b02] shadow-sm sm:size-7 sm:text-xs">
                        P{row.player.slice(-1)}
                      </span>
                      <span className="font-pirate-ui text-xs font-bold text-[#2b1404] sm:text-sm">
                        {row.player}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                      {row.moveKeys.map((k) => (
                        <kbd
                          key={k}
                          className="font-pirate-ui inline-flex h-7 min-w-7 items-center justify-center rounded-lg border-2 border-[#92400e]/60 border-b-[3px] bg-[#fffbeb] px-1.5 text-xs font-extrabold text-[#1c0b02] shadow-sm sm:h-8 sm:min-w-8 sm:text-sm"
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>

                    <div className="flex justify-center">
                      <kbd className="font-pirate-ui inline-flex h-7 min-w-9 items-center justify-center rounded-lg border-2 border-[#92400e] border-b-[3px] bg-gradient-to-b from-[#fef08a] to-[#facc15] px-2.5 text-xs font-extrabold text-[#1c0b02] shadow-sm sm:h-8 sm:min-w-11 sm:text-sm">
                        {row.actionKey}
                      </kbd>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setView('main')}
              className="font-pirate-display pirate-dropdown-option-active flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl px-4 py-2 text-base tracking-tight transition hover:brightness-105 active:scale-95"
            >
              <ArrowLeft className="size-4 shrink-0" aria-hidden />
              <span>Kembali</span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
