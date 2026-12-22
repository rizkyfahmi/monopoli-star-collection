import type { MiniGame } from '../types'

/**
 * Gambar sampul dan klip contoh dicari otomatis dari folder src/assets/games
 * berdasarkan slug game: trap-arena.jpg untuk sampul, dan trap-arena-1.mp4,
 * trap-arena-2.mp4, trap-arena-3.mp4 untuk klip contoh (maksimal 3 klip).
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

export const MAX_CLIPS = 3

/**
 * Daftar klip contoh game, berurutan. Field `video` (mis. tautan YouTube) menang
 * dan dianggap satu klip; selain itu dipakai <slug>-1 .. <slug>-3 yang ada di folder.
 * Untuk kompatibilitas, <slug>.mp4 tanpa angka dipakai bila klip bernomor belum ada.
 */
export const clipsOf = (game: MiniGame): string[] => {
  if (game.video) return [game.video]
  const numbered: string[] = []
  for (let i = 1; i <= MAX_CLIPS; i++) {
    const url = clips[`${game.slug}-${i}`]
    if (url) numbered.push(url)
  }
  if (numbered.length > 0) return numbered
  return clips[game.slug] ? [clips[game.slug]] : []
}

/** ID video bila alamatnya tautan YouTube, selain itu null. */
export function youtubeId(url: string): string | null {
  const match = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/)
  return match ? match[1] : null
}

