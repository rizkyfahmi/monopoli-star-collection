import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Dices, SearchX } from 'lucide-react'
import SearchBar from '../components/SearchBar'
import MiniGameCard from '../components/MiniGameCard'
import GameDialog from '../components/GameDialog'
import EmptyState from '../components/EmptyState'
import { miniGames } from '../data/miniGames'
import { usePlayers } from '../hooks/usePlayers'
import type { MiniGame } from '../types'
import { searchGames } from '../utils/search'

const PAGE_SIZE = 6

export default function MainPage() {
  const { players } = usePlayers()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<MiniGame | null>(null)

  const closeDialog = useCallback(() => setSelected(null), [])

  // Selalu urut abjad A–Z, juga saat mencari.
  const results = useMemo(
    () => [...searchGames(miniGames, query)].sort((a, b) => a.title.localeCompare(b.title, 'id')),
    [query],
  )

  const totalPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedGames = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE
    return results.slice(start, start + PAGE_SIZE)
  }, [results, safePage])

  useEffect(() => {
    setPage(1)
  }, [query])

  return (
    <div className="flex flex-1 flex-col gap-3 sm:gap-3.5">
      {/* Input Search Gulungan Perkamen di Tengah Atas */}
      <SearchBar value={query} onChange={setQuery} />

      {/* Grid Kartu 3x2 + Paginasi Bulat Terpusat */}
      <div className="mx-auto flex w-full max-w-[900px] flex-1 flex-col justify-between gap-3 xl:max-w-[960px] 2xl:max-w-[1180px]">
        {miniGames.length === 0 ? (
          <div className="pirate-parchment-panel rounded-2xl p-6 text-[#2b1404]">
            <EmptyState icon={Dices} title="Belum ada mini game">
              Mini game akan segera tersedia.
            </EmptyState>
          </div>
        ) : results.length === 0 ? (
          <div className="pirate-parchment-panel rounded-2xl p-6 text-center">
            <SearchX className="mx-auto size-10 text-[#9a410e]" aria-hidden />
            <h2 className="font-pirate-display mt-3 text-xl text-[#2b1404]">
              Mini game tidak ditemukan
            </h2>
            <p className="font-pirate-ui mt-1 text-sm text-[#6b3a10]">
              Tidak ada hasil untuk “{query.trim()}”. Coba kata kunci lain.
            </p>
          </div>
        ) : (
          <section aria-label="Daftar mini game" className="flex flex-1 flex-col justify-between gap-3 lg:gap-3.5">
            <div className="catalog-grid my-auto grid grid-cols-1 gap-2.5 min-[600px]:grid-cols-2 md:gap-4 landscape:min-[700px]:grid-cols-3 landscape:lg:gap-3">
              {pagedGames.map((game) => (
                <MiniGameCard
                  key={game.slug}
                  game={game}
                  players={players ?? 0}
                  onOpen={setSelected}
                />
              ))}
            </div>

            {/* Bar Paginasi Bulat Bajak Laut di atas papan dermaga bawah (< 1 2 3 >) */}
            {totalPages > 1 && (
              <nav
                aria-label="Halaman katalog mini game"
                className="flex flex-wrap items-center justify-center gap-2 pt-0.5 sm:gap-2.5"
              >
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Halaman sebelumnya"
                  className="flex size-11 items-center justify-center rounded-full border-2 border-[#f59e0b]/85 bg-[#3b1503]/85 text-amber-100 shadow-md transition hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="size-5 stroke-[2.8]" aria-hidden />
                </button>

                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                  const isCurrent = pageNum === safePage
                  return (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setPage(pageNum)}
                      aria-current={isCurrent ? 'page' : undefined}
                      className={`font-pirate-ui flex size-11 items-center justify-center rounded-full border-2 text-sm font-bold shadow-md transition active:scale-95 ${
                        isCurrent
                          ? 'border-[#3b1503] bg-gradient-to-b from-[#fef08a] to-[#f59e0b] text-[#2b1404] ring-2 ring-yellow-200/75'
                          : 'border-[#3b1503] bg-[#2f1606]/85 text-white hover:bg-[#5c2a0a]'
                      }`}
                    >
                      {pageNum}
                    </button>
                  )
                })}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Halaman berikutnya"
                  className="flex size-11 items-center justify-center rounded-full border-2 border-[#f59e0b]/85 bg-[#3b1503]/85 text-amber-100 shadow-md transition hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight className="size-5 stroke-[2.8]" aria-hidden />
                </button>
              </nav>
            )}
          </section>
        )}
      </div>

      {selected && <GameDialog game={selected} players={players ?? 0} onClose={closeDialog} />}
    </div>
  )
}
