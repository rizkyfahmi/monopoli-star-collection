import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { Play, TriangleAlert, Users, VideoOff, X } from 'lucide-react'
import type { MiniGame } from '../types'
import { playerRangeLabel, supportsPlayers } from '../utils/games'
import { clipOf, coverOf, youtubeId } from '../utils/media'
import GameCover from './GameCover'

interface Props {
  game: MiniGame
  players: number
  onClose: () => void
}

const FOCUSABLE = 'a[href], button:not([disabled]), video[controls], iframe'

/** Klip contoh permainan: video, YouTube, atau pengganti bila belum ada. */
function GameClip({ game }: { game: MiniGame }) {
  const clip = clipOf(game)
  const [failed, setFailed] = useState(false)
  const youtube = clip ? youtubeId(clip) : null
  const frame = 'relative aspect-video w-full overflow-hidden bg-black'

  if (clip && !failed && youtube) {
    return (
      <div className={frame}>
        <iframe
          title={`Klip contoh permainan ${game.title}`}
          src={`https://www.youtube-nocookie.com/embed/${youtube}?rel=0&playsinline=1`}
          allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 size-full border-0"
        />
      </div>
    )
  }

  if (clip && !failed) {
    return (
      <div className={frame}>
        <video
          src={clip}
          poster={coverOf(game)}
          aria-label={`Klip contoh permainan ${game.title}`}
          controls
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          onError={() => setFailed(true)}
          className="size-full object-contain"
        />
      </div>
    )
  }

  return (
    <div className={frame}>
      <GameCover game={game} plain className="size-full opacity-70" />
      <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40 text-sm font-medium text-white">
        <VideoOff className="size-7" aria-hidden />
        Klip contoh permainan belum tersedia
      </span>
    </div>
  )
}

export default function GameDialog({ game, players, onClose }: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  const titleId = `game-dialog-title-${game.slug}`
  const range = playerRangeLabel(game)
  const fits = supportsPlayers(game, players)
  const steps = game.howToPlay?.length ? game.howToPlay : [game.description]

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
      className="fixed inset-0 z-30 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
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
        className="animate-rise flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-ink-700 bg-ink-900 shadow-2xl outline-none sm:rounded-3xl"
      >
        <div className="flex items-start gap-3 px-5 pb-3 pt-4">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-xl font-bold leading-tight tracking-tight">
              {game.title}
            </h2>
            {range && (
              <p className={`mt-1 flex items-center gap-1 text-xs font-medium ${fits ? 'text-star-300' : 'text-slate-500'}`}>
                <Users className="size-3.5 shrink-0" aria-hidden />
                {range}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="-mr-2 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-full text-slate-400 active:bg-ink-800"
          >
            <X className="size-6" aria-hidden />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain">
          <GameClip key={game.slug} game={game} />

          <div className="px-5 py-4">
            <h3 className="text-sm font-semibold uppercase tracking-widest text-star-400">Cara bermain</h3>
            <ol className="mt-3 flex flex-col gap-2.5">
              {steps.map((step, index) => (
                <li key={index} className="flex gap-3 text-[15px] leading-relaxed text-slate-300">
                  {steps.length > 1 && (
                    <span
                      aria-hidden
                      className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-ink-800 text-xs font-bold text-star-300"
                    >
                      {index + 1}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">{step}</span>
                </li>
              ))}
            </ol>
            {!fits && (
              <p className="mt-4 flex items-start gap-2 rounded-xl bg-ink-800 px-3 py-2 text-sm text-star-300">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                Game ini tidak cocok untuk {players} pemain.
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-white/5 px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          <Link
            to={`/game/${game.slug}`}
            className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-star-400 px-7 text-base font-bold text-ink-950 transition active:scale-[0.97]"
          >
            <Play className="size-5 fill-current" aria-hidden />
            Main
          </Link>
        </div>
      </div>
    </div>,
    document.body,
  )
}
