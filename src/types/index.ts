import type { ComponentType, LazyExoticComponent } from 'react'
import type { PlayerColorInfo } from '../utils/playerColors'

/** Props yang diterima setiap mini game yang dibuat sebagai komponen React. */
export interface MiniGameProps {
  /** Jumlah pemain yang dipilih pada awal sesi. */
  players: number
  /**
   * Warna pion per slot pemain (indeks 0 = pemain 1), panjang = `players`. Dari pilihan di lobi
   * (2-3 pemain) atau urutan bawaan (kuning, biru, merah, hijau). Opsional: game yang belum memakainya
   * cukup mengabaikan.
   */
  colors?: readonly PlayerColorInfo[]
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
  /** Ringkasan satu kalimat. Dipakai pencarian dan sebagai cadangan bila `howToPlay` kosong. */
  description: string
  /** Langkah cara bermain, ditampilkan sebagai daftar bernomor di popup. */
  howToPlay?: string[]
  /** Kata kunci tambahan agar mudah ditemukan lewat pencarian. */
  keywords?: string[]
  minPlayers?: number
  maxPlayers?: number
  /** Emoji untuk sampul cadangan (dipakai selama gambar game belum ada). */
  emoji?: string
  /** Dua warna gradien untuk sampul cadangan. */
  colors?: readonly [string, string]
  /**
   * Gambar sampul. Biasanya TIDAK perlu diisi: cukup taruh file
   * src/assets/games/<slug>.jpg (atau .png/.webp). Isi hanya untuk memakai alamat lain.
   */
  image?: string
  /**
   * Klip contoh permainan. Biasanya TIDAK perlu diisi: cukup taruh file
   * src/assets/games/<slug>.mp4 (atau .webm). Boleh juga berupa alamat file
   * (mis. "/video/trap-arena.mp4" dari folder public) atau tautan YouTube.
   */
  video?: string
  component?: LazyExoticComponent<ComponentType<MiniGameProps>>
  url?: string
}


