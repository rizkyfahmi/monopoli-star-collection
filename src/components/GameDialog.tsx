import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { TriangleAlert, Users } from 'lucide-react'
import popUpCard from '../assets/pop-up-card.png'
import type { MiniGame } from '../types'
import { enterFullscreen } from '../utils/fullscreen'
import { playerRangeLabel, supportsPlayers } from '../utils/games'
import GameCover from './GameCover'

interface Props {
  game: MiniGame
  players: number
  onClose: () => void
}

const FOCUSABLE = 'a[href], button:not([disabled])'

function getTitleFontSize(title: string): number {
  const len = title.trim().length
  if (len <= 12) return 68
  if (len <= 14) return 60
  if (len <= 15) return 55
  return Math.max(44, Math.round(830 / len))
}

/**
 * Popup detail mini game menggunakan bingkai ilustrasi bajak laut
 * `src/assets/pop-up-card.png` (1536x1024, rasio 3:2) untuk seluruh mini game.
 */
export default function GameDialog({ game, players, onClose }: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  const titleId = `game-dialog-title-${game.slug}`
  const range = playerRangeLabel(game)
  const fits = supportsPlayers(game, players)
  const steps = game.howToPlay?.length ? game.howToPlay : [game.description]
  const titleFontSize = getTitleFontSize(game.title)
  const archBaseY = Math.round(122 - (68 - titleFontSize) * 0.34)
  const archCtrlY = Math.round(86 - (68 - titleFontSize) * 0.34)

  useEffect(() => {
    closeRef.current = onClose
  })

  // Kunci scroll halaman, fokus ke popup, tutup dengan Esc, Tab tidak keluar dari popup.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeRef.current()
        return
      }
      if (event.key !== 'Tab' || !panelRef.current) return
      const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || active === panelRef.current)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    // Fase capture: kontrol bawaan <video> menelan tombol Esc kalau tidak begini.
    document.addEventListener('keydown', onKeyDown, true)

    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.body.style.overflow = previousOverflow
      opener?.focus?.()
    }
  }, [])

  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/70 pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur-sm sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="@container animate-rise relative my-auto flex flex-col max-h-[min(92dvh,820px,calc(min(96dvw,900px,92dvh*1.2)*1.75))] w-[min(96dvw,900px,calc(92dvh*1.2))] shrink-0 select-none outline-none drop-shadow-[0_24px_48px_rgba(2,8,22,0.78)]"
      >
        {/* Layer 1 (Belakang): Sampul Gambar Mini Game tepat di belakang lubang transparan */}
        <div className="absolute left-[12.6%] right-[12.7%] top-[12.4cqw] z-0 h-[21.47cqw] overflow-hidden rounded-lg bg-ink-950">
          <GameCover game={game} plain className="size-full object-cover object-[50%_38%]" />
        </div>

        {/* Layer 2 (Bingkai Utama): Aset HD pop-up-card.png */}
        {/* Bagian atas dan bawah bingkai tetap proporsional; hanya bagian tengah yang dipanjangkan. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-10 border-solid border-transparent"
          style={{
            borderWidth: '38.67cqw 0 14.67cqw',
            borderImage: `url(${popUpCard}) 58% 0 22% 0 fill / 38.67cqw 0 14.67cqw stretch`,
          }}
        />

        {/* Layer 3A (Judul): Teks lengkung mengikuti papan kayu atas di antara dua bintang emas */}
        <h2 id={titleId} className="sr-only">
          {game.title}
        </h2>
        <svg
          viewBox="0 0 1536 1024"
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 z-20 aspect-[3/2] w-full overflow-visible"
        >
          <defs>
            <path
              id={`pirate-dialog-arch-${game.slug}`}
              d={`M 498 ${archBaseY} Q 770 ${archCtrlY} 1042 ${archBaseY}`}
            />
            <linearGradient id={`pirate-dialog-title-gold-${game.slug}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFDF0" />
              <stop offset="32%" stopColor="#FEF08A" />
              <stop offset="72%" stopColor="#FACC15" />
              <stop offset="100%" stopColor="#F59E0B" />
            </linearGradient>
          </defs>
          <text
            fontFamily="'Lilita One', 'Fredoka', ui-sans-serif, system-ui, sans-serif"
            fontSize={titleFontSize}
            fontWeight="400"
            letterSpacing="0.8"
            fill={`url(#pirate-dialog-title-gold-${game.slug})`}
            stroke="#3B1503"
            strokeWidth="6"
            strokeLinejoin="round"
            paintOrder="stroke"
            style={{ filter: 'drop-shadow(0 3px 0 #3B1503) drop-shadow(0 5px 8px rgba(24,8,2,0.45))' }}
          >
            <textPath href={`#pirate-dialog-arch-${game.slug}`} startOffset="50%" textAnchor="middle">
              {game.title}
            </textPath>
          </text>
        </svg>

        {/* Layer 3B (Info Pemain): Panel emas kecil berpaku di bawah papan judul */}
        {range && (
          <div className="pointer-events-none absolute left-[40.5%] right-[40.5%] top-[9.4cqw] z-20 flex h-[3.4cqw] items-center justify-center gap-1 text-[#2b1404] sm:gap-1.5">
            <Users className="size-2.5 shrink-0 stroke-[2.7] sm:size-3.5 md:size-4" aria-hidden />
            <span className="font-pirate-ui truncate text-[clamp(8.5px,1.8cqw,15px)] font-bold leading-none">
              {range}
            </span>
          </div>
        )}

        {/* Layer 3C (Panel Cara Bermain): Scroll container di dalam bingkai perkamen bergerigi */}
        <div
          aria-label="Cara bermain"
          className="pirate-dialog-scroll relative z-20 mb-[11.2cqw] ml-[13.28%] mr-[13.48%] mt-[36.72cqw] min-h-[18.75cqw] select-text overflow-y-auto overscroll-contain rounded-[10px] bg-[linear-gradient(180deg,#fdd083_0%,#fede98_14%,#fdd891_52%,#fdd38b_86%,#f4be6f_100%)] px-1.5 py-1 sm:px-2.5 sm:py-1.5 md:px-3 md:py-2"
        >
          <h3 className="sr-only">Cara bermain</h3>
          <ol className="flex flex-col gap-1 sm:gap-1.5">
            {steps.map((step, index) => (
              <li
                key={index}
                className="flex items-start gap-2 rounded-lg border border-[#e3b572] bg-[#fdecc1] px-2 py-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.75),0_1px_2px_rgba(92,38,6,0.14)] sm:gap-2.5 sm:rounded-xl sm:px-2.5 sm:py-1.5"
              >
                {steps.length > 1 && (
                  <span
                    aria-hidden
                    className="font-pirate-display mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#3b1503] bg-[radial-gradient(circle_at_35%_25%,#c25912,#7c2d08_72%,#451a03_100%)] text-[10px] font-bold text-[#fffbeb] ring-[1.5px] ring-[#facc15] shadow-sm sm:size-6 sm:text-xs"
                  >
                    {index + 1}
                  </span>
                )}
                <span className="font-pirate-ui min-w-0 flex-1 text-[clamp(13px,2.2cqw,20px)] font-medium leading-[1.38] text-[#241104]">
                  {step}
                </span>
              </li>
            ))}
          </ol>

          {!fits && (
            <p className="font-pirate-ui mt-1.5 flex items-start gap-1.5 rounded-lg border border-[#92400e]/45 bg-[#fef3c7] px-2.5 py-1.5 text-[clamp(10.5px,1.65cqw,13px)] font-semibold text-[#78350f]">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-[#b45309]" aria-hidden />
              <span>Game ini tidak cocok untuk {players} pemain.</span>
            </p>
          )}
        </div>

        {/* Layer 4A (Tombol Close Interaktif): Pas presisi di lingkaran bezel emas X merah (min 44x44 px) */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup"
          className="absolute left-[92.32%] top-[6.31cqw] z-30 h-[7.29cqw] min-h-[44px] w-[7.29%] min-w-[44px] -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full transition-all duration-150 hover:bg-white/15 hover:ring-2 hover:ring-yellow-200/85 active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300"
        />

        {/* Layer 4B (Tombol Main Interaktif): Tepat di atas kapsul glossy emas bawah tengah (min tinggi 44px) */}
        <Link
          to={`/game/${game.slug}`}
          onClick={() => void enterFullscreen()}
          aria-label={`Main ${game.title}`}
          className="group absolute left-1/2 top-[calc(100%-5.99cqw)] z-30 flex h-[8.6cqw] min-h-[44px] w-[24.0%] min-w-[96px] -translate-x-1/2 -translate-y-1/2 items-center justify-start rounded-full pb-[0.6%] pl-[10.8%] transition-all duration-150 hover:bg-white/10 hover:drop-shadow-[0_0_16px_rgba(253,224,71,0.75)] active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300"
        >
          <span className="pirate-dialog-main-label font-pirate-display text-[clamp(13px,3.4cqw,31px)] leading-none tracking-wide transition-transform duration-150 group-hover:scale-105">
            Main
          </span>
        </Link>
      </div>
    </div>,
    document.body,
  )
}
