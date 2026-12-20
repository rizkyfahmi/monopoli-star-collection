import { GAME_QUERY_KEY } from '../../data/config'
import { miniGames } from '../../data/miniGames'

/**
 * KONFIGURASI QR (SEMENTARA)
 * --------------------------
 * Daftar QR dibangun otomatis dari katalog `miniGames`, jadi menambah/menghapus game
 * di katalog langsung ikut ke halaman QR. Totalnya = 1 QR menu + 1 QR per minigame.
 *
 * Isi tiap QR:
 *  - menu  -> <alamat situs>/                 : pilih jumlah pemain dulu, lalu masuk katalog /games.
 *  - game  -> <alamat situs>/?game=<slug>     : pilih jumlah pemain dulu, lalu langsung masuk /game/<slug>.
 */

/** Alamat produksi. Bisa diganti lewat env VITE_QR_BASE_URL atau diubah langsung di halaman QR. */
export const PRODUCTION_URL = 'https://monopoli-star-collection.vercel.app'

export type QrKind = 'menu' | 'game'

export interface QrEntry {
  /** Unik; dipakai sebagai key dan nama berkas unduhan (qr-<id>.png). */
  id: string
  kind: QrKind
  /** Judul yang tampil di atas QR. */
  title: string
  /** Keterangan singkat: apa yang terjadi saat QR di-scan. */
  note: string
  /** Path + query relatif terhadap alamat situs. */
  path: string
}

/** Merapikan alamat yang diketik: tambah https:// bila kosong, buang query/hash dan "/" di ujung. */
export function normalizeBaseUrl(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  try {
    const url = new URL(withScheme)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
  } catch {
    return null
  }
}

const fromEnv = normalizeBaseUrl((import.meta.env.VITE_QR_BASE_URL as string | undefined) ?? '')

export const DEFAULT_QR_BASE_URL: string = fromEnv ?? PRODUCTION_URL

export const MENU_QR: QrEntry = {
  id: 'menu',
  kind: 'menu',
  title: 'Semua Minigame (Menu)',
  note: 'Pilih jumlah pemain, lalu masuk ke menu pemilihan minigame.',
  path: '/',
}

/** 1 QR menu di urutan pertama, lalu QR tiap minigame diurutkan A–Z seperti katalog. */
export function buildQrEntries(): QrEntry[] {
  const games = [...miniGames]
    .sort((a, b) => a.title.localeCompare(b.title, 'id'))
    .map<QrEntry>((game) => ({
      id: game.slug,
      kind: 'game',
      title: game.title,
      note: 'Pilih jumlah pemain, lalu langsung masuk ke minigame ini.',
      path: `/?${GAME_QUERY_KEY}=${encodeURIComponent(game.slug)}`,
    }))
  return [MENU_QR, ...games]
}

/** Alamat lengkap yang ditanam di QR. */
export const buildQrUrl = (baseUrl: string, entry: QrEntry): string => `${baseUrl}${entry.path}`
