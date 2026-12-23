import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Play, RotateCcw } from 'lucide-react'
import pirateDockBg from '../assets/pirate-dock-bg.jpg'
import { ContinuePillFrame, PlayerChoiceCardFrame } from '../components/PirateSelectionArt'
import { GAME_QUERY_KEY } from '../data/config'
import { usePlayers } from '../hooks/usePlayers'
import { findGame, supportsPlayers } from '../utils/games'
import { COLOR_CHOICES, PLAYER_COLOR_PALETTE, needsColorPick, type PlayerColor } from '../utils/playerColors'
import { SEATS, SEAT_LABELS, defaultSeats, setupFor, writeSetup, type Seat } from '../utils/playerSetup'

const FOCUS = 'focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300'
const PANEL = 'rounded-3xl border-2 border-amber-300/85 bg-[#072456]/90'

const SEAT_PLACE: Record<Seat, string> = {
  'top-left': 'left-2.5 top-2.5',
  'top-right': 'right-2.5 top-2.5',
  'bottom-left': 'bottom-2.5 left-2.5',
  'bottom-right': 'bottom-2.5 right-2.5',
}

/** Beri sudut `seat` ke pemain `index`; jika sudah dipakai pemain lain, keduanya bertukar. */
const assignSeat = (list: Seat[], index: number, seat: Seat): Seat[] => {
  const next = [...list]
  const owner = next.indexOf(seat)
  if (owner !== -1) next[owner] = next[index]
  next[index] = seat
  return next
}

export default function ColorSelectionPage() {
  const { players, playerColors, setPlayerColors } = usePlayers()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const target = findGame(searchParams.get(GAME_QUERY_KEY) ?? undefined)
  const count = players ?? 0 // RequirePlayers menjamin tidak null
  const [picks, setPicks] = useState<(PlayerColor | null)[]>(() =>
    Array.from({ length: count }, (_, i) => (playerColors?.length === count ? playerColors[i] : null)),
  )
  const [seats, setSeats] = useState<Seat[]>(() => setupFor(count)?.seats ?? defaultSeats(count))
  const [active, setActive] = useState<number>(0)

  const ready = count > 0 && !picks.includes(null) && new Set(picks).size === count

  const pick = (color: PlayerColor) => {
    if (picks.some((c, i) => c === color && i !== active)) return
    setPicks(picks.map((c, i) => (i === active ? color : c)))
  }

  const pickSeat = (seat: Seat) => {
    setSeats((prev) => assignSeat(prev, active, seat))
  }

  const reset = () => {
    setPicks(picks.map(() => null))
    setSeats(defaultSeats(count))
    setActive(0)
  }

  const start = () => {
    if (!ready) return
    const colors = picks as PlayerColor[]
    setPlayerColors(colors)
    writeSetup({ colors, seats })
    const dest = target && supportsPlayers(target, count) ? `/game/${target.slug}` : '/games'
    navigate(dest, {
      state: { colors: Object.fromEntries(colors.map((c, i) => [`P${i + 1}`, c])) },
    })
  }

  const hint = ready
    ? `P${active + 1}: ubah warna/sudut atau tekan START.`
    : `P${active + 1}: pilih warna pion dan sudut tempat bermain.`

  // 4 pemain: semua warna terpakai, tidak perlu memilih.
  if (!needsColorPick(count)) {
    const dest = target && supportsPlayers(target, count) ? `/game/${target.slug}` : '/games'
    return <Navigate to={dest} replace />
  }

  return (
    <div className="color-page pirate-selection-page relative flex min-h-dvh w-full flex-col items-center justify-center px-3 py-4">
      <img src={pirateDockBg} alt="" aria-hidden className="pointer-events-none fixed inset-0 h-full w-full select-none object-cover" />

      <div className="color-shell animate-rise relative z-10 my-auto flex w-full max-w-[44rem] flex-col gap-2.5">
        <h1 className="pirate-cel-heading font-pirate-display text-center text-3xl">Pilih warna &amp; sudut</h1>
        <p aria-live="polite" className={`font-pirate-ui mx-auto px-4 py-1 text-center text-sm text-amber-100 ${PANEL}`}>
          {hint}
        </p>

        {/* Pilihan Slot Pemain (P1, P2, P3) */}
        <div className="flex justify-center gap-2.5">
          {picks.map((color, i) => {
            const info = color ? PLAYER_COLOR_PALETTE[color] : null
            const selected = active === i
            return (
              <button
                key={i}
                type="button"
                aria-pressed={selected}
                aria-label={`P${i + 1}: ${info?.label ?? 'belum memilih warna'}, sudut ${SEAT_LABELS[seats[i]]}`}
                onClick={() => setActive(i)}
                className={`color-slot relative flex aspect-square w-[24%] max-w-[7.25rem] flex-col items-center justify-center gap-0.5 rounded-3xl transition active:scale-95 ${FOCUS} ${selected ? '-translate-y-1' : ''}`}
              >
                <PlayerChoiceCardFrame cardId={i + 1} selected={selected} />
                <span className={`font-pirate-num relative z-10 text-2xl leading-none ${selected ? 'pirate-num-selected' : 'pirate-num-unselected'}`}>
                  P{i + 1}
                </span>
                <span
                  aria-hidden
                  className="relative z-10 mt-0.5 size-5 rounded-full border-2 border-white"
                  style={info ? { background: info.color } : { borderStyle: 'dashed' }}
                />
                <span className="font-pirate-ui relative z-10 text-[10px] font-semibold leading-tight text-amber-100/90">
                  {SEAT_LABELS[seats[i]]}
                </span>
              </button>
            )
          })}
        </div>

        {/* Grid 2 Kolom: Pilih Warna Pion (kiri) + Pilih Sudut Layar (kanan) */}
        <div className="grid gap-2.5 sm:grid-cols-[1fr_1.25fr] landscape:grid-cols-[1fr_1.25fr]">
          <div role="group" aria-label={`Pilihan warna P${active + 1}`} className={`grid grid-cols-4 gap-1.5 p-2 sm:grid-cols-2 landscape:grid-cols-2 ${PANEL}`}>
            {COLOR_CHOICES.map((id) => {
              const info = PLAYER_COLOR_PALETTE[id]
              const owner = picks.indexOf(id)
              const taken = owner !== -1 && owner !== active
              const mine = owner !== -1 && owner === active
              return (
                <button
                  key={id}
                  type="button"
                  disabled={taken}
                  aria-pressed={mine}
                  aria-label={owner === -1 ? info.label : `${info.label}, dipakai P${owner + 1}`}
                  onClick={() => pick(id)}
                  className={`color-swatch font-pirate-ui flex min-h-[4.5rem] flex-col items-center justify-center gap-0.5 rounded-2xl border-2 text-xs text-white transition active:scale-95 ${FOCUS} ${mine ? 'border-amber-300 bg-white/15' : 'border-transparent'}`}
                >
                  <span
                    aria-hidden
                    className={`size-8 rounded-full border-4 ${taken ? 'opacity-35' : ''}`}
                    style={{ background: info.color, borderColor: info.deepColor }}
                  />
                  {info.label}
                  <span className="h-3.5 text-[10px] text-amber-200">{owner === -1 ? '' : `Dipakai P${owner + 1}`}</span>
                </button>
              )
            })}
          </div>

          {/* Miniatur Layar Game untuk memilih sudut tempat duduk */}
          <div role="group" aria-label={`Posisi sudut P${active + 1}`} className={`color-seat-box relative min-h-[10.5rem] ${PANEL}`}>
            <span className="font-pirate-ui pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center text-xs text-amber-100/70">
              <span>Sudut Layar</span>
              <span className="text-[10px] text-amber-200/60">Ketuk sudut untuk P{active + 1}</span>
            </span>
            {SEATS.map((seat) => {
              const owner = seats.indexOf(seat)
              const ownerColor = owner !== -1 && picks[owner] ? PLAYER_COLOR_PALETTE[picks[owner] as PlayerColor].color : undefined
              const isMine = owner === active
              return (
                <button
                  key={seat}
                  type="button"
                  aria-pressed={isMine}
                  aria-label={`${SEAT_LABELS[seat]}${owner === -1 ? ', kosong' : `, P${owner + 1}`}`}
                  onClick={() => pickSeat(seat)}
                  className={`color-seat-btn font-pirate-display absolute flex size-14 items-center justify-center rounded-full border-4 text-base text-white transition active:scale-95 sm:size-16 sm:text-lg ${FOCUS} ${SEAT_PLACE[seat]} ${isMine ? 'border-amber-300 scale-105' : 'border-white/60'} ${owner === -1 ? 'border-dashed bg-white/5 text-amber-100/80' : ''}`}
                  style={
                    owner !== -1
                      ? { background: ownerColor ?? '#334155', textShadow: '0 1px 3px #000' }
                      : undefined
                  }
                >
                  {owner === -1 ? '+' : `P${owner + 1}`}
                </button>
              )
            })}
          </div>
        </div>

        <button
          type="button"
          disabled={!ready}
          onClick={start}
          className={`pirate-selection-cta font-pirate-display relative flex min-h-[3.35rem] w-full items-center justify-center gap-2 rounded-full text-2xl ${FOCUS} ${ready ? 'pirate-cta-text active:scale-[0.98]' : 'cursor-not-allowed text-slate-300/75'}`}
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
