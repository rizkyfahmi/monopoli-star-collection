import pirateCardFrame from '../assets/pirate-card-frame.png'
import pirateCardPlay from '../assets/pirate-card-play.png'
import pirateCardStar from '../assets/pirate-card-star.png'
import type { MiniGame } from '../types'
import { supportsPlayers } from '../utils/games'
import GameCover from './GameCover'

interface Props {
  game: MiniGame
  players: number
  onOpen: (game: MiniGame) => void
}

/** Kartu mini game bergaya ilustrasi Pirate Adventure 1:1 dengan bingkai emas berukir, medali bintang, dan tombol Mainkan. */
export default function MiniGameCard({ game, players, onOpen }: Props) {
  const fits = supportsPlayers(game, players)

  return (
    <button
      type="button"
      onClick={() => onOpen(game)}
      aria-haspopup="dialog"
      className={`animate-rise group relative block w-full aspect-[1053/598] select-none text-left drop-shadow-[0_10px_18px_rgba(3,12,28,0.56)] transition-all duration-200 ease-out hover:-translate-y-1 hover:brightness-[1.03] hover:drop-shadow-[0_14px_24px_rgba(3,12,28,0.65)] active:translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300 rounded-2xl ${
        fits ? '' : 'opacity-75 saturate-75'
      }`}
    >
      {/* Sampul Mini Game di belakang jendela bingkai emas */}
      <div className="absolute left-[3.5%] right-[3.3%] top-[3.8%] h-[65%] overflow-hidden rounded-[14px] bg-ink-800">
        <GameCover
          game={game}
          className="h-full w-full transition-transform duration-300 group-hover:scale-[1.04]"
        />
      </div>

      {/* Bingkai Emas Berukir & Panel Perkamen Bawah (HD PNG overlay) */}
      <img
        src={pirateCardFrame}
        alt=""
        aria-hidden
        draggable={false}
        className="pointer-events-none relative z-10 h-full w-full select-none object-contain"
      />

      {/* Medali Bintang di Pojok Kanan Atas Jendela Cover */}
      <img
        src={pirateCardStar}
        alt=""
        aria-hidden
        title={fits ? 'Cocok untuk jumlah pemain saat ini' : 'Jumlah pemain tidak sesuai'}
        draggable={false}
        className={`pointer-events-none absolute left-[84.6%] top-[5.7%] z-20 w-[11.3%] h-auto select-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.45)] transition-transform duration-200 group-hover:scale-110 ${
          fits ? '' : 'grayscale opacity-75'
        }`}
      />

      {/* Judul & Deskripsi Singkat di Perkamen Kiri Bawah */}
      <div className="pointer-events-none absolute bottom-[5.5%] left-[6.8%] right-[41.8%] top-[71.5%] z-20 flex flex-col justify-center">
        <h2 className="font-pirate-display truncate text-[clamp(14px,3.8vw,17px)] leading-[1.12] tracking-tight text-[#1c0b02] sm:text-[clamp(13px,2.1vw,15.5px)] lg:text-[clamp(13.5px,1.45vw,16.5px)]">
          {game.title}
        </h2>
        <p className="font-pirate-ui mt-0.5 line-clamp-1 text-[clamp(10px,2.5vw,11.5px)] font-bold leading-tight text-[#2b1404]/90 sm:text-[clamp(9.5px,1.4vw,11px)] lg:text-[clamp(9.5px,0.98vw,11px)]">
          {game.description}
        </p>
      </div>

      {/* Tombol CTA "▶ Mainkan" bergaya ilustrasi di Kanan Bawah */}
      <img
        src={pirateCardPlay}
        alt="Mainkan"
        draggable={false}
        className="pointer-events-none absolute left-[59.4%] top-[72.2%] z-20 w-[38.6%] h-auto select-none drop-shadow-[0_3px_6px_rgba(69,26,3,0.35)] transition-transform duration-150 group-hover:scale-[1.06] group-hover:brightness-105"
      />
    </button>
  )
}
