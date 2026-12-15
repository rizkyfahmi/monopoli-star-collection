import type { MiniGameProps } from '../../src/types'

/**
 * TEMPLATE mini game (tidak terdaftar di katalog).
 * Salin folder ini di dalam minigame/, ganti nama, lalu daftarkan di src/data/miniGames.ts.
 */
export default function TemplateGame({ players }: MiniGameProps) {
  return (
    <div className="rounded-2xl bg-ink-900 p-6 text-center">
      <p className="text-slate-400">Mini game berjalan untuk</p>
      <p className="text-4xl font-bold text-star-400">{players} pemain</p>
    </div>
  )
}

