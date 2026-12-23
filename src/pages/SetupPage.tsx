import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Play } from 'lucide-react'
import pirateDockBg from '../assets/pirate-dock-bg.jpg'
import { ContinuePillFrame } from '../components/PirateSelectionArt'
import { GAME_QUERY_KEY } from '../data/config'
import { usePlayers } from '../hooks/usePlayers'
import { findGame, supportsPlayers } from '../utils/games'
import { COLOR_CHOICES, DEFAULT_COLOR_ORDER, PLAYER_COLOR_PALETTE, type PlayerColor } from '../utils/playerColors'
import { SEATS, SEAT_LABELS, defaultSeats, setupFor, writeSetup, type Seat } from '../utils/playerSetup'

const FOCUS = 'focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300'
const PANEL = 'rounded-3xl border-2 border-amber-300/85 bg-[#072456]/90'

const SEAT_PLACE: Record<Seat, string> = {
  'top-left': 'left-2 top-2',
  'top-right': 'right-2 top-2',
  'bottom-left': 'bottom-2 left-2',
  'bottom-right': 'bottom-2 right-2',
}

/** Beri `value` ke pemain `index`; kalau sudah dipakai pemain lain, keduanya bertukar. */
const assign = <T,>(list: T[], index: number, value: T): T[] => {
  const next = [...list]
  const owner = next.indexOf(value)
  if (owner !== -1) next[owner] = next[index]
  next[index] = value
  return next
}

export default function SetupPage() {
  const { players } = usePlayers()
  if (players === null) return <Navigate to="/" replace />
  return <SetupForm key={players} count={players} />
}

function SetupForm({ count }: { count: number }) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const target = findGame(searchParams.get(GAME_QUERY_KEY) ?? undefined)
  // Selalu terisi lengkap, jadi tombol START tidak pernah terkunci.
  const [colors, setColors] = useState<PlayerColor[]>(
    () => setupFor(count)?.colors ?? DEFAULT_COLOR_ORDER.slice(0, count),
  )
  const [seats, setSeats] = useState<Seat[]>(() => setupFor(count)?.seats ?? defaultSeats(count))
  const [active, setActive] = useState(0)

  const start = () => {
    writeSetup({ colors, seats })
    navigate(target && supportsPlayers(target, count) ? `/game/${target.slug}` : '/games')
  }

  return (
    <div className="pirate-selection-page relative flex min-h-dvh w-full flex-col items-center justify-center px-3 py-3">
      <img src={pirateDockBg} alt="" aria-hidden className="pointer-events-none fixed inset-0 h-full w-full select-none object-cover" />

      <div className="animate-rise relative z-10 my-auto flex w-full max-w-[44rem] flex-col gap-1.5">
        <h1 className="pirate-cel-heading font-pirate-display text-center text-2xl">Atur warna &amp; posisi analog</h1>
        <p aria-live="polite" className={`font-pirate-ui mx-auto px-4 py-1 text-center text-sm text-amber-100 ${PANEL}`}>
          P{active + 1}: pilih warna, lalu ketuk pojok tempat dudukmu.
        </p>

        <div role="group" aria-label="Pemain" className="flex justify-center gap-2">
          {colors.map((color, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={active === i}
              onClick={() => setActive(i)}
              className={`font-pirate-display flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl border-2 bg-[#072456]/90 text-lg text-white ${FOCUS} ${active === i ? 'border-amber-300' : 'border-transparent opacity-75'}`}
            >
              <span aria-hidden className="size-5 rounded-full border-2 border-white" style={{ background: PLAYER_COLOR_PALETTE[color].color }} />
              P{i + 1}
            </button>
          ))}
        </div>

        <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr] landscape:grid-cols-[1fr_1.4fr]">
          <div role="group" aria-label={`Warna P${active + 1}`} className={`grid grid-cols-4 gap-1 p-2 sm:grid-cols-2 landscape:grid-cols-2 ${PANEL}`}>
            {COLOR_CHOICES.map((id) => {
              const info = PLAYER_COLOR_PALETTE[id]
              const owner = colors.indexOf(id)
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={owner === active}
                  onClick={() => setColors((list) => assign(list, active, id))}
                  className={`font-pirate-ui flex min-h-14 flex-col items-center justify-center rounded-2xl border-2 text-xs text-white active:scale-95 ${FOCUS} ${owner === active ? 'border-amber-300 bg-white/15' : 'border-transparent'}`}
                >
                  <span aria-hidden className="size-7 rounded-full border-4" style={{ background: info.color, borderColor: info.deepColor }} />
                  {info.label}
                  <span className="h-4 text-amber-200">{owner === -1 ? '' : `P${owner + 1}`}</span>
                </button>
              )
            })}
          </div>

          {/* Miniatur layar dilihat saat melintang: tiap pojok = posisi analog. */}
          <div role="group" aria-label={`Posisi analog P${active + 1}`} className={`relative min-h-36 ${PANEL}`}>
            <span className="font-pirate-ui absolute inset-0 flex items-center justify-center text-sm text-amber-100/70">Layar game</span>
            {SEATS.map((seat) => {
              const owner = seats.indexOf(seat)
              const color = owner === -1 ? undefined : PLAYER_COLOR_PALETTE[colors[owner]].color
              return (
                <button
                  key={seat}
                  type="button"
                  aria-pressed={owner === active}
                  aria-label={`${SEAT_LABELS[seat]}${owner === -1 ? ', kosong' : `, P${owner + 1}`}`}
                  onClick={() => setSeats((list) => assign(list, active, seat))}
                  className={`font-pirate-display absolute flex size-16 items-center justify-center rounded-full border-4 text-lg text-white active:scale-95 ${FOCUS} ${SEAT_PLACE[seat]} ${owner === active ? 'border-amber-300' : 'border-white/60'} ${owner === -1 ? 'border-dashed' : ''}`}
                  style={color ? { background: color, textShadow: '0 1px 3px #000' } : undefined}
                >
                  {owner === -1 ? '+' : `P${owner + 1}`}
                </button>
              )
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={start}
          className={`pirate-selection-cta pirate-cta-text font-pirate-display relative flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-full text-2xl active:scale-[0.98] ${FOCUS}`}
        >
          <ContinuePillFrame disabled={false} />
          <Play className="relative z-10 size-5 fill-current" aria-hidden />
          <span className="relative z-10">START</span>
        </button>

        <Link to="/" className={`font-pirate-ui flex min-h-11 items-center gap-1.5 self-start px-4 text-sm text-amber-100 ${PANEL} ${FOCUS}`}>
          <ArrowLeft className="size-4" aria-hidden />
          Jumlah pemain
        </Link>
      </div>
    </div>
  )
}
