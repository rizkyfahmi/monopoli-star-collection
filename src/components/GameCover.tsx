import { useState } from 'react'
import { Gamepad2 } from 'lucide-react'
import type { MiniGame } from '../types'
import { coverOf } from '../utils/media'

interface Props {
  game: MiniGame
  className?: string
  /** Tanpa emoji di tengah (untuk latar teks). Gambar asli tetap tampil. */
  plain?: boolean
}

/** Gambar sampul game. Bila gambar belum ada atau gagal dimuat, tampil gradien + emoji. */
export default function GameCover({ game, className = '', plain = false }: Props) {
  const src = coverOf(game)
  const [failed, setFailed] = useState(false)

  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        draggable={false}
        onError={() => setFailed(true)}
        className={`block select-none bg-ink-800 object-cover ${className}`}
      />
    )
  }

  const [from, to] = game.colors ?? ['#1a2540', '#26335a']
  return (
    <span
      aria-hidden
      className={`flex items-center justify-center ${className}`}
      style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
    >
      {!plain && (
        <span className="text-5xl drop-shadow-lg">
          {game.emoji ?? <Gamepad2 className="size-12 text-white/80" aria-hidden />}
        </span>
      )}
    </span>
  )
}

