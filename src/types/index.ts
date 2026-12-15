import type { ComponentType, LazyExoticComponent } from 'react'

/** Props yang diterima setiap mini game yang dibuat sebagai komponen React. */
export interface MiniGameProps {
  /** Jumlah pemain yang dipilih pada awal sesi. */
  players: number
}

/**
 * Definisi satu mini game di katalog.
 * Isi `component` (mini game berupa komponen React) ATAU `url` (mini game berupa
 * halaman HTML terpisah yang dimuat lewat iframe, mis. "/games/tebak-angka/index.html").
 */
export interface MiniGame {
  /** Pengenal unik untuk URL: /game/<slug>. Gunakan huruf kecil dan tanda hubung. */
  slug: string
  title: string
  description: string
  /** Kata kunci tambahan agar mudah ditemukan lewat pencarian. */
  keywords?: string[]
  minPlayers?: number
  maxPlayers?: number
  /** Emoji opsional untuk kartu. */
  emoji?: string
  component?: LazyExoticComponent<ComponentType<MiniGameProps>>
  url?: string
}

