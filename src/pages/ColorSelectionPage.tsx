import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ArrowLeft, Play, RotateCcw } from 'lucide-react'
import pirateDockBg from '../assets/pirate-dock-bg.jpg'
import { ContinuePillFrame, PlayerChoiceCardFrame } from '../components/PirateSelectionArt'
import { usePlayers } from '../hooks/usePlayers'
import { COLOR_CHOICES, PLAYER_COLOR_PALETTE, needsColorPick, type PlayerColor } from '../utils/playerColors'

const FOCUS = 'focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300'

export default function ColorSelectionPage() {
  const { players, playerColors, setPlayerColors } = usePlayers()
  const navigate = useNavigate()
  const count = players ?? 0 // RequirePlayers menjamin tidak null
  const [picks, setPicks] = useState<(PlayerColor | null)[]>(() =>
    Array.from({ length: count }, (_, i) => (playerColors?.length === count ? playerColors[i] : null)),
  )
  const [active, setActive] = useState<number | null>(null)

  const ready = count > 0 && !picks.includes(null) && new Set(picks).size === count

  const pick = (color: PlayerColor) => {
    if (active === null || picks.some((c, i) => c === color && i !== active)) return
    setPicks(picks.map((c, i) => (i === active ? color : c)))
  }

  const reset = () => {
    setPicks(picks.map(() => null))
    setActive(null)
  }

  const start = () => {
    if (!ready) return
    const colors = picks as PlayerColor[]
    setPlayerColors(colors)
    navigate('/games', {
      state: { colors: Object.fromEntries(colors.map((c, i) => [`P${i + 1}`, c])) },
    })
  }

  const hint =
    active === null
      ? ready
        ? 'Semua warna siap. Tekan START.'
        : 'Ketuk P mana saja untuk memilih warnanya.'
      : `P${active + 1}, pilih warna pionmu.`

  // 4 pemain: semua warna terpakai, tidak perlu memilih.
  if (!needsColorPick(count)) return <Navigate to="/games" replace />

  return (
    <div className="color-page pirate-selection-page relative flex min-h-dvh w-full flex-col items-center justify-center px-3 py-4">
      <img src={pirateDockBg} alt="" aria-hidden className="pointer-events-none fixed inset-0 h-full w-full select-none object-cover" />

      <div className="color-shell animate-rise relative z-10 my-auto flex w-full max-w-[34rem] flex-col gap-3">
        <h1 className="pirate-cel-heading font-pirate-display text-center text-3xl">Pilih warna pion</h1>
        <p aria-live="polite" className="font-pirate-ui mx-auto rounded-full border-2 border-amber-300/85 bg-[#072456]/90 px-4 py-1 text-sm text-amber-100">
          {hint}
        </p>

        <div className="flex justify-center gap-2">
          {picks.map((color, i) => {
            const info = color ? PLAYER_COLOR_PALETTE[color] : null
            const selected = active === i
            return (
              <button
                key={i}
                type="button"
                aria-pressed={selected}
                aria-label={`P${i + 1}: ${info?.label ?? 'belum memilih'}`}
                onClick={() => setActive(i)}
                className={`color-slot relative flex aspect-square w-[23%] flex-col items-center justify-center gap-1 rounded-3xl transition active:scale-95 ${FOCUS} ${selected ? '-translate-y-1' : ''}`}
              >
                <PlayerChoiceCardFrame cardId={i + 1} selected={selected} />
                <span className={`font-pirate-num relative z-10 text-2xl ${selected ? 'pirate-num-selected' : 'pirate-num-unselected'}`}>
                  P{i + 1}
                </span>
                <span
                  aria-hidden
                  className="relative z-10 size-6 rounded-full border-2 border-white"
                  style={info ? { background: info.color } : { borderStyle: 'dashed' }}
                />
              </button>
            )
          })}
        </div>

        <div role="group" aria-label="Pilihan warna" className="grid grid-cols-4 gap-2 rounded-3xl border-2 border-amber-300/85 bg-[#072456]/90 p-2">
          {COLOR_CHOICES.map((id) => {
            const info = PLAYER_COLOR_PALETTE[id]
            const owner = picks.indexOf(id)
            const taken = owner !== -1 && owner !== active
            const mine = owner !== -1 && owner === active
            return (
              <button
                key={id}
                type="button"
                disabled={active === null || taken}
                aria-pressed={mine}
                aria-label={owner === -1 ? info.label : `${info.label}, dipakai P${owner + 1}`}
                onClick={() => pick(id)}
                className={`color-swatch font-pirate-ui flex min-h-24 flex-col items-center justify-center gap-1 rounded-2xl border-2 text-sm text-white transition active:scale-95 ${FOCUS} ${mine ? 'border-amber-300 bg-white/15' : 'border-transparent'}`}
              >
                <span
                  aria-hidden
                  className={`size-11 rounded-full border-4 ${taken ? 'opacity-35' : ''}`}
                  style={{ background: info.color, borderColor: info.deepColor }}
                />
                {info.label}
                <span className="h-4 text-xs text-amber-200">{owner === -1 ? '' : `Dipakai P${owner + 1}`}</span>
              </button>
            )
          })}
        </div>

        <button
          type="button"
          disabled={!ready}
          onClick={start}
          className={`pirate-selection-cta font-pirate-display relative flex min-h-[3.5rem] w-full items-center justify-center gap-2 rounded-full text-2xl ${FOCUS} ${ready ? 'pirate-cta-text active:scale-[0.98]' : 'cursor-not-allowed text-slate-300/75'}`}
        >
          <ContinuePillFrame disabled={!ready} />
          <Play className="relative z-10 size-5 fill-current" aria-hidden />
          <span className="relative z-10">START</span>
        </button>

        <div className="font-pirate-ui flex justify-between text-sm text-amber-100">
          <Link to="/" className={`flex min-h-11 items-center gap-1.5 rounded-full bg-[#072456]/90 px-4 ${FOCUS}`}>
            <ArrowLeft className="size-4" aria-hidden />
            Jumlah pemain
          </Link>
          <button type="button" onClick={reset} className={`flex min-h-11 items-center gap-1.5 rounded-full bg-[#072456]/90 px-4 ${FOCUS}`}>
            <RotateCcw className="size-4" aria-hidden />
            Reset
          </button>
        </div>
      </div>
    </div>
  )
}
