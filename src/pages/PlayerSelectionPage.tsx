import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Gamepad2 } from 'lucide-react'
import { GAME_QUERY_KEY, MAX_PLAYERS, MIN_PLAYERS } from '../data/config'
import { usePlayers } from '../hooks/usePlayers'
import { findGame, supportsPlayers } from '../utils/games'

const options = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i)

export default function PlayerSelectionPage() {
  const { players, setPlayers } = usePlayers()
  const [selected, setSelected] = useState<number | null>(players)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  // /?game=<slug> (mis. dari QR): setelah memilih pemain langsung masuk ke game itu, bukan ke katalog.
  // Slug yang tidak dikenal diabaikan, jadi tidak bisa dipakai untuk mengalihkan ke alamat sembarang.
  const target = findGame(searchParams.get(GAME_QUERY_KEY) ?? undefined)

  const proceed = () => {
    if (selected === null) return
    setPlayers(selected)
    navigate(target && supportsPlayers(target, selected) ? `/game/${target.slug}` : '/games')
  }

  return (
    <div className="animate-rise flex flex-1 flex-col justify-center pb-10">
      <p className="text-sm font-medium uppercase tracking-widest text-star-400">Selamat datang</p>
      <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight sm:text-4xl">Berapa jumlah pemain?</h1>
      <p className="mt-2 text-slate-400">Pilih jumlah pemain untuk memulai.</p>
      {target && (
        <p className="mt-3 flex items-center gap-2 text-sm font-medium text-star-300">
          <Gamepad2 className="size-4 shrink-0" aria-hidden />
          Setelah ini kamu langsung main {target.title}.
        </p>
      )}

      <div role="radiogroup" aria-label="Jumlah pemain" className="mt-8 grid grid-cols-3 gap-3">
        {options.map((n) => {
          const active = selected === n
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setSelected(n)}
              className={`flex aspect-square flex-col items-center justify-center rounded-2xl border-2 text-4xl font-bold transition active:scale-95 ${
                active
                  ? 'border-star-400 bg-star-400 text-ink-950 shadow-lg shadow-star-400/20'
                  : 'border-ink-700 bg-ink-900 text-slate-100'
              }`}
            >
              {n}
              <span className={`mt-1 text-xs font-medium ${active ? 'text-ink-950/70' : 'text-slate-400'}`}>pemain</span>
            </button>
          )
        })}
      </div>

      <button
        type="button"
        disabled={selected === null}
        onClick={proceed}
        className="mt-8 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-star-400 text-lg font-bold text-ink-950 transition active:scale-[0.98] disabled:bg-ink-800 disabled:text-slate-500"
      >
        Lanjutkan
        <ArrowRight className="size-5" aria-hidden />
      </button>
    </div>
  )
}


