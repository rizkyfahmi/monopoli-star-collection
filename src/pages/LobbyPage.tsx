import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Play, Users } from 'lucide-react'
import GameCover from '../components/GameCover'
import { MAX_PLAYERS, MIN_PLAYERS } from '../data/config'
import { usePlayers } from '../hooks/usePlayers'
import {
  COLOR_CHOICES,
  DEFAULT_COLOR_ORDER,
  PLAYER_COLOR_PALETTE,
  needsColorPick,
  type PlayerColor,
} from '../utils/playerColors'
import { findGame, playerRangeLabel, supportsPlayers } from '../utils/games'
import { enterFullscreen } from '../utils/fullscreen'
import NotFoundPage from './NotFoundPage'

type Picks = (PlayerColor | null)[]

const emptyPicks = (count: number): Picks => Array.from({ length: count }, () => null)

const allCounts = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i)

/**
 * Lobi satu minigame: tujuan QR minigame (/lobi/<slug>).
 * Isinya jumlah pemain, deskripsi, cara bermain, lalu tombol Mulai yang masuk ke /game/<slug>.
 * Boleh dibuka tanpa memilih jumlah pemain lebih dulu (di luar RequirePlayers).
 */
export default function LobbyPage() {
  const { slug } = useParams()
  const { players, setPlayers, playerColors, setPlayerColors } = usePlayers()
  const game = findGame(slug)
  const navigate = useNavigate()

  const options = game ? allCounts.filter((n) => supportsPlayers(game, n)) : []
  const [selected, setSelected] = useState<number | null>(() => {
    if (players !== null && options.includes(players)) return players
    return options.length === 1 ? options[0] : null
  })
  // Warna pilihan per pemain (indeks 0 = pemain 1). Dimulai dari pilihan tersimpan bila cocok dengan jumlah pemain.
  const [picks, setPicks] = useState<Picks>(() => {
    if (selected !== null && needsColorPick(selected)) {
      return playerColors && playerColors.length === selected ? [...playerColors] : emptyPicks(selected)
    }
    return []
  })

  const chooseCount = (n: number) => {
    if (n === selected) return
    setSelected(n)
    // Ganti jumlah pemain selalu mengosongkan pilihan warna lama; warna tidak disalin antarpilihan jumlah.
    setPicks(needsColorPick(n) ? emptyPicks(n) : [])
  }

  if (!game) return <NotFoundPage />

  const picking = selected !== null && needsColorPick(selected)
  const activeSlot = picking ? picks.indexOf(null) : -1 // pemain yang sedang memilih (-1 = semua sudah)
  const colorsDone = !picking || activeSlot === -1
  const canStart = selected !== null && colorsDone

  const pickColor = (color: PlayerColor) => {
    if (activeSlot === -1 || picks.includes(color)) return
    setPicks(picks.map((c, i) => (i === activeSlot ? color : c)))
  }
  // Ketuk slot yang sudah terisi untuk memilih ulang warna pemain itu.
  const clearSlot = (slot: number) => setPicks(picks.map((c, i) => (i === slot ? null : c)))

  const start = () => {
    if (selected === null || !canStart) return
    setPlayers(selected)
    setPlayerColors(picking ? (picks as PlayerColor[]) : null)
    void enterFullscreen()
    navigate(`/game/${game.slug}`)
  }

  const range = playerRangeLabel(game)
  const steps = game.howToPlay?.length ? game.howToPlay : [game.description]

  return (
    <div className="animate-rise flex flex-1 flex-col gap-5 pb-6">
      <Link
        to="/games"
        className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-full bg-ink-800 px-4 text-sm font-medium active:bg-ink-700"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Katalog
      </Link>

      <GameCover game={game} className="aspect-[16/9] max-h-[45dvh] w-full shrink-0 overflow-hidden rounded-2xl" />

      <div>
        <h1 className="text-3xl font-bold leading-tight tracking-tight">{game.title}</h1>
        {range && (
          <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-star-300">
            <Users className="size-4" aria-hidden />
            {range}
          </p>
        )}
        <p className="mt-3 text-slate-300">{game.description}</p>
      </div>

      <section aria-labelledby="lobi-cara-main">
        <h2 id="lobi-cara-main" className="text-sm font-semibold uppercase tracking-widest text-star-400">
          Cara bermain
        </h2>
        <ol className="mt-3 flex flex-col gap-2.5">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-3 text-sm leading-relaxed text-slate-200">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-ink-800 text-xs font-bold text-star-300">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">{step}</span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="lobi-pemain">
        <h2 id="lobi-pemain" className="text-sm font-semibold uppercase tracking-widest text-star-400">
          Jumlah pemain
        </h2>
        {options.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">Game ini belum bisa dimainkan dengan jumlah pemain yang tersedia.</p>
        ) : (
          <div
            role="radiogroup"
            aria-labelledby="lobi-pemain"
            className="mt-3 grid gap-3"
            style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
          >
            {options.map((n) => {
              const active = selected === n
              return (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => chooseCount(n)}
                  className={`flex min-h-20 flex-col items-center justify-center rounded-2xl border-2 text-3xl font-bold transition active:scale-95 ${
                    active
                      ? 'border-star-400 bg-star-400 text-ink-950 shadow-lg shadow-star-400/20'
                      : 'border-ink-700 bg-ink-900 text-slate-100'
                  }`}
                >
                  {n}
                  <span className={`text-xs font-medium ${active ? 'text-ink-950/70' : 'text-slate-400'}`}>pemain</span>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {selected !== null && (
        <section aria-labelledby="lobi-warna">
          <h2 id="lobi-warna" className="text-sm font-semibold uppercase tracking-widest text-star-400">
            Warna pion
          </h2>

          {picking ? (
            <>
              <p className="mt-2 text-sm text-slate-400" aria-live="polite">
                {activeSlot === -1
                  ? 'Semua pemain sudah memilih. Ketuk pemain untuk mengganti warnanya.'
                  : `Pemain ${activeSlot + 1}, pilih warna pionmu.`}
              </p>

              <ul className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${selected}, minmax(0, 1fr))` }}>
                {picks.map((color, i) => {
                  const info = color ? PLAYER_COLOR_PALETTE[color] : null
                  const current = i === activeSlot
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        disabled={!info}
                        onClick={() => clearSlot(i)}
                        aria-label={info ? `Pemain ${i + 1}: ${info.label}. Ketuk untuk mengganti` : `Pemain ${i + 1}: belum memilih`}
                        className={`flex w-full flex-col items-center gap-1.5 rounded-2xl border-2 px-2 py-3 transition active:scale-95 ${
                          current ? 'border-star-400 bg-ink-800' : 'border-ink-700 bg-ink-900'
                        }`}
                      >
                        <span
                          className="size-9 rounded-full border-2"
                          style={
                            info
                              ? { background: info.color, borderColor: info.deepColor }
                              : { borderStyle: 'dashed', borderColor: '#475569' }
                          }
                          aria-hidden
                        />
                        <span className="text-xs font-semibold text-slate-200">Pemain {i + 1}</span>
                        <span className="text-[11px] text-slate-400">{info ? info.label : current ? 'Memilih…' : '—'}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>

              <div role="group" aria-label="Pilih warna" className="mt-3 grid grid-cols-4 gap-2">
                {COLOR_CHOICES.map((id) => {
                  const info = PLAYER_COLOR_PALETTE[id]
                  const owner = picks.indexOf(id)
                  const locked = owner !== -1
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={locked || activeSlot === -1}
                      onClick={() => pickColor(id)}
                      aria-label={locked ? `${info.label}, dipakai pemain ${owner + 1}` : info.label}
                      className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 border-ink-700 bg-ink-900 px-1 py-3 transition active:scale-95 ${
                        locked || activeSlot === -1 ? 'opacity-35' : ''
                      }`}
                    >
                      <span
                        className="size-10 rounded-full border-2"
                        style={{ background: info.color, borderColor: info.deepColor }}
                        aria-hidden
                      />
                      <span className="text-xs font-medium text-slate-200">{info.label}</span>
                      {locked && <span className="text-[10px] text-slate-400">P{owner + 1}</span>}
                    </button>
                  )
                })}
              </div>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm text-slate-400">Dengan 4 pemain semua warna terpakai, jadi warna dibagi otomatis.</p>
              <ul className="mt-3 grid grid-cols-4 gap-2">
                {DEFAULT_COLOR_ORDER.map((id, i) => {
                  const info = PLAYER_COLOR_PALETTE[id]
                  return (
                    <li key={id} className="flex flex-col items-center gap-1.5 rounded-2xl border border-ink-700 bg-ink-900 px-1 py-3">
                      <span className="size-9 rounded-full border-2" style={{ background: info.color, borderColor: info.deepColor }} aria-hidden />
                      <span className="text-xs font-semibold text-slate-200">Pemain {i + 1}</span>
                      <span className="text-[11px] text-slate-400">{info.label}</span>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </section>
      )}

      <button
        type="button"
        disabled={!canStart}
        onClick={start}
        className="mt-2 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-star-400 text-lg font-bold text-ink-950 transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Play className="size-5 fill-current" aria-hidden />
        Mulai
      </button>
    </div>
  )
}
