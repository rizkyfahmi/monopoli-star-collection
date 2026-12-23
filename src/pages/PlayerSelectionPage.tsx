import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Gamepad2 } from 'lucide-react'
import pirateDockBg from '../assets/pirate-dock-bg.jpg'
import pirateHeaderBoard from '../assets/pirate-header-board.png'
import {
  CardWheelDivider,
  CompassRoseWatermark,
  ContinuePillFrame,
  PlayerChoiceCardFrame,
} from '../components/PirateSelectionArt'
import { GAME_QUERY_KEY, MAX_PLAYERS, MIN_PLAYERS } from '../data/config'
import { usePlayers } from '../hooks/usePlayers'
import { findGame, supportsPlayers } from '../utils/games'
import { DEFAULT_COLOR_ORDER, needsColorPick } from '../utils/playerColors'
import { defaultSeats, writeSetup } from '../utils/playerSetup'

const options = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i)

const HARBOR_MOTES = [
  { left: '14%', top: '34%', delay: '0s', duration: '5.2s', size: 'size-2' },
  { left: '26%', top: '62%', delay: '1.1s', duration: '6.1s', size: 'size-1.5' },
  { left: '38%', top: '26%', delay: '2.3s', duration: '5.8s', size: 'size-2' },
  { left: '64%', top: '24%', delay: '0.7s', duration: '6.4s', size: 'size-1.5' },
  { left: '78%', top: '54%', delay: '1.8s', duration: '5.4s', size: 'size-2' },
  { left: '86%', top: '36%', delay: '2.9s', duration: '6.0s', size: 'size-1.5' },
]

function SelectionSparkle({ className, delay }: { className: string; delay: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      style={{ animationDelay: delay }}
      className={`animate-pirate-sparkle pointer-events-none absolute ${className}`}
    >
      <path
        d="M 12 0 L 14.6 9.4 L 24 12 L 14.6 14.6 L 12 24 L 9.4 14.6 L 0 12 L 9.4 9.4 Z"
        fill="#FFFBEB"
        stroke="#FACC15"
        strokeWidth="1.1"
      />
    </svg>
  )
}

export default function PlayerSelectionPage() {
  const { players, setPlayers, setPlayerColors } = usePlayers()
  const [selected, setSelected] = useState<number | null>(players)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  // /?game=<slug> (mis. dari QR): setelah memilih pemain langsung masuk ke game itu, bukan ke katalog.
  // Slug yang tidak dikenal diabaikan, jadi tidak bisa dipakai untuk mengalihkan ke alamat sembarang.
  const target = findGame(searchParams.get(GAME_QUERY_KEY) ?? undefined)

  const proceed = () => {
    if (selected === null) return
    setPlayers(selected)
    if (needsColorPick(selected)) {
      navigate(target && supportsPlayers(target, selected) ? `/warna?${GAME_QUERY_KEY}=${target.slug}` : '/warna')
    } else {
      setPlayerColors(null)
      writeSetup({ colors: [...DEFAULT_COLOR_ORDER.slice(0, selected)], seats: defaultSeats(selected) })
      navigate(target && supportsPlayers(target, selected) ? `/game/${target.slug}` : '/games')
    }
  }

  return (
    <div className="pirate-selection-page relative flex min-h-dvh w-full flex-col items-center justify-center overflow-x-hidden overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))] pl-[max(0.65rem,env(safe-area-inset-left))] pr-[max(0.65rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
      {/* Full-bleed HD Pirate Harbor Scene Background */}
      <img
        src={pirateDockBg}
        alt=""
        aria-hidden
        className="pointer-events-none fixed inset-0 h-full w-full select-none object-cover object-[center_58%] sm:object-center"
      />

      {/* Subtle atmospheric contrast vignette without dimming the vivid HD harbor art */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_48%,rgba(6,28,64,0.06)_0%,rgba(4,18,44,0.14)_78%,rgba(3,12,30,0.24)_100%)]"
      />

      {/* Partikel Cahaya Emas Halus Melayang di Pelabuhan */}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[5] overflow-hidden">
        {HARBOR_MOTES.map((mote, i) => (
          <span
            key={i}
            style={{
              left: mote.left,
              top: mote.top,
              animationDelay: mote.delay,
              animationDuration: mote.duration,
            }}
            className={`animate-pirate-mote absolute rounded-full bg-amber-200/80 shadow-[0_0_10px_2px_rgba(253,224,71,0.75)] blur-[0.5px] ${mote.size}`}
          />
        ))}
      </div>

      {/* Centered Foreground Adventure Game Board UI */}
      <div className="pirate-selection-shell animate-rise relative z-10 my-auto flex w-full max-w-[44rem] flex-col items-center">
        {/* HD Transparent Pirate Header Crest + Title Board PNG dengan Efek Apung & Kilau */}
        <header className="relative w-full">
          <div
            aria-hidden
            className="animate-pirate-aura pointer-events-none absolute inset-x-10 bottom-3 top-6 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(254,240,138,0.45)_0%,rgba(56,189,248,0.16)_52%,transparent_75%)] blur-xl"
          />

          <Link
            to={players === null ? '/' : '/games'}
            aria-label="Monopoli Star Collection"
            className="animate-pirate-float group relative block w-full rounded-3xl transition-transform duration-200 hover:scale-[1.015] focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300/80"
          >
            <img
              src={pirateHeaderBoard}
              alt="Monopoli Star Collection — Siap Bermain Bersama? Pilih jumlah pemain untuk memulai."
              draggable={false}
              className="mx-auto h-auto w-full select-none drop-shadow-[0_12px_22px_rgba(3,12,30,0.52)]"
            />

            {/* Kilau cahaya metalik diagonal tersinkron mask di atas papan judul */}
            <div
              aria-hidden
              style={{
                WebkitMaskImage: `url(${pirateHeaderBoard})`,
                maskImage: `url(${pirateHeaderBoard})`,
                WebkitMaskSize: 'contain',
                maskSize: 'contain',
                WebkitMaskRepeat: 'no-repeat',
                maskRepeat: 'no-repeat',
                WebkitMaskPosition: 'center',
                maskPosition: 'center',
              }}
              className="pointer-events-none absolute inset-0 overflow-hidden"
            >
              <div className="animate-pirate-sheen h-full w-[34%] bg-gradient-to-r from-transparent via-white/55 to-transparent" />
            </div>

            {/* Kilauan bintang di logo Monopoli Star Collection */}
            <SelectionSparkle className="left-[42%] top-[19%] size-3.5 sm:size-4" delay="0s" />
            <SelectionSparkle className="right-[35%] top-[24%] size-3 sm:size-3.5" delay="1.0s" />
            <SelectionSparkle className="left-[36%] top-[44%] size-2.5 sm:size-3" delay="1.7s" />
            <SelectionSparkle className="right-[36%] top-[44%] size-2.5 sm:size-3" delay="2.2s" />
          </Link>
          <h1 className="sr-only">Siap Bermain Bersama?</h1>
          <p className="sr-only">Pilih jumlah pemain untuk memulai.</p>
        </header>

        {target && (
          <p className="font-pirate-ui mx-auto mt-1.5 inline-flex items-center gap-1.5 rounded-full border-2 border-amber-300/85 bg-[#072456]/90 px-3.5 py-1 text-xs font-semibold text-amber-100 shadow-lg sm:text-sm">
            <Gamepad2 className="size-3.5 shrink-0 text-amber-300 sm:size-4" aria-hidden />
            Setelah ini kamu langsung main {target.title}.
          </p>
        )}

        {/* 3 Double-Gold-Framed Player Choice Cards (2, 3, 4 Pemain) dengan Animasi Bertahap & Glow */}
        <div
          role="radiogroup"
          aria-label="Jumlah pemain"
          className="pirate-selection-grid mt-2.5 grid w-[94%] grid-cols-3 gap-2 sm:mt-3 sm:w-[86%] sm:gap-4"
        >
          {options.map((n, index) => {
            const active = selected === n
            return (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setSelected(n)}
                style={{ animationDelay: `${90 + index * 85}ms` }}
                className={`animate-pirate-card-in group relative flex aspect-square flex-col items-center justify-center rounded-3xl transition-all duration-200 ease-out hover:-translate-y-1.5 hover:scale-[1.035] active:translate-y-0.5 active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300 ${
                  active
                    ? 'animate-pirate-selected scale-[1.02] hover:brightness-105'
                    : 'drop-shadow-[0_10px_18px_rgba(3,12,30,0.62)] hover:drop-shadow-[0_0_18px_rgba(250,204,21,0.45)]'
                }`}
              >
                <PlayerChoiceCardFrame cardId={n} selected={active} />

                {/* Nautical Compass Rose Etching */}
                <CompassRoseWatermark selected={active} />

                {/* Kilau halus di kartu terpilih */}
                {active && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-[7%] z-[5] overflow-hidden rounded-[18px]"
                  >
                    <div
                      style={{ animationDelay: '0.4s' }}
                      className="animate-pirate-sheen h-full w-[45%] bg-gradient-to-r from-transparent via-white/40 to-transparent"
                    />
                  </div>
                )}

                {/* Prominent Player Count Numeral */}
                <span
                  className={`font-pirate-num relative z-10 text-[clamp(2rem,9.5vw,3.85rem)] leading-none tracking-tight transition-transform duration-200 group-hover:scale-105 ${
                    active ? 'pirate-num-selected scale-105' : 'pirate-num-unselected'
                  }`}
                >
                  {n}
                </span>

                {/* "pemain" label directly beneath numeral */}
                <span
                  className={`font-pirate-display relative z-10 mt-0.5 text-[clamp(0.68rem,3vw,1.12rem)] tracking-wide sm:mt-1 ${
                    active ? 'pirate-label-selected' : 'pirate-label-unselected'
                  }`}
                >
                  pemain
                </span>

                {/* Bottom Diamond-Spear & Golden Ship Wheel Divider */}
                <CardWheelDivider cardId={n} selected={active} />
              </button>
            )
          })}
        </div>

        {/* Ornate Double-Beveled Golden Capsule CTA Button ("Lanjutkan ->") */}
        <button
          type="button"
          disabled={selected === null}
          onClick={proceed}
          style={{ animationDelay: '340ms' }}
          className={`pirate-selection-cta animate-pirate-card-in font-pirate-display group relative mt-3.5 flex min-h-[3.25rem] w-[94%] items-center justify-center gap-2 rounded-full text-[clamp(1rem,4.5vw,1.45rem)] tracking-wide transition-all duration-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300 sm:mt-4 sm:min-h-[4.15rem] sm:w-[86%] ${
            selected === null
              ? 'cursor-not-allowed text-slate-300/75 drop-shadow-[0_6px_12px_rgba(2,10,24,0.5)]'
              : 'animate-pirate-cta pirate-cta-text cursor-pointer hover:-translate-y-0.5 hover:scale-[1.015] hover:brightness-105 active:translate-y-0.5 active:scale-[0.985]'
          }`}
        >
          <ContinuePillFrame disabled={selected === null} />
          {selected !== null && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-[8%] z-[5] overflow-hidden rounded-full"
            >
              <div
                style={{ animationDelay: '1.2s' }}
                className="animate-pirate-sheen h-full w-[28%] bg-gradient-to-r from-transparent via-white/55 to-transparent"
              />
            </div>
          )}
          <span className="relative z-10">Lanjutkan</span>
          <ArrowRight
            className="relative z-10 size-5 stroke-[2.9] transition-transform duration-200 group-hover:translate-x-1 sm:size-6"
            aria-hidden
          />
        </button>
      </div>
    </div>
  )
}
