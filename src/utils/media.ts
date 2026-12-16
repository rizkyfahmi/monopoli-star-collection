import type { MiniGame } from '../types'

/**
 * Gambar sampul dan klip contoh dicari otomatis dari folder src/assets/games
 * berdasarkan slug game: trap-arena.jpg, trap-arena.mp4, dst.
 * Bila filenya belum ada, kartu memakai sampul gradien + emoji dan popup
 * menampilkan "klip belum tersedia", jadi menu tetap tampil rapi.
 */
const byName = (modules: Record<string, string>): Record<string, string> => {
  const result: Record<string, string> = {}
  for (const [path, url] of Object.entries(modules)) {
    const name = path.split('/').pop()?.replace(/\.[^.]+$/, '')
    if (name) result[name] = url
  }
  return result
}

const covers = byName(
  import.meta.glob('../assets/games/*.{jpg,jpeg,png,webp,avif}', {
    eager: true,
    query: '?url',
    import: 'default',
  }) as Record<string, string>,
)

const clips = byName(
  import.meta.glob('../assets/games/*.{mp4,webm}', {
    eager: true,
    query: '?url',
    import: 'default',
  }) as Record<string, string>,
)

export const coverOf = (game: MiniGame): string | undefined => game.image ?? covers[game.slug]

export const clipOf = (game: MiniGame): string | undefined => game.video ?? clips[game.slug]

/** ID video bila alamatnya tautan YouTube, selain itu null. */
export function youtubeId(url: string): string | null {
  const match = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/)
  return match ? match[1] : null
}
