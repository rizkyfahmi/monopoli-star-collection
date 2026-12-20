import { useCallback, useMemo, useState } from 'react'
import { Dices, SearchX } from 'lucide-react'
import SearchBar from '../components/SearchBar'
import MiniGameCard from '../components/MiniGameCard'
import GameDialog from '../components/GameDialog'
import EmptyState from '../components/EmptyState'
import TempQrButton from '../features/temp-qr/TempQrButton'
import { miniGames } from '../data/miniGames'
import { usePlayers } from '../hooks/usePlayers'
import type { MiniGame } from '../types'
import { searchGames } from '../utils/search'

export default function MainPage() {
  const { players } = usePlayers()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<MiniGame | null>(null)
  const closeDialog = useCallback(() => setSelected(null), [])
  // Selalu urut abjad A–Z, juga saat mencari.
  const results = useMemo(
    () => [...searchGames(miniGames, query)].sort((a, b) => a.title.localeCompare(b.title, 'id')),
    [query],
  )
  const searching = query.trim().length > 0

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight">Mini Game</h1>
      {/* [SEMENTARA] tombol QR untuk tester/tim, hapus sebelum rilis final. */}
      <TempQrButton />
      <SearchBar value={query} onChange={setQuery} />

      {miniGames.length === 0 ? (
        <EmptyState icon={Dices} title="Belum ada mini game">
          Mini game akan segera tersedia.
        </EmptyState>
      ) : results.length === 0 ? (
        <EmptyState icon={SearchX} title="Mini game tidak ditemukan">
          Tidak ada hasil untuk “{query.trim()}”. Coba kata kunci lain.
        </EmptyState>
      ) : (
        <section aria-label="Daftar mini game" className="flex flex-col gap-3">
          <p className="text-sm text-slate-400">
            {searching ? `${results.length} hasil` : `${results.length} mini game tersedia`}
          </p>
          <div className="grid grid-cols-2 gap-3">
            {results.map((game) => (
              <MiniGameCard key={game.slug} game={game} players={players ?? 0} onOpen={setSelected} />
            ))}
          </div>
        </section>
      )}

      {selected && <GameDialog game={selected} players={players ?? 0} onClose={closeDialog} />}
    </div>
  )
}


